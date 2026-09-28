"""
Beyond Inflation: Measuring the Real Cost of Living in Zimbabwe's
Multi-Currency Economy, 2019-2026 -- analysis.

Run from the repository root, after export.mts has written data/*.csv:

    python3 research/beyond-inflation/scripts/analysis.py

Writes tables/*.csv, figures/*.png and results.json. Every number quoted in
the manuscript is read from results.json.
"""
from __future__ import annotations

import json
import re
import sys
import warnings
from pathlib import Path

import numpy as np
import pandas as pd

sys.path.insert(0, str(Path(__file__).resolve().parent))
from common import (  # noqa: E402
    AS_OF, C, DATA, GRID, INK, INK2, N_BOOT, RESULTS, RNG, SOURCES, boot_mean_ci, clean_observations, load, pct, put,
    date_axis, regime_of, save_fig, save_results, save_table, style,
)
import matplotlib.pyplot as plt  # noqa: E402
import matplotlib.dates as mdates  # noqa: E402
from scipy import stats as sps  # noqa: E402

style()
warnings.filterwarnings("ignore", message="This pattern is interpreted as a regular expression")

# Sources as the manuscript names them. Retailers are anonymised in the
# manuscript (Retailer A-D); the key is kept in the repository.
SOURCE_LABEL = {
    "zimpricecheck": "Price-monitoring website (secondary)",
    "tm-picknpay": "Supermarket chain A (online catalogue)",
    "greens": "Supermarket chain B (online catalogue)",
    "spar": "Supermarket chain C (online catalogue)",
    "techzim": "Fuel-price aggregator (secondary)",
    "zinara": "ZINARA toll schedule (official)",
}
SHOP_SOURCES = ["tm-picknpay", "greens", "spar"]
OFFICIAL_SOURCE = "inasi"  # the RBZ daily rates, as republished by an exchange-rate aggregator
FOOD_CATS = ["food-staples", "food-protein", "food-produce", "food-dairy"]


# =====================================================================
# 1. Data audit
# =====================================================================
def s1_audit(obs_raw, o, counts, fx, stats, tariffs, bands):
    put("audit.obs_total_raw", len(obs_raw))
    put("audit.obs_total_clean", len(o))
    for k, v in counts.items():
        put(f"audit.{k}", v)

    rows = []
    for (src, cur), g in o.groupby(["sourceId", "currency"]):
        rows.append({
            "source": SOURCE_LABEL.get(src, src),
            "source_id": src,
            "currency": cur,
            "observations": len(g),
            "items": g["itemId"].nunique(),
            "retailer_columns": g["retailerId"].nunique(),
            "distinct_dates": g["date"].nunique(),
            "first": g["date"].min(),
            "last": g["date"].max(),
            "share_with_retailer": round(g["retailerId"].notna().mean(), 3),
            "share_with_location": round(g["locationId"].notna().mean(), 3),
        })
    t1 = pd.DataFrame(rows).sort_values(["source_id", "currency"])
    save_table(t1, "table1_price_data_inventory")

    by_regime = o.assign(regime=o["date"].map(regime_of)).groupby(["regime", "currency"]).size().reset_index(name="n")
    save_table(by_regime, "audit_obs_by_regime_currency")
    for _, r in by_regime.iterrows():
        put(f"audit.n.{r['regime']}.{r['currency']}", int(r["n"]))

    put("audit.share_with_location", float(o["locationId"].notna().mean()))
    put("audit.share_with_retailer", float(o["retailerId"].notna().mean()))
    put("audit.n_items", int(o["itemId"].nunique()))
    put("audit.first_date", o["date"].min())
    put("audit.last_date", o["date"].max())

    # Quality flags written at ingest.
    fl = o["flagCodes"].fillna("")
    put("audit.rows_with_flags", int((fl != "").sum()))
    flag_counts = fl[fl != ""].str.split(";").explode().value_counts().to_dict()
    put("audit.flag_counts", flag_counts)

    # Pack-size parsing failures that matter for unit prices: a tray of
    # thirty eggs stored as a pack of one.
    crate = o["rawUnit"].fillna("").str.contains(r"30\s*/\s*crate|crate", case=False) & (o["normUnit"] == "count") & (o["packQty"].round(3) == 1)
    put("audit.egg_crate_as_single", int(crate.sum()))

    # Same item, retailer, day and currency with more than one price.
    dup = o.dropna(subset=["retailerId"]).groupby(["itemId", "retailerId", "date", "currency"])["valueMin"].nunique()
    put("audit.multi_price_same_item_retailer_day", int((dup > 1).sum()))

    # Official statistics coverage.
    s = stats.groupby(["series", "measure"]).agg(n=("value", "size"), first=("period", "min"), last=("period", "max")).reset_index()
    save_table(s, "table2_official_statistics_inventory")
    fxs = fx.groupby(["basis", "quote"]).agg(
        n=("rate", "size"), dates=("observedAt", lambda x: x.str[:10].nunique()),
        first=("observedAt", lambda x: x.str[:10].min()), last=("observedAt", lambda x: x.str[:10].max()),
    ).reset_index()
    save_table(fxs, "table3_exchange_rate_inventory")
    put("audit.fx_rows", len(fx))
    put("audit.stats_rows", len(stats))
    put("audit.tariff_bands", len(bands))
    return t1


# =====================================================================
# 2. The ZWL era: a chained index of matched supermarket prices
# =====================================================================
def s2_zwl_index(o):
    """
    Monthly chained Jevons index of ZWL supermarket prices from the
    price-monitoring website's item x retailer panels, for as long as the
    panels support a link (at least 20 matched pairs).

    Unit of observation: an item at a retailer in a month (median of that
    month's quotes). Each link compares the pairs present in both the month
    and the previous month with data (gaps are bridged, not interpolated).
    Link = mean log price relative (Jevons); CIs by resampling pairs within
    each link and summing the draws.
    """
    z = o[(o["sourceId"] == "zimpricecheck") & (o["currency"] == "ZWL") & (o["categoryId"].isin(["food-staples", "food-protein"])) & o["retailerId"].notna()]
    m = z.groupby(["itemId", "retailerId", "month"])["valueMin"].median().reset_index()
    months = sorted(m["month"].unique())
    rows, draws = [], []
    prev = None
    level = 0.0
    cum_draws = np.zeros(N_BOOT)
    first = months[0]
    rows.append({"month": first, "pairs": 0, "retailers": m[m.month == first]["retailerId"].nunique(), "link_log": 0.0, "link_median_log": 0.0, "index": 100.0, "ci_low": 100.0, "ci_high": 100.0, "months_bridged": 0})
    prev_m = first
    prev = m[m.month == first].set_index(["itemId", "retailerId"])["valueMin"]
    med_level = 0.0
    for mo in months[1:]:
        cur = m[m.month == mo].set_index(["itemId", "retailerId"])["valueMin"]
        j = cur.to_frame("c").join(prev.to_frame("p"), how="inner")
        if len(j) < 20:  # too few matches to link; carry the base forward
            prev = pd.concat([prev[~prev.index.isin(cur.index)], cur])
            continue
        r = np.log(j["c"] / j["p"]).to_numpy()
        link = r.mean()
        level += link
        med_level += np.median(r)
        idx = RNG.integers(0, len(r), size=(N_BOOT, len(r)))
        cum_draws += r[idx].mean(axis=1)
        gap = (int(mo[:4]) - int(prev_m[:4])) * 12 + int(mo[5:]) - int(prev_m[5:])
        rows.append({
            "month": mo, "pairs": len(j), "retailers": cur.index.get_level_values(1).nunique(),
            "link_log": link, "link_median_log": float(np.median(r)),
            "index": 100 * np.exp(level), "index_median_based": 100 * np.exp(med_level),
            "ci_low": 100 * np.exp(np.quantile(cum_draws, 0.025)), "ci_high": 100 * np.exp(np.quantile(cum_draws, 0.975)),
            "months_bridged": gap - 1,
        })
        prev, prev_m = cur, mo
    t = pd.DataFrame(rows)
    t.loc[0, "index_median_based"] = 100.0
    save_table(t, "table4_zwl_chained_index")

    last = t.iloc[-1]
    n_months = (int(last["month"][:4]) - int(first[:4])) * 12 + int(last["month"][5:]) - int(first[5:])
    put("zwl.first_month", first)
    put("zwl.last_month", last["month"])
    put("zwl.links", len(t) - 1)
    put("zwl.pairs_total", int(t["pairs"].sum()))
    put("zwl.pairs_min", int(t.loc[1:, "pairs"].min()))
    put("zwl.pairs_max", int(t.loc[1:, "pairs"].max()))
    put("zwl.items", int(z["itemId"].nunique()))
    put("zwl.retailers", int(z["retailerId"].nunique()))
    put("zwl.obs", int(len(z)))
    put("zwl.index_last", float(last["index"]))
    put("zwl.index_last_ci", [float(last["ci_low"]), float(last["ci_high"])])
    put("zwl.index_last_median_based", float(last["index_median_based"]))
    put("zwl.multiple", float(last["index"] / 100))
    put("zwl.span_months", n_months)
    put("zwl.avg_monthly_pct", float((np.exp(np.log(last["index"] / 100) / n_months) - 1) * 100))
    put("zwl.months_bridged", int(t["months_bridged"].sum()))
    # Calendar-year point-to-point where both ends exist.
    ti = t.set_index("month")["index"]
    if "2019-12" in ti and "2020-12" in ti:
        put("zwl.dec19_dec20_pct", pct(ti["2019-12"], ti["2020-12"]))
    if "2019-07" in ti and "2020-07" in ti:
        put("zwl.jul19_jul20_pct", pct(ti["2019-07"], ti["2020-07"]))

    # Official annual CPI inflation (World Bank WDI, FP.CPI.TOTL.ZG) as context.
    wdi = json.loads((SOURCES / "wdi_FP.CPI.TOTL.ZG_ZWE.json").read_text())[1]
    w = {r["date"]: r["value"] for r in wdi if r["value"] is not None}
    for y in ("2019", "2020", "2021", "2022"):
        if y in w:
            put(f"wdi.inflation.{y}", float(w[y]))

    # Figure 1
    fig, ax = plt.subplots(figsize=(6.4, 3.4))
    x = pd.to_datetime(t["month"] + "-15")
    ax.fill_between(x, t["ci_low"], t["ci_high"], color=C["blue"], alpha=0.15, linewidth=0, label="95% bootstrap interval")
    ax.plot(x, t["index"], color=C["blue"], marker="o", markersize=4, label="Chained Jevons index (mean of log relatives)")
    ax.plot(x, t["index_median_based"], color=C["orange"], linestyle="--", linewidth=1.5, label="Median-of-relatives variant")
    ax.set_yscale("log")
    ax.set_ylabel(f"Index, {pd.Timestamp(first + '-01'):%B %Y} = 100 (log scale)")
    ax.set_title(f"Figure 1. ZWL supermarket food prices, {pd.Timestamp(first + '-01'):%B %Y} - {pd.Timestamp(last['month'] + '-01'):%B %Y}")
    date_axis(ax, 3)
    ax.legend(loc="upper left")
    save_fig(fig, "fig1_zwl_index",
             f"Source: author's calculations from {int(t['pairs'].sum()):,} matched item-retailer price pairs ({z['itemId'].nunique()} items, "
             f"{z['retailerId'].nunique()} supermarket chains) in dated price lists republished by a Zimbabwean price-monitoring website. "
             "Prices in ZWL. Months without matched data are bridged, not interpolated; markers show linked months.")
    return t


# =====================================================================
# 3. The USD era: January 2025 against September 2026
# =====================================================================
# Concordance between the January 2025 price list (generic items, one pack
# each, priced at several supermarket chains and at tuckshops) and the
# September 2026 shelf. Only items with an unambiguous equivalent are kept.
# Each entry: (label, January names, January pack label, include regex,
# exclude regex, unit, pack size). The 2026 value is the median of the
# pooled prices of every current product matching the regexes in that pack.
CONCORDANCE = [
    ("Mealie-meal (roller), 10 kg", ["Mealie-meal"], "10kg", r"\b(roller meal|r/meal|mealie[- ]?meal|maize meal)\b", r"\b(super|refined|s/ref|instant|porridge|samp)\b", "kg", 10),
    ("Mealie-meal (super-refined), 10 kg", ["Mealie-meal Refined"], "10kg", r"\b(super ?refined|s/ref|refined)\b", r"\b(instant|porridge|samp|mix)\b", "kg", 10),
    ("Sugar, 2 kg", ["Sugar"], "2kg", r"\bsugar\b", r"\b(icing|castor|caster|beans?|syrup|free|stevia|choc\w*|coke|drink)\b", "kg", 2),
    ("Rice (white, long grain), 2 kg", ["Rice white/Long grain"], "2kg", r"\brice\b", r"\b(basmati|thai|jasmine|brown|cake|flour|cereal|krispies|sauce|mix|baby|pudding|noodle)\b", "kg", 2),
    ("Rice (Thai/fragrant), 2 kg", ["Thai Rice"], "2kg", r"\b(thai|jasmine|fragrant)\b.*\brice\b|\brice\b.*\b(thai|jasmine|fragrant)\b", r"\b(noodle|sauce|cake)\b", "kg", 2),
    ("Flour (cake/self-raising), 2 kg", ["Flour"], "2kg", r"\b(cake|self[- ]?raising|s/r|s/raising|all purpose)\b.*\bflour\b|\bflour\b.*\b(cake|self[- ]?raising)\b", r"\b(maize|bread|mix|corn|gluten|whole)\b", "kg", 2),
    ("Cooking oil, 2 L", ["Cooking Oil"], "2l", r"\b(cooking oil|c/oil|sunflower oil|vegetable oil|soya oil)\b", r"\b(spray|olive|canola|coconut)\b", "l", 2),
    ("Salt, 1 kg", ["Salt"], "1kg", r"\bsalt\b", r"\b(salted|vinegar|pepper|garlic|celery|braai|lite|low|himalayan|rock|epsom|bath|chips|crisps)\b", "kg", 1),
    ("Margarine, 500 g", ["Margarine"], "500g", r"\b(margarine|marg)\b", None, "kg", 0.5),
    ("Peanut butter, 375 ml/g", ["Peanut butter"], "375ml", r"\b(peanut butter|p/butter)\b", r"\b(biscuit|bites|cookie)\b", "any", 0.375),
    ("Eggs, tray of 30", ["Eggs"], "30/crate", r"\beggs?\b", r"\b(easter|choc\w*|noodles?)\b", "count", 30),
    ("Bread, standard loaf", ["Bread Bakers Inn", "Bread Lobels", "Bread Proton", "Bread Shop", "Mr Chingwa"], "loaf", r"\bbread\b", r"\b(crumbs|rolls?|mix|flour|garlic|pita|naan|bin|half|toast\w*)\b", "loaf", 1),
    ("Dried beans, 500 g", ["Beans Dried"], "500g", r"\b(sugar beans?|dried beans?|beans dried)\b", r"\b(tin|in tomato|baked)\b", "kg", 0.5),
    ("Baked beans (tinned), 410 g", ["Tinned beans"], "410g", r"\b(baked beans|b/beans|beans in tomato)\b", None, "kg", 0.41),
    ("Kapenta (matemba), 500 g", ["Kapenta"], "500g", r"\b(kapenta|matemba)\b", None, "kg", 0.5),
    ("Kapenta (matemba), 1 kg", ["Kapenta"], "1kg", r"\b(kapenta|matemba)\b", None, "kg", 1),
    ("Macaroni, 3 kg", ["Macaroni"], "3kg", r"\bmacaroni\b", r"\b(cheese|salad|ready)\b", "kg", 3),
    ("Spaghetti, 400 g", ["Spaghetti"], "400g", r"\bspaghetti\b", r"\b(sauce|tin|ready|bolog\w*)\b", "kg", 0.4),
    ("Long-life milk, 1 L", ["Milk"], "1 litre", r"\b(uht|long ?life|sterili[sz]ed|fresh)\b.*\bmilk\b|\bmilk\b.*\b(uht|long ?life|sterili[sz]ed|fresh)\b", r"\b(choc\w*|flav\w*|strawberry|banana|lactose|low fat|skim\w*|cream|maheu|buttermilk|powder)\b", "l", 1),
    ("Mazoe orange crush, 2 L", ["Drink Mazoe Original"], "2l", r"\bmazoe\b", r"\b(light|lite|less sugar|zero)\b", "l", 2),
    ("Cerevita cereal, 500 g", ["Cereal Cerevita"], "500g", r"\bcerevita\b", None, "kg", 0.5),
    ("Jam, 375 ml/g", ["Jam"], "375ml", r"\bjam\b", r"\b(biscuit|doughnut|swiss roll)\b", "any", 0.375),
    ("Mayonnaise, 750 g/ml", ["Mayonnaise"], "750g", r"\b(mayonnaise|mayo)\b", None, "any", 0.75),
    ("Washing powder (hand), 2 kg", ["Washing Powder"], "2kg", r"\b(washing powder|w/powder|w/pwd)\b", r"\b(auto|automatic|machine)\b", "kg", 2),
    ("Washing powder (hand), 1 kg", ["Washing Powder"], "1kg", r"\b(washing powder|w/powder|w/pwd)\b", r"\b(auto|automatic|machine)\b", "kg", 1),
    ("Bath soap (Geisha), 225 g", ["Bath soap Geisha"], "225g", r"\bgeisha\b", r"\b(liquid|wash|gel)\b", "kg", 0.225),
    ("Toothpaste, 100 ml", ["Toothpaste"], "100ml", r"\b(toothpaste|tooth paste|t/paste?)\b", r"\b(brush|kids)\b", "any", 0.1),
    ("Toilet tissue, pack of 4", ["Tissues"], "pack of 4", r"\b(toilet (tissues?|rolls?|paper)|t/tissue|bathroom tissue)\b", None, "count", 4),
    ("Dishwashing liquid, 750 ml", ["Dish Washer"], "750ml", r"\b(dish ?wash\w*|dishwashing|sunlight liquid)\b", r"\b(machine|tablet|powder)\b", "l", 0.75),
    ("Bleach, 750 ml", ["Bleach/Jik"], "750ml", r"\b(jik|bleach)\b", None, "l", 0.75),
    ("Petroleum jelly, 300 ml/g", ["Petroleum Jelly"], "300ml", r"\b(petroleum jelly|p/jelly|vaseline)\b", r"\b(lotion|lip)\b", "any", 0.3),
    ("Fabric softener (Sta-soft), 500 ml", ["Stasoft Refill"], "500ml", r"\bsta-?soft\b", None, "l", 0.5),
]


def _match_2026(shelf, inc, exc, unit, qty):
    name = shelf["name"].astype(str)
    m = name.str.contains(inc, case=False, regex=True)
    if exc:
        m &= ~name.str.contains(exc, case=False, regex=True)
    s = shelf[m]
    if unit == "loaf":  # a single loaf, or a 600-800 g loaf
        s = s[((s["unit"] == "count") & (s["packQty"] == 1)) | ((s["unit"] == "kg") & s["packQty"].between(0.6, 0.8))]
    elif unit == "any":
        s = s[s["unit"].isin(["kg", "l"]) & ((s["packQty"] - qty).abs() <= 0.02 * qty)]
    else:
        s = s[(s["unit"] == unit) & ((s["packQty"] - qty).abs() <= 0.02 * qty)]
    return s[s["median"] > 0]


def s3_usd_comparison(o, shelf, stats):
    d = shelf["observedAt"].astype(str).str[:10]
    put("shelf.products", int(len(shelf)))
    put("shelf.first_date", d.min())
    put("shelf.last_date", d.max())
    put("shelf.share_sep2026", float((d >= "2026-09-01").mean()))
    put("shelf.share_multi_source", float((shelf["sources"] > 1).mean()))
    put("shelf.share_chain_a_only", float((shelf["sourceIds"] == "tm-picknpay").mean()))
    jan = o[(o["sourceId"] == "zimpricecheck") & (o["month"] == "2025-01") & (o["currency"] == "USD")].copy()
    put("usd.jan_list_date", jan["date"].min())
    put("usd.jan_list_items", int(jan["name"].nunique()))
    put("usd.jan_list_obs", int(len(jan)))
    rows, screened = [], 0
    for label, names, raw_unit, inc, exc, unit, qty in CONCORDANCE:
        j = jan[jan["name"].isin(names) & (jan["rawUnit"].astype(str).str.lower() == raw_unit.lower())]
        if j.empty:
            continue
        sup = j[j["retailerId"].notna()]["valueMin"]
        tuck = j[j["retailerId"].isna()]["valueMin"]
        # Screen gross errors: a quote more than 3x or under 1/3 of the item's cross-outlet median.
        med_all = j["valueMin"].median()
        keep = sup[(sup <= 3 * med_all) & (sup >= med_all / 3)]
        screened += len(sup) - len(keep)
        if keep.empty:
            continue
        s26 = _match_2026(shelf, inc, exc, unit, qty)
        if s26.empty:
            rows.append({"item": label, "jan2025_usd": keep.median(), "jan2025_outlets": len(keep), "tuck_jan2025_usd": tuck.median() if len(tuck) else np.nan, "sep2026_usd": np.nan, "sep2026_products": 0})
            continue
        rows.append({
            "item": label,
            "jan2025_usd": float(keep.median()),
            "jan2025_outlets": int(len(keep)),
            "tuck_jan2025_usd": float(tuck.median()) if len(tuck) else np.nan,
            "sep2026_usd": float(s26["median"].median()),
            "sep2026_p25": float(s26["median"].quantile(0.25)),
            "sep2026_p75": float(s26["median"].quantile(0.75)),
            "sep2026_products": int(len(s26)),
        })
    t = pd.DataFrame(rows)
    t["pct_change"] = (t["sep2026_usd"] / t["jan2025_usd"] - 1) * 100
    t["log_change"] = np.log(t["sep2026_usd"] / t["jan2025_usd"])
    save_table(t, "table5_usd_items_jan2025_sep2026")
    m = t.dropna(subset=["log_change"])
    put("usd.items_matched", int(len(m)))
    put("usd.items_unmatched", int(t["log_change"].isna().sum()))
    put("usd.quotes_screened_out", int(screened))
    put("usd.sep2026_products_total", int(m["sep2026_products"].sum()))
    jev = float(np.exp(m["log_change"].mean()) - 1) * 100
    lo, hi = boot_mean_ci(m["log_change"].to_numpy())
    put("usd.jevons_pct", jev)
    put("usd.jevons_ci", [float(np.exp(lo) - 1) * 100, float(np.exp(hi) - 1) * 100])
    put("usd.median_item_pct", float(m["pct_change"].median()))
    put("usd.share_items_up", float((m["pct_change"] > 0).mean()))
    put("usd.n_items_up", int((m["pct_change"] > 0).sum()))
    put("usd.n_items_down", int((m["pct_change"] < 0).sum()))
    # Robustness: products with at least 3 current matches only.
    r3 = m[m["sep2026_products"] >= 3]
    put("usd.jevons_pct_min3", float(np.exp(r3["log_change"].mean()) - 1) * 100)
    put("usd.items_min3", int(len(r3)))
    # Tuckshops against supermarkets, January 2025, same item.
    tt = t.dropna(subset=["tuck_jan2025_usd"])
    rel = np.log(tt["tuck_jan2025_usd"] / tt["jan2025_usd"])
    put("usd.tuck_vs_super_pct", float(np.exp(rel.mean()) - 1) * 100)
    lo, hi = boot_mean_ci(rel.to_numpy())
    put("usd.tuck_vs_super_ci", [float(np.exp(lo) - 1) * 100, float(np.exp(hi) - 1) * 100])
    put("usd.tuck_items", int(len(tt)))
    put("usd.tuck_cheaper_share", float((rel < 0).mean()))
    return t


# =====================================================================
# 4. Official statistics: CPI series and poverty lines
# =====================================================================
def _months(a: str, b: str) -> list[str]:
    out, y, m = [], int(a[:4]), int(a[5:])
    while f"{y:04d}-{m:02d}" <= b:
        out.append(f"{y:04d}-{m:02d}")
        m += 1
        if m == 13:
            y, m = y + 1, 1
    return out


def official_monthly(stats: pd.DataFrame) -> pd.DataFrame:
    """
    National monthly frame: published index levels where printed; where a
    month's release is missing from the archive, the level is derived from
    the published year-on-year rate against the same month a year earlier
    (flagged as derived). Never interpolated.
    """
    s = stats[(stats["geographyId"].isna()) | (stats["geographyId"] == "zw")]
    p = s.pivot_table(index="period", columns=["series", "measure"], values="value", aggfunc="first")
    p.columns = [f"{a}.{b}" for a, b in p.columns]
    months = _months(p.index.min(), p.index.max())
    p = p.reindex(months)
    for ser in ("cpi_usd", "cpi_zwg", "cpi_weighted"):
        col, derived = f"{ser}.index", f"{ser}.index_derived"
        if col not in p:
            continue
        p[derived] = False
        for i, mo in enumerate(months):
            if pd.isna(p.at[mo, col]):
                y = f"{int(mo[:4]) - 1:04d}-{mo[5:]}"
                yoy = p.at[mo, f"{ser}.yoy_pct"] if f"{ser}.yoy_pct" in p else np.nan
                if y in p.index and pd.notna(p.at[y, col]) and pd.notna(yoy):
                    p.at[mo, col] = p.at[y, col] * (1 + yoy / 100)
                    p.at[mo, derived] = True
    return p


def s4_official(stats: pd.DataFrame, fx: pd.DataFrame):
    p = official_monthly(stats)
    save_table(p.reset_index().rename(columns={"index": "period"}), "official_monthly_frame")

    def idx(ser, mo):
        v = p.at[mo, f"{ser}.index"] if mo in p.index else np.nan
        return float(v) if pd.notna(v) else np.nan

    # Latest month with a (published or derived) index for each series.
    for ser in ("cpi_usd", "cpi_zwg", "cpi_weighted"):
        ok = p[f"{ser}.index"].dropna()
        put(f"cpi.{ser}.first", ok.index.min())
        put(f"cpi.{ser}.last", ok.index.max())
        put(f"cpi.{ser}.last_derived", bool(p.at[ok.index.max(), f"{ser}.index_derived"]))
        yo = p[f"{ser}.yoy_pct"].dropna() if f"{ser}.yoy_pct" in p else pd.Series(dtype=float)
        if len(yo):
            put(f"cpi.{ser}.yoy_last", float(yo.iloc[-1]))
            put(f"cpi.{ser}.yoy_last_month", yo.index[-1])
            put(f"cpi.{ser}.yoy_max", float(yo.max()))
            put(f"cpi.{ser}.yoy_max_month", yo.idxmax())

    # Cumulative changes over the windows used elsewhere.
    put("cpi.usd.jan25_to_aug26_pct", pct(idx("cpi_usd", "2025-01"), idx("cpi_usd", "2026-08")))
    put("cpi.usd.dec24_to_aug26_pct", pct(idx("cpi_usd", "2024-12"), idx("cpi_usd", "2026-08")))
    put("cpi.usd.jan25_mom", float(p.at["2025-01", "cpi_usd.mom_pct"]))
    put("cpi.usd.jan25_food_mom", float(p.at["2025-01", "cpi_usd.food_mom_pct"]))
    put("cpi.usd.apr24_to_aug26_pct", pct(idx("cpi_usd", "2024-04"), idx("cpi_usd", "2026-08")))
    put("cpi.zwg.apr24_to_aug26_pct", pct(idx("cpi_zwg", "2024-04"), idx("cpi_zwg", "2026-08")))
    put("cpi.zwg.sep24_mom", float(p.at["2024-09", "cpi_zwg.mom_pct"]))
    put("cpi.zwg.oct24_mom", float(p.at["2024-10", "cpi_zwg.mom_pct"]))
    put("cpi.zwg.nov24_mom", float(p.at["2024-11", "cpi_zwg.mom_pct"]))
    put("cpi.zwg.jul24_to_aug26_pct", pct(idx("cpi_zwg", "2024-07"), idx("cpi_zwg", "2026-08")))
    # USD food CPI chained from its month-on-month rates, over months where every rate is published.
    f = p["cpi_usd.food_mom_pct"]
    span = [m for m in _months("2025-02", "2026-05")]
    if all(pd.notna(f.get(m)) for m in span):
        put("cpi.usd_food.jan25_to_may26_pct", float((np.prod([1 + f[m] / 100 for m in span]) - 1) * 100))
    put("cpi.usd.jan25_to_may26_pct", pct(idx("cpi_usd", "2025-01"), idx("cpi_usd", "2026-05")))

    # Poverty lines (ZWG per person per month).
    fpl, tcpl = p["poverty_fpl.level"].dropna(), p["poverty_tcpl.level"].dropna()
    put("pdl.first", fpl.index.min())
    put("pdl.last", fpl.index.max())
    put("pdl.n_months", int(len(fpl)))
    put("pdl.fpl_first", float(fpl.iloc[0]))
    put("pdl.fpl_last", float(fpl.iloc[-1]))
    put("pdl.tcpl_first", float(tcpl.iloc[0]))
    put("pdl.tcpl_last", float(tcpl.iloc[-1]))
    put("pdl.fpl_growth_pct", pct(fpl.iloc[0], fpl.iloc[-1]))
    put("pdl.tcpl_growth_pct", pct(tcpl.iloc[0], tcpl.iloc[-1]))
    put("pdl.food_share_last", float(fpl.iloc[-1] / tcpl.iloc[-1]))
    put("pdl.food_share_first", float(fpl.iloc[0] / tcpl.iloc[0]))
    m0, m1 = fpl.index.min(), fpl.index.max()
    put("pdl.cpi_zwg_growth_same_window_pct", pct(idx("cpi_zwg", m0), idx("cpi_zwg", m1)))

    # Poverty lines in USD at the official rate, for months where the rate is held.
    off = fx[(fx["basis"] == "official") & (fx["quote"] == "ZWG") & (fx["sourceId"] == OFFICIAL_SOURCE)].copy()
    off["month"] = off["observedAt"].str[:7]
    mavg = off.groupby("month")["rate"].mean()
    conv = []
    for mo in fpl.index:
        if mo in mavg.index:
            conv.append({"month": mo, "official_rate": mavg[mo], "fpl_zwg": fpl[mo], "tcpl_zwg": tcpl[mo],
                         "fpl_usd": fpl[mo] / mavg[mo], "tcpl_usd": tcpl[mo] / mavg[mo]})
    conv = pd.DataFrame(conv)
    save_table(conv, "table6_poverty_lines_usd_official")
    if len(conv):
        last = conv.iloc[-1]
        put("pdl.usd_month", last["month"])
        put("pdl.official_rate_month_avg", float(last["official_rate"]))
        put("pdl.fpl_usd", float(last["fpl_usd"]))
        put("pdl.tcpl_usd", float(last["tcpl_usd"]))
        put("pdl.usd_first_month", conv.iloc[0]["month"])
        put("pdl.fpl_usd_first", float(conv.iloc[0]["fpl_usd"]))
        put("pdl.tcpl_usd_first", float(conv.iloc[0]["tcpl_usd"]))

    # Provincial dispersion (one month only).
    pr = stats[(stats["geographyId"].notna()) & (stats["geographyId"] != "zw") & (stats["measure"] == "yoy_pct")]
    for ser, g in pr.groupby("series"):
        put(f"prov.{ser}.period", g["period"].max())
        put(f"prov.{ser}.n", int(g["geographyId"].nunique()))
        put(f"prov.{ser}.min", float(g["value"].min()))
        put(f"prov.{ser}.max", float(g["value"].max()))
        put(f"prov.{ser}.min_geo", g.loc[g["value"].idxmin(), "geographyId"])
        put(f"prov.{ser}.max_geo", g.loc[g["value"].idxmax(), "geographyId"])

    # Figure 2: CPI series, one axis, rebased to April 2024 = 100.
    fig, ax = plt.subplots(figsize=(6.4, 3.4))
    base = "2024-04"
    for ser, col, lab in (("cpi_zwg", C["orange"], "ZWG CPI"), ("cpi_weighted", C["aqua"], "Weighted CPI"), ("cpi_usd", C["blue"], "USD CPI")):
        s_ = p[f"{ser}.index"].dropna()
        s_ = s_[s_.index >= base]
        if base not in s_.index:
            continue
        y = 100 * s_ / s_[base]
        x = pd.to_datetime(y.index + "-15")
        ax.plot(x, y, color=col, label=lab)
        der = p.loc[y.index, f"{ser}.index_derived"].astype(bool)
        if der.any():
            ax.scatter(x[der.values], y[der.values], facecolors="white", edgecolors=col, s=22, zorder=3, linewidths=1.2)
        ax.annotate(lab, (x[-1], y.iloc[-1]), xytext=(4, 0), textcoords="offset points", va="center", fontsize=8, color=INK)
    ax.axvline(pd.Timestamp("2024-09-27"), color=INK2, linewidth=0.8, linestyle=":")
    ax.text(pd.Timestamp("2024-10-05"), ax.get_ylim()[1] * 0.99, "ZiG devalued\n27 Sep 2024", fontsize=7, color=INK2, va="top")
    ax.set_ylabel("Index, April 2024 = 100")
    ax.set_title("Figure 3. ZIMSTAT consumer price indices by currency, April 2024 - August 2026")
    date_axis(ax, 4)
    ax.legend(loc="center right")
    ax.set_xlim(pd.Timestamp("2024-04-01"), pd.Timestamp("2026-11-30"))
    save_fig(fig, "fig3_cpi_by_currency",
             "Source: ZIMSTAT monthly CPI releases (ZWG, USD and weighted CPI), rebased by the author to April 2024 = 100. "
             "Hollow markers: months whose release is missing from ZIMSTAT's archive; level derived from the published "
             "year-on-year rate. Devaluation date from press reports (Bloomberg, 27 Sep 2024).")

    # Figure 3: poverty lines against the ZWG CPI, July 2024 = 100.
    fig, ax = plt.subplots(figsize=(6.4, 3.4))
    b = fpl.index.min()
    zw = p["cpi_zwg.index"].dropna()
    zw = zw[zw.index >= b]
    series = [("FPL (food poverty line)", 100 * fpl / fpl[b], C["blue"]),
              ("TCPL (total consumption poverty line)", 100 * tcpl / tcpl[b], C["orange"]),
              ("ZWG CPI, all items", 100 * zw / zw[b], C["aqua"])]
    for lab, y, col in series:
        x = pd.to_datetime(y.index + "-15")
        ax.plot(x, y, color=col, label=lab)
    ax.axvline(pd.Timestamp("2024-09-27"), color=INK2, linewidth=0.8, linestyle=":")
    ax.set_ylabel(f"Index, {pd.Timestamp(b + '-01'):%B %Y} = 100 (ZWG)")
    ax.set_title("Figure 4. Official poverty lines and ZWG CPI, July 2024 - August 2026")
    date_axis(ax, 4)
    ax.legend(loc="lower right")
    save_fig(fig, "fig4_poverty_lines_vs_cpi",
             "Source: ZIMSTAT monthly Poverty Datum Line and CPI releases; author's rebasing. Poverty lines are per person per month in ZWG. "
             "Dotted line: ZiG devaluation of 27 September 2024 (press reports).")
    return p


# =====================================================================
# 5. Exchange rates: the official rate and the rates transactions use
# =====================================================================
BASIS_LABEL = {
    "official": "Official (RBZ mid)",
    "official_bid": "Official bid",
    "official_ask": "Official ask",
    "interbank_max": "Maximum rate businesses may use",
    "informal_lower": "Informal market, lower end of range",
    "informal_upper": "Informal market, upper end of range",
    "cash": "Cash (US$ notes)",
    "retailer": "Supermarket till rate",
}


def s5_fx(fx: pd.DataFrame):
    f = fx[fx["quote"] == "ZWG"].copy()
    f["date"] = f["observedAt"].str[:10]
    off = f[(f["basis"] == "official") & (f["sourceId"] == OFFICIAL_SOURCE)].groupby("date")["rate"].mean().sort_index()
    # The secondary price-monitoring website also prints an "official" rate; kept for comparison only.
    sec = f[(f["basis"] == "official") & (f["sourceId"] == "zimpricecheck")].groupby("date")["rate"].mean()
    for d_, v_ in sec.items():
        if d_ in off.index:
            put("fx.official_secondary_vs_rbz_pct", pct(off[d_], v_))
            put("fx.official_secondary_rate", float(v_))
    put("fx.official.first_date", off.index.min())
    put("fx.official.last_date", off.index.max())
    put("fx.official.n_days", int(len(off)))
    put("fx.official.first", float(off.iloc[0]))
    put("fx.official.last", float(off.iloc[-1]))
    put("fx.official.change_pct", pct(off.iloc[0], off.iloc[-1]))
    put("fx.official.min", float(off.min()))
    put("fx.official.max", float(off.max()))
    bid = f[f["basis"] == "official_bid"].groupby("date")["rate"].mean()
    ask = f[f["basis"] == "official_ask"].groupby("date")["rate"].mean()
    ba = ((ask - bid) / off).dropna()
    if len(ba):
        put("fx.official.bid_ask_spread_pct_median", float(ba.median() * 100))

    def official_on(d: str):
        # Same-day official rate only; no carrying forward across gaps.
        return off.get(d, np.nan)

    # The informal range is sometimes published upside down (the "low" above
    # the "high"); recode each day's pair as its lower and upper end.
    inf = f[f["basis"].isin(["informal_low", "informal_high"])]
    ends = inf.groupby("date")["rate"].agg(["min", "max"])
    f = f[~f["basis"].isin(["informal_low", "informal_high"])]
    extra = []
    for d_, r_ in ends.iterrows():
        extra.append({"basis": "informal_lower", "retailerId": np.nan, "rate": r_["min"], "date": d_, "quote": "ZWG"})
        extra.append({"basis": "informal_upper", "retailerId": np.nan, "rate": r_["max"], "date": d_, "quote": "ZWG"})
    put("fx.informal_inverted_days", int((inf[inf["basis"] == "informal_low"].groupby("date")["rate"].mean()
                                          > inf[inf["basis"] == "informal_high"].groupby("date")["rate"].mean()).sum()))
    f = pd.concat([f, pd.DataFrame(extra)], ignore_index=True)
    rows = []
    for (basis, rid), g in f[f["basis"] != "official"].groupby(["basis", f["retailerId"].fillna("")]):
        if basis in ("official_bid", "official_ask"):
            continue
        g = g.groupby("date")["rate"].mean()
        prem = pd.Series({d: r / official_on(d) - 1 for d, r in g.items()}).dropna() * 100
        rows.append({
            "basis": BASIS_LABEL.get(basis, basis) + (f" ({rid})" if rid else ""),
            "basis_id": basis, "retailer_id": rid,
            "dates": int(len(g)), "dates_with_official": int(len(prem)),
            "first": g.index.min(), "last": g.index.max(),
            "rate_median": float(g.median()), "rate_min": float(g.min()), "rate_max": float(g.max()),
            "premium_median_pct": float(prem.median()) if len(prem) else np.nan,
            "premium_min_pct": float(prem.min()) if len(prem) else np.nan,
            "premium_max_pct": float(prem.max()) if len(prem) else np.nan,
        })
    t = pd.DataFrame(rows).sort_values("premium_median_pct")
    save_table(t, "table7_fx_premia")
    for _, r in t.iterrows():
        key = r["basis_id"] + (f".{r['retailer_id']}" if r["retailer_id"] else "")
        put(f"fx.{key}.dates", int(r["dates"]))
        put(f"fx.{key}.dates_with_official", int(r["dates_with_official"]))
        put(f"fx.{key}.first", r["first"])
        put(f"fx.{key}.last", r["last"])
        put(f"fx.{key}.premium_median_pct", r["premium_median_pct"])
        put(f"fx.{key}.premium_min_pct", r["premium_min_pct"])
        put(f"fx.{key}.premium_max_pct", r["premium_max_pct"])
        put(f"fx.{key}.rate_median", r["rate_median"])
    # Supermarket till rates pooled across chains, latest day.
    ret = f[f["basis"] == "retailer"]
    if len(ret):
        d = ret["date"].max()
        rr = ret[ret["date"] == d]
        put("fx.retailer.latest_date", d)
        put("fx.retailer.latest_n", int(rr["retailerId"].nunique()))
        put("fx.retailer.latest_min", float(rr["rate"].min()))
        put("fx.retailer.latest_max", float(rr["rate"].max()))
        put("fx.official_on_retailer_date", float(official_on(d)))

    return t


# =====================================================================
# 6. Pack size and the price per kilogram or litre
# =====================================================================
def s6_pack_size(o: pd.DataFrame, shelf: pd.DataFrame):
    """
    Within-product quantity discounts on the current shelf.

    Sample: the three supermarket chains' online catalogues, each at its
    latest collection date. A "product" is one item (brand and variety, as
    the catalogue names it) at one chain, sold in two or more pack sizes
    measured in kilograms or litres. Model:

        log(unit price)_ip = a_i + b * log(pack size)_ip + e_ip

    with product fixed effects a_i (the within estimator). b is the
    elasticity of the unit price with respect to pack size: b = -0.1 means
    a pack ten times larger costs about 21% less per unit (10^-0.1 - 1).
    Confidence interval: product-cluster bootstrap (resample products).
    """
    s = o[o["sourceId"].isin(SHOP_SOURCES) & o["normUnit"].isin(["kg", "l"]) & (o["normValueMin"] > 0) & (o["currency"] == "USD")].copy()
    latest = s.groupby("sourceId")["date"].transform("max")
    s = s[s["date"] == latest]
    s["pack"] = s["packQty"].round(4)
    s = s[(s["pack"] > 0)]
    # One price per product-pack (median if restated).
    g = s.groupby(["sourceId", "itemId", "normUnit", "pack"]).agg(unit_price=("normValueMin", "median"), name=("name", "first"), cat=("categoryId", "first")).reset_index()
    g["prod"] = g["sourceId"] + "|" + g["itemId"] + "|" + g["normUnit"]
    npk = g.groupby("prod")["pack"].nunique()
    multi = g[g["prod"].isin(npk[npk >= 2].index)].copy()
    # Guard against pack-parsing errors: drop products whose unit prices span more than 5x.
    span = multi.groupby("prod")["unit_price"].agg(lambda v: v.max() / v.min())
    bad = span[span > 5].index
    put("pack.products_dropped_span_gt5", int(len(bad)))
    multi = multi[~multi["prod"].isin(bad)]
    multi["ly"] = np.log(multi["unit_price"])
    multi["lx"] = np.log(multi["pack"])
    multi["ly_d"] = multi["ly"] - multi.groupby("prod")["ly"].transform("mean")
    multi["lx_d"] = multi["lx"] - multi.groupby("prod")["lx"].transform("mean")

    def beta(df):
        return float((df["lx_d"] * df["ly_d"]).sum() / (df["lx_d"] ** 2).sum())

    b = beta(multi)
    prods = multi["prod"].unique()
    by_prod = {p: d for p, d in multi.groupby("prod")}
    draws = []
    for _ in range(N_BOOT):
        pick = RNG.choice(prods, size=len(prods), replace=True)
        d = pd.concat([by_prod[p] for p in pick], ignore_index=True)
        draws.append(beta(d))
    put("pack.sample_date_by_source", s.groupby("sourceId")["date"].max().to_dict())
    put("pack.products", int(len(prods)))
    put("pack.product_packs", int(len(multi)))
    put("pack.beta", b)
    put("pack.beta_ci", [float(np.quantile(draws, 0.025)), float(np.quantile(draws, 0.975))])
    put("pack.tenfold_pct", float((10 ** b - 1) * 100))
    put("pack.tenfold_ci", [float((10 ** np.quantile(draws, 0.025) - 1) * 100), float((10 ** np.quantile(draws, 0.975) - 1) * 100)])
    put("pack.doubling_pct", float((2 ** b - 1) * 100))

    # Smallest against largest pack of each product.
    pair = multi.sort_values("pack").groupby("prod").agg(small=("unit_price", "first"), large=("unit_price", "last"),
                                                           p_small=("pack", "first"), p_large=("pack", "last"), cat=("cat", "first"))
    pair["ratio"] = pair["small"] / pair["large"]
    pair["size_ratio"] = pair["p_large"] / pair["p_small"]
    put("pack.pair_median_premium_pct", float((pair["ratio"].median() - 1) * 100))
    put("pack.pair_share_small_dearer", float((pair["ratio"] > 1.0005).mean()))
    put("pack.pair_share_equal", float(((pair["ratio"] - 1).abs() <= 0.0005).mean()))
    put("pack.pair_share_small_cheaper", float((pair["ratio"] < 0.9995).mean()))
    put("pack.pair_p25_premium_pct", float((pair["ratio"].quantile(0.25) - 1) * 100))
    put("pack.pair_p75_premium_pct", float((pair["ratio"].quantile(0.75) - 1) * 100))
    put("pack.pair_median_size_ratio", float(pair["size_ratio"].median()))

    # By category, where there are at least 15 products.
    rows = []
    for cat, d in multi.groupby("cat"):
        if d["prod"].nunique() < 15:
            continue
        pp = d["prod"].unique()
        bd = {p: x for p, x in d.groupby("prod")}
        dr = []
        for _ in range(1000):
            pick = RNG.choice(pp, size=len(pp), replace=True)
            dr.append(beta(pd.concat([bd[p] for p in pick], ignore_index=True)))
        pc = pair[pair["cat"] == cat]
        rows.append({"category": cat, "products": len(pp), "product_packs": len(d), "beta": beta(d),
                     "beta_ci_low": float(np.quantile(dr, 0.025)), "beta_ci_high": float(np.quantile(dr, 0.975)),
                     "tenfold_pct": (10 ** beta(d) - 1) * 100,
                     "median_small_vs_large_premium_pct": (pc["ratio"].median() - 1) * 100,
                     "share_small_dearer": float((pc["ratio"] > 1.0005).mean())})
    by_cat = pd.DataFrame(rows).sort_values("beta")
    save_table(by_cat, "table8_pack_size_by_category")
    for _, r in by_cat.iterrows():
        put(f"pack.cat.{r['category']}.beta", float(r["beta"]))
        put(f"pack.cat.{r['category']}.products", int(r["products"]))

    # Staples across brands (basket kinds), from the pooled shelf: median unit price by pack.
    kinds = {"mealie": "Mealie-meal", "sugar": "Sugar", "oil": "Cooking oil", "rice": "Rice", "flour": "Self-raising flour",
             "washingPowder": "Washing powder", "sugarBeans": "Sugar beans"}
    # Salt is left out: its small packs are grinders and speciality salts, not the same product.
    krows = []
    sh = shelf[shelf["unit"].isin(["kg", "l"]) & (shelf["median"] > 0)].copy()
    sh["kinds"] = sh["kinds"].fillna("")
    for k, lab in kinds.items():
        d = sh[sh["kinds"].str.split(";").apply(lambda xs: k in xs)]
        for pk, e in d.groupby("packQty"):
            if len(e) < 3:
                continue
            krows.append({"staple": lab, "pack": pk, "unit": e["unit"].iloc[0], "products": len(e),
                          "median_pack_price": float(e["median"].median()), "median_unit_price": float(e["unitPrice"].median())})
    kt = pd.DataFrame(krows)
    if len(kt):
        kt["unit_price_vs_largest_pct"] = np.nan
        for st, d in kt.groupby("staple"):
            big = d.loc[d["pack"].idxmax(), "median_unit_price"]
            kt.loc[d.index, "unit_price_vs_largest_pct"] = (d["median_unit_price"] / big - 1) * 100
    save_table(kt, "table9_staples_unit_price_by_pack")

    # Figure 5: distribution of the small-pack premium.
    fig, ax = plt.subplots(figsize=(6.4, 3.2))
    v = (pair["ratio"] - 1) * 100
    v = v.clip(-60, 150)
    ax.hist(v, bins=np.arange(-60, 152, 5), color=C["blue"], edgecolor="white", linewidth=0.8)
    ax.axvline(0, color=INK, linewidth=0.8)
    ax.axvline(v.median(), color=C["orange"], linewidth=1.5, linestyle="--")
    ax.text(v.median() + 2, ax.get_ylim()[1] * 0.92, f"median {v.median():+.1f}%", color=INK, fontsize=8)
    ax.set_xlabel("Unit price of the smallest pack relative to the largest pack of the same product (%)")
    ax.set_ylabel("Products")
    ax.set_title("Figure 6. Small-pack premium within products, September 2026")
    save_fig(fig, "fig6_small_pack_premium",
             f"Source: author's calculations from the online catalogues of three supermarket chains ({len(prods):,} products sold in "
             "two or more pack sizes, measured per kg or litre, at each chain's latest collection date). Values beyond -60% and +150% "
             "are shown in the end bins. Products whose unit prices differ more than fivefold across packs are excluded as probable parsing errors.")
    return multi, pair, by_cat, kt


# =====================================================================
# 5b. The ZWL era: conversion rates implied by dual-currency price lists
# =====================================================================
def rbz_zwl_rates() -> pd.DataFrame:
    """RBZ daily official ZWL rates, read from the Bank's own rate sheets (sources/rbz_official_zwl_rates.csv)."""
    r = pd.read_csv(SOURCES / "rbz_official_zwl_rates.csv")
    return r.set_index("date")


def _rbz_on(r: pd.DataFrame, d: str, back: int = 3):
    """Official mid on date d, or on the latest sheet up to `back` days earlier (weekends)."""
    t = pd.Timestamp(d)
    for k in range(back + 1):
        key = (t - pd.Timedelta(days=k)).strftime("%Y-%m-%d")
        if key in r.index:
            return float(r.at[key, "zwl_per_usd_mid"]), key
    return np.nan, None


LIST_TYPE = {"food-produce": "Fresh-produce market list", "internet": "Internet service tariffs", "fuel": "ZERA fuel price schedule"}


def s5b_zwl_conversion(o: pd.DataFrame):
    """
    Some 2020-2021 price lists give each item in ZWL and in US dollars.
    The ratio of the two, item by item, is the conversion rate the list
    applied. It is compared with the RBZ official mid rate of the same day
    (or the last working day before it), read from the Bank's daily rate
    sheets. Also: pass-through of the official depreciation into the ZWL
    supermarket index.
    """
    z = o[(o["sourceId"] == "zimpricecheck") & (o["date"] < "2023-01-01")]
    k = ["itemId", "retailerId", "date"]
    zw = z[z["currency"] == "ZWL"].groupby(k, dropna=False)["valueMin"].median().rename("zwl").reset_index()
    us = z[z["currency"] == "USD"].groupby(k, dropna=False)["valueMin"].median().rename("usd").reset_index()
    m = zw.merge(us, on=k)
    m["implied"] = m["zwl"] / m["usd"]
    cat = z.drop_duplicates("itemId").set_index("itemId")["categoryId"]
    m["categoryId"] = m["itemId"].map(cat)
    rbz = rbz_zwl_rates()
    t = m.groupby("date").agg(pairs=("implied", "size"), median=("implied", "median"),
                              p25=("implied", lambda v: v.quantile(0.25)), p75=("implied", lambda v: v.quantile(0.75)),
                              cv_pct=("implied", lambda v: 100 * v.std() / v.mean()),
                              category=("categoryId", lambda v: v.mode().iloc[0])).reset_index()
    t["list_type"] = t["category"].map(LIST_TYPE).fillna(t["category"])
    # The ZERA schedule of 23 June 2020 used the first auction's result, announced that day; the RBZ
    # sheet carries it from 24 June. That row is compared with the next day's sheet, and says so.
    off = [(_rbz_on(rbz, (pd.Timestamp(d) + pd.Timedelta(days=1)).strftime("%Y-%m-%d"), back=0) if typ == "ZERA fuel price schedule" else _rbz_on(rbz, d))
           for d, typ in zip(t["date"], t["list_type"])]
    t["rbz_mid"] = [x[0] for x in off]
    t["rbz_date"] = [x[1] for x in off]
    t["premium_vs_official_pct"] = (t["median"] / t["rbz_mid"] - 1) * 100
    save_table(t, "table7b_zwl_implied_conversion_rates")
    put("zwlfx.dates", int(len(t)))
    put("zwlfx.pairs", int(t["pairs"].sum()))
    put("zwlfx.first", t["date"].min())
    put("zwlfx.last", t["date"].max())
    for _, r in t.iterrows():
        put(f"zwlfx.{r['date']}", {"type": r["list_type"], "median": float(r["median"]), "pairs": int(r["pairs"]), "cv_pct": float(r["cv_pct"]),
                                   "rbz_mid": float(r["rbz_mid"]), "rbz_date": r["rbz_date"], "premium_pct": float(r["premium_vs_official_pct"])})
    inet = t[t["list_type"] == "Internet service tariffs"]
    put("zwlfx.internet.abs_premium_median_pct", float(inet["premium_vs_official_pct"].abs().median()))
    put("zwlfx.internet.premium_min_pct", float(inet["premium_vs_official_pct"].min()))
    put("zwlfx.internet.premium_max_pct", float(inet["premium_vs_official_pct"].max()))

    # Official reference points printed in the regulator's fuel price build-ups.
    f = z[z["categoryId"] == "fuel"]
    duty = f[f["name"].str.contains("ZIMRA Exchange Rate", na=False)].copy()
    duty["rate"] = duty["name"].str.extract(r"(\d+\.\d+)")[0].astype(float)
    duty = duty.groupby("date")["rate"].first()
    zera = f[f["name"].str.match(r"^(Exchange Rate|Exchnage Rate)", na=False) & (f["valueMin"] > 5)].groupby("date")["valueMin"].first()
    refs = pd.concat([duty.rename("zimra_duty_rate"), zera.rename("zera_buildup_rate")], axis=1)
    refs.index.name = "date"
    refs = refs.reset_index()
    refs["rbz_mid_same_or_prior_day"] = [_rbz_on(rbz, d, back=7)[0] for d in refs["date"]]
    save_table(refs, "table7c_zwl_official_reference_rates")
    put("zwlfx.zera_2020_06_23", float(zera.get("2020-06-23", np.nan)))
    put("zwlfx.rbz_2020_06_24", float(rbz.at["2020-06-24", "zwl_per_usd_mid"]))

    # Pass-through: the ZWL supermarket index against the official rate over the same span.
    return t, refs


def s2b_passthrough(zi: pd.DataFrame):
    rbz = rbz_zwl_rates()
    first, last = zi["month"].iloc[0], zi["month"].iloc[-1]
    d0, d1 = f"{first}-25", f"{last}-25"
    r0, r1 = _rbz_on(rbz, d0)[0], _rbz_on(rbz, d1)[0]
    idx = float(zi["index"].iloc[-1]) / 100
    lo, hi = float(zi["ci_low"].iloc[-1]) / 100, float(zi["ci_high"].iloc[-1]) / 100
    put("zwl.rbz_first_date", d0)
    put("zwl.rbz_last_date", d1)
    put("zwl.rbz_first", r0)
    put("zwl.rbz_last", r1)
    put("zwl.rbz_multiple", r1 / r0)
    put("zwl.rbz_change_pct", pct(r0, r1))
    put("zwl.usd_equivalent_change_pct", (idx / (r1 / r0) - 1) * 100)
    put("zwl.usd_equivalent_change_ci", [(lo / (r1 / r0) - 1) * 100, (hi / (r1 / r0) - 1) * 100])
    put("zwl.passthrough_log_ratio", float(np.log(idx) / np.log(r1 / r0)))


def fig4_exchange_rates(fx: pd.DataFrame, implied: pd.DataFrame, refs: pd.DataFrame):
    """Figure 4: (a) ZWL era conversion rates; (b) the ZiG rates on one day. Two panels, each its own scale."""
    fig, (a, b) = plt.subplots(1, 2, figsize=(7.2, 3.6), gridspec_kw={"width_ratios": [1.35, 1]})
    # (a) ZWL era
    rbz = rbz_zwl_rates().reset_index()
    rbz["x"] = pd.to_datetime(rbz["date"])
    a.plot(rbz["x"], rbz["zwl_per_usd_mid"], color=C["blue"], marker="o", markersize=3.5, linewidth=1, linestyle=":",
           label="RBZ official mid rate (dates shown)")
    im = implied.copy()
    im["x"] = pd.to_datetime(im["date"])
    for typ, col, mk in (("Fresh-produce market list", C["orange"], "D"), ("Internet service tariffs", C["violet"], "s"), ("ZERA fuel price schedule", C["aqua"], "^")):
        d = im[im["list_type"] == typ]
        if len(d):
            a.errorbar(d["x"], d["median"], yerr=[d["median"] - d["p25"], d["p75"] - d["median"]], fmt=mk, color=col,
                       markersize=4.5, elinewidth=1, capsize=2, label=f"Implied by dual-priced list: {typ[0].lower() + typ[1:] if not typ.startswith('ZERA') else typ}")
    a.set_ylabel("ZWL per US$")
    a.set_title("(a) ZWL era, 2019-2021", fontsize=9)
    date_axis(a, 6)
    h, l = a.get_legend_handles_labels()
    # (b) One day in the ZiG era
    f = fx[fx["quote"] == "ZWG"].copy()
    f["date"] = f["observedAt"].str[:10]
    d0 = f["date"].max()
    t = f[f["date"] == d0]
    off = t[(t["basis"] == "official") & (t["sourceId"] == OFFICIAL_SOURCE)]["rate"].mean()
    rows = [("Official (RBZ mid)", [off], C["blue"]),
            ("Official bid-ask", list(t[t["basis"].isin(["official_bid", "official_ask"]) & (t["sourceId"] == OFFICIAL_SOURCE)]["rate"]), C["blue"]),
            ("Maximum business rate", list(t[t["basis"] == "interbank_max"]["rate"]), C["aqua"]),
            ("Supermarket till rates", list(t[t["basis"] == "retailer"]["rate"]), C["violet"]),
            ("Informal market range", list(t[t["basis"].isin(["informal_low", "informal_high"])]["rate"]), C["orange"]),
            ("Cash (US$ notes)", list(t[t["basis"] == "cash"]["rate"]), C["red"])]
    for i, (lab, vals, col) in enumerate(rows):
        if not vals:
            continue
        if len(vals) > 1:
            b.hlines(i, min(vals), max(vals), color=col, linewidth=2.2)
        b.scatter(vals, [i] * len(vals), color=col, s=26, zorder=3)
        b.text(max(vals) + 0.4, i, f"{min(vals):.2f}" if len(set(vals)) == 1 else f"{min(vals):.2f}-{max(vals):.2f}", va="center", fontsize=7, color=INK)
    b.set_yticks(range(len(rows)), [x[0] for x in rows], fontsize=7.5)
    b.invert_yaxis()
    b.axvline(off, color=INK2, linewidth=0.8, linestyle=":")
    b.set_xlabel("ZWG per US$")
    b.set_xlim(off * 0.9, max(max(v) for _, v, _ in rows if v) * 1.12)
    b.set_title(f"(b) ZiG, one day: {pd.Timestamp(d0):%d %B %Y}", fontsize=9)
    fig.suptitle("Figure 2. Official and transaction exchange rates", fontsize=10, fontweight="bold", y=1.0)
    fig.tight_layout(rect=(0, 0.13, 1, 1))
    fig.legend(h, l, loc="lower center", ncol=2, fontsize=6.8, bbox_to_anchor=(0.5, 0.0))
    save_fig(fig, "fig2_exchange_rates",
             "Sources: (a) RBZ daily exchange-rate sheets; dual-priced lists (a fresh-produce market, internet service providers, ZERA) as "
             "republished by a price-monitoring website. The implied rate is each item's ZWL price divided by its US$ price on the same list "
             "(marker: median; bar: interquartile range). (b) RBZ daily rates "
             "(republished by an exchange-rate aggregator); maximum business, till, informal and cash rates from a price-monitoring website's "
             "rates page. Transaction rates are held for one day only; no history is available to this study.")


# =====================================================================
# 7. Household baskets against the poverty lines
# =====================================================================
DAYS = 365 / 12
FPL_SEP_2026_PRESS, TCPL_SEP_2026_PRESS = 926.24, 1353.35  # press report of ZIMSTAT's September 2026 release
KCAL_DAY = 2100  # ZIMSTAT's FPL energy norm, per person per day


def _line_kcal(lines: pd.DataFrame, energy: pd.DataFrame) -> pd.Series:
    e = energy.set_index("kind")
    out = []
    for _, r in lines.iterrows():
        if r["kind"] not in e.index or pd.isna(r["packs"]) or r["packs"] == 0:
            out.append(np.nan)
            continue
        x = e.loc[r["kind"]]
        q = float(r["packs"]) * float(r["packQty"])
        if r["unit"] == "kg":
            g = q * 1000
        elif r["unit"] == "l":
            g = q * (float(x["grams_per_l"]) if pd.notna(x["grams_per_l"]) and x["grams_per_l"] != "" else 1000)
        else:
            g = q * (float(x["grams_each"]) if pd.notna(x["grams_each"]) and x["grams_each"] != "" else np.nan)
        out.append(g * float(x["kcal_per_100g"]) / 100)
    return pd.Series(out, index=lines.index)


def s7_baskets(lines: pd.DataFrame, shelf: pd.DataFrame, stats: pd.DataFrame, fx: pd.DataFrame):
    """
    The platform's five published baskets, priced on the pooled shelf of
    28 September 2026 (the median price across chains of the middle-priced
    product of each kind and pack), set against ZIMSTAT's August 2026
    poverty lines.

    Two comparisons:
      (a) as bought: basket cost per person for the household size each
          basket is designed for (both ends of its range);
      (b) energy-adjusted: the food cost of 2,100 kcal per person per day
          at each basket's own mix of foods, which does not depend on the
          household size and is the FPL's own yardstick.
    """
    energy = pd.read_csv(DATA / "energy_kcal.csv")
    L = lines.copy()
    L["food"] = L["group"] != "home"
    L["kcal"] = _line_kcal(L, energy)
    L["cost"] = pd.to_numeric(L["lineCost"], errors="coerce")
    L["cost_p25"] = pd.to_numeric(L["groupP25"], errors="coerce").fillna(pd.to_numeric(L["price"], errors="coerce")) * L["packs"]
    L["cost_p75"] = pd.to_numeric(L["groupP75"], errors="coerce").fillna(pd.to_numeric(L["price"], errors="coerce")) * L["packs"]
    save_table(L[["preset", "group", "kind", "label", "wants", "productName", "pack", "packs", "price", "cost", "cost_p25", "cost_p75", "groupN", "kcal"]],
               "tableA2_basket_lines")

    # Poverty lines, August 2026, per person per month (ZWG).
    pl = stats[stats["series"].isin(["poverty_fpl", "poverty_tcpl"]) & (stats["measure"] == "level")]
    lastp = pl["period"].max()
    fpl = float(pl[(pl["series"] == "poverty_fpl") & (pl["period"] == lastp)]["value"].iloc[0])
    tcpl = float(pl[(pl["series"] == "poverty_tcpl") & (pl["period"] == lastp)]["value"].iloc[0])
    put("basket.pdl_period", lastp)

    # Conversion rates. The poverty lines are ZWG amounts; the shelf is priced in US dollars.
    f = fx[fx["quote"] == "ZWG"].copy()
    f["date"] = f["observedAt"].str[:10]
    f["month"] = f["date"].str[:7]
    off = f[(f["basis"] == "official") & (f["sourceId"] == OFFICIAL_SOURCE)]
    rate = {}
    rate["Official, monthly average"] = float(off[off["month"] == lastp]["rate"].mean())
    d = f["date"].max()
    today = f[f["date"] == d]
    rate["Official, " + d] = float(off[off["date"] == d]["rate"].mean())
    for basis, lab in (("interbank_max", "Maximum business rate"), ("informal_low", "Informal, low"), ("informal_high", "Informal, high"), ("cash", "Cash")):
        v = today[today["basis"] == basis]["rate"]
        if len(v):
            rate[lab + ", " + d] = float(v.mean())
    tr = today[today["basis"] == "retailer"]["rate"]
    if len(tr):
        rate["Supermarket till rate (median), " + d] = float(tr.median())
    # The informal page labels its range upside down on some days: use min and max.
    inf = today[today["basis"].isin(["informal_low", "informal_high"])]["rate"]
    if len(inf):
        rate.pop("Informal, low, " + d, None)
        rate.pop("Informal, high, " + d, None)
        rate["Informal, lower end, " + d] = float(inf.min())
        rate["Informal, upper end, " + d] = float(inf.max())

    fx_rows = [{"conversion": k, "zwg_per_usd": v, "fpl_usd": fpl / v, "tcpl_usd": tcpl / v} for k, v in rate.items()]
    fxt = pd.DataFrame(fx_rows)
    save_table(fxt, "table10_poverty_lines_by_conversion")
    for _, r in fxt.iterrows():
        put(f"basket.fx.{r['conversion']}", {"rate": float(r["zwg_per_usd"]), "fpl_usd": float(r["fpl_usd"]), "tcpl_usd": float(r["tcpl_usd"])})
    fpl_off = fpl / rate["Official, monthly average"]
    tcpl_off = tcpl / rate["Official, monthly average"]
    put("basket.fpl_zwg", fpl)
    put("basket.tcpl_zwg", tcpl)
    put("basket.fpl_usd_official", fpl_off)
    put("basket.tcpl_usd_official", tcpl_off)
    put("basket.official_rate_month", rate["Official, monthly average"])
    # Sensitivity: ZIMSTAT's September 2026 lines, released on about 24 September 2026 and
    # reported by the press (allAfrica, 25 Sep 2026), not in the collected archive.
    sep_off = float(off[off["month"] == "2026-09"]["rate"].mean())
    put("basket.sens.sep2026.fpl_zwg", FPL_SEP_2026_PRESS)
    put("basket.sens.sep2026.tcpl_zwg", TCPL_SEP_2026_PRESS)
    put("basket.sens.sep2026.official_rate", sep_off)
    put("basket.sens.sep2026.fpl_usd", FPL_SEP_2026_PRESS / sep_off)
    put("basket.sens.sep2026.change_vs_aug_pct", pct(fpl_off, FPL_SEP_2026_PRESS / sep_off))

    rows = []
    for pid, g in L.groupby("preset", sort=False):
        food = g[g["food"]]
        kcal = food["kcal"].sum()
        pmin, pmax = int(g["peopleMin"].iloc[0]), int(g["peopleMax"].iloc[0])
        cost, cost_food, cost_home = g["cost"].sum(), food["cost"].sum(), g[~g["food"]]["cost"].sum()
        per_1000 = cost_food / kcal * 1000
        e_month = per_1000 * KCAL_DAY / 1000 * DAYS
        rows.append({
            "basket": g["presetLabel"].iloc[0], "preset": pid, "people_min": pmin, "people_max": pmax,
            "lines": len(g), "unpriced_lines": int(g["cost"].isna().sum()),
            "total_usd": cost, "food_usd": cost_food, "nonfood_usd": cost_home,
            "total_usd_p25": g["cost_p25"].sum(), "total_usd_p75": g["cost_p75"].sum(),
            "food_usd_p25": food["cost_p25"].sum(), "food_usd_p75": food["cost_p75"].sum(),
            "kcal_month": kcal,
            "kcal_per_person_day_at_min": kcal / pmin / DAYS, "kcal_per_person_day_at_max": kcal / pmax / DAYS,
            "persons_fed_at_2100": kcal / (KCAL_DAY * DAYS),
            "food_usd_per_1000kcal": per_1000,
            "energy_adjusted_food_usd_pp_month": e_month,
            "energy_adjusted_p25": food["cost_p25"].sum() / kcal * KCAL_DAY * DAYS,
            "energy_adjusted_p75": food["cost_p75"].sum() / kcal * KCAL_DAY * DAYS,
            "ratio_to_fpl_official": e_month / fpl_off,
            "food_pp_at_min_usd": cost_food / pmin, "food_pp_at_max_usd": cost_food / pmax,
            "total_pp_at_min_usd": cost / pmin, "total_pp_at_max_usd": cost / pmax,
        })
    B = pd.DataFrame(rows)
    save_table(B, "table11_baskets_vs_poverty_lines")
    for _, r in B.iterrows():
        for c in B.columns:
            if c not in ("basket", "preset"):
                put(f"basket.{r['preset']}.{c}", r[c])

    # Share of each basket's energy from the two proxied foods.
    prox = set(energy[energy["proxy"] == True]["kind"])  # noqa: E712
    fs = L[L["food"]]
    ps = fs[fs["kind"].isin(prox)].groupby("preset")["kcal"].sum() / fs.groupby("preset")["kcal"].sum()
    put("basket.proxy_kcal_share_max", float(ps.max()))
    put("basket.proxy_kcal_share_by_basket", {k: float(v) for k, v in ps.items()})
    # Energy source shares for the medium family basket.
    med = L[(L["preset"] == "medium-family") & L["food"]]
    sh = med.groupby("kind")["kcal"].sum() / med["kcal"].sum()
    put("basket.medium.kcal_share_mealie", float(sh.get("mealie", 0)))
    put("basket.medium.kcal_share_top3", {k: float(v) for k, v in sh.sort_values(ascending=False).head(3).items()})
    cs = med.groupby("kind")["cost"].sum() / med["cost"].sum()
    put("basket.medium.cost_share_top3", {k: float(v) for k, v in cs.sort_values(ascending=False).head(3).items()})

    # A floor: 2,100 kcal a day from mealie-meal alone, at the median 10 kg bag.
    e = energy.set_index("kind")
    mm = shelf[shelf["kinds"].fillna("").str.split(";").apply(lambda xs: "mealie" in xs) & (shelf["unit"] == "kg") & ((shelf["packQty"] - 10).abs() < 0.01)]
    mm_price = float(mm["median"].median())
    kg_needed = KCAL_DAY * DAYS / (float(e.loc["mealie", "kcal_per_100g"]) * 10)
    put("basket.floor.mealie_10kg_median_usd", mm_price)
    put("basket.floor.mealie_10kg_products", int(len(mm)))
    put("basket.floor.kg_per_person_month", kg_needed)
    put("basket.floor.usd_per_person_month", kg_needed * mm_price / 10)
    put("basket.floor.ratio_to_fpl_official", kg_needed * mm_price / 10 / fpl_off)

    # Sensitivity grid: energy-adjusted cost of the medium basket over price quantile x conversion.
    grid = []
    medrow = B[B["preset"] == "medium-family"].iloc[0]
    for plab, col in (("Lower quartile prices", "energy_adjusted_p25"), ("Middle product (base case)", "energy_adjusted_food_usd_pp_month"), ("Upper quartile prices", "energy_adjusted_p75")):
        for _, r in fxt.iterrows():
            grid.append({"prices": plab, "conversion": r["conversion"], "energy_adjusted_usd": medrow[col], "fpl_usd": r["fpl_usd"],
                         "ratio": medrow[col] / r["fpl_usd"]})
    G = pd.DataFrame(grid)
    save_table(G, "table12_basket_sensitivity")
    put("basket.sens.ratio_min", float(G["ratio"].min()))
    put("basket.sens.ratio_max", float(G["ratio"].max()))

    # Figure 6: energy-adjusted food cost per person against the FPL under each conversion.
    fig, ax = plt.subplots(figsize=(6.4, 4.0))
    order = B.sort_values("energy_adjusted_food_usd_pp_month")
    y = np.arange(len(order))
    ax.hlines(y, order["energy_adjusted_p25"], order["energy_adjusted_p75"], color=C["blue"], linewidth=2, alpha=0.5)
    ax.scatter(order["energy_adjusted_food_usd_pp_month"], y, color=C["blue"], s=36, zorder=3, label="Basket, middle product (bar: lower-upper quartile prices)")
    ax.set_yticks(y, order["basket"])
    marks = [("Official, monthly average", C["orange"], "-"), ]
    for k in rate:
        if k.startswith("Cash"):
            marks.append((k, C["red"], ":"))
        if k.startswith("Informal, upper"):
            marks.append((k, C["violet"], "--"))
        if k.startswith("Supermarket till"):
            marks.append((k, C["aqua"], (0, (5, 1, 1, 1))))
    for k, col, ls in marks:
        v = fpl / rate[k]
        name = {"Official": "official rate (August average)", "Cash": "cash rate", "Informal": "informal rate, upper end",
                "Supermarket till rate (median)": "supermarket till rate"}[k.split(",")[0]]
        ax.axvline(v, color=col, linestyle=ls, linewidth=1.3, label=f"FPL at {name}: US${v:,.2f}")
    ax.axvline(kg_needed * mm_price / 10, color=INK2, linewidth=1, linestyle="-.",
               label=f"2,100 kcal from mealie-meal alone: US${kg_needed * mm_price / 10:,.2f}")
    ax.set_xlabel("US$ per person per month for 2,100 kcal a day")
    ax.set_title(f"Figure 5. Cost of 2,100 kcal a day at each basket's food mix vs the FPL, {pd.Timestamp(lastp + '-01'):%B %Y}")
    ax.set_xlim(left=0)
    fig.subplots_adjust(bottom=0.3)
    h, l = ax.get_legend_handles_labels()
    fig.legend(h, l, loc="lower center", ncol=2, fontsize=6.8, bbox_to_anchor=(0.5, 0.0))
    save_fig(fig, "fig5_baskets_vs_fpl",
             "Source: author's calculations. Basket prices: pooled supermarket shelf, 28 September 2026 (three chains' online catalogues and a "
             "price-monitoring website). Energy: USDA FoodData Central, SR Legacy. FPL: ZIMSTAT, August 2026, ZWG per person per month, converted "
             "at the rate shown (official: RBZ monthly average; informal and cash: price-monitoring website, one day).")
    return B, fxt, G


# =====================================================================
# 8. Electricity: the stepped tariff
# =====================================================================
def s8_electricity(tariffs: pd.DataFrame, bands: pd.DataFrame):
    t = tariffs.iloc[0]
    levy = float(t["levyPct"])
    b = bands.sort_values("seq")

    def bill(kwh):
        total, left = 0.0, kwh
        for _, r in b.iterrows():
            lo = float(r["fromUnits"]) - 1
            hi = float(r["toUnits"]) if pd.notna(r["toUnits"]) else np.inf
            take = max(0.0, min(kwh, hi) - lo)
            total += take * float(r["unitPrice"])
        return total * (1 + levy)

    rows = []
    for kwh in (50, 100, 150, 200, 300, 400, 500, 600):
        c = bill(kwh)
        rows.append({"kwh_per_month": kwh, "bill_usd": c, "average_usd_per_kwh": c / kwh,
                     "marginal_usd_per_kwh": (bill(kwh + 1) - c)})
    E = pd.DataFrame(rows)
    save_table(E, "table13_electricity_bills")
    put("elec.valid_from", t["validFrom"])
    put("elec.levy_pct", levy * 100)
    put("elec.first_band_price", float(b.iloc[0]["unitPrice"]))
    put("elec.top_band_price", float(b.iloc[-1]["unitPrice"]))
    for _, r in E.iterrows():
        put(f"elec.bill.{int(r['kwh_per_month'])}", float(r["bill_usd"]))
        put(f"elec.avg.{int(r['kwh_per_month'])}", float(r["average_usd_per_kwh"]))
    put("elec.top_over_first", float(b.iloc[-1]["unitPrice"] / b.iloc[0]["unitPrice"]))
    return E


# =====================================================================
# 9. Fuel: regulated pump prices against the USD CPI
# =====================================================================
def s9_fuel(o: pd.DataFrame, stats: pd.DataFrame):
    f = o[(o["categoryId"] == "fuel") & (o["currency"] == "USD") & o["name"].isin(["Petrol", "Diesel"]) & (o["date"] >= "2024-01-01")]
    f = f.groupby(["name", "date"])["valueMin"].median().unstack(0).sort_index()
    save_table(f.reset_index(), "table14_fuel_prices_usd")
    put("fuel.first", f.index.min())
    put("fuel.last", f.index.max())
    put("fuel.n_dates", int(len(f)))
    for fuel in ("Petrol", "Diesel"):
        s_ = f[fuel].dropna()
        put(f"fuel.{fuel}.first", float(s_.iloc[0]))
        put(f"fuel.{fuel}.last", float(s_.iloc[-1]))
        put(f"fuel.{fuel}.change_pct", pct(s_.iloc[0], s_.iloc[-1]))
        pre = s_[s_.index < "2026-03-01"]
        put(f"fuel.{fuel}.pre_mar26_min", float(pre.min()))
        put(f"fuel.{fuel}.pre_mar26_max", float(pre.max()))
        put(f"fuel.{fuel}.feb26", float(pre.iloc[-1]))
        put(f"fuel.{fuel}.feb26_to_last_pct", pct(pre.iloc[-1], s_.iloc[-1]))
        mar = s_[(s_.index >= "2026-03-01") & (s_.index < "2026-04-01")]
        put(f"fuel.{fuel}.mar26_peak", float(mar.max()))
        put(f"fuel.{fuel}.mar26_peak_date", mar.idxmax())
        put(f"fuel.{fuel}.feb26_to_mar26_peak_pct", pct(pre.iloc[-1], mar.max()))
    p = official_monthly(stats)
    cu = p["cpi_usd.index"].dropna()
    m0 = "2024-01" if "2024-01" in cu.index else cu.index.min()
    put("fuel.cpi_usd_base_month", m0)
    put("fuel.cpi_usd_change_to_last_pct", pct(cu[m0], cu.iloc[-1]))
    put("fuel.cpi_usd_last_month", cu.index[-1])
    for mo in ("2026-03", "2026-04"):
        put(f"fuel.cpi_usd_mom.{mo}", float(p.at[mo, "cpi_usd.mom_pct"]))

    fig, ax = plt.subplots(figsize=(6.4, 3.3))
    gaps = []
    for fuel, col in (("Petrol", C["blue"]), ("Diesel", C["orange"])):
        s_ = f[fuel].dropna()
        x = pd.to_datetime(s_.index)
        # Break the line where no price was observed for more than 60 days, rather than holding the last price across the gap.
        seg = np.cumsum(np.r_[0, np.diff(x.values).astype("timedelta64[D]").astype(int) > 60])
        for k in np.unique(seg):
            xs, ys = x[seg == k], (100 * s_ / s_.iloc[0])[seg == k]
            xe = xs.append(pd.DatetimeIndex([xs[-1] + pd.Timedelta(days=30 if k < seg.max() else 10)]))
            ax.step(xe, np.r_[ys.values, ys.values[-1]], where="post", color=col, label=f"{fuel} pump price" if k == 0 else None)
            if k < seg.max():
                gaps.append((xs[-1] + pd.Timedelta(days=30), x[seg == k + 1][0]))
    y = 100 * cu[cu.index >= m0] / cu[m0]
    ax.plot(pd.to_datetime(y.index + "-15"), y, color=C["aqua"], label="USD CPI, all items")
    ax.set_ylabel(f"Index, {pd.Timestamp(m0 + '-01'):%B %Y} = 100")
    ax.set_title("Figure 7. Regulated fuel prices and the USD CPI, 2024-2026")
    date_axis(ax, 4)
    ax.legend(loc="upper left")
    for g0, g1 in gaps[:1]:
        ax.axvspan(g0, g1, color=GRID, alpha=0.6, linewidth=0)
        ax.text(g0 + (g1 - g0) / 2, ax.get_ylim()[0] + 1, "no fuel\nprice data", ha="center", va="bottom", fontsize=7, color=INK2)
    save_fig(fig, "fig7_fuel_vs_cpi",
             "Source: ZERA maximum pump prices in US$ per litre, as republished monthly by a technology news site (to March 2026) and by a "
             "price-monitoring website (from July 2026); ZIMSTAT USD CPI. Prices are held constant between announcements; the line breaks "
             "where no price was observed.")
    return f


# =====================================================================
# 10. Price dispersion across retailers, ZWL and USD eras
# =====================================================================
def s10_dispersion(o: pd.DataFrame, zwl_index: pd.DataFrame):
    """
    For each item on each date priced by at least three supermarket chains,
    the standard deviation of log prices across chains. Same source and
    list format in both eras (the price-monitoring website's tables).
    """
    base = o[(o["sourceId"] == "zimpricecheck") & o["retailerId"].notna() & o["categoryId"].isin(FOOD_CATS + ["household-goods"])]
    out = {}
    for era, d in (("ZWL", base[(base["currency"] == "ZWL") & (base["date"] < "2023-01-01")]),
                   ("USD", base[(base["currency"] == "USD") & (base["date"] >= "2024-04-05")])):
        g = d.groupby(["itemId", "date", "retailerId"])["valueMin"].median().reset_index()
        g["lp"] = np.log(g["valueMin"])
        s_ = g.groupby(["itemId", "date"]).agg(n=("lp", "size"), sd=("lp", "std")).reset_index()
        s_ = s_[s_["n"] >= 3]
        out[era] = s_
        put(f"disp.{era}.cells", int(len(s_)))
        put(f"disp.{era}.items", int(s_["itemId"].nunique()))
        put(f"disp.{era}.dates", int(s_["date"].nunique()))
        put(f"disp.{era}.median_sd", float(s_["sd"].median()))
        put(f"disp.{era}.mean_sd", float(s_["sd"].mean()))
        put(f"disp.{era}.p25_sd", float(s_["sd"].quantile(0.25)))
        put(f"disp.{era}.p75_sd", float(s_["sd"].quantile(0.75)))
        put(f"disp.{era}.first", s_["date"].min())
        put(f"disp.{era}.last", s_["date"].max())
    u = sps.mannwhitneyu(out["ZWL"]["sd"], out["USD"]["sd"], alternative="two-sided")
    put("disp.mwu_p", float(u.pvalue))
    put("disp.mwu_U", float(u.statistic))
    # Common-language effect size: probability that a ZWL-era cell is more dispersed than a USD-era one.
    put("disp.prob_zwl_higher", float(u.statistic / (len(out["ZWL"]) * len(out["USD"]))))
    # Same items in both eras, cell-level medians per item.
    both = set(out["ZWL"]["itemId"]) & set(out["USD"]["itemId"])
    if len(both) >= 5:
        a = out["ZWL"][out["ZWL"]["itemId"].isin(both)].groupby("itemId")["sd"].median()
        b = out["USD"][out["USD"]["itemId"].isin(both)].groupby("itemId")["sd"].median()
        w = sps.wilcoxon(a.loc[list(both)], b.loc[list(both)])
        put("disp.paired_items", int(len(both)))
        put("disp.paired_wilcoxon_p", float(w.pvalue))
        put("disp.paired_share_zwl_higher", float((a.loc[list(both)] > b.loc[list(both)]).mean()))
    # Exploratory: ZWL-era dispersion against the month's inflation (index link).
    z = out["ZWL"].copy()
    z["month"] = z["date"].str[:7]
    md = z.groupby("month")["sd"].median()
    li = zwl_index.set_index("month")["link_log"]
    j = pd.concat([md.rename("sd"), li.rename("link")], axis=1).dropna()
    j = j[j.index != zwl_index["month"].iloc[0]]
    if len(j) >= 6:
        r = sps.spearmanr(j["sd"], j["link"].abs())
        put("disp.zwl_months_corr", int(len(j)))
        put("disp.zwl_spearman_rho", float(r.statistic))
        put("disp.zwl_spearman_p", float(r.pvalue))
    tab = pd.DataFrame([{"era": e, "item_date_cells": len(v), "items": v["itemId"].nunique(), "dates": v["date"].nunique(),
                         "first": v["date"].min(), "last": v["date"].max(),
                         "median_sd_log": v["sd"].median(), "p25": v["sd"].quantile(0.25), "p75": v["sd"].quantile(0.75)} for e, v in out.items()])
    save_table(tab, "table15_price_dispersion_by_era")

    # No figure: with a single US-dollar list the comparison is reported as a table only.
    return out


# =====================================================================
# Pack-size robustness
# =====================================================================
def s6b_pack_robustness(multi: pd.DataFrame):
    rows = []

    def beta(df):
        return float((df["lx_d"] * df["ly_d"]).sum() / (df["lx_d"] ** 2).sum())

    rows.append({"specification": "Base: all chains, span guard 5x", "products": multi["prod"].nunique(), "beta": beta(multi)})
    for src, d in multi.groupby("sourceId"):
        if d["prod"].nunique() >= 15:
            rows.append({"specification": f"{SOURCE_LABEL.get(src, src)} only", "products": d["prod"].nunique(), "beta": beta(d)})
    for thr in (3, 10):
        span = multi.groupby("prod")["unit_price"].agg(lambda v: v.max() / v.min())
        d = multi[multi["prod"].isin(span[span <= thr].index)] if thr < 5 else multi
        rows.append({"specification": f"Span guard {thr}x" + (" (tighter)" if thr < 5 else " (base sample; looser guard adds nothing)"), "products": d["prod"].nunique(), "beta": beta(d)})
    two = multi.groupby("prod")["pack"].transform("nunique") == 2
    rows.append({"specification": "Products with exactly two packs", "products": multi[two]["prod"].nunique(), "beta": beta(multi[two])})
    rows.append({"specification": "Products with three or more packs", "products": multi[~two]["prod"].nunique(), "beta": beta(multi[~two])})
    R = pd.DataFrame(rows)
    R["tenfold_pct"] = (10 ** R["beta"] - 1) * 100
    save_table(R, "table8b_pack_size_robustness")
    for i, r in R.iterrows():
        put(f"pack.rob.{i}", {"spec": r["specification"], "products": int(r["products"]), "beta": float(r["beta"]), "tenfold_pct": float(r["tenfold_pct"])})
    return R


# =====================================================================
# 11. Robustness summary
# =====================================================================
def s11_robustness():
    R = RESULTS
    rows = [
        ("ZWL index, Jul 2019 to Mar 2021", "Chained Jevons (mean of log relatives)", R["zwl.multiple"] * 100 - 100, "Median of relatives", R["zwl.index_last_median_based"] - 100, "% change"),
        ("ZWL index in US$ at the official rate", "Point estimate", R["zwl.usd_equivalent_change_pct"], "95% CI lower / upper", None, "% change"),
        ("Matched items, Jan 2025 to Sep 2026", "All matched items", R["usd.jevons_pct"], "Items with 3+ current products", R["usd.jevons_pct_min3"], "% change"),
        ("USD CPI over the same window", "Jan 2025 base", R["cpi.usd.jan25_to_aug26_pct"], "Dec 2024 base", R["cpi.usd.dec24_to_aug26_pct"], "% change"),
        ("Pack-size elasticity", "All chains, 5x guard", R["pack.beta"], "Chain A only", R["pack.rob.1"]["beta"], "beta"),
        ("Pack-size elasticity", "Products with two packs", R["pack.rob.4"]["beta"], "Three or more packs", R["pack.rob.5"]["beta"], "beta"),
        ("Medium basket / FPL", "Official rate, middle product", R["basket.medium-family.ratio_to_fpl_official"], "Range over prices x conversions", None, "ratio"),
        ("FPL in US$", "August 2026 line", R["basket.fpl_usd_official"], "September 2026 line (press)", R["basket.sens.sep2026.fpl_usd"], "US$"),
        ("Price dispersion, ZWL vs USD era", "Mann-Whitney p", R["disp.mwu_p"], "Paired items, Wilcoxon p", R.get("disp.paired_wilcoxon_p"), "p-value"),
    ]
    T = pd.DataFrame(rows, columns=["estimate", "base_specification", "base_value", "alternative", "alternative_value", "unit"])
    T.loc[1, "alternative_value"] = None
    save_table(T, "table16_robustness_summary")
    return T


# =====================================================================
def main():
    obs_raw, shelf, lines, fx, stats, tariffs, bands = load()
    o, counts = clean_observations(obs_raw)
    for k, v in counts.items():
        put(f"audit.clean.{k}", v)
    put("as_of", AS_OF)
    s1_audit(obs_raw, o, counts, fx, stats, tariffs, bands)
    zi = s2_zwl_index(o)
    s2b_passthrough(zi)
    s3_usd_comparison(o, shelf, stats)
    s4_official(stats, fx)
    s5_fx(fx)
    implied, refs = s5b_zwl_conversion(o)
    fig4_exchange_rates(fx, implied, refs)
    multi, pair, by_cat, kt = s6_pack_size(o, shelf)
    s6b_pack_robustness(multi)
    s7_baskets(lines, shelf, stats, fx)
    s8_electricity(tariffs, bands)
    s9_fuel(o, stats)
    s10_dispersion(o, zi)
    s11_robustness()
    save_results()
    print(f"results.json: {len(RESULTS)} values")


if __name__ == "__main__":
    main()

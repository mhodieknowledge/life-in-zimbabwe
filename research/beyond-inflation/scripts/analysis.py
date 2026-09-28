"""
Beyond Inflation: Measuring the Real Cost of Living in Zimbabwe's
Multi-Currency Economy, May 2024 - September 2026 -- analysis.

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
START = "2024-05-01"  # the study window opens with the first full month of the ZiG
OFFICIAL_SOURCE = "inasi"  # the RBZ daily rates, as republished by an exchange-rate aggregator
FOOD_CATS = ["food-staples", "food-protein", "food-produce", "food-dairy"]


# =====================================================================
# 1. Data audit
# =====================================================================
def s1_audit(obs_raw, o, counts, fx, stats, tariffs, bands):
    put("audit.obs_total_raw", len(obs_raw))
    put("audit.obs_total_clean", len(o))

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


def official_rate_monthly(fx: pd.DataFrame) -> pd.DataFrame:
    """
    The official ZiG rate (ZWG per US dollar), monthly average, May 2024 onward.

    2026: the RBZ's daily mid rates, as republished by an exchange-rate
    aggregator (the RBZ website blocks automated reading). Before 2026:
    the World Bank's Global Economic Monitor series DPANUSSPB (official
    rate, period average), which the Bank expresses in pre-ZiG currency
    units. It is rescaled to ZWG by one constant: the median ratio of the
    two series over the months where both exist. The rescaled series is
    checked against the World Bank's annual official rate for 2025 and
    against RBZ rate sheets read directly.
    """
    off = fx[(fx["basis"] == "official") & (fx["quote"] == "ZWG") & (fx["sourceId"] == OFFICIAL_SOURCE)].copy()
    off["month"] = off["observedAt"].str[:7]
    rbz = off.groupby("month")["rate"].mean()
    g = json.loads((SOURCES / "wb_gem_DPANUSSPB_ZWE.json").read_text())[1]
    gem = pd.Series({r["date"].replace("M", "-"): r["value"] for r in g if r["value"]}).sort_index()
    ratio = (gem / rbz).dropna()
    k = float(ratio.median())
    put("fxm.k_months", list(ratio.index))
    put("fxm.k", k)
    put("fxm.k_min", float(ratio.min()))
    put("fxm.k_max", float(ratio.max()))
    put("fxm.k_cv_pct", float(100 * ratio.std() / ratio.mean()))
    resc = gem / k
    months = [m for m in _months(START[:7], AS_OF[:7])]
    rows = []
    for m in months:
        if m in rbz.index:
            rows.append({"month": m, "rate": float(rbz[m]), "source": "RBZ daily rates (mirror), monthly average"})
        elif m in resc.index:
            rows.append({"month": m, "rate": float(resc[m]), "source": "World Bank GEM, rescaled"})
    R_ = pd.DataFrame(rows).set_index("month")
    # Checks: the annual 2025 average against WDI PA.NUS.FCRF; RBZ sheets read directly.
    wdi = {r["date"]: r["value"] for r in json.loads((SOURCES / "wdi_PA.NUS.FCRF_ZWE.json").read_text())[1] if r["value"]}
    y25 = R_.loc[[m for m in R_.index if m.startswith("2025")], "rate"].mean()
    put("fxm.check_2025_mean", float(y25))
    put("fxm.check_2025_wdi", float(wdi["2025"]))
    put("fxm.check_2025_diff_pct", pct(wdi["2025"], y25))
    sheets = pd.read_csv(SOURCES / "rbz_official_zwg_rates.csv")
    chk = []
    for _, r in sheets.iterrows():
        m = r["date"][:7]
        if m in R_.index:
            chk.append({"sheet_date": r["date"], "rbz_sheet_mid": r["zwg_per_usd_mid"], "monthly_series": R_.at[m, "rate"],
                        "series_source": R_.at[m, "source"], "diff_pct": pct(r["zwg_per_usd_mid"], R_.at[m, "rate"])})
    chk = pd.DataFrame(chk)
    save_table(chk, "table_fx_series_checks")
    put("fxm.check_sheets_n", int(len(chk)))
    put("fxm.check_sheets_max_abs_diff_pct", float(chk["diff_pct"].abs().max()))
    save_table(R_.reset_index(), "table_official_rate_monthly")
    put("fxm.first_month", R_.index[0])
    put("fxm.first", float(R_["rate"].iloc[0]))
    put("fxm.aug24", float(R_.at["2024-08", "rate"]))
    put("fxm.oct24", float(R_.at["2024-10", "rate"]))
    put("fxm.last_month", R_.index[-1])
    put("fxm.last", float(R_["rate"].iloc[-1]))
    put("fxm.change_pct", pct(R_["rate"].iloc[0], R_["rate"].iloc[-1]))
    post = R_.loc[[m for m in R_.index if m >= "2024-11"], "rate"]
    put("fxm.post_nov24_min", float(post.min()))
    put("fxm.post_nov24_max", float(post.max()))
    return R_


def s4_official(stats: pd.DataFrame, fx: pd.DataFrame, rate: pd.DataFrame):
    p = official_monthly(stats)
    save_table(p.reset_index().rename(columns={"index": "period"}), "official_monthly_frame")

    def idx(ser, mo):
        v = p.at[mo, f"{ser}.index"] if mo in p.index else np.nan
        return float(v) if pd.notna(v) else np.nan

    for ser in ("cpi_usd", "cpi_zwg", "cpi_weighted"):
        ok = p[f"{ser}.index"].dropna()
        put(f"cpi.{ser}.last", ok.index.max())
        put(f"cpi.{ser}.last_derived", bool(p.at[ok.index.max(), f"{ser}.index_derived"]))
        yo = p[f"{ser}.yoy_pct"].dropna() if f"{ser}.yoy_pct" in p else pd.Series(dtype=float)
        yo = yo[yo.index >= START[:7]]
        if len(yo):
            put(f"cpi.{ser}.yoy_last", float(yo.iloc[-1]))
            put(f"cpi.{ser}.yoy_last_month", yo.index[-1])
            put(f"cpi.{ser}.yoy_max", float(yo.max()))
            put(f"cpi.{ser}.yoy_max_month", yo.idxmax())

    b0, b1 = START[:7], p["cpi_usd.index"].dropna().index.max()
    put("cpi.base", b0)
    put("cpi.end", b1)
    for ser in ("cpi_usd", "cpi_zwg", "cpi_weighted"):
        put(f"cpi.{ser}.window_pct", pct(idx(ser, b0), idx(ser, b1)))
    put("cpi.usd.jan25_to_aug26_pct", pct(idx("cpi_usd", "2025-01"), idx("cpi_usd", "2026-08")))
    put("cpi.usd.dec24_to_aug26_pct", pct(idx("cpi_usd", "2024-12"), idx("cpi_usd", "2026-08")))
    put("cpi.usd.jan25_mom", float(p.at["2025-01", "cpi_usd.mom_pct"]))
    put("cpi.usd.jan25_food_mom", float(p.at["2025-01", "cpi_usd.food_mom_pct"]))
    put("cpi.zwg.jan25_mom", pct(idx("cpi_zwg", "2024-12"), idx("cpi_zwg", "2025-01")))
    put("cpi.zwg.sep24_mom", float(p.at["2024-09", "cpi_zwg.mom_pct"]))
    put("cpi.zwg.oct24_mom", float(p.at["2024-10", "cpi_zwg.mom_pct"]))
    put("cpi.zwg.nov24_mom", float(p.at["2024-11", "cpi_zwg.mom_pct"]))
    f = p["cpi_usd.food_mom_pct"]
    span = _months("2025-02", "2026-05")
    if all(pd.notna(f.get(m)) for m in span):
        put("cpi.usd_food.jan25_to_may26_pct", float((np.prod([1 + f[m] / 100 for m in span]) - 1) * 100))

    # The ZWG CPI in US dollars at the official monthly rate.
    zw = p["cpi_zwg.index"].dropna()
    zw = zw[zw.index >= b0]
    zu = (zw / rate["rate"].reindex(zw.index)).dropna()
    us = p["cpi_usd.index"].dropna()
    us = us[us.index >= b0]
    put("cpi.zwg_in_usd.window_pct", pct(zu[b0], zu[b1]))
    put("cpi.zwg_in_usd.gap_pp", pct(idx("cpi_usd", b0), idx("cpi_usd", b1)) - pct(zu[b0], zu[b1]))
    put("cpi.zwg_in_usd.aug24_to_dec24_pct", pct(zu["2024-08"], zu["2024-12"]))
    put("cpi.zwg_in_usd.dec24_to_aug26_pct", pct(zu["2024-12"], zu[b1]))
    put("cpi.usd.aug24_to_dec24_pct", pct(idx("cpi_usd", "2024-08"), idx("cpi_usd", "2024-12")))
    put("cpi.zwg.aug24_to_dec24_pct", pct(idx("cpi_zwg", "2024-08"), idx("cpi_zwg", "2024-12")))
    put("fxm.aug24_to_dec24_pct", pct(rate.at["2024-08", "rate"], rate.at["2024-12", "rate"]))
    put("fxm.rate_window_pct", pct(rate.at[b0, "rate"], rate.at[b1, "rate"]))
    frame = pd.DataFrame({"zwg_cpi": zw, "official_rate": rate["rate"].reindex(zw.index), "zwg_cpi_in_usd": zu, "usd_cpi": us.reindex(zw.index)})
    for c in ("zwg_cpi", "zwg_cpi_in_usd", "usd_cpi"):
        frame[c + "_rebased"] = 100 * frame[c] / frame[c].iloc[0]
    frame.index.name = "month"
    save_table(frame.reset_index(), "table_cpi_in_one_currency")

    # Poverty lines (ZWG per person per month) and in US dollars at the official monthly rate.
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
    put("pdl.cpi_usd_growth_same_window_pct", pct(idx("cpi_usd", m0), idx("cpi_usd", m1)))
    conv = pd.DataFrame({"fpl_zwg": fpl, "tcpl_zwg": tcpl, "official_rate": rate["rate"].reindex(fpl.index)})
    conv["fpl_usd"] = conv["fpl_zwg"] / conv["official_rate"]
    conv["tcpl_usd"] = conv["tcpl_zwg"] / conv["official_rate"]
    conv.index.name = "month"
    conv = conv.reset_index()
    save_table(conv, "table6_poverty_lines_usd_official")
    put("pdl.fpl_usd_first", float(conv["fpl_usd"].iloc[0]))
    put("pdl.tcpl_usd_first", float(conv["tcpl_usd"].iloc[0]))
    put("pdl.fpl_usd", float(conv["fpl_usd"].iloc[-1]))
    put("pdl.tcpl_usd", float(conv["tcpl_usd"].iloc[-1]))
    put("pdl.fpl_usd_growth_pct", pct(conv["fpl_usd"].iloc[0], conv["fpl_usd"].iloc[-1]))
    put("pdl.tcpl_usd_growth_pct", pct(conv["tcpl_usd"].iloc[0], conv["tcpl_usd"].iloc[-1]))
    put("pdl.fpl_usd_min", float(conv["fpl_usd"].min()))
    put("pdl.fpl_usd_min_month", conv.loc[conv["fpl_usd"].idxmin(), "month"])
    put("pdl.official_rate_month_avg", float(conv["official_rate"].iloc[-1]))
    put("pdl.usd_month", conv["month"].iloc[-1])
    put("pdl.usd_first_month", conv["month"].iloc[0])

    # Provincial rates (one month only).
    pr = stats[(stats["geographyId"].notna()) & (stats["geographyId"] != "zw") & (stats["measure"] == "yoy_pct")]
    for ser, g in pr.groupby("series"):
        put(f"prov.{ser}.period", g["period"].max())
        put(f"prov.{ser}.n", int(g["geographyId"].nunique()))
        put(f"prov.{ser}.min", float(g["value"].min()))
        put(f"prov.{ser}.max", float(g["value"].max()))
        put(f"prov.{ser}.min_geo", g.loc[g["value"].idxmin(), "geographyId"])
        put(f"prov.{ser}.max_geo", g.loc[g["value"].idxmax(), "geographyId"])

    # Figure 1: the two CPIs and the ZWG CPI in US dollars, May 2024 = 100.
    fig, ax = plt.subplots(figsize=(6.4, 3.5))
    for col_, c_, lab in (("zwg_cpi_rebased", C["orange"], "ZWG CPI (prices in ZiG)"),
                          ("usd_cpi_rebased", C["blue"], "USD CPI (prices in US$)"),
                          ("zwg_cpi_in_usd_rebased", C["aqua"], "ZWG CPI converted to US$ at the official rate")):
        y = frame[col_].dropna()
        x = pd.to_datetime(y.index + "-15")
        ax.plot(x, y, color=c_, label=lab)
        ax.annotate(f"{y.iloc[-1]:.0f}", (x[-1], y.iloc[-1]), xytext=(4, 0), textcoords="offset points", va="center", fontsize=8, color=INK)
    ax.axvline(pd.Timestamp("2024-09-27"), color=INK2, linewidth=0.8, linestyle=":")
    ax.text(pd.Timestamp("2024-10-05"), 190, "ZiG devalued\n27 Sep 2024", fontsize=7, color=INK2, va="top")
    ax.set_ylabel(f"Index, {pd.Timestamp(b0 + '-01'):%B %Y} = 100")
    ax.set_title(f"Figure 1. Official consumer prices in ZiG and in US dollars, {pd.Timestamp(b0 + '-01'):%b %Y} - {pd.Timestamp(b1 + '-01'):%b %Y}")
    date_axis(ax, 4)
    ax.legend(loc="center right", fontsize=7.5)
    ax.set_xlim(pd.Timestamp(b0 + "-01"), pd.Timestamp("2026-11-15"))
    save_fig(fig, "fig1_cpi_in_one_currency",
             "Source: ZIMSTAT monthly ZWG and USD CPI releases, rebased by the author; official rate: World Bank Global Economic Monitor "
             "(monthly average, rescaled to ZWG) to December 2025 and RBZ daily rates from January 2026. July and August 2026 index "
             "levels are derived from published annual rates. Devaluation date from press reports.")

    # Figure 3: poverty lines in US dollars at the official rate.
    fig, ax = plt.subplots(figsize=(6.4, 3.3))
    full = conv.set_index("month").reindex(_months(m0, m1))  # missing months stay blank, so the line breaks
    xf = pd.to_datetime(full.index + "-15")
    x = pd.to_datetime(conv["month"] + "-15")
    ax.plot(xf, full["tcpl_usd"], color=C["orange"], marker="o", markersize=3, label="Total Consumption Poverty Line (TCPL)")
    ax.plot(xf, full["fpl_usd"], color=C["blue"], marker="o", markersize=3, label="Food Poverty Line (FPL)")
    for yv, c_ in ((conv["tcpl_usd"].iloc[-1], C["orange"]), (conv["fpl_usd"].iloc[-1], C["blue"])):
        ax.annotate(f"US${yv:.2f}", (x.iloc[-1], yv), xytext=(4, 0), textcoords="offset points", va="center", fontsize=8, color=INK)
    ax.axvline(pd.Timestamp("2024-09-27"), color=INK2, linewidth=0.8, linestyle=":")
    ax.set_ylim(0, conv["tcpl_usd"].max() * 1.15)
    ax.set_ylabel("US$ per person per month")
    ax.set_title(f"Figure 3. The official poverty lines in US dollars, {pd.Timestamp(m0 + '-01'):%b %Y} - {pd.Timestamp(m1 + '-01'):%b %Y}")
    date_axis(ax, 4)
    ax.set_xlim(pd.Timestamp(m0 + "-01"), pd.Timestamp("2026-11-15"))
    ax.legend(loc="lower right")
    save_fig(fig, "fig3_poverty_lines_usd",
             "Source: ZIMSTAT monthly poverty lines (ZWG per person per month), converted by the author at the official monthly average rate "
             "(World Bank GEM rescaled to December 2025; RBZ daily rates from January 2026). June and July 2026 lines are missing from "
             "ZIMSTAT's archive. Dotted line: devaluation of 27 September 2024.")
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


def market_rates_history(fx: pd.DataFrame, rate: pd.DataFrame, stats: pd.DataFrame) -> pd.DataFrame:
    """
    The rates people pay, May 2024 - September 2026.

    The price-monitoring website's rates page shows only the current day.
    The Internet Archive holds copies of it; the platform's fx-archive
    collector reads each copy and files its rates under the date the page
    itself prints. Those rows live in the platform database; this sandboxed
    export could not reach the archive, so they are kept as a source file
    (sources/zimpricecheck_archived_rates.csv) and joined here to the live
    reading of the collection date.

    Premiums are measured from the official rate of the same day: before
    2026 the page's own official figure (the only daily official rate held
    for those dates), in 2026 the RBZ mid rate.
    """
    a = pd.read_csv(SOURCES / "zimpricecheck_archived_rates.csv", dtype={"date": str})
    f = fx[fx["quote"] == "ZWG"].copy()
    f["date"] = f["observedAt"].str[:10]
    rbz = f[(f["basis"] == "official") & (f["sourceId"] == OFFICIAL_SOURCE)].groupby("date")["rate"].mean()
    a["official"] = [rbz.get(d, np.nan) if d >= "2026" else o for d, o in zip(a["date"], a["official_on_page"])]
    a["official_source"] = np.where(a["date"] >= "2026", "RBZ mid (mirror)", "monitoring page")
    live = f[(f["sourceId"] == "zimpricecheck") & f["retailerId"].isna()]
    d0 = live["date"].max()
    lv = live[live["date"] == d0].groupby("basis")["rate"].mean()
    a = pd.concat([a, pd.DataFrame([{
        "date": d0, "official_on_page": lv.get("official", np.nan), "official": rbz.get(d0, np.nan),
        "official_source": "RBZ mid (mirror)", "interbank_max": lv.get("interbank_max", np.nan),
        "informal_low": lv.get("informal_low", np.nan), "informal_high": lv.get("informal_high", np.nan), "cash": lv.get("cash", np.nan),
    }])], ignore_index=True).sort_values("date").reset_index(drop=True)
    # The informal pair is sometimes published upside down; use its lower and upper end.
    a["informal_lower"] = a[["informal_low", "informal_high"]].min(axis=1)
    a["informal_upper"] = a[["informal_low", "informal_high"]].max(axis=1)
    a["informal_mid"] = (a["informal_lower"] + a["informal_upper"]) / 2
    for c in ("interbank_max", "informal_lower", "informal_upper", "informal_mid", "cash"):
        a[c + "_prem_pct"] = (a[c] / a["official"] - 1) * 100
    # Check: the page's official figure against the monthly series used for H1.
    a["monthly_official"] = a["date"].str[:7].map(rate["rate"])
    a["page_vs_monthly_pct"] = (a["official_on_page"] / a["monthly_official"] - 1) * 100
    # The FPL of the same month, in US dollars at the official and the informal mid rate.
    fpl = stats[(stats["series"] == "poverty_fpl") & (stats["measure"] == "level")].groupby("period")["value"].mean()
    a["fpl_zwg"] = a["date"].str[:7].map(fpl)
    a["fpl_usd_official"] = a["fpl_zwg"] / a["official"]
    a["fpl_usd_informal_mid"] = a["fpl_zwg"] / a["informal_mid"]
    a["fpl_usd_cash"] = a["fpl_zwg"] / a["cash"]
    save_table(a, "table_market_rates_history")

    put("mkt.n_dates", int(len(a)))
    put("mkt.n_archived", int(len(a) - 1))
    put("mkt.first", a["date"].iloc[0])
    put("mkt.last", a["date"].iloc[-1])
    inf = a.dropna(subset=["informal_mid"])
    put("mkt.informal_n", int(len(inf)))
    put("mkt.informal_first", inf["date"].iloc[0])
    put("mkt.informal_lower_above_official_n", int((inf["informal_lower_prem_pct"] > 0).sum()))
    put("mkt.interbank_prem_min", float(a["interbank_max_prem_pct"].min()))
    put("mkt.interbank_prem_max", float(a["interbank_max_prem_pct"].max()))
    put("mkt.interbank_prem_to_sep25_n", int((a.loc[a["date"] < "2026", "interbank_max_prem_pct"].round(1) == 2.5).sum()))
    put("mkt.interbank_prem_pre26_min", float(a.loc[a["date"] < "2026", "interbank_max_prem_pct"].min()))
    put("mkt.interbank_prem_pre26_max", float(a.loc[a["date"] < "2026", "interbank_max_prem_pct"].max()))
    put("mkt.interbank_prem_2026_min", float(a.loc[a["date"] >= "2026", "interbank_max_prem_pct"].min()))
    put("mkt.interbank_prem_2026_max", float(a.loc[a["date"] >= "2026", "interbank_max_prem_pct"].max()))
    gaps = pd.to_datetime(a["date"]).diff().dt.days
    i = int(gaps.idxmax())
    put("mkt.max_gap_days", int(gaps.max()))
    put("mkt.max_gap_from", a["date"].iloc[i - 1])
    put("mkt.max_gap_to", a["date"].iloc[i])

    def span(frame: pd.DataFrame, col: str, key: str):
        put(f"mkt.{key}.min", float(frame[col].min()))
        put(f"mkt.{key}.max", float(frame[col].max()))
        put(f"mkt.{key}.median", float(frame[col].median()))
        put(f"mkt.{key}.n", int(frame[col].notna().sum()))

    pre = a[a["date"] < "2024-09-27"]
    mid = a[(a["date"] >= "2024-09-27") & (a["date"] < "2026")]
    y26 = a[a["date"] >= "2026"]
    span(pre.dropna(subset=["informal_mid"]), "informal_mid_prem_pct", "pre_deval.informal_mid")
    span(mid, "informal_mid_prem_pct", "oct24_sep25.informal_mid")
    span(mid[mid["date"] >= "2025"], "informal_mid_prem_pct", "y2025.informal_mid")
    span(mid[mid["date"] >= "2025"], "informal_lower_prem_pct", "y2025.informal_lower")
    span(mid[mid["date"] >= "2025"], "informal_upper_prem_pct", "y2025.informal_upper")
    span(y26, "informal_mid_prem_pct", "y2026.informal_mid")
    put("mkt.last_archived_2025", mid["date"].iloc[-1])
    put("mkt.feb26.date", y26["date"].iloc[0])
    put("mkt.feb26.informal_mid_prem", float(y26["informal_mid_prem_pct"].iloc[0]))
    put("mkt.sep26.informal_mid_prem", float(y26["informal_mid_prem_pct"].iloc[-1]))
    cash_hi = a[a["date"] >= "2024-11"]
    span(cash_hi, "cash_prem_pct", "cash_since_nov24")
    put("mkt.cash_since_nov24.rate_min", float(cash_hi["cash"].min()))
    put("mkt.cash_since_nov24.rate_max", float(cash_hi["cash"].max()))
    span(a[a["date"] < "2024-06"], "cash_prem_pct", "cash_may24")
    low_cash = a[a["cash_prem_pct"] < 5]
    put("mkt.cash_near_official_n", int(len(low_cash)))
    put("mkt.cash_near_official_first", low_cash["date"].min())
    put("mkt.cash_near_official_last", low_cash["date"].max())
    put("mkt.cash_near_official_max_prem", float(low_cash["cash_prem_pct"].max()))
    oct7 = a[a["date"].str.startswith("2024-10")].iloc[0]
    put("mkt.oct24.date", oct7["date"])
    put("mkt.oct24.cash_prem", float(oct7["cash_prem_pct"]))
    # Page official vs monthly series: close except around the devaluation.
    chk = a.dropna(subset=["page_vs_monthly_pct"])
    chk = chk[chk["date"] < "2026"]
    close = chk["page_vs_monthly_pct"].abs() <= 1
    put("mkt.check.n", int(len(chk)))
    put("mkt.check.close_n", int(close.sum()))
    put("mkt.check.close_max_abs", float(chk.loc[close, "page_vs_monthly_pct"].abs().max()))
    put("mkt.check.far_first", chk.loc[~close, "date"].min())
    put("mkt.check.far_last", chk.loc[~close, "date"].max())
    put("mkt.check.far_max_abs", float(chk.loc[~close, "page_vs_monthly_pct"].abs().max()))
    # The FPL in dollars at the informal rate, 2025 dates.
    fp = a[(a["date"] >= "2025") & (a["date"] < "2026")].dropna(subset=["fpl_usd_informal_mid"])
    if len(fp):
        put("mkt.fpl.y2025.official_min", float(fp["fpl_usd_official"].min()))
        put("mkt.fpl.y2025.official_max", float(fp["fpl_usd_official"].max()))
        put("mkt.fpl.y2025.informal_min", float(fp["fpl_usd_informal_mid"].min()))
        put("mkt.fpl.y2025.informal_max", float(fp["fpl_usd_informal_mid"].max()))
    return a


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
    ax.set_title("Figure 5. Small-pack premium within products, September 2026")
    save_fig(fig, "fig5_small_pack_premium",
             f"Source: author's calculations from the online catalogues of three supermarket chains ({len(prods):,} products sold in "
             "two or more pack sizes, measured per kg or litre, at each chain's latest collection date). Values beyond -60% and +150% "
             "are shown in the end bins. Products whose unit prices differ more than fivefold across packs are excluded as probable parsing errors.")
    return multi, pair, by_cat, kt


def fig2_exchange_rates(fx: pd.DataFrame, rate: pd.DataFrame, mkt: pd.DataFrame):
    """Figure 2: (a) the official ZiG rate, monthly, and the rates people pay on each archived date; (b) every rate on one day."""
    fig, (a, b) = plt.subplots(1, 2, figsize=(7.2, 3.9), gridspec_kw={"width_ratios": [1.45, 1]})
    r = rate.reset_index()
    r["x"] = pd.to_datetime(r["month"] + "-15")
    gm = r[r["source"].str.startswith("World Bank")]
    rb = r[~r["source"].str.startswith("World Bank")]
    a.plot(r["x"], r["rate"], color=C["blue"], linewidth=1.5, zorder=2)
    a.scatter(gm["x"], gm["rate"], color=C["blue"], s=14, zorder=3, label="Monthly average: World Bank GEM, rescaled")
    a.scatter(rb["x"], rb["rate"], facecolors="white", edgecolors=C["blue"], s=18, linewidths=1.2, zorder=3, label="Monthly average: RBZ daily rates")
    sh = pd.read_csv(SOURCES / "rbz_official_zwg_rates.csv")
    a.scatter(pd.to_datetime(sh["date"]), sh["zwg_per_usd_mid"], color=INK, marker="D", s=14, zorder=5, label="RBZ rate sheet, read directly")
    # The rates people pay, on each date the monitoring page was archived (and the collection date).
    x = pd.to_datetime(mkt["date"])
    inf = mkt.dropna(subset=["informal_lower"])
    a.vlines(pd.to_datetime(inf["date"]), inf["informal_lower"], inf["informal_upper"], color=C["orange"], linewidth=2.4, zorder=3,
             label="Informal market range")
    a.scatter(x, mkt["cash"], color=C["red"], marker="s", s=14, zorder=4, label="Cash (US$ notes)")
    a.scatter(x, mkt["interbank_max"], color=C["aqua"], marker="^", s=12, zorder=4, label="Maximum business rate")
    a.axvline(pd.Timestamp("2024-09-27"), color=INK2, linewidth=0.8, linestyle=":")
    a.set_ylim(0, max(r["rate"].max(), mkt[["informal_upper", "cash"]].max().max()) * 1.12)
    a.set_ylabel("ZWG per US$")
    a.set_title(f"(a) Official rate and the rates people pay, {pd.Timestamp(r['month'].iloc[0] + '-01'):%b %Y} - {pd.Timestamp(r['month'].iloc[-1] + '-01'):%b %Y}", fontsize=8.5)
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
    h, l = a.get_legend_handles_labels()
    fig.suptitle("Figure 2. The official ZiG rate and the rates people pay", fontsize=10, fontweight="bold", y=1.0)
    fig.tight_layout(rect=(0, 0.11, 1, 1))
    fig.legend(h, l, loc="lower center", ncol=3, fontsize=6.6, bbox_to_anchor=(0.5, 0.0))
    save_fig(fig, "fig2_exchange_rates",
             "Sources: (a) World Bank Global Economic Monitor, official rate (monthly average), rescaled from pre-ZiG units to ZWG; RBZ daily "
             "rates via an exchange-rate aggregator (2026); RBZ rate sheets read from the Bank's website. Informal, cash and maximum business "
             f"rates: a price-monitoring website's rates page on the {len(mkt)} dates it was archived by the Internet Archive or read live "
             "(Appendix Table C4). Dotted line: devaluation of 27 September 2024. (b) RBZ daily rates (republished by an exchange-rate "
             "aggregator); the monitoring website's rates page, including three supermarkets' till rates, which are held for this day only.")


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
    ax.set_title(f"Figure 4. Cost of 2,100 kcal a day at each basket's food mix vs the FPL, {pd.Timestamp(lastp + '-01'):%B %Y}")
    ax.set_xlim(left=0)
    fig.subplots_adjust(bottom=0.3)
    h, l = ax.get_legend_handles_labels()
    fig.legend(h, l, loc="lower center", ncol=2, fontsize=6.8, bbox_to_anchor=(0.5, 0.0))
    save_fig(fig, "fig4_baskets_vs_fpl",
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
    f = o[(o["categoryId"] == "fuel") & (o["currency"] == "USD") & o["name"].isin(["Petrol", "Diesel"]) & (o["date"] >= START)]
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
    m0 = START[:7]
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
    ax.set_title(f"Figure 6. Regulated fuel prices and the USD CPI, {pd.Timestamp(m0 + '-01'):%b %Y} - {pd.Timestamp(AS_OF):%b %Y}")
    date_axis(ax, 4)
    ax.legend(loc="upper left")
    for g0, g1 in gaps[:1]:
        ax.axvspan(g0, g1, color=GRID, alpha=0.6, linewidth=0)
        ax.text(g0 + (g1 - g0) / 2, ax.get_ylim()[0] + 1, "no fuel\nprice data", ha="center", va="bottom", fontsize=7, color=INK2)
    save_fig(fig, "fig6_fuel_vs_cpi",
             "Source: ZERA maximum pump prices in US$ per litre, as republished monthly by a technology news site (to March 2026) and by a "
             "price-monitoring website (from July 2026); ZIMSTAT USD CPI. Prices are held constant between announcements; the line breaks "
             "where no price was observed.")
    return f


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
def s11_robustness(rate: pd.DataFrame, stats: pd.DataFrame):
    R = RESULTS
    # The rescaling constant: recompute the ZWG CPI in US dollars with the lowest and highest monthly ratio.
    p = official_monthly(stats)
    b0, b1 = R["cpi.base"], R["cpi.end"]
    zw0, zw1 = p.at[b0, "cpi_zwg.index"], p.at[b1, "cpi_zwg.index"]
    r1 = rate.at[b1, "rate"]  # 2026: RBZ data, not rescaled
    alt = [pct(zw0 / (rate.at[b0, "rate"] * R["fxm.k"] / kk), zw1 / r1) for kk in (R["fxm.k_min"], R["fxm.k_max"])]
    put("rob.zwg_in_usd_k_range", [min(alt), max(alt)])
    rows = [
        ("ZWG CPI in US$, May 2024 to Aug 2026", "Median rescaling constant", R["cpi.zwg_in_usd.window_pct"], "Lowest / highest monthly constant", None, "% change"),
        ("Matched items, Jan 2025 to Sep 2026", "All matched items", R["usd.jevons_pct"], "Items with 3+ current products", R["usd.jevons_pct_min3"], "% change"),
        ("USD CPI over the same window", "Jan 2025 base", R["cpi.usd.jan25_to_aug26_pct"], "Dec 2024 base", R["cpi.usd.dec24_to_aug26_pct"], "% change"),
        ("Pack-size elasticity", "All chains, 5x guard", R["pack.beta"], "Chain A only", R["pack.rob.1"]["beta"], "beta"),
        ("Pack-size elasticity", "Products with two packs", R["pack.rob.4"]["beta"], "Three or more packs", R["pack.rob.5"]["beta"], "beta"),
        ("Medium basket / FPL", "Official rate, middle product", R["basket.medium-family.ratio_to_fpl_official"], "Range over prices x conversions", None, "ratio"),
        ("FPL in US$", "August 2026 line", R["basket.fpl_usd_official"], "September 2026 line (press)", R["basket.sens.sep2026.fpl_usd"], "US$"),
    ]
    T = pd.DataFrame(rows, columns=["estimate", "base_specification", "base_value", "alternative", "alternative_value", "unit"])
    save_table(T, "table16_robustness_summary")
    return T


# =====================================================================
def main():
    obs_all, shelf, lines, fx, stats, tariffs, bands = load()
    o_all, counts = clean_observations(obs_all)
    # The study window: May 2024 to the collection date.
    obs_raw = obs_all[obs_all["date"] >= START]
    o = o_all[o_all["date"] >= START].copy()
    put("as_of", AS_OF)
    put("window.start", START)
    s1_audit(obs_raw, o, counts, fx, stats, tariffs, bands)
    rate = official_rate_monthly(fx)
    s4_official(stats, fx, rate)
    s3_usd_comparison(o, shelf, stats)
    s5_fx(fx)
    mkt = market_rates_history(fx, rate, stats)
    fig2_exchange_rates(fx, rate, mkt)
    multi, pair, by_cat, kt = s6_pack_size(o, shelf)
    s6b_pack_robustness(multi)
    s7_baskets(lines, shelf, stats, fx)
    s8_electricity(tariffs, bands)
    s9_fuel(o, stats)
    s11_robustness(rate, stats)
    save_results()
    print(f"results.json: {len(RESULTS)} values")


if __name__ == "__main__":
    main()

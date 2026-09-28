"""
Build the manuscript from its template and the analysis outputs.

    python3 research/beyond-inflation/scripts/build_manuscript.py [--blind]

Every number in the text is written into the template as an expression
over results.json (R) or a table under tables/, and is filled in here, so
the text cannot drift from the analysis. An expression that fails stops
the build. Output: manuscript/build/*.md, *.docx and *.pdf (the PDF is
printed by headless Chromium, scripts/pdf.mjs). The author's contact
details live in manuscript/title_page.md, which, like the build folder,
is kept out of version control.
"""
from __future__ import annotations

import json
import re
import shutil
import subprocess
import sys
from pathlib import Path

import pandas as pd

ROOT = Path(__file__).resolve().parents[1]
MS = ROOT / "manuscript"
BUILD = MS / "build"
TABLES = ROOT / "tables"
R = json.loads((ROOT / "results.json").read_text())
BLIND = "--blind" in sys.argv


# ---------------------------------------------------------------- number formats
def num(x, d=1):
    return f"{x:,.{d}f}"


def sg(x, d=1):
    """Signed percentage change: +12.3 or −4.5 (true minus sign)."""
    s = f"{x:+,.{d}f}"
    return s.replace("-", "−")


def pc(x, d=1):
    return sg(x, d) + "%"


def pp(x, d=1):
    return f"{x:,.{d}f}%".replace("-", "−")


def usd(x, d=2):
    return f"US${x:,.{d}f}"


def zwg(x, d=2):
    return f"ZWG {x:,.{d}f}"


def n0(x):
    return f"{int(round(x)):,}"


def share(x, d=1):
    return f"{100 * x:.{d}f}%"


def ci(v, d=1, signed=True):
    a, b = v
    f = sg if signed else (lambda y, dd: f"{y:,.{dd}f}")
    return f"{f(a, d)} to {f(b, d)}".replace("-", "−")


def month(m):
    return pd.Timestamp(m + "-01").strftime("%B %Y")


def day(d):
    t = pd.Timestamp(d)
    return f"{t.day} {t:%B %Y}"


def neg(x, d=1):
    return f"{x:,.{d}f}".replace("-", "−")


# ---------------------------------------------------------------- tables
def md_table(df: pd.DataFrame, align: str | None = None) -> str:
    cols = list(df.columns)
    al = align or ("l" + "r" * (len(cols) - 1))
    sep = ["---" if a == "l" else "---:" for a in al]
    out = ["| " + " | ".join(cols) + " |", "|" + "|".join(sep) + "|"]
    for _, r in df.iterrows():
        out.append("| " + " | ".join("" if pd.isna(v) else str(v).replace("|", "\\|") for v in r.values) + " |")
    return "\n".join(out)


def T(name):
    return pd.read_csv(TABLES / f"{name}.csv")


def rbz(d, d_=4):
    r = pd.read_csv(ROOT / "sources" / "rbz_official_zwl_rates.csv").set_index("date")
    return num(float(r.at[d, "zwl_per_usd_mid"]), d_)


def n_rbz_sheets():
    return len(pd.read_csv(ROOT / "sources" / "rbz_official_zwl_rates.csv"))


def inv(source, col, currency="USD"):
    t = T("table1_price_data_inventory")
    return n0(t[(t["source_id"] == source) & (t["currency"] == currency)][col].iloc[0])


def inv_first(source, currency="USD"):
    t = T("table1_price_data_inventory")
    return day(t[(t["source_id"] == source) & (t["currency"] == currency)]["first"].iloc[0])


def staple(name, pack):
    t = T("table9_staples_unit_price_by_pack")
    return pp(float(t[(t["staple"] == name) & (t["pack"] == pack)]["unit_price_vs_largest_pct"].iloc[0]))


def log1p(x):
    import math
    return math.log1p(x)


def item_chg(label):
    t = T("table5_usd_items_jan2025_sep2026")
    return pc(float(t[t["item"] == label]["pct_change"].iloc[0]))


def fpl_loss(key):
    return share(1 - R[key]["fpl_usd"] / R["basket.fpl_usd_official"], 0)


SRC_LABEL = {
    "tm-picknpay": "Supermarket chain A, online catalogue",
    "greens": "Supermarket chain B, online catalogue",
    "spar": "Supermarket chain C, online catalogue",
    "zimpricecheck": "Price-monitoring website (secondary)",
    "techzim": "Fuel-price series, news website (secondary)",
    "zinara": "ZINARA toll schedule (official)",
}


def tab_sources():
    t = T("table1_price_data_inventory")
    t = t.sort_values(["source_id", "currency"])
    rows = []
    for _, r in t.iterrows():
        rows.append({
            "Source": SRC_LABEL.get(r["source_id"], r["source_id"]),
            "Currency": r["currency"],
            "Observations": n0(r["observations"]),
            "Items": n0(r["items"]),
            "Collection dates": n0(r["distinct_dates"]),
            "First": r["first"],
            "Last": r["last"],
        })
    return md_table(pd.DataFrame(rows), "llrrrll")


def tab_audit():
    rows = [
        ("Aggregator rows from US-dollar columns stored as ZWL", n0(R["audit.clean.reclassified_zwl_to_usd"]), "Reclassified as USD (column header rule)"),
        ("Bank exchange-rate table stored as prices", n0(R["audit.clean.dropped_rate_columns"]), "Dropped"),
        ("Non-positive prices", n0(R["audit.clean.dropped_nonpositive"]), "None found"),
        ("Egg trays parsed as single eggs", n0(R["audit.egg_crate_as_single"]), "Excluded by pack matching"),
        ("Same item, retailer and day quoted more than once", n0(R["audit.multi_price_same_item_retailer_day"]), "Median used"),
        ("Rows flagged by the platform as outside its price envelope", n0(R["audit.rows_with_flags"]), "Kept; screened by method"),
        ("Rows with a location", share(R["audit.share_with_location"]), "No spatial analysis"),
        ("Rows with a named retailer", share(R["audit.share_with_retailer"]), "Tuckshop and market columns have none"),
        ("Days with the informal range published upside down", n0(R["fx.informal_inverted_days"]), "Recoded as lower and upper end"),
    ]
    return md_table(pd.DataFrame(rows, columns=["Issue", "Rows / share", "Treatment"]), "lrl")


def tab_zwl_index():
    t = T("table4_zwl_chained_index")
    rows = []
    for _, r in t.iterrows():
        rows.append({"Month": month(r["month"]), "Matched pairs": "" if r["pairs"] == 0 else n0(r["pairs"]),
                     "Chains": n0(r["retailers"]), "Index": num(r["index"], 1),
                     "95% CI": "" if r["pairs"] == 0 else f"{num(r['ci_low'], 1)}–{num(r['ci_high'], 1)}",
                     "Median variant": num(r["index_median_based"], 1),
                     "Months bridged": n0(r["months_bridged"]) if r["months_bridged"] else ""})
    return md_table(pd.DataFrame(rows), "lrrrrrr")


def tab_implied():
    t = T("table7b_zwl_implied_conversion_rates")
    rows = []
    for _, r in t.iterrows():
        rows.append({"List date": day(r["date"]), "List": r["list_type"], "Items": n0(r["pairs"]),
                     "Implied rate, median (IQR)": f"{num(r['median'], 2)} ({num(r['p25'], 2)}–{num(r['p75'], 2)})",
                     "RBZ mid (sheet date)": f"{num(r['rbz_mid'], 4)} ({day(r['rbz_date'])})",
                     "Difference": pc(r["premium_vs_official_pct"])})
    return md_table(pd.DataFrame(rows), "llrrrr")


def tab_official():
    rows = [
        ("ZWG CPI", f"{month('2024-04')} – {month('2026-08')}", pc(R["cpi.zwg.apr24_to_aug26_pct"])),
        ("ZWG CPI", f"{month('2024-07')} – {month('2026-08')}", pc(R["cpi.zwg.jul24_to_aug26_pct"])),
        ("ZWG CPI, month on month", "September / October / November 2024", f"{pc(R['cpi.zwg.sep24_mom'])} / {pc(R['cpi.zwg.oct24_mom'])} / {pc(R['cpi.zwg.nov24_mom'])}"),
        ("USD CPI", f"{month('2024-04')} – {month('2026-08')}", pc(R["cpi.usd.apr24_to_aug26_pct"])),
        ("USD CPI, month on month", "January 2025 (all items / food)", f"{pc(R['cpi.usd.jan25_mom'])} / {pc(R['cpi.usd.jan25_food_mom'])}"),
        ("USD CPI", f"{month('2025-01')} – {month('2026-08')}", pc(R["cpi.usd.jan25_to_aug26_pct"])),
        ("USD CPI", f"{month('2024-12')} – {month('2026-08')}", pc(R["cpi.usd.dec24_to_aug26_pct"])),
        ("USD CPI, food (chained monthly rates)", f"{month('2025-01')} – {month('2026-05')}", pc(R["cpi.usd_food.jan25_to_may26_pct"])),
        ("Food Poverty Line (ZWG)", f"{month(R['pdl.first'])} – {month(R['pdl.last'])}", pc(R["pdl.fpl_growth_pct"])),
        ("Total Consumption Poverty Line (ZWG)", f"{month(R['pdl.first'])} – {month(R['pdl.last'])}", pc(R["pdl.tcpl_growth_pct"])),
        ("Year on year, August 2026: ZWG / USD / weighted CPI", "", f"{pp(R['cpi.cpi_zwg.yoy_last'])} / {pp(R['cpi.cpi_usd.yoy_last'])} / {pp(R['cpi.cpi_weighted.yoy_last'])}"),
    ]
    return md_table(pd.DataFrame(rows, columns=["Measure", "Window", "Change"]), "llr")


def tab_usd_items(full=True):
    t = T("table5_usd_items_jan2025_sep2026")
    rows = []
    for _, r in t.iterrows():
        rows.append({"Item": r["item"], "Jan 2025, supermarkets (outlets)": f"{usd(r['jan2025_usd'])} ({n0(r['jan2025_outlets'])})",
                     "Jan 2025, tuckshops": "" if pd.isna(r["tuck_jan2025_usd"]) else usd(r["tuck_jan2025_usd"]),
                     "Sep 2026 (products)": "not matched" if pd.isna(r["sep2026_usd"]) else f"{usd(r['sep2026_usd'])} ({n0(r['sep2026_products'])})",
                     "Change": "" if pd.isna(r["pct_change"]) else pc(r["pct_change"])})
    return md_table(pd.DataFrame(rows), "lrrrr")


BASIS_NAME = {"official": "Official (RBZ mid)", "interbank_max": "Maximum rate for business transactions",
              "informal_lower": "Informal market, lower end", "informal_upper": "Informal market, upper end",
              "cash": "Cash (US$ notes)", "retailer": "Supermarket till rate"}


def tab_fx():
    t = T("table7_fx_premia")
    till = {"ok": "retailer 1", "picknpay": "retailer 2", "saimart": "retailer 3"}
    rows = [{"Rate": "Official (RBZ mid)", "ZWG per US$": num(R["fx.official.last"], 4), "Difference from official": "—"}]
    for _, r in t.sort_values("rate_median").iterrows():
        name = BASIS_NAME.get(r["basis_id"], r["basis_id"])
        if isinstance(r["retailer_id"], str) and r["retailer_id"]:
            name += f", {till.get(r['retailer_id'], r['retailer_id'])}"
        rows.append({"Rate": name, "ZWG per US$": num(r["rate_median"], 2), "Difference from official": pc(r["premium_median_pct"])})
    return md_table(pd.DataFrame(rows), "lrr")


def tab_pdl_conv():
    t = T("table10_poverty_lines_by_conversion")
    rows = []
    for _, r in t.iterrows():
        c = r["conversion"].replace(", 2026-09-28", " (28 Sep 2026)").replace("Official, monthly average", "Official, August 2026 average")
        rows.append({"Conversion": c, "ZWG per US$": num(r["zwg_per_usd"], 2), "FPL, US$": num(r["fpl_usd"], 2), "TCPL, US$": num(r["tcpl_usd"], 2)})
    return md_table(pd.DataFrame(rows), "lrrr")


def tab_baskets():
    t = T("table11_baskets_vs_poverty_lines")
    rows = []
    for _, r in t.iterrows():
        rows.append({
            "Basket (household size)": f"{r['basket']} ({int(r['people_min'])}–{int(r['people_max'])})",
            "Lines": n0(r["lines"]),
            "Cost, US$ (food + non-food)": f"{num(r['total_usd'], 2)} ({num(r['food_usd'], 2)} + {num(r['nonfood_usd'], 2)})",
            "kcal per person-day": f"{n0(r['kcal_per_person_day_at_max'])}–{n0(r['kcal_per_person_day_at_min'])}",
            "Persons fed at 2,100 kcal": num(r["persons_fed_at_2100"], 2),
            "US$ per 1,000 kcal": num(r["food_usd_per_1000kcal"], 3),
            "Energy-adjusted US$ per person-month (IQR prices)": f"{num(r['energy_adjusted_food_usd_pp_month'], 2)} ({num(r['energy_adjusted_p25'], 2)}–{num(r['energy_adjusted_p75'], 2)})",
            "Ratio to FPL (official)": num(r["ratio_to_fpl_official"], 2),
        })
    return md_table(pd.DataFrame(rows), "lrrrrrrr")


def tab_sens():
    g = T("table12_basket_sensitivity")
    g["conversion"] = g["conversion"].str.replace(", 2026-09-28", "", regex=False).str.replace("Official, monthly average", "Official, Aug. average", regex=False)
    p = g.pivot_table(index="conversion", columns="prices", values="ratio", aggfunc="first")
    p = p[["Lower quartile prices", "Middle product (base case)", "Upper quartile prices"]]
    p = p.loc[g.drop_duplicates("conversion")["conversion"]]
    out = p.reset_index()
    out.columns = ["FPL converted at", "Lower-quartile prices", "Middle product", "Upper-quartile prices"]
    for c in out.columns[1:]:
        out[c] = out[c].map(lambda v: num(v, 2))
    return md_table(out, "lrrr")


def tab_pack():
    t = T("table8_pack_size_by_category")
    names = {"food-staples": "Food staples", "food-produce": "Fresh produce", "food-protein": "Meat, fish, eggs, pulses",
             "food-dairy": "Dairy", "personal-care": "Personal care", "household-goods": "Household goods"}
    rows = [{"Category": "All categories", "Products": n0(R["pack.products"]), "β (95% CI)": f"{neg(R['pack.beta'], 3)} ({neg(R['pack.beta_ci'][0], 3)} to {neg(R['pack.beta_ci'][1], 3)})",
             "Tenfold pack, unit price": pc(R["pack.tenfold_pct"]), "Smallest vs largest pack, median": pc(R["pack.pair_median_premium_pct"]),
             "Smallest pack dearer": share(R["pack.pair_share_small_dearer"])}]
    for _, r in t.sort_values("beta").iterrows():
        rows.append({"Category": names.get(r["category"], r["category"]), "Products": n0(r["products"]),
                     "β (95% CI)": f"{neg(r['beta'], 3)} ({neg(r['beta_ci_low'], 3)} to {neg(r['beta_ci_high'], 3)})",
                     "Tenfold pack, unit price": pc(r["tenfold_pct"]),
                     "Smallest vs largest pack, median": pc(r["median_small_vs_large_premium_pct"]),
                     "Smallest pack dearer": share(r["share_small_dearer"])})
    return md_table(pd.DataFrame(rows), "lrrrrr")


def tab_pack_rob():
    t = T("table8b_pack_size_robustness")
    t = t[~t["specification"].str.contains("looser guard")]
    rows = [{"Specification": r["specification"].replace("tm-picknpay", "chain A"), "Products": n0(r["products"]), "β": neg(r["beta"], 3),
             "Tenfold pack, unit price": pc(r["tenfold_pct"])} for _, r in t.iterrows()]
    return md_table(pd.DataFrame(rows), "lrrr")


def tab_staples():
    t = T("table9_staples_unit_price_by_pack")
    rows = [{"Staple": r["staple"], "Pack": f"{r['pack']:g} {'L' if r['unit'] == 'l' else 'kg'}", "Products": n0(r["products"]),
             "Median pack price": usd(r["median_pack_price"]), "Median unit price": usd(r["median_unit_price"], 3),
             "Unit price vs largest pack": pc(r["unit_price_vs_largest_pct"])} for _, r in t.iterrows()]
    return md_table(pd.DataFrame(rows), "llrrrr")


def tab_elec():
    t = T("table13_electricity_bills")
    rows = [{"kWh per month": n0(r["kwh_per_month"]), "Bill incl. 6% levy": usd(r["bill_usd"]), "Average US$/kWh": num(r["average_usd_per_kwh"], 3),
             "Marginal US$/kWh": num(r["marginal_usd_per_kwh"], 3)} for _, r in t.iterrows()]
    return md_table(pd.DataFrame(rows), "rrrr")


def tab_disp():
    t = T("table15_price_dispersion_by_era")
    rows = [{"Period": "ZWL (2019–2021)" if r["era"] == "ZWL" else "US-dollar list (January 2025)", "Item-days": n0(r["item_date_cells"]),
             "Items": n0(r["items"]), "Dates": n0(r["dates"]), "Median SD of log price (IQR)": f"{num(r['median_sd_log'], 3)} ({num(r['p25'], 3)}–{num(r['p75'], 3)})"}
            for _, r in t.iterrows()]
    return md_table(pd.DataFrame(rows), "lrrrr")


def tab_robust():
    t = T("table16_robustness_summary")
    fmt = {"% change": lambda v: pc(v), "beta": lambda v: neg(v, 3), "ratio": lambda v: num(v, 2), "US$": lambda v: usd(v), "p-value": lambda v: num(v, 3)}
    rows = []
    for _, r in t.iterrows():
        f = fmt[r["unit"]]
        alt = "" if pd.isna(r["alternative_value"]) else f(r["alternative_value"])
        if r["estimate"].startswith("ZWL index in US$"):
            alt = ci(R["zwl.usd_equivalent_change_ci"])
        if r["estimate"].startswith("Medium basket"):
            alt = f"{num(R['basket.sens.ratio_min'], 2)} to {num(R['basket.sens.ratio_max'], 2)}"
        rows.append({"Estimate": r["estimate"], "Base": f"{r['base_specification']}: {f(r['base_value'])}", "Alternative": f"{r['alternative']}: {alt}"})
    return md_table(pd.DataFrame(rows), "lll")


def tab_basket_lines(preset="medium-family"):
    t = T("tableA2_basket_lines")
    t = t[t["preset"] == preset]
    rows = [{"Group": r["group"], "Item": r["label"], "Wanted": r["wants"], "Product priced (pack)": f"{str(r['productName']).title()} ({r['pack'] if isinstance(r['pack'], str) else 'each'})",
             "Packs": n0(r["packs"]), "Pack price": usd(r["price"]), "Line cost": usd(r["cost"]), "kcal": "" if pd.isna(r["kcal"]) else n0(r["kcal"]),
             "Comparable products": n0(r["groupN"])} for _, r in t.iterrows()]
    return md_table(pd.DataFrame(rows), "lllrrrrrr")


def tab_basket_summary():
    t = T("tableA2_basket_lines")
    out = []
    for pid, g in t.groupby("preset", sort=False):
        items = ", ".join(f"{r['label'].lower()} {r['wants']}" for _, r in g.iterrows())
        out.append({"Basket": pid.replace("-", " ").capitalize(), "Contents (item and quantity)": items})
    return md_table(pd.DataFrame(out), "ll")


def tab_energy():
    e = pd.read_csv(ROOT / "data" / "energy_kcal.csv")
    rows = []
    for _, r in e.iterrows():
        conv = "per kg" if str(r["grams_per_kg"]) not in ("", "nan") else (f"{r['grams_per_l']:g} g per litre" if str(r["grams_per_l"]) not in ("", "nan") else (f"{r['grams_each']:g} g each" if str(r["grams_each"]) not in ("", "nan") else ""))
        rows.append({"Basket item": r["kind"], "SR Legacy food (FDC ID)": "—" if pd.isna(r["fdc_id"]) or r["fdc_id"] == "" else f"{r['description']} ({int(r['fdc_id'])}){' — proxy' if r['proxy'] else ''}",
                     "kcal per 100 g": num(r["kcal_per_100g"], 0), "Conversion": conv or r["note"]})
    return md_table(pd.DataFrame(rows), "llrl")


def tab_concordance():
    import importlib.util
    spec = importlib.util.spec_from_file_location("analysis_conc", ROOT / "scripts" / "analysis.py")
    src = (ROOT / "scripts" / "analysis.py").read_text()
    block = src[src.index("CONCORDANCE = ["):src.index("]\n\n\ndef _match_2026")] + "]"
    ns = {}
    exec(block, ns)
    alt = lambda x: x.replace("|", "¦")  # noqa: E731  (¦ separates alternatives; a pipe would end the table cell)
    rows = [{"Item": c[0], "January 2025 list name(s)": "; ".join(c[1]), "Pack": c[2], "September 2026 match (name pattern)": f"`{alt(c[3])}`",
             "Excluded": "" if not c[4] else f"`{alt(c[4])}`"} for c in ns["CONCORDANCE"]]
    return md_table(pd.DataFrame(rows), "lllll")


def tab_rbz():
    r = pd.read_csv(ROOT / "sources" / "rbz_official_zwl_rates.csv")
    rows = [{"Sheet date": day(x["date"]), "Bid": num(x["zwl_per_usd_bid"], 4), "Ask": num(x["zwl_per_usd_ask"], 4), "Mid": num(x["zwl_per_usd_mid"], 4),
             "File": x["source_url"].rsplit("/", 1)[-1]} for _, x in r.iterrows()]
    return md_table(pd.DataFrame(rows), "lrrrl")


def title_page():
    """The author block and declarations (manuscript/title_page.md, kept out of version control). Left out when --blind."""
    f = MS / "title_page.md"
    if BLIND or not f.exists():
        return ""
    return f.read_text()


FUNCS = {k: v for k, v in globals().items() if callable(v)}


def render(text: str) -> str:
    def sub(m):
        expr = m.group(1).strip()
        try:
            v = eval(expr, {"R": R, "pd": pd, **FUNCS})
        except Exception as e:  # stop: a number that cannot be computed must not be printed
            raise SystemExit(f"template expression failed: {{{{ {expr} }}}}: {e!r}")
        return str(v)
    return re.sub(r"\{\{(.+?)\}\}", sub, text, flags=re.S)


def reference_docx(path: Path):
    """Pandoc's default styles, set in a plain journal format."""
    import pypandoc
    from docx import Document
    from docx.enum.text import WD_LINE_SPACING
    from docx.shared import Pt, RGBColor
    raw = subprocess.run([pypandoc.get_pandoc_path(), "-o", str(path), "--print-default-data-file", "reference.docx"], capture_output=True)
    if raw.returncode:
        raise SystemExit(raw.stderr.decode())
    d = Document(str(path))
    for st in d.styles:
        try:
            f = st.font
        except Exception:
            continue
        if f is None:
            continue
        f.name = "Times New Roman"
        if st.name.startswith("Heading") or st.name == "Title":
            f.color.rgb = RGBColor(0, 0, 0)
    sizes = {"Normal": 11, "Body Text": 11, "First Paragraph": 11, "Compact": 9.5, "Title": 16, "Subtitle": 12,
             "Heading 1": 13, "Heading 2": 11.5, "Heading 3": 11, "Abstract": 10.5, "Block Text": 10.5}
    for name, size in sizes.items():
        if name in [s.name for s in d.styles]:
            d.styles[name].font.size = Pt(size)
    for name in ("Body Text", "First Paragraph"):
        if name in [s.name for s in d.styles]:
            pf = d.styles[name].paragraph_format
            pf.line_spacing_rule = WD_LINE_SPACING.ONE_POINT_FIVE
            pf.space_after = Pt(6)
    for name in ("Heading 1", "Heading 2", "Heading 3"):
        d.styles[name].font.bold = True
        d.styles[name].font.italic = name == "Heading 3"
    d.save(str(path))


def main():
    import pypandoc
    BUILD.mkdir(parents=True, exist_ok=True)
    tpl = (MS / "template.md").read_text()
    if BLIND:
        tpl = re.sub(r"<!-- IDENTIFYING -->.*?<!-- /IDENTIFYING -->", "[Removed for anonymous review.]", tpl, flags=re.S)
    text = render(render(tpl))  # the title page may itself hold expressions
    if BLIND:
        text = text.replace("ZiMINDEX, a price-information platform built by the author", "a price-information platform built by the author")
        text = text.replace("ZiMINDEX, a price-collection platform built by the author", "a price-collection platform built by the author")
        text = text.replace("ZiMINDEX", "[platform name withheld for review]")
    # A bare "$" before a non-digit opens TeX math in pandoc; currency signs are escaped.
    text = text.replace("US$", "US\\$")
    stem = "Beyond_Inflation_manuscript" + ("_anonymised" if BLIND else "")
    md = BUILD / f"{stem}.md"
    md.write_text(text)
    ref = BUILD / "reference.docx"
    reference_docx(ref)
    out = BUILD / f"{stem}.docx"
    pypandoc.convert_file(str(md), "docx", outputfile=str(out),
                          extra_args=[f"--reference-doc={ref}", f"--resource-path={MS}:{ROOT}", "--toc-depth=2"])
    print("wrote", out)
    # PDF: the same text as print-styled HTML, printed by headless Chromium.
    html = BUILD / f"{stem}.html"
    pypandoc.convert_file(str(md), "html5", outputfile=str(html),
                          extra_args=["--standalone", "--embed-resources", "--mathml", f"--css={MS / 'print.css'}",
                                      f"--resource-path={MS}:{ROOT}", "--metadata", "pagetitle=Beyond Inflation"])
    pdf = BUILD / f"{stem}.pdf"
    subprocess.run(["node", str(ROOT / "scripts" / "pdf.mjs"), str(html), str(pdf)], check=True, cwd=ROOT.parents[1])
    print("wrote", pdf)
    if not BLIND and (MS / "title_page.md").exists():
        tp = BUILD / "Beyond_Inflation_title_page.md"
        title = tpl[:tpl.index("{{ title_page() }}")]
        tp.write_text(render(title + (MS / "title_page.md").read_text().split("```{=openxml}")[0]))
        pypandoc.convert_file(str(tp), "docx", outputfile=str(tp.with_suffix(".docx")), extra_args=[f"--reference-doc={ref}"])
        th = tp.with_suffix(".html")
        pypandoc.convert_file(str(tp), "html5", outputfile=str(th), extra_args=["--standalone", "--embed-resources", f"--css={MS / 'print.css'}", "--metadata", "pagetitle=Title page"])
        subprocess.run(["node", str(ROOT / "scripts" / "pdf.mjs"), str(th), str(tp.with_suffix(".pdf"))], check=True, cwd=ROOT.parents[1])
        print("wrote", tp.with_suffix(".docx"), "and .pdf")
    left = re.findall(r"\{\{", text)
    if left:
        raise SystemExit("unfilled template markers remain")


if __name__ == "__main__":
    main()

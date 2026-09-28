"""
Energy values for the basket foods, from USDA FoodData Central (SR Legacy).

Run once from the repository root:

    python3 research/beyond-inflation/scripts/energy.py

Downloads the SR Legacy CSV release (about 6 MB) to a temporary directory
if it is not already there, and writes data/energy_kcal.csv: one row per
basket kind with the SR Legacy food used, its energy per 100 g (nutrient
1008, kcal) and the conversion from the shop's unit to grams.

The mapping is the author's and is listed in full in the manuscript's
appendix. Where no Zimbabwean food has an SR Legacy entry (dried kapenta),
a proxy is named and flagged. Grams per unit come from SR Legacy's own
portion table where it has one (egg, cabbage head, densities of oil, milk
and peanut butter); a loaf is 700 g, the weight printed on the loaves in
the supermarket catalogues.
"""
from __future__ import annotations

import io
import os
import sys
import tempfile
import urllib.request
import zipfile
from pathlib import Path

import pandas as pd

ROOT = Path(__file__).resolve().parents[1]
URL = "https://fdc.nal.usda.gov/fdc-datasets/FoodData_Central_sr_legacy_food_csv_2018-04.zip"
DIR = "FoodData_Central_sr_legacy_food_csv_2018-04/"

# kind: (fdc_id, proxy?, how the pack unit becomes grams)
#   "kg"   -> 1000 g per kg
#   "l:<fdc_id>:<portion>" -> density from that food's SR portion (grams per cup / tbsp)
#   "each:<grams>" or "each:<fdc_id>:<portion>" -> grams per item
MAP = {
    "mealie": (169750, False, "kg"),          # Cornmeal, whole-grain, white (roller meal is lightly sifted)
    "rice": (169756, False, "kg"),            # Rice, white, long-grain, regular, raw, unenriched
    "basmati": (169756, False, "kg"),
    "oil": (171411, False, "l:171411:cup"),   # Oil, soybean, salad or cooking
    "brownSugar": (168833, False, "kg"),      # Sugars, brown
    "whiteSugar": (169655, False, "kg"),      # Sugars, granulated
    "flour": (168895, False, "kg"),           # Wheat flour, white, all-purpose, self-rising, enriched
    "bread": (174924, False, "each:700"),     # Bread, white, commercially prepared; 700 g loaf
    "pasta": (169736, False, "kg"),           # Pasta, dry, enriched
    "sugarBeans": (175189, False, "kg"),      # Beans, cranberry (roman), mature seeds, raw (sugar beans)
    "soya": (172447, True, "kg"),             # Soy protein concentrate (proxy for textured soya chunks)
    "kapenta": (174190, True, "kg"),          # Fish, cod, Atlantic, dried and salted (proxy for dried kapenta)
    "chicken": (171447, False, "kg"),         # Chicken, broilers or fryers, meat and skin, raw
    "beef": (168664, False, "kg"),            # Beef, brisket, whole, lean and fat, 1/8" fat, raw
    "sausages": (174618, False, "kg"),        # Sausage, beef, fresh, cooked (boerewors)
    "eggs": (171287, False, "each:171287:large"),
    "milk": (171265, False, "l:171265:cup"),  # Milk, whole, 3.25% milkfat
    "margarine": (171018, False, "kg"),       # Margarine, regular, hard, soybean
    "peanutButter": (174266, False, "l:174266:cup"),
    "tomatoes": (170457, False, "kg"),
    "onions": (170000, False, "kg"),
    "cabbage": (169975, False, "each:169975:head, medium"),
    "potatoes": (170026, False, "kg"),
    "tea": (None, False, "zero"),             # leaves are infused, not eaten
    "salt": (None, False, "zero"),
    "mazoe": (None, False, "excluded"),       # cordial concentrate: no SR equivalent; premium basket only
}
ML = {"cup": 236.588, "tbsp": 14.787}


def load_sr() -> tuple[pd.DataFrame, pd.DataFrame, pd.DataFrame]:
    cache = Path(os.environ.get("SR_LEGACY_ZIP", Path(tempfile.gettempdir()) / "sr_legacy.zip"))
    if not cache.exists():
        print(f"downloading {URL}")
        cache.write_bytes(urllib.request.urlopen(URL, timeout=120).read())
    z = zipfile.ZipFile(cache)
    food = pd.read_csv(io.BytesIO(z.read(DIR + "food.csv")))
    fn = pd.read_csv(io.BytesIO(z.read(DIR + "food_nutrient.csv")), usecols=["fdc_id", "nutrient_id", "amount"])
    portion = pd.read_csv(io.BytesIO(z.read(DIR + "food_portion.csv")))
    return food, fn[fn["nutrient_id"] == 1008], portion


def main():
    food, kcal, portion = load_sr()
    kcal = kcal.set_index("fdc_id")["amount"]
    desc = food.set_index("fdc_id")["description"]

    def grams(fid, modifier):
        p = portion[(portion["fdc_id"] == fid) & (portion["modifier"].astype(str).str.lower() == modifier.lower())]
        if p.empty:
            p = portion[(portion["fdc_id"] == fid) & (portion["modifier"].astype(str).str.lower().str.startswith(modifier.lower()))]
        return float(p["gram_weight"].iloc[0] / p["amount"].iloc[0])

    rows = []
    for kind, (fid, proxy, conv) in MAP.items():
        row = {"kind": kind, "fdc_id": fid or "", "description": desc.get(fid, "") if fid else "", "proxy": proxy,
               "kcal_per_100g": float(kcal[fid]) if fid else 0.0, "grams_per_kg": "", "grams_per_l": "", "grams_each": "", "note": ""}
        if conv == "kg":
            row["grams_per_kg"] = 1000
        elif conv.startswith("l:"):
            _, f2, mod = conv.split(":")
            g = grams(int(f2), mod)
            row["grams_per_l"] = round(g / ML[mod] * 1000, 1)
            row["note"] = f"density from SR portion '{mod}' = {g} g"
        elif conv.startswith("each:"):
            parts = conv.split(":")
            if len(parts) == 2:
                row["grams_each"] = float(parts[1])
                row["note"] = "loaf weight printed in the supermarket catalogues"
            else:
                row["grams_each"] = grams(int(parts[1]), parts[2])
                row["note"] = f"SR portion '{parts[2]}'"
        elif conv == "zero":
            row["note"] = "no energy counted"
        elif conv == "excluded":
            row["note"] = "excluded: no SR Legacy equivalent"
        rows.append(row)
    out = pd.DataFrame(rows)
    out.to_csv(ROOT / "data" / "energy_kcal.csv", index=False)
    print(out.to_string())


if __name__ == "__main__":
    sys.exit(main())

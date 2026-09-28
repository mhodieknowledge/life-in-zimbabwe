"""
Shared loading, cleaning and plotting helpers for the analysis.

Every function here is deterministic: the same extracts give the same
numbers. Cleaning rules are documented at the point they are applied and
listed in the manuscript's data section.
"""
from __future__ import annotations

import json
import re
from pathlib import Path

import numpy as np
import pandas as pd
import matplotlib

matplotlib.use("Agg")
import matplotlib.pyplot as plt  # noqa: E402

ROOT = Path(__file__).resolve().parents[1]
DATA = ROOT / "data"
TABLES = ROOT / "tables"
FIGURES = ROOT / "figures"
SOURCES = ROOT / "sources"
for d in (TABLES, FIGURES):
    d.mkdir(parents=True, exist_ok=True)

# The date the research database was assembled. Everything "current" is as of this day.
AS_OF = "2026-09-28"

RNG = np.random.default_rng(20260928)  # fixed seed: bootstrap results are reproducible
N_BOOT = 2000

# ---------------------------------------------------------------- palette
# Categorical slots in fixed order (validated palette, light mode).
C = {
    "blue": "#2a78d6",
    "orange": "#eb6834",
    "aqua": "#1baf7a",
    "yellow": "#eda100",
    "magenta": "#e87ba4",
    "green": "#008300",
    "violet": "#4a3aa7",
    "red": "#e34948",
}
INK = "#0b0b0b"
INK2 = "#52514e"
GRID = "#e4e3df"


def style():
    plt.rcParams.update(
        {
            "figure.dpi": 150,
            "savefig.dpi": 300,
            "font.family": "DejaVu Sans",
            "font.size": 9,
            "axes.titlesize": 10,
            "axes.titleweight": "bold",
            "axes.labelsize": 9,
            "axes.edgecolor": INK2,
            "axes.labelcolor": INK,
            "axes.linewidth": 0.6,
            "axes.grid": True,
            "grid.color": GRID,
            "grid.linewidth": 0.6,
            "axes.spines.top": False,
            "axes.spines.right": False,
            "xtick.color": INK2,
            "ytick.color": INK2,
            "legend.frameon": False,
            "legend.fontsize": 8,
            "lines.linewidth": 2.0,
            "savefig.bbox": "tight",
            "savefig.facecolor": "white",
        }
    )


def date_axis(ax, interval: int = 3):
    """Month ticks every `interval` months, labelled on two lines so they never collide."""
    import matplotlib.dates as mdates
    ax.xaxis.set_major_locator(mdates.MonthLocator(interval=interval))
    ax.xaxis.set_major_formatter(mdates.DateFormatter("%b\n%Y"))


def save_fig(fig, name: str, note: str):
    """Save a figure with its source note printed underneath."""
    fig.text(0.0, -0.02, note, ha="left", va="top", fontsize=7, color=INK2, wrap=True, transform=fig.transFigure)
    path = FIGURES / f"{name}.png"
    fig.savefig(path)
    plt.close(fig)
    return path


# ---------------------------------------------------------------- results
RESULTS: dict = {}


def put(key: str, value):
    """Record a number used in the manuscript. Floats are stored unrounded."""
    if isinstance(value, (np.floating,)):
        value = float(value)
    if isinstance(value, (np.integer,)):
        value = int(value)
    RESULTS[key] = value
    return value


def save_results():
    (ROOT / "results.json").write_text(json.dumps(RESULTS, indent=2, sort_keys=True, default=str))


def save_table(df: pd.DataFrame, name: str):
    df.to_csv(TABLES / f"{name}.csv", index=False)
    return df


# ---------------------------------------------------------------- loading
def load():
    obs = pd.read_csv(DATA / "observations.csv", low_memory=False)
    obs["date"] = obs["observedAt"].astype(str).str[:10]
    obs["month"] = obs["date"].str[:7]
    shelf = pd.read_csv(DATA / "shelf_pooled.csv", low_memory=False)
    lines = pd.read_csv(DATA / "basket_lines.csv", low_memory=False)
    fx = pd.read_csv(DATA / "exchange_rates.csv", low_memory=False)
    stats = pd.read_csv(DATA / "official_statistics.csv", low_memory=False)
    tariffs = pd.read_csv(DATA / "tariffs.csv", low_memory=False)
    bands = pd.read_csv(DATA / "tariff_bands.csv", low_memory=False)
    return obs, shelf, lines, fx, stats, tariffs, bands


# ---------------------------------------------------------------- cleaning
USD_COLUMN = re.compile(r"Column:.*(?:\$\s*US|US\s*\$|\bUSD\b|\bUS\b)", re.I | re.S)
RATE_COLUMN = re.compile(r"Column:.*\bmid\s*rate\b", re.I | re.S)


def clean_observations(obs: pd.DataFrame) -> tuple[pd.DataFrame, dict]:
    """
    Apply the audit's corrections. Returns the cleaned frame and counts of
    each correction, which the manuscript reports.

    1. Historical aggregator rows whose source column was a US-dollar column
       ("$US", "USD Prices", "Price in USD") were stored with the era default
       currency (ZWL) because the collector read currency from the cell, not
       the column header. They are reclassified as USD.
    2. Rows from exchange-rate columns ("Midrate") are exchange rates, not
       prices, and are dropped.
    3. Non-positive prices are dropped (none are expected; counted anyway).
    """
    o = obs.copy()
    counts = {}
    note = o["note"].fillna("")
    usd_col = (o["currency"] == "ZWL") & note.str.contains(USD_COLUMN)
    rate_col = note.str.contains(RATE_COLUMN)
    counts["reclassified_zwl_to_usd"] = int(usd_col.sum())
    counts["dropped_rate_columns"] = int(rate_col.sum())
    o.loc[usd_col, "currency"] = "USD"
    o["currency_corrected"] = usd_col
    o = o[~rate_col]
    nonpos = o["valueMin"] <= 0
    counts["dropped_nonpositive"] = int(nonpos.sum())
    o = o[~nonpos].copy()
    # Pack size in the normalised unit: pack price / unit price.
    o["packQty"] = np.where(o["normValueMin"] > 0, o["valueMin"] / o["normValueMin"], np.nan)
    return o, counts


def regime_of(date: str) -> str:
    """Monetary regime by date (see manuscript, Section 2)."""
    if date < "2019-02-22":
        return "Multi-currency (pre-2019)"
    if date < "2024-04-05":
        return "ZWL era"
    return "ZiG era"


def boot_mean_ci(x: np.ndarray, n: int = N_BOOT, alpha: float = 0.05):
    """Percentile bootstrap CI for a mean."""
    x = np.asarray(x, dtype=float)
    x = x[np.isfinite(x)]
    if len(x) < 2:
        return (np.nan, np.nan)
    idx = RNG.integers(0, len(x), size=(n, len(x)))
    means = x[idx].mean(axis=1)
    return (float(np.quantile(means, alpha / 2)), float(np.quantile(means, 1 - alpha / 2)))


def pct(a: float, b: float) -> float:
    """Percentage change from a to b."""
    return (b / a - 1.0) * 100.0

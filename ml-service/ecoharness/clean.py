"""Cleaning pipeline for master_environmental_dataset.csv.

Usage: python -m ecoharness.clean <input.csv> <output.parquet>
Fixes: "76%" -> 0.76, "--" -> NaN, "1,079" -> 1079, ContextWindow "128k"/"1m" -> tokens.
Drops columns that are fully empty (e.g. Chatbot Arena).
"""
import re
import sys

import numpy as np
import pandas as pd

CATEGORICAL = ["SnapshotDate", "Model", "API ID", "Company", "Size", "Hardware", "Host", "length"]
LENGTH_ORDER = ["Short", "Medium", "Long", "Extra Long"]


def _to_number(s: pd.Series) -> pd.Series:
    """Parse strings like '76%', '--', '1,079', ' 92.8 ' into floats. Percentages become 0-1."""
    if s.dtype.kind in "if":
        return s.astype(float)
    txt = s.astype("string").str.strip()
    is_pct = txt.str.endswith("%", na=False)
    txt = txt.str.replace("%", "", regex=False).str.replace(",", "", regex=False)
    txt = txt.replace({"--": pd.NA, "-": pd.NA, "": pd.NA, "N/A": pd.NA, "nan": pd.NA})
    num = pd.to_numeric(txt, errors="coerce").astype(float)
    return num.where(~is_pct, num / 100.0)


def _context_tokens(v) -> float:
    if pd.isna(v):
        return np.nan
    m = re.fullmatch(r"\s*([\d.]+)\s*([km]?)\s*", str(v).lower())
    if not m:
        return np.nan
    mult = {"": 1, "k": 1_000, "m": 1_000_000}[m.group(2)]
    return float(m.group(1)) * mult


def clean(df: pd.DataFrame) -> pd.DataFrame:
    parsed = {}
    for col in df.columns:
        if col in CATEGORICAL:
            parsed[col] = df[col]
        elif col == "ContextWindow":
            parsed[col] = df[col].map(_context_tokens)
        else:
            parsed[col] = _to_number(df[col])
    df = pd.DataFrame(parsed)
    df["SnapshotDate"] = pd.to_datetime(df["SnapshotDate"])
    df["length"] = pd.Categorical(df["length"], categories=LENGTH_ORDER, ordered=True)
    # Reasoning effort parsed from the model name, e.g. "GPT-5 (high)" -> "high"
    eff = df["Model"].str.extract(r"\((high|medium|low|minimal|xhigh|Reasoning|Non-reasoning)\)", flags=re.I)[0]
    df["reasoning_effort"] = eff.str.lower().fillna("default")
    # Some DeepSeek-hosted models appear twice per (date, model, length) with different
    # context windows / API IDs. Make the route key unique by adding the context window.
    dup = df.duplicated(["SnapshotDate", "Model", "length"], keep=False)
    ctx_k = (df["ContextWindow"] / 1000).round().astype("Int64").astype(str) + "k"
    df["route_id"] = df["Model"].where(~dup, df["Model"] + " [" + ctx_k + "]")
    df = df.drop_duplicates(["SnapshotDate", "route_id", "length"])
    empty = [c for c in df.columns if df[c].isna().all()]
    return df.drop(columns=empty)


def load_clean(path: str) -> pd.DataFrame:
    return clean(pd.read_csv(path, low_memory=False))


if __name__ == "__main__":
    src, dst = sys.argv[1], sys.argv[2]
    out = load_clean(src)
    out.to_parquet(dst, index=False)
    print(f"wrote {dst}: {out.shape}")

"""EcoHarness decision core: route table, decision graph, constrained search.

ML predicts (task, output tokens); this module decides. No LLM call, no trained "best model" classifier.

Usage:
  python -m ecoharness.router_core <clean.parquet> <out_dir>
Writes:
  routes.parquet   one row per (route_id, length) with mean/std footprint, quality per task, TTFT
  graph.json       node-link graph Task -> Benchmark -> Route -> Host -> Hardware (for the UI)
  comparison.csv   baseline vs GAR (carbon-only) vs EcoHarness, per task x length
"""
import json
import sys
from dataclasses import dataclass

import networkx as nx
import numpy as np
import pandas as pd

WINDOW_DAYS = 7  # recent window. NB: footprint values are frozen after 2026-05-18 (identical daily copies),
# so the "latest" numbers are effectively the 2026-05-18 measurement. Index rebased ~2026-01-06:
# only compare Intelligence Index values within the window, never across that date.
LENGTHS = {"Short": 300, "Medium": 1000, "Long": 1500}  # Extra Long capped (team decision)

TASK_BENCHMARK = {
    "coding": "LiveCodeBench (Coding)",
    "math": "AIME 2025 (Competition Math)",
    "reasoning": "GPQA Diamond (Scientific Reasoning)",
    "writing": "IFBench (Instruction Following)",
    "long_context": "AA-LCR (Long Context Reasoning)",
    "tool_use": "𝜏²-Bench Telecom (Agentic Tool Use)",
    "general": "Artificial Analysis Intelligence Index",
}

IMPACTS = {
    "energy_wh": "Combined Energy (Wh)",
    "carbon_g": "Combined Carbon (gCO2e)",
    "water_ml": "Combined Water (Site & Source, mL)",
}

BASELINE_ROUTE = "GPT-5 (high)"  # most capable model (highest Intelligence Index) at high reasoning
# Second baseline: a popular default. GPT-5 at medium effort is what an app gets when it calls the GPT-5
# API without setting reasoning_effort (OpenAI's documented default is "medium"). Savings against it are
# smaller than against GPT-5 (high), and can be negative when the quality floor forces a heavier route.
DEFAULT_ROUTE = "GPT-5 (medium)"
# Popular fixed-model choices an app might hard-code, one per provider family, from the latest window.
# Chosen because each has all 3 lengths and a score on most task benchmarks (Grok 4 has Short only: skipped).
MODEL_BASELINES = ["Claude 4.5 Sonnet", "Gemini 2.5 Pro (AI Studio)", "GPT-4.1", "GPT-4o (Nov)", "o3",
                   "DeepSeek R1 (Azure)", "Llama 4 Maverick", "Grok 3 Fast", "GPT-5 mini (medium)"]


# Dataset Size is an ordinal category, not a parameter count.
SIZE_ORDER = {"Nano": 0, "Micro": 1, "Small": 2, "Medium": 3, "Large": 4}


def build_routes(df: pd.DataFrame) -> pd.DataFrame:
    """Aggregate the last WINDOW_DAYS snapshots into one row per (route_id, length)."""
    end = df["SnapshotDate"].max()
    w = df[(df["SnapshotDate"] > end - pd.Timedelta(days=WINDOW_DAYS)) & df["length"].isin(LENGTHS)]
    agg = {"Host": "last", "Hardware": "last", "Company": "last", "Size": "last",
           "reasoning_effort": "last", "MedianFirst Chunk (s)": "median", "MedianTokens/s": "median",
           "CIF": "last", "PUE": "last"}
    for key, col in IMPACTS.items():
        agg[f"Mean {col}"] = "mean"
        agg[f"Std {col}"] = "mean"
    for b in TASK_BENCHMARK.values():
        agg[b] = "last"
    w = w.sort_values("SnapshotDate")
    r = w.groupby(["route_id", "length"], observed=True).agg(agg).reset_index()
    rename = {"MedianFirst Chunk (s)": "ttft_s", "MedianTokens/s": "tokens_per_s"}
    for key, col in IMPACTS.items():
        rename[f"Mean {col}"] = key
        rename[f"Std {col}"] = f"{key}_std"
    r = r.rename(columns=rename)
    r["length"] = r["length"].astype(str)
    r["tokens"] = r["length"].map(LENGTHS)
    return r


def interpolate_footprint(routes: pd.DataFrame, route_id: str, tokens: float) -> dict | None:
    """Energy is not linear in tokens: interpolate between the model's measured length categories.
    Clamped to [300, 1500]; below 300 we use the 300-token value (conservative, never extrapolates down)."""
    r = routes[routes["route_id"] == route_id].sort_values("tokens")
    if r.empty:
        return None
    t = float(np.clip(tokens, 300, 1500))
    # Only interpolate inside the lengths this route was measured at; never extrapolate.
    # (10 routes in the window have only 1-2 lengths, e.g. Grok 4 has Short only.)
    if t < r["tokens"].min() or t > r["tokens"].max():
        return None
    out = {}
    for key in list(IMPACTS) + [f"{k}_std" for k in IMPACTS]:
        out[key] = float(np.interp(t, r["tokens"], r[key]))
    out["tokens_used"] = t
    return out


@dataclass
class Constraints:
    task: str = "general"
    tokens: float = 1000
    quality_retention: float = 0.9  # routed quality >= 90% of baseline quality on the task benchmark
    max_ttft_s: float | None = None
    k_std: float = 1.0  # pessimistic routing: impact = mean + k * std (Std Combined: median 21% of mean, 28% latest snapshot, max 166%)
    weights: tuple = (1 / 3, 1 / 3, 1 / 3)  # energy, carbon, water (each normalised by baseline)


def candidates(routes: pd.DataFrame, c: Constraints) -> pd.DataFrame:
    """Every route with its interpolated footprint and task quality, plus feasibility flags."""
    bench = TASK_BENCHMARK[c.task]
    qual = routes.groupby("route_id")[[bench, "ttft_s", "Host", "Hardware", "reasoning_effort", "Size"]].first()
    rows = []
    for rid in qual.index:
        fp = interpolate_footprint(routes, rid, c.tokens)
        if fp is None:
            continue
        rows.append({"route_id": rid, **fp})
    cand = qual.join(pd.DataFrame(rows).set_index("route_id"), how="inner").reset_index()
    cand = cand.rename(columns={bench: "quality"})
    base = cand[cand["route_id"] == BASELINE_ROUTE].iloc[0]
    cand["quality_floor"] = c.quality_retention * base["quality"]
    cand["feasible"] = cand["quality"].notna() & (cand["quality"] >= cand["quality_floor"] - 1e-9)
    if c.max_ttft_s is not None:
        cand["feasible"] &= cand["ttft_s"] <= c.max_ttft_s
    for k in IMPACTS:
        cand[f"{k}_pess"] = cand[k] + c.k_std * cand[f"{k}_std"]
    we, wc, ww = c.weights
    cand["score"] = (we * cand["energy_wh_pess"] / base["energy_wh"]
                     + wc * cand["carbon_g_pess"] / base["carbon_g"]
                     + ww * cand["water_ml_pess"] / base["water_ml"])
    return cand


def pareto_front(cand: pd.DataFrame) -> pd.DataFrame:
    """Feasible routes not dominated on (energy, carbon, water, -quality)."""
    f = cand[cand["feasible"]]
    keys = ["energy_wh", "carbon_g", "water_ml"]
    keep = []
    for i, a in f.iterrows():
        dominated = False
        for j, b in f.iterrows():
            if i == j:
                continue
            if all(b[k] <= a[k] for k in keys) and b["quality"] >= a["quality"] and (
                any(b[k] < a[k] for k in keys) or b["quality"] > a["quality"]):
                dominated = True
                break
        if not dominated:
            keep.append(i)
    return f.loc[keep]


def route(routes: pd.DataFrame, c: Constraints, policy: str = "ecoharness") -> dict:
    """policy: 'ecoharness' (min weighted energy+carbon+water), 'gar' (min carbon only),
    'smallest_model' (min Size category), 'accuracy_max' (max quality), 'baseline' (always GPT-5 high),
    'popular_default' (always GPT-5 medium, the API's default effort)."""
    cand = candidates(routes, c)
    if policy == "baseline":
        pick = cand[cand["route_id"] == BASELINE_ROUTE].iloc[0]
    elif policy == "popular_default":
        pick = cand[cand["route_id"] == DEFAULT_ROUTE].iloc[0]
    else:
        f = cand[cand["feasible"]]
        if f.empty:  # no route meets the floor: fall back to the baseline, never to a worse model
            pick = cand[cand["route_id"] == BASELINE_ROUTE].iloc[0]
        else:
            if policy == "smallest_model":
                # GAR-style baseline: smallest model that still meets the floor; tie-break on score
                order = sorted(f.index, key=lambda i: (SIZE_ORDER.get(f.at[i, "Size"], 99), f.at[i, "score"]))
                pick = f.loc[order[0]]
            elif policy == "accuracy_max":
                pick = f.sort_values(["quality", "score"], ascending=[False, True]).iloc[0]
            else:
                col = "carbon_g_pess" if policy == "gar" else "score"
                pick = f.sort_values([col, "quality"], ascending=[True, False]).iloc[0]
    out = {k: (v.item() if hasattr(v, "item") else v) for k, v in pick.to_dict().items()}
    # Is the saving vs baseline larger than the combined uncertainty (1 sigma)? Rankings can flip otherwise.
    base = cand[cand["route_id"] == BASELINE_ROUTE].iloc[0]
    for k in IMPACTS:
        sigma = float(np.hypot(base[f"{k}_std"], pick[f"{k}_std"]))
        out[f"{k}_saving_significant"] = bool(base[k] - pick[k] > sigma)
    return out


def build_graph(routes: pd.DataFrame) -> nx.DiGraph:
    """Task -> Benchmark -> Route -> Host -> Hardware. Edges carry the numbers shown in the UI."""
    g = nx.DiGraph()
    per_route = routes[routes["length"] == "Medium"].set_index("route_id")
    for task, bench in TASK_BENCHMARK.items():
        g.add_node(f"task:{task}", kind="task", label=task)
        g.add_node(f"bench:{bench}", kind="benchmark", label=bench)
        g.add_edge(f"task:{task}", f"bench:{bench}")
        for rid, row in per_route.iterrows():
            if pd.notna(row[bench]):
                g.add_edge(f"bench:{bench}", f"route:{rid}", quality=float(row[bench]))
    for rid, row in per_route.iterrows():
        g.add_node(f"route:{rid}", kind="route", label=rid, effort=row["reasoning_effort"],
                   energy_wh=float(row["energy_wh"]), carbon_g=float(row["carbon_g"]),
                   water_ml=float(row["water_ml"]), ttft_s=float(row["ttft_s"]))
        g.add_node(f"host:{row['Host']}", kind="host", label=row["Host"], pue=float(row["PUE"]),
                   cif=float(row["CIF"]))
        g.add_node(f"hw:{row['Hardware']}", kind="hardware", label=row["Hardware"])
        g.add_edge(f"route:{rid}", f"host:{row['Host']}")
        g.add_edge(f"host:{row['Host']}", f"hw:{row['Hardware']}")
    return g


def summary(comp: pd.DataFrame) -> pd.DataFrame:
    """Mean % reduction vs baseline per policy (equal weight per task x length cell)."""
    base = comp[comp["policy"] == "baseline"].set_index(["task", "length"])
    dflt = comp[comp["policy"] == "popular_default"].set_index(["task", "length"])
    rows = []
    for pol in ("gar", "ecoharness"):
        p = comp[comp["policy"] == pol].set_index(["task", "length"])
        row = {"policy": pol}
        for k in ("energy_wh", "carbon_g", "water_ml"):
            row[f"{k}_saved"] = (base[k] - p[k]).mean()
            row[f"{k}_reduction_pct"] = 100 * (1 - p[k] / base[k]).mean()
        row["quality_retention_pct"] = 100 * (p["quality"] / base["quality"]).mean()
        # Second baseline (popular default, GPT-5 medium): negative = the route uses more than the default
        for k in ("energy_wh", "carbon_g", "water_ml"):
            row[f"{k}_saved_vs_default"] = (dflt[k] - p[k]).mean()
            row[f"{k}_reduction_vs_default_pct"] = 100 * (1 - p[k] / dflt[k]).mean()
        row["quality_vs_default_pct"] = 100 * (p["quality"] / dflt["quality"]).mean()
        rows.append(row)
    return pd.DataFrame(rows)


def comparison(routes: pd.DataFrame, retention: float = 0.9) -> pd.DataFrame:
    out = []
    for task in TASK_BENCHMARK:
        for length, tok in LENGTHS.items():
            c = Constraints(task=task, tokens=tok, quality_retention=retention)
            for pol in ("baseline", "popular_default", "gar", "ecoharness"):
                p = route(routes, c, pol)
                out.append({"task": task, "length": length, "policy": pol, "route": p["route_id"],
                            "quality": p["quality"], "energy_wh": p["energy_wh"],
                            "carbon_g": p["carbon_g"], "water_ml": p["water_ml"], "ttft_s": p["ttft_s"]})
    return pd.DataFrame(out)


if __name__ == "__main__":
    src, out_dir = sys.argv[1], sys.argv[2]
    df = pd.read_parquet(src)
    routes = build_routes(df)
    routes.to_parquet(f"{out_dir}/routes.parquet", index=False)
    g = build_graph(routes)
    with open(f"{out_dir}/graph.json", "w") as fh:
        json.dump(nx.node_link_data(g, edges="links"), fh)
    comp = comparison(routes)
    comp.to_csv(f"{out_dir}/comparison.csv", index=False)
    print(f"routes: {routes['route_id'].nunique()} | graph: {g.number_of_nodes()} nodes, {g.number_of_edges()} edges")
    pd.set_option("display.width", 220)
    print(comp.round(2).to_string(index=False))
    s = summary(comp)
    s.to_csv(f"{out_dir}/summary.csv", index=False)
    print(s.round(2).to_string(index=False))

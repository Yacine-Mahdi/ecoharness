"""Offline evaluation: baselines and quality-gap-recovered curve.

  python -m ecoharness.evaluate <routes.parquet> <out_dir>
Writes:
  baselines.csv  per policy, mean over 7 tasks x 3 lengths at a 90% quality floor:
                 baseline (GPT-5 high), popular default (GPT-5 medium), random feasible route, GAR (carbon-only), smallest model,
                 accuracy-max, EcoHarness, oracle-footprint (mean footprint known exactly, k_std=0)
  pgr_curve.csv  quality floor sweep: energy share of baseline (x) vs PGR (y) for EcoHarness
  apgr.csv       area under that curve (APGR) for EcoHarness vs a random weak/strong mix
  model_baselines.csv  EcoHarness vs always sending every request to one popular model (MODEL_BASELINES),
                 mean over the cells where that model has data; savings can be negative

PGR / APGR adapted from RouteLLM (Ong et al., arXiv:2406.18665):
  PGR = (q_route - q_weak) / (q_strong - q_weak), strong = baseline, weak = lowest-energy route with a
  score on the task benchmark. RouteLLM integrates PGR over the share of calls sent to the strong model;
  we integrate over the energy share of the baseline (x = E_route / E_baseline), from the weak point
  (x_weak, 0) to the strong point (1, 1). A random router mixing weak and strong is the straight line
  between those points, so its APGR is the trapezoid under it.
No per-prompt correctness labels exist in the dataset, so there is no RouteLLM-style per-prompt oracle.
"""
import sys
from dataclasses import replace

import numpy as np
import pandas as pd

from ecoharness.router_core import (BASELINE_ROUTE, DEFAULT_ROUTE, LENGTHS, TASK_BENCHMARK, Constraints, candidates,
                                    route)

IMP = ["energy_wh", "carbon_g", "water_ml"]
# Popular fixed-model choices an app might hard-code, one per provider family, from the latest window.
# Chosen because each has all 3 lengths and a score on most task benchmarks (Grok 4 has Short only: skipped).
MODEL_BASELINES = ["Claude 4.5 Sonnet", "Gemini 2.5 Pro (AI Studio)", "GPT-4.1", "GPT-4o (Nov)", "o3",
                   "DeepSeek R1 (Azure)", "Llama 4 Maverick", "Grok 3 Fast", "GPT-5 mini (medium)"]
FLOORS = [0.5, 0.6, 0.7, 0.75, 0.8, 0.85, 0.9, 0.95, 1.0]


def cells():
    for task in TASK_BENCHMARK:
        for length, tok in LENGTHS.items():
            yield task, length, tok


def baselines(routes: pd.DataFrame, retention: float = 0.9) -> pd.DataFrame:
    rows = []
    for task, length, tok in cells():
        c = Constraints(task=task, tokens=tok, quality_retention=retention)
        cand = candidates(routes, c)
        base = cand[cand["route_id"] == BASELINE_ROUTE].iloc[0]
        dflt = cand[cand["route_id"] == DEFAULT_ROUTE].iloc[0]
        feas = cand[cand["feasible"]]
        picks = {
            "baseline": base,
            "popular_default": dflt,
            # expected value of picking uniformly among routes that meet the same quality floor
            "random_feasible": feas[IMP + ["quality"]].mean() if len(feas) else base,
            "gar_carbon_only": pd.Series(route(routes, c, "gar")),
            "smallest_model": pd.Series(route(routes, c, "smallest_model")),
            "accuracy_max": pd.Series(route(routes, c, "accuracy_max")),
            "ecoharness": pd.Series(route(routes, c, "ecoharness")),
            "oracle_footprint": pd.Series(route(routes, replace(c, k_std=0.0), "ecoharness")),
        }
        for pol, p in picks.items():
            rows.append({"task": task, "length": length, "policy": pol,
                         **{k: float(p[k]) for k in IMP}, "quality_retention": float(p["quality"] / base["quality"]),
                         **{f"{k}_reduction_pct": 100 * (1 - float(p[k]) / base[k]) for k in IMP},
                         # vs the second baseline (GPT-5 medium); negative = uses more than the default
                         **{f"{k}_reduction_vs_default_pct": 100 * (1 - float(p[k]) / dflt[k]) for k in IMP},
                         "quality_vs_default": float(p["quality"] / dflt["quality"])})
    df = pd.DataFrame(rows)
    return df.groupby("policy", sort=False)[[c for c in df.columns if c not in ("task", "length", "policy")]].mean()


def model_baselines(routes: pd.DataFrame, retention: float = 0.9) -> pd.DataFrame:
    """EcoHarness (same 90% floor of GPT-5 high) vs always using one popular model.
    Per cell: the model's footprint and quality, and EcoHarness's. Saving % = 1 - mean(eco) / mean(model) over the
    same cells (ratio of means: a per-cell mean of % explodes when the model is tiny). Negative = EcoHarness uses more.
    meets_floor_share = share of cells where the model itself meets the floor; quality_retention is over scored cells."""
    rows = []
    for task, length, tok in cells():
        c = Constraints(task=task, tokens=tok, quality_retention=retention)
        cand = candidates(routes, c).set_index("route_id")
        eco = route(routes, c, "ecoharness")
        base_q = cand.loc[BASELINE_ROUTE, "quality"]
        for m in MODEL_BASELINES:
            if m not in cand.index:
                continue
            p = cand.loc[m]
            scored = pd.notna(p["quality"]) and p["quality"] > 0
            rows.append({"model": m, "host": p["Host"],
                         **{k: float(p[k]) for k in IMP}, **{f"eco_{k}": float(eco[k]) for k in IMP},
                         "quality_retention": float(p["quality"] / base_q) if scored else np.nan,
                         "eco_quality_retention": float(eco["quality"] / base_q) if scored else np.nan,
                         "meets_floor": bool(p["feasible"]),
                         "eco_uses_more_energy": float(eco["energy_wh"]) > float(p["energy_wh"])})
    df = pd.DataFrame(rows)
    g = df.groupby("model", sort=False)
    out = g[IMP + [f"eco_{k}" for k in IMP] + ["quality_retention", "eco_quality_retention"]].mean()
    for k in IMP:
        out[f"eco_{k}_reduction_pct"] = 100 * (1 - out[f"eco_{k}"] / out[k])
    out.insert(0, "host", g["host"].first())
    out["meets_floor_share"] = g["meets_floor"].mean()
    out["cells"] = g.size()
    out["cells_eco_uses_more_energy"] = g["eco_uses_more_energy"].sum().astype(int)
    return out


def pgr_curve(routes: pd.DataFrame) -> tuple[pd.DataFrame, pd.DataFrame]:
    pts, anchors = [], []
    for task, length, tok in cells():
        c0 = Constraints(task=task, tokens=tok, quality_retention=0.0)
        cand = candidates(routes, c0)
        base = cand[cand["route_id"] == BASELINE_ROUTE].iloc[0]
        scored = cand[cand["quality"].notna()]
        weak = scored.sort_values("energy_wh").iloc[0]
        gap = base["quality"] - weak["quality"]
        if gap <= 0:
            continue
        anchors.append({"task": task, "length": length, "x_weak": weak["energy_wh"] / base["energy_wh"]})
        for f in FLOORS:
            p = route(routes, replace(c0, quality_retention=f), "ecoharness")
            pts.append({"task": task, "length": length, "floor": f,
                        "x_energy_share": p["energy_wh"] / base["energy_wh"],
                        "pgr": (p["quality"] - weak["quality"]) / gap})
    pts = pd.DataFrame(pts)
    curve = pts.groupby("floor")[["x_energy_share", "pgr"]].mean().reset_index()
    x_weak = float(pd.DataFrame(anchors)["x_weak"].mean())
    xs = np.r_[x_weak, curve["x_energy_share"].to_numpy(), 1.0]
    ys = np.r_[0.0, np.minimum(curve["pgr"].to_numpy(), 1.0), 1.0]
    order = np.argsort(xs)
    xs, ys = xs[order], ys[order]
    ys = np.maximum.accumulate(ys)  # upper envelope: a router can always do at least as well as a cheaper point
    span = 1.0 - x_weak
    apgr_eco = float(np.trapezoid(ys, xs) / span)
    apgr_random = 0.5  # straight line from (x_weak, 0) to (1, 1), normalised by the same span
    apgr = pd.DataFrame([{"policy": "ecoharness", "apgr": apgr_eco},
                         {"policy": "random_weak_strong_mix", "apgr": apgr_random},
                         {"policy": "x_weak_mean_energy_share", "apgr": x_weak}])
    return curve, apgr


if __name__ == "__main__":
    routes = pd.read_parquet(sys.argv[1])
    out = sys.argv[2]
    pd.set_option("display.width", 200)
    b = baselines(routes)
    b.to_csv(f"{out}/baselines.csv")
    print(b.round(2).to_string())
    mb = model_baselines(routes)
    mb.to_csv(f"{out}/model_baselines.csv")
    print(mb.round(2).to_string())
    curve, apgr = pgr_curve(routes)
    curve.to_csv(f"{out}/pgr_curve.csv", index=False)
    apgr.to_csv(f"{out}/apgr.csv", index=False)
    print(curve.round(3).to_string(index=False))
    print(apgr.round(3).to_string(index=False))

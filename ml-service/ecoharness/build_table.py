"""Precompute the recommendation table offline. At inference a request is a dict lookup, no search.

  python -m ecoharness.build_table <routes.parquet> <out.json>
Key: "task|length|quality_retention|max_ttft_s" -> route + footprint + baseline footprint + Pareto alternatives.
Rebuild when a new snapshot arrives (clean.py -> router_core.py -> build_table.py).
"""
import json
import sys

import pandas as pd

from ecoharness.router_core import BASELINE_ROUTE, DEFAULT_ROUTE, LENGTHS, MODEL_BASELINES, TASK_BENCHMARK, Constraints, candidates, pareto_front, route

RETENTIONS = [0.8, 0.9, 0.95]
TTFT_LIMITS = [None, 10, 30]  # seconds; None = no latency constraint
FIELDS = ["route_id", "Host", "Hardware", "reasoning_effort", "quality", "energy_wh", "carbon_g", "water_ml",
          "energy_wh_std", "carbon_g_std", "water_ml_std", "ttft_s"]
SIG = ["energy_wh_saving_significant", "carbon_g_saving_significant", "water_ml_saving_significant"]


def slim(d: dict) -> dict:
    return {k: d[k] for k in FIELDS}


def key(task, length, retention, ttft):
    return f"{task}|{length}|{retention}|{ttft if ttft is not None else 'none'}"


def build(routes: pd.DataFrame) -> dict:
    table = {}
    for task in TASK_BENCHMARK:
        for length, tok in LENGTHS.items():
            for ret in RETENTIONS:
                for ttft in TTFT_LIMITS:
                    c = Constraints(task=task, tokens=tok, quality_retention=ret, max_ttft_s=ttft)
                    eco = route(routes, c, "ecoharness")
                    base = route(routes, c, "baseline")
                    dflt = route(routes, c, "popular_default")
                    gar = route(routes, c, "gar")
                    cand = candidates(routes, c)
                    front = pareto_front(cand).sort_values("energy_wh")
                    by_id = cand.set_index("route_id", drop=False)
                    # "What if the app always used model X?" for this entry; meets_floor uses the same floor and TTFT
                    models = [{**slim(by_id.loc[m].to_dict()), "meets_floor": bool(by_id.loc[m, "feasible"])}
                              for m in MODEL_BASELINES if m in by_id.index]
                    table[key(task, length, ret, ttft)] = {
                        "route": {**slim(eco), **{k: eco[k] for k in SIG}},
                        "baseline": slim(base),
                        "default": slim(dflt),
                        "gar": slim(gar),
                        "fallback_to_baseline": eco["route_id"] == BASELINE_ROUTE,
                        "pareto": [slim(r) for r in front.to_dict("records")][:8],
                        "models": models,
                    }
    return table


if __name__ == "__main__":
    routes = pd.read_parquet(sys.argv[1])
    t = build(routes)
    meta = {"baseline": BASELINE_ROUTE, "default": DEFAULT_ROUTE, "retentions": RETENTIONS, "ttft_limits": TTFT_LIMITS,
            "lengths": LENGTHS, "tasks": TASK_BENCHMARK}
    with open(sys.argv[2], "w") as fh:
        json.dump({"meta": meta, "table": t}, fh, default=str)
    n_fb = sum(v["fallback_to_baseline"] for v in t.values())
    print(f"{len(t)} entries, {n_fb} fall back to baseline")

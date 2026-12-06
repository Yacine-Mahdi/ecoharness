"""EcoHarness ML service (FastAPI).

Why FastAPI: the ML code is Python; FastAPI adds typed requests and OpenAPI docs with almost no overhead.

Endpoints:
  GET  /health
  POST /route   prompt + constraints -> pre-route signals -> table lookup -> route + savings vs baseline
  GET  /graph   decision graph (node-link JSON) for the UI
  GET  /summary aggregate savings vs baseline and GAR (offline evaluation)
The router never calls an LLM. A request = keyword/TF-IDF signals + a dict lookup.
"""
import csv
import math
import json
import os
import time
from pathlib import Path

import joblib
import pandas as pd
from fastapi import FastAPI, HTTPException
from pydantic import BaseModel, Field

from ecoharness import budget as org_budget
from ecoharness.context_gate import gate
from ecoharness.signals import pre_route_signals

ARTIFACTS = Path(os.getenv("ARTIFACTS_DIR", Path(__file__).parent.parent / "artifacts"))
TABLE = json.loads((ARTIFACTS / "route_table.json").read_text())
GRAPH = json.loads((ARTIFACTS / "graph.json").read_text())
# Per-request router footprint, measured offline by measure_overhead.py (CodeCarbon,
# CPU power model, TUN grid). Water is 0: CodeCarbon does not measure water.
_ov_path = ARTIFACTS / "overhead.json"
OVERHEAD = json.loads(_ov_path.read_text()) if _ov_path.exists() else None
META, ROUTES = TABLE["meta"], TABLE["table"]

# Footprint estimator for models NOT in the dataset (footprint_model.py, GroupKFold by model).
_est_path = Path(__file__).parent.parent / "ecoharness" / "models" / "footprint_est.joblib"
EST = joblib.load(_est_path) if _est_path.exists() else None
EST_METRICS = json.loads((ARTIFACTS / "footprint_metrics.json").read_text()) if (ARTIFACTS / "footprint_metrics.json").exists() else None
EST_DOMAIN = json.loads((ARTIFACTS / "footprint_domain.json").read_text()) if (ARTIFACTS / "footprint_domain.json").exists() else None

app = FastAPI(title="EcoHarness ML service", version="0.1.0")


class RouteRequest(BaseModel):
    prompt: str = Field(..., min_length=1)
    quality_retention: float = Field(0.9, ge=0.5, le=1.0, description="min share of baseline quality")
    max_ttft_s: float | None = Field(None, description="max time to first token, seconds")
    has_tools: bool = False
    context: str | None = Field(None, description="attached file text; off-topic parts are dropped before any LLM call")
    budget: "BudgetIn | None" = Field(None, description="org budget state (from the api ledger); enables shadow-price routing")


class BudgetIn(BaseModel):
    carbon_budget_g: float = Field(..., gt=0, description="monthly carbon budget, gCO2e")
    water_budget_ml: float = Field(..., gt=0, description="monthly water budget, mL")
    expected_requests: int = Field(..., gt=0, description="requests expected this month (sets the pace)")
    lambda_carbon: float = Field(0.0, ge=0)
    lambda_water: float = Field(0.0, ge=0)
    spent_carbon_g: float = Field(0.0, ge=0)
    spent_water_ml: float = Field(0.0, ge=0)
    eta: float = Field(0.5, gt=0, le=5, description="dual step size")


RouteRequest.model_rebuild()


def _snap_retention(r: float) -> float:
    # Use the closest precomputed floor that is >= requested (never weaker than asked)
    ok = [x for x in META["retentions"] if x >= r - 1e-9]
    return min(ok) if ok else max(META["retentions"])


def _snap_ttft(t: float | None):
    if t is None:
        return "none"
    lim = [x for x in META["ttft_limits"] if x is not None and x <= t]
    return max(lim) if lim else min(x for x in META["ttft_limits"] if x is not None)


@app.get("/health")
def health():
    return {"status": "ok", "baseline": META["baseline"], "default_baseline": META.get("default"), "entries": len(ROUTES)}


@app.post("/route")
def route(req: RouteRequest):
    t0 = time.perf_counter()
    ctx = gate(req.prompt, req.context) if req.context else None
    # Route on what will actually be sent: prompt + kept context (long kept context -> long_context task)
    sent = req.prompt + ("\n\n" + ctx["kept_context"] if ctx and ctx["kept_context"] else "")
    sig = pre_route_signals(req.prompt, req.has_tools)
    if ctx and pre_route_signals(sent, req.has_tools)["task"] == "long_context":
        sig = {**sig, "task": "long_context", "method": "input_length", "confidence": 1.0}
    sig["input_tokens"] = pre_route_signals(sent)["input_tokens"]
    key = f"{sig['task']}|{sig['output']['category']}|{_snap_retention(req.quality_retention)}|{_snap_ttft(req.max_ttft_s)}"
    entry = ROUTES.get(key)
    if entry is None:
        raise HTTPException(500, f"no table entry for {key}")
    r, b = entry["route"], entry["baseline"]
    budget_out = None
    if req.budget:
        # Org budget (GAR-PD shadow price): trade quality against carbon/water on the feasible frontier.
        st = org_budget.BudgetState(**req.budget.model_dump())
        ch = org_budget.choose(entry, st)
        r = ch["route"]
        lam_c, lam_w = org_budget.update(st, r["carbon_g"], r["water_ml"])
        budget_out = {"reason": ch["reason"], "eco_route_id": entry["route"]["route_id"],
                      "greenest_route_id": ch["greenest_route_id"], "candidates": ch["candidates"],
                      "lambda_carbon_used": st.lambda_carbon, "lambda_water_used": st.lambda_water,
                      "lambda_carbon_next": lam_c, "lambda_water_next": lam_w}
    savings = {k: b[k] - r[k] for k in ("energy_wh", "carbon_g", "water_ml")}
    # NET = gross minus the router's own measured footprint (tiny: signals + dict lookup)
    net = {k: savings[k] - OVERHEAD[k] for k in savings} if OVERHEAD else savings
    # Second baseline: the popular default (GPT-5 medium). Can be negative when the floor forces a heavier route.
    d = entry.get("default")
    gross_d = {k: d[k] - r[k] for k in savings} if d else None
    net_d = ({k: gross_d[k] - OVERHEAD[k] for k in gross_d} if OVERHEAD else gross_d) if gross_d else None
    return {
        "signals": sig,
        "key": key,
        "route": r,
        "baseline": b,
        "gar": entry["gar"],
        "fallback_to_baseline": entry["fallback_to_baseline"],
        "gross_savings": savings,
        "overhead": OVERHEAD,
        "net_savings": net,
        "default_baseline": d,
        "gross_savings_vs_default": gross_d,
        "net_savings_vs_default": net_d,
        "pareto": entry["pareto"],
        "context_gate": ctx,
        "budget": budget_out,
        "router_latency_ms": round((time.perf_counter() - t0) * 1000, 3),
    }


@app.get("/graph")
def graph():
    return GRAPH


@app.get("/summary")
def summary():
    with open(ARTIFACTS / "summary.csv") as fh:
        return list(csv.DictReader(fh))


@app.get("/evaluation")
def evaluation():
    """Offline evaluation tables for the UI: baselines, PGR curve, APGR (all precomputed)."""
    def rows(name):
        with open(ARTIFACTS / name) as fh:
            return list(csv.DictReader(fh))
    return {"baselines": rows("baselines.csv"), "pgr_curve": rows("pgr_curve.csv"), "apgr": rows("apgr.csv")}


class EstimateRequest(BaseModel):
    model_name: str = Field("Unlisted model", description="label only; not used by the estimator")
    host: str = Field(..., description="a host from the dataset (its CIF/PUE come from the dataset)")
    hardware: str = Field(..., description="hardware class, e.g. DGX H200/H100")
    size: str = Field("Medium", description="Size category: Nano, Micro, Small, Medium, Large")
    tokens_per_s: float = Field(..., gt=0, description="measured output speed, tokens/s")
    ttft_s: float = Field(..., ge=0, description="measured time to first token, s")
    output_tokens: float = Field(1000, gt=0, description="output length to estimate for")


@app.get("/estimate/options")
def estimate_options():
    """Hosts, hardware, sizes and the trained input ranges, for the UI form."""
    if EST is None or EST_DOMAIN is None:
        raise HTTPException(503, "footprint estimator not built")
    return {"domain": EST_DOMAIN, "metrics": EST_METRICS}


@app.post("/estimate")
def estimate(req: EstimateRequest):
    """Estimate energy/carbon/water per query for a model that is not in the dataset.
    An estimate from a model trained on the dataset, never a measurement. Uncertainty = the
    GroupKFold MAPE on unseen models (footprint_metrics.json)."""
    if EST is None or EST_DOMAIN is None:
        raise HTTPException(503, "footprint estimator not built")
    hosts = EST_DOMAIN["hosts"]
    if req.host not in hosts:
        raise HTTPException(422, f"unknown host {req.host!r}; use one of {sorted(hosts)} (CIF/PUE come from the dataset)")
    if req.size not in EST_DOMAIN["sizes"]:
        raise HTTPException(422, f"unknown size {req.size!r}; use one of {EST_DOMAIN['sizes']}")
    known_hw = sorted({h for v in hosts.values() for h in v["hardware"]})
    if req.hardware not in known_hw:
        raise HTTPException(422, f"unknown hardware {req.hardware!r}; use one of {known_hw}")
    from ecoharness.footprint_model import CAT, NUM
    from ecoharness.router_core import SIZE_ORDER
    h = hosts[req.host]
    row = {"gen_time_s": req.output_tokens / req.tokens_per_s, "ttft_s": req.ttft_s,
           "size_rank": SIZE_ORDER[req.size], "CIF": h["CIF"], "PUE": h["PUE"],
           "Hardware": req.hardware, "Host": req.host}
    x = pd.DataFrame([row])[NUM + CAT]
    out = {}
    for t, m in EST.items():
        v = max(0.0, float(math.expm1(m.predict(x)[0])))
        mape = EST_METRICS[t]["mape_mean"]
        out[t] = {"estimate": v, "low": v * (1 - mape), "high": v * (1 + mape), "mape": mape,
                  "r2": EST_METRICS[t]["r2_mean"]}
    # Flag inputs outside what the estimator saw: trees do not extrapolate, they flatten.
    r = EST_DOMAIN["ranges"]
    vals = {"tokens": req.output_tokens, "tokens_per_s": req.tokens_per_s, "ttft_s": req.ttft_s,
            "gen_time_s": row["gen_time_s"]}
    outside = [k for k, v in vals.items() if not (r[k][0] <= v <= r[k][1])]
    if req.hardware not in h["hardware"]:
        outside.append(f"hardware {req.hardware} never seen on host {req.host}")
    return {"model_name": req.model_name, "inputs": {**row, "output_tokens": req.output_tokens},
            "estimates": out, "outside_training_range": outside,
            "validation": "GroupKFold by model (5 folds, 51 models, no model in both train and test); band = +/- mean MAPE on unseen models",
            "label": "estimate"}

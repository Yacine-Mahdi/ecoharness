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
import json
import os
import time
from pathlib import Path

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
    return {"status": "ok", "baseline": META["baseline"], "entries": len(ROUTES)}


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

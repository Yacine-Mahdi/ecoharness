"""Organisation-level carbon/water budgets with a primal-dual shadow price (idea from GAR-PD,
Sheshanarayana et al., arXiv:2605.11603; see REFERENCES.md).

An organisation sets a monthly carbon budget B_c (gCO2e) and water budget B_w (mL) and the number of
requests N it expects in the month. Per request the router then solves, over the precomputed feasible
Pareto routes of the table entry (quality floor and TTFT limit already enforced, so they stay hard):

    min_r  -q_r / q_base  +  lam_c * c_r / c_base  +  lam_w * w_r / w_base

with c, w the pessimistic footprint (mean + 1 std, as in the rest of the router). lam = 0 means the
budget is not binding: the org gets the highest-quality route on the frontier. As lam grows the
pick slides down the frontier to the minimum-footprint route. After each request the dual step

    lam <- max(0, lam + eta * (spend_r - a) / a),   a = B / N  (per-request allowance)

raises lam while the org spends faster than its pace and lowers it when it spends slower.
If the next request could exceed what is left of the budget, the router forces the
minimum-footprint route (still above the quality floor: the router never refuses service).

No figure here is invented: every footprint and quality value comes from the route table, which comes
from master_environmental_dataset.csv. Budgets, N and eta are policy inputs chosen by the org.
Cost: a loop over <= 8 Pareto routes per request, no search, no LLM.
"""
from dataclasses import dataclass

IMPACT = {"carbon": "carbon_g", "water": "water_ml"}


@dataclass
class BudgetState:
    carbon_budget_g: float
    water_budget_ml: float
    expected_requests: int
    lambda_carbon: float = 0.0
    lambda_water: float = 0.0
    spent_carbon_g: float = 0.0  # this month, from the ledger
    spent_water_ml: float = 0.0
    eta: float = 0.5


def _pess(r: dict, k: str) -> float:
    return r[k] + r.get(f"{k}_std", 0.0)


def _candidates(entry: dict) -> list[dict]:
    """Feasible Pareto routes + the EcoHarness route, deduplicated. All meet the floor and TTFT."""
    seen, out = set(), []
    for r in [entry["route"], *entry["pareto"]]:
        if r["route_id"] not in seen:
            seen.add(r["route_id"])
            out.append(r)
    return out


def objective(r: dict, base: dict, lam_c: float, lam_w: float) -> dict:
    q = r["quality"] / base["quality"]
    c = _pess(r, "carbon_g") / base["carbon_g"]
    w = _pess(r, "water_ml") / base["water_ml"]
    return {"quality_term": -q, "carbon_term": lam_c * c, "water_term": lam_w * w,
            "cost": -q + lam_c * c + lam_w * w}


def choose(entry: dict, s: BudgetState) -> dict:
    """Pick the route for an org under its budget. Returns the route and an explanation."""
    base = entry["baseline"]
    cands = _candidates(entry)
    greenest = min(cands, key=lambda r: (_pess(r, "carbon_g") / base["carbon_g"]
                                         + _pess(r, "water_ml") / base["water_ml"], -r["quality"]))
    left_c = s.carbon_budget_g - s.spent_carbon_g
    left_w = s.water_budget_ml - s.spent_water_ml
    scored = [{"route_id": r["route_id"], "quality": r["quality"], "carbon_g": r["carbon_g"],
               "water_ml": r["water_ml"], **objective(r, base, s.lambda_carbon, s.lambda_water)}
              for r in cands]
    best = min(zip(cands, scored), key=lambda t: (t[1]["cost"], t[0]["carbon_g"]))[0]
    # Hard cap: if the shadow-price pick could overrun what is left, take the greenest feasible route.
    over = _pess(best, "carbon_g") > left_c or _pess(best, "water_ml") > left_w
    pick, reason = (greenest, "budget_guard") if over else (best, "shadow_price")
    return {"route": pick, "reason": reason, "candidates": scored, "greenest_route_id": greenest["route_id"]}


def update(s: BudgetState, spent_c: float, spent_w: float) -> tuple[float, float]:
    """One dual (sub)gradient step per request, normalised by the per-request allowance."""
    n = max(s.expected_requests, 1)
    a_c, a_w = s.carbon_budget_g / n, s.water_budget_ml / n
    lam_c = max(0.0, s.lambda_carbon + s.eta * (spent_c - a_c) / a_c) if a_c > 0 else s.lambda_carbon
    lam_w = max(0.0, s.lambda_water + s.eta * (spent_w - a_w) / a_w) if a_w > 0 else s.lambda_water
    return lam_c, lam_w

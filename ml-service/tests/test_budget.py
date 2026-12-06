"""Org budget routing (GAR-PD shadow price): quality floor stays hard, lambda reacts to spend."""
from fastapi.testclient import TestClient

from app.main import TABLE, app
from ecoharness.budget import BudgetState, choose, update

client = TestClient(app)
ROUTES = TABLE["table"]
BIG = {"carbon_budget_g": 1e9, "water_budget_ml": 1e9, "expected_requests": 1}


def _floor_ok(r, entry, retention):
    return r["quality"] >= retention * entry["baseline"]["quality"] - 1e-9


def test_lambda_zero_picks_best_quality_and_high_lambda_picks_greener():
    entry = ROUTES["general|Medium|0.9|none"]
    rich = choose(entry, BudgetState(**BIG))["route"]
    tight = choose(entry, BudgetState(**BIG, lambda_carbon=1e3, lambda_water=1e3))["route"]
    assert rich["quality"] == max(r["quality"] for r in [entry["route"], *entry["pareto"]])
    assert tight["carbon_g"] <= rich["carbon_g"] and tight["water_ml"] <= rich["water_ml"]
    assert tight["quality"] <= rich["quality"]


def test_quality_floor_is_hard_for_every_entry():
    for key, entry in ROUTES.items():
        retention = float(key.split("|")[2])
        for lam in (0.0, 1.0, 1e4):
            ch = choose(entry, BudgetState(**BIG, lambda_carbon=lam, lambda_water=lam))
            if not entry["fallback_to_baseline"]:
                assert _floor_ok(ch["route"], entry, retention), key


def test_budget_guard_when_budget_is_spent():
    entry = ROUTES["coding|Medium|0.9|none"]
    s = BudgetState(carbon_budget_g=10, water_budget_ml=100, expected_requests=10,
                    spent_carbon_g=10, spent_water_ml=100)
    ch = choose(entry, s)
    assert ch["reason"] == "budget_guard" and ch["route"]["route_id"] == ch["greenest_route_id"]


def test_dual_update_follows_pace():
    s = BudgetState(carbon_budget_g=100, water_budget_ml=1000, expected_requests=100, eta=0.5)
    up_c, up_w = update(s, spent_c=2.0, spent_w=20.0)   # 2x the allowance: prices rise
    assert up_c > 0 and up_w > 0
    s.lambda_carbon, s.lambda_water = up_c, up_w
    down_c, down_w = update(s, spent_c=0.5, spent_w=5.0)  # under the allowance: prices fall
    assert down_c < up_c and down_w < up_w and down_c >= 0


def test_route_endpoint_with_budget_returns_prices_and_tracks_pace():
    state = {"carbon_budget_g": 50, "water_budget_ml": 700, "expected_requests": 40,
             "lambda_carbon": 0, "lambda_water": 0, "spent_carbon_g": 0, "spent_water_ml": 0}
    prompts = ["Write a Python function that merges two sorted lists", "Explain why the sky is blue",
               "Write a short cover letter for a junior data analyst job"]
    for i in range(40):
        r = client.post("/route", json={"prompt": prompts[i % 3], "budget": state}).json()
        b = r["budget"]
        assert r["route"]["quality"] >= 0.9 * r["baseline"]["quality"] - 1e-9 or r["fallback_to_baseline"]
        state.update(lambda_carbon=b["lambda_carbon_next"], lambda_water=b["lambda_water_next"],
                     spent_carbon_g=state["spent_carbon_g"] + r["route"]["carbon_g"],
                     spent_water_ml=state["spent_water_ml"] + r["route"]["water_ml"])
    # Without a budget the same mix at lambda=0 would overspend; the shadow price keeps it near budget.
    assert state["spent_carbon_g"] <= 50 * 1.1 and state["spent_water_ml"] <= 700 * 1.1


def test_route_without_budget_unchanged():
    r = client.post("/route", json={"prompt": "Write a Python function that reverses a linked list"}).json()
    assert r["budget"] is None

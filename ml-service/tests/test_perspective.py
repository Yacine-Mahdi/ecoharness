"""Perspective demo (simulated grid profiles): anchored to the dataset CIF, read-only."""
from fastapi.testclient import TestClient

from app.main import ROUTES, app
from ecoharness import grid_sim

client = TestClient(app)


def test_profile_mean_equals_dataset_cif():
    for a in grid_sim.SHAPES:
        p = grid_sim.profile(0.34, a)
        assert len(p) == 24
        assert abs(sum(p) / 24 - 0.34) < 1e-9
        assert min(p) > 0


def test_route_cif_matches_dataset_host_cif():
    entry = next(iter(ROUTES.values()))
    r = entry["route"]
    cif = grid_sim._route_cif(r)
    assert abs(r["energy_wh"] * cif - r["carbon_g"]) < 1e-9


def test_perspective_endpoint_is_simulated_and_never_worse():
    body = {"prompt": "Write a Python function that reverses a linked list", "start_hour": 18, "max_delay_h": 8}
    p = client.post("/perspective", json=body).json()
    assert p["simulated"] is True and "Simulated" in p["disclaimer"]
    # Best over a superset (routes x hours) is never worse than running the same route now
    assert p["best_route_and_hour"]["carbon_g"] <= p["run_now"]["carbon_g"] + 1e-12
    assert p["best_route_and_hour"]["carbon_g"] <= p["best_hour_same_route"]["carbon_g"] + 1e-12
    assert 0 <= p["best_route_and_hour"]["delay_h"] <= 8
    # Energy stays the dataset value of the chosen route
    r = client.post("/route", json={**{k: body[k] for k in ("prompt",)}, "use_cache": False}).json()
    assert p["constant_cif_route"]["carbon_g"] == r["route"]["carbon_g"]


def test_perspective_zero_delay_stays_at_start_hour():
    p = client.post("/perspective", json={"prompt": "Prove that sqrt 2 is irrational", "start_hour": 3, "max_delay_h": 0}).json()
    assert p["best_hour_same_route"]["hour"] == 3
    assert p["best_route_and_hour"]["hour"] == 3

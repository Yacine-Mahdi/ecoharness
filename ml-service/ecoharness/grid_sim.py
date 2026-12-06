"""Perspective demo: renewable-aware routing on SIMULATED hourly grid profiles.

The dataset gives one carbon intensity (CIF, kgCO2e/kWh) per host, with no hourly or renewable data.
This module invents only the SHAPE of a 24 h curve per host (solar dip at midday, wind at night, ...)
and rescales it so the daily mean equals the host's real dataset CIF. Energy per request still comes
from the route table (dataset). Nothing here feeds routing, savings, overhead or the ledger: it is a
what-if for the planned extension, and every response says so.
"""
from __future__ import annotations

import math

HOURS = list(range(24))
DISCLAIMER = ("Simulated grid profiles, not measured data; shows the planned extension. "
              "Each host's daily mean equals its real dataset CIF; only the hourly shape is simulated.")


def _solar(h: int) -> float:
    # Lower intensity while the sun is up (06-18), small evening peak when solar fades.
    sun = max(0.0, math.sin(math.pi * (h - 6) / 12))
    return 1.0 - 0.55 * sun + 0.15 * math.exp(-((h - 19) ** 2) / 4)


def _wind(h: int) -> float:
    # Windier, low-demand nights: cleanest around 02-04, dirtiest mid-afternoon.
    return 1.0 - 0.30 * math.cos(2 * math.pi * (h - 3) / 24)


def _mixed(h: int) -> float:
    return 0.5 * _solar(h) + 0.5 * _wind(h)


def _gas(h: int) -> float:
    # Mostly fossil: nearly flat, evening peak from peaker plants.
    return 1.0 + 0.12 * math.exp(-((h - 19) ** 2) / 6)


def _coal(h: int) -> float:
    return 1.0 + 0.06 * math.exp(-((h - 19) ** 2) / 6)


# Archetype per dataset host. A labelled assumption for the demo, not a claim about any provider's grid.
ARCHETYPE = {"Google": "solar", "AWS": "wind", "Anthropic": "wind", "Azure": "mixed",
             "xAI": "gas", "DeepSeek": "coal"}
SHAPES = {"solar": _solar, "wind": _wind, "mixed": _mixed, "gas": _gas, "coal": _coal, "flat": lambda h: 1.0}


def profile(cif: float, archetype: str) -> list[float]:
    """24 hourly intensities (kgCO2e/kWh) whose mean is exactly `cif`."""
    raw = [SHAPES[archetype](h) for h in HOURS]
    m = sum(raw) / len(raw)
    return [cif * v / m for v in raw]


def host_profiles(host_cif: dict[str, float]) -> dict[str, dict]:
    out = {}
    for host, cif in host_cif.items():
        a = ARCHETYPE.get(host, "flat")
        out[host] = {"cif_mean": cif, "archetype": a, "hourly": profile(cif, a)}
    return out


def _route_cif(r: dict) -> float:
    # carbon_g = energy_wh * CIF in the dataset, so the row's own CIF is recoverable exactly.
    return r["carbon_g"] / r["energy_wh"] if r["energy_wh"] > 0 else 0.0


def plan(entry: dict, start_hour: int, max_delay_h: int) -> dict:
    """Best (route, hour) by simulated carbon among routes that already meet the quality/TTFT limits.

    entry: a route_table entry (route + pareto, all feasible). Hours start_hour .. start_hour+max_delay_h.
    Energy is unchanged (dataset); only the grid intensity at the run hour varies.
    """
    start_hour %= 24
    max_delay_h = max(0, min(int(max_delay_h), 23))
    r0 = entry["route"]
    routes = {r0["route_id"]: r0}
    for r in entry.get("pareto", []):
        routes.setdefault(r["route_id"], r)
    host_cif = {}
    for r in routes.values():
        host_cif.setdefault(r["Host"], _route_cif(r))
    prof = host_profiles(host_cif)
    window = [(start_hour + d) % 24 for d in range(max_delay_h + 1)]

    def at(r: dict, h: int) -> dict:
        g = r["energy_wh"] * prof[r["Host"]]["hourly"][h]
        return {"route_id": r["route_id"], "Host": r["Host"], "hour": h, "delay_h": (h - start_hour) % 24,
                "energy_wh": r["energy_wh"], "carbon_g": g, "quality": r["quality"]}

    constant = {"route_id": r0["route_id"], "Host": r0["Host"], "energy_wh": r0["energy_wh"],
                "carbon_g": r0["carbon_g"], "quality": r0["quality"]}
    now = at(r0, start_hour)
    best_time = min((at(r0, h) for h in window), key=lambda x: x["carbon_g"])
    cleanest_now = min((at(r, start_hour) for r in routes.values()), key=lambda x: x["carbon_g"])
    best = min((at(r, h) for r in routes.values() for h in window), key=lambda x: x["carbon_g"])

    def pct(x: dict) -> float:
        c = constant["carbon_g"]
        return 100.0 * (c - x["carbon_g"]) / c if c > 0 else 0.0

    for x in (now, best_time, cleanest_now, best):
        x["extra_saving_pct_vs_constant"] = pct(x)
        x["saving_pct_vs_run_now"] = 100.0 * (now["carbon_g"] - x["carbon_g"]) / now["carbon_g"] if now["carbon_g"] > 0 else 0.0
    return {
        "simulated": True,
        "disclaimer": DISCLAIMER,
        "start_hour": start_hour,
        "max_delay_h": max_delay_h,
        "constant_cif_route": constant,
        "run_now": now,
        "best_hour_same_route": best_time,
        "cleanest_host_now": cleanest_now,
        "best_route_and_hour": best,
        "profiles": prof,
        "candidates": len(routes),
    }

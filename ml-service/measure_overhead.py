"""Measure the router's own per-request footprint with CodeCarbon (TASKS.md P1.5).

Runs the real /route code path (signals + table lookup) in batches of N=1000 under
OfflineEmissionsTracker(country_iso_code="TUN"). CodeCarbon ESTIMATES CPU/RAM power
(no hardware sensors); batches repeat until >= 30 s so the 1 s power sampler sees a
stable load, then total energy / total requests gives the per-request overhead.
Writes artifacts/overhead.json, which app/main.py subtracts from gross savings (NET).
Water overhead is 0: CodeCarbon does not measure water.
"""
import json
import time
from pathlib import Path

from codecarbon import OfflineEmissionsTracker

from app.main import RouteRequest, route

N = 1000
MIN_SECONDS = 30.0
# One prompt per task family so every signal path is exercised.
PROMPTS = [
    "Write a Python function that reverses a linked list",
    "Solve for x: integral of x^2 sin(x) dx, show the steps",
    "Why does a superconductor expel magnetic fields below Tc?",
    "Write a detailed report on urban heat islands, step by step",
    "What is the capital of Tunisia?",
    "Summarise the attached quarterly filing in one sentence",
]

ARTIFACTS = Path(__file__).parent / "artifacts"


def main() -> None:
    tracker = OfflineEmissionsTracker(
        country_iso_code="TUN",  # Tunisia grid carbon intensity
        measure_power_secs=1,
        output_methods=[],  # no CSV; we write artifacts/overhead.json ourselves
        log_level="error",
    )
    tracker.start()
    t0 = time.perf_counter()
    n = 0
    while True:
        for i in range(N):
            route(RouteRequest(prompt=PROMPTS[i % len(PROMPTS)], has_tools=(i % 6 == 5)))
        n += N
        if time.perf_counter() - t0 >= MIN_SECONDS:
            break
    duration = time.perf_counter() - t0
    emissions_kg = tracker.stop()  # kg CO2eq for the whole run
    data = tracker.final_emissions_data
    energy_wh = float(data.energy_consumed) * 1000.0 / n  # kWh -> Wh, per request
    carbon_g = float(emissions_kg) * 1000.0 / n  # kg -> g, per request
    out = {
        "energy_wh": energy_wh,
        "carbon_g": carbon_g,
        "water_ml": 0.0,
        "n_requests": n,
        "duration_s": round(duration, 2),
        "method": "CodeCarbon OfflineEmissionsTracker, CPU/RAM power model (estimate), TUN grid",
    }
    (ARTIFACTS / "overhead.json").write_text(json.dumps(out, indent=2) + "\n")
    print(json.dumps(out, indent=2))


if __name__ == "__main__":
    main()

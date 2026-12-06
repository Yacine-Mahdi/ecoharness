"""Measure the semantic cache's own per-request footprint with CodeCarbon.

  REDIS_URL=redis://localhost:6379/15 uv run --group overhead python measure_cache_overhead.py

Fills one partition to MAX_ENTRIES (the worst case: every lookup scans the full list), then times a
lookup + store per request until >= 30 s, under OfflineEmissionsTracker(country_iso_code="TUN").
Counts the ml-service process (vectorising, cosine, JSON) and the Redis round trip on this machine;
the Redis server's own CPU is not tracked separately (same host, so CodeCarbon's machine-level CPU
estimate includes it). CodeCarbon ESTIMATES CPU/RAM power (no hardware sensors); water is not measured.
Writes artifacts/cache_overhead.json, which app/main.py subtracts whenever the cache is used.
"""
import json
import os
import time
from pathlib import Path

from codecarbon import OfflineEmissionsTracker

from ecoharness.semantic_cache import MAX_ENTRIES, SemanticCache

ARTIFACTS = Path(__file__).parent / "artifacts"
PART = "measure|0.9|none|tools=False"
MIN_SECONDS = 30.0


def main() -> None:
    url = os.environ.get("REDIS_URL", "redis://localhost:6379/15")
    c = SemanticCache(url=url, threshold=0.79)
    assert c.status()["enabled"], "Redis not reachable"
    c.clear()
    for i in range(MAX_ENTRIES):
        c.store(PART, f"Write a Python function number {i} that processes list item {i * 7} quickly", {"route": {}})
    tracker = OfflineEmissionsTracker(country_iso_code="TUN", measure_power_secs=1, output_methods=[], log_level="error")
    tracker.start()
    t0 = time.perf_counter()
    n = 0
    while time.perf_counter() - t0 < MIN_SECONDS:
        p = f"Explain the difference between approach {n} and approach {n + 1} for caching"
        res = c.lookup(PART, p)
        if not res["hit"]:
            c.store(PART, p, {"route": {}})
        n += 1
    duration = time.perf_counter() - t0
    emissions_kg = tracker.stop()
    data = tracker.final_emissions_data
    out = {
        "energy_wh": float(data.energy_consumed) * 1000.0 / n,
        "carbon_g": float(emissions_kg) * 1000.0 / n,
        "water_ml": 0.0,
        "n_requests": n,
        "entries_scanned": MAX_ENTRIES,
        "duration_s": round(duration, 2),
        "latency_ms_mean": round(duration / n * 1000, 3),
        "method": "CodeCarbon OfflineEmissionsTracker, CPU/RAM power model (estimate), TUN grid; lookup over a full partition + store",
    }
    c.clear()
    (ARTIFACTS / "cache_overhead.json").write_text(json.dumps(out, indent=2) + "\n")
    print(json.dumps(out, indent=2))


if __name__ == "__main__":
    main()

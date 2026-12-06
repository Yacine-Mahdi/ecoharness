"""Idle footprint of the compose stack (TASKS.md P1.6).

Samples `podman stats` for all ecoharness containers every 30 s for 10 min with no
requests, converts CPU/RAM to watts with CodeCarbon's power models, and amortises
per request at a stated load. Writes ml-service/artifacts/idle.json.

Models (codecarbon 3.3.3):
  CPU: P = TDP * (0.1 + 0.9 * (load/100)^3)   [machine mode, external/hardware.py]
       load = sum(container CPU%) / host cores; podman CPU% is per-core, so a
       4-core box at 100% on one core is 25% machine load.
  RAM: CodeCarbon DIMM model (external/ram.py) on the containers' total resident GB.
TDP comes from CodeCarbon's lookup; unknown CPUs fall back to 4 W/thread (stated).
PUE = 1.0: this runs on a dev machine, not a datacenter.
Carbon factor = CodeCarbon's TUN grid factor, taken from the measured overhead.json
(carbon_g / energy_wh), so idle and overhead use the same source.
Water is NOT estimated: CodeCarbon has no default WUE and we have no cited source.
"""
import json
import os
import re
import subprocess
import time
from pathlib import Path

import psutil
from codecarbon.core.cpu import TDP
from codecarbon.external.ram import RAM

PODMAN = os.getenv("PODMAN_CMD", "distrobox-host-exec podman")
SAMPLES = 20
INTERVAL_S = 30
LOAD_RPS = float(os.getenv("IDLE_LOAD_RPS", "1"))  # stated assumption: 1 request/s
ARTIFACTS = Path(__file__).parent / "ml-service" / "artifacts"


def to_gb(mem: str) -> float:
    # "12.3MiB / 15.6GiB" -> used part, in GB
    used = mem.split("/")[0].strip()
    v, unit = float(re.match(r"[\d.]+", used).group()), used[len(re.match(r"[\d.]+", used).group()):]
    return v * {"B": 1e-9, "kB": 1e-6, "KiB": 1024 / 1e9, "MB": 1e-3, "MiB": 1024**2 / 1e9,
                "GB": 1, "GiB": 1024**3 / 1e9}[unit]


def main() -> None:
    cores = psutil.cpu_count()
    tdp = TDP().tdp  # W; CodeCarbon generic fallback = 4 W/thread if model unknown
    ram_model = RAM()
    overhead = json.loads((ARTIFACTS / "overhead.json").read_text())
    cif_g_per_wh = overhead["carbon_g"] / overhead["energy_wh"]  # CodeCarbon TUN factor

    rows = []
    for i in range(SAMPLES):
        out = subprocess.run(
            PODMAN.split() + ["stats", "--no-stream", "--format", "{{.Name}}\t{{.CPUPerc}}\t{{.MemUsage}}"],
            capture_output=True, text=True, check=True).stdout
        cpu_sum, mem_gb = 0.0, 0.0
        per = {}
        for line in out.strip().splitlines():
            name, cpu, mem = line.split("\t")
            if "ecoharness" not in name:
                continue
            c = float(cpu.rstrip("%"))
            g = to_gb(mem)
            per[name] = {"cpu_pct": c, "mem_gb": round(g, 3)}
            cpu_sum += c
            mem_gb += g
        load = cpu_sum / cores  # machine-wide fraction
        p_cpu = tdp * (0.1 + 0.9 * (load / 100) ** 3)
        p_ram = ram_model._calculate_ram_power(mem_gb)
        rows.append({"t_s": i * INTERVAL_S, "containers": per,
                     "machine_load_pct": round(load, 3), "p_cpu_w": p_cpu, "p_ram_w": p_ram})
        if i < SAMPLES - 1:
            time.sleep(INTERVAL_S)

    duration_h = SAMPLES * INTERVAL_S / 3600
    p_avg = sum(r["p_cpu_w"] + r["p_ram_w"] for r in rows) / len(rows)
    energy_wh = p_avg * duration_h
    out = {
        "samples": len(rows), "interval_s": INTERVAL_S, "duration_min": SAMPLES * INTERVAL_S / 60,
        "host_cores": cores, "tdp_w": tdp, "pue": 1.0,
        "avg_power_w": round(p_avg, 3),
        "avg_cpu_power_w": round(sum(r["p_cpu_w"] for r in rows) / len(rows), 3),
        "avg_ram_power_w": round(sum(r["p_ram_w"] for r in rows) / len(rows), 3),
        "energy_wh_10min": round(energy_wh, 4),
        "carbon_g_10min": round(energy_wh * cif_g_per_wh, 4),
        "carbon_factor_g_per_wh": cif_g_per_wh,
        "assumed_load_rps": LOAD_RPS,
        "idle_wh_per_request": p_avg / 3600 / LOAD_RPS,
        "idle_carbon_g_per_request": p_avg / 3600 / LOAD_RPS * cif_g_per_wh,
        "water": "not estimated: no cited WUE source (CodeCarbon has no default)",
        "method": "podman stats idle 10 min; CodeCarbon CPU cubic load model + DIMM RAM model; TUN grid",
        "rows": rows,
    }
    (ARTIFACTS / "idle.json").write_text(json.dumps(out, indent=2) + "\n")
    print(json.dumps({k: v for k, v in out.items() if k != "rows"}, indent=2))


if __name__ == "__main__":
    main()

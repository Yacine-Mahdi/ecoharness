#!/usr/bin/env bash
# Rebuild artifacts/ from the raw dataset. Run from ml-service/: ./build_artifacts.sh ../data/master_environmental_dataset.csv
set -euo pipefail
CSV=${1:-../data/master_environmental_dataset.csv}
mkdir -p artifacts
uv run python -m ecoharness.clean "$CSV" artifacts/clean.parquet
uv run python -m ecoharness.router_core artifacts/clean.parquet artifacts
uv run python -m ecoharness.build_table artifacts/routes.parquet artifacts/route_table.json
uv run python -m ecoharness.evaluate artifacts/routes.parquet artifacts
rm -f artifacts/clean.parquet

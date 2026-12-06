"""Footprint estimator for models NOT in the dataset (TASKS.md 10).

Features: generation time (output tokens / tokens-per-s), TTFT, Size category, host CIF/PUE,
Hardware, Host. Targets: energy_wh, carbon_g, water_ml (log1p, gradient-boosted trees).

Validation: GroupKFold by base model (parenthesised reasoning-effort stripped), so no
model appears in both train and test — the estimator must generalise to unseen models,
not memorise seen ones. Metrics: MAPE and R2 per target, averaged over folds.

  python -m ecoharness.footprint_model artifacts/routes.parquet artifacts
Writes models/footprint_est.joblib, artifacts/footprint_metrics.json and artifacts/footprint_domain.json.
Predictions are estimates for unseen models; every measured number still comes from the dataset.
"""
import json
import re
import sys
from pathlib import Path

import joblib
import numpy as np
import pandas as pd
from sklearn.compose import ColumnTransformer
from sklearn.ensemble import HistGradientBoostingRegressor
from sklearn.metrics import mean_absolute_percentage_error, r2_score
from sklearn.model_selection import GroupKFold
from sklearn.pipeline import make_pipeline
from sklearn.preprocessing import OneHotEncoder
from ecoharness.router_core import SIZE_ORDER
NUM = ["gen_time_s", "ttft_s", "size_rank", "CIF", "PUE"]  # CIF/PUE: host grid + efficiency, from the dataset

TARGETS = ["energy_wh", "carbon_g", "water_ml"]
CAT = ["Hardware", "Host"]


def features(df: pd.DataFrame) -> pd.DataFrame:
    x = df.copy()
    x["gen_time_s"] = x["tokens"] / x["tokens_per_s"]
    x["size_rank"] = x["Size"].map(SIZE_ORDER).fillna(2)  # unknown size -> Medium
    return x


def base_model(route_id: str) -> str:
    return re.sub(r"\s*\([^)]*\)", "", route_id).strip()


def domain(x: pd.DataFrame) -> dict:
    """Input domain the estimator was trained on: valid hosts (with their latest CIF/PUE from the
    dataset), hardware, sizes, and numeric ranges. /estimate flags inputs outside it."""
    last = x.sort_values("route_id").groupby("Host")[["CIF", "PUE"]].last()
    return {
        "hosts": {h: {"CIF": float(r.CIF), "PUE": float(r.PUE),
                      "hardware": sorted(x.loc[x["Host"] == h, "Hardware"].unique().tolist())}
                  for h, r in last.iterrows()},
        "sizes": list(SIZE_ORDER),
        "ranges": {c: [float(x[c].min()), float(x[c].max())] for c in ("tokens", "tokens_per_s", "ttft_s", "gen_time_s")},
    }


def build_estimator():
    # Trees beat Ridge here (GroupKFold MAPE 0.37 vs 0.53 on energy): footprint is a
    # nonlinear function of generation time and hardware, and 164 rows is too few for
    # a linear model to generalise across 51 model groups.
    pre = ColumnTransformer([("cat", OneHotEncoder(handle_unknown="ignore"), CAT)],
                            remainder="passthrough")
    # log1p target: footprint spans ~3 orders of magnitude across models
    return make_pipeline(pre, HistGradientBoostingRegressor(
        max_iter=200, learning_rate=0.08, max_depth=3, random_state=42))


def main() -> None:
    routes = pd.read_parquet(sys.argv[1])
    out_dir = Path(sys.argv[2])
    x = features(routes)
    groups = x["route_id"].map(base_model)
    gkf = GroupKFold(n_splits=5)
    metrics = {t: {"mape": [], "r2": []} for t in TARGETS}
    for tr, te in gkf.split(x, groups=groups):
        for t in TARGETS:
            m = build_estimator()
            m.fit(x.iloc[tr][NUM + CAT], np.log1p(x.iloc[tr][t]))
            pred = np.expm1(m.predict(x.iloc[te][NUM + CAT]))
            pred = np.clip(pred, 0, None)
            metrics[t]["mape"].append(float(mean_absolute_percentage_error(x.iloc[te][t], pred)))
            metrics[t]["r2"].append(float(r2_score(x.iloc[te][t], pred)))
    report = {t: {"mape_mean": round(float(np.mean(v["mape"])), 3),
                  "r2_mean": round(float(np.mean(v["r2"])), 3),
                  "n_groups": int(groups.nunique()), "n_rows": len(x)}
              for t, v in metrics.items()}
    # final model on all rows, for predicting unseen models
    final = {}
    for t in TARGETS:
        m = build_estimator()
        m.fit(x[NUM + CAT], np.log1p(x[t]))
        final[t] = m
    models = Path(__file__).parent / "models"
    models.mkdir(exist_ok=True)
    joblib.dump(final, models / "footprint_est.joblib")
    (out_dir / "footprint_domain.json").write_text(json.dumps(domain(x), indent=2) + "\n")
    (out_dir / "footprint_metrics.json").write_text(json.dumps(report, indent=2) + "\n")
    print(json.dumps(report, indent=2))


if __name__ == "__main__":
    main()

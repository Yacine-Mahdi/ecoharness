# Handoff for omp: what to build

Read `AGENTS.md` first (setup, conventions, hard rules, data caveats).

Done and working: `ml-service/` (cleaning, decision graph, constrained search, route table, keyword
classifier, FastAPI `/route`, `/graph`, `/summary`, tests). `api/` and `web/` build and run but are thin.
Deadline: submission Sunday 08:00. Demo first, extras after.

Rules (from the team brief):
- Never call an LLM inside the router. Never hardcode a footprint or saving figure: everything comes from the dataset.
- Do not add a prompt optimizer/rewriter. The decision stays a graph search, not a trained "best model" classifier.
- Report NET savings (after router overhead) in Wh, gCO2e, mL water.
- Any new external data/model/API goes in `DATA_SOURCES.md`.

## P0: working demo (do first)
1. `docker compose up --build` end to end; fix anything that breaks. Check `POST localhost:3001/route`.
2. web: decision-graph view from `GET /graph` (nodes: task, benchmark, route, host, hardware). Highlight the chosen route. Any lib (react-flow, d3).
3. web: savings waterfall (baseline, after routing, after overhead) in Wh / gCO2e / mL, plus Pareto list from `pareto` in the `/route` response.
4. web: inputs for quality floor (0.8/0.9/0.95) and max TTFT (none/10/30 s), already supported by the API.

## P1: proof (1-2 h total, time-boxed)
5. Router overhead: wrap `/route` in ml-service with CodeCarbon (`uv sync --group overhead`).
   Measure N=1000 requests with `OfflineEmissionsTracker(country_iso_code="TUN")`, divide by N, return
   `overhead` in the response and subtract from savings (net). Say on the slide CodeCarbon estimates on CPU.
6. Idle footprint: measure `docker stats` CPU/RAM for all containers idle for 10 min, convert with
   CodeCarbon's power model, amortise per request at a stated load. One slide.
7. Persist `overheadCarbonG`/`overheadEnergyWh` in `RouteLog` (`api/src/router/router.service.ts`).
8. Org dashboard page from `GET /usage/totals`.

## P2: if time
9. Run `uv run --group train python -m ecoharness.train_signals` on a laptop with internet. Commit
   nothing from `models/` if it's big; report macro-F1 and length MAE on a slide.
10. Footprint estimator for models not in the dataset: features = output tokens / tokens-per-s + TTFT,
    size, hardware, host. GroupKFold by model (no model in train and test). Metric MAPE/R2.
11. GAR baselines on the same table: smallest model, accuracy-max; already have largest (baseline) and carbon-only GAR.

## Context gate (done, small follow-ups if time)
12. Tune `THRESHOLD` in `ml-service/ecoharness/context_gate.py` on 5-10 real file + prompt pairs; report kept/dropped accuracy.
13. Optional: convert input tokens saved to Wh only with a cited per-input-token source (add to DATA_SOURCES.md); otherwise keep reporting tokens.

## Evaluation (done; UI/slides follow-ups)
14. Plot `ml-service/artifacts/pgr_curve.csv` (x = energy share of baseline, y = PGR) for a slide and the UI, with the random line from (x_weak, 0) to (1, 1). APGR 0.94 vs 0.50.
15. Show `baselines.csv` as one table: baseline, random feasible, GAR, EcoHarness, oracle footprint.
16. Per-prompt oracle needs a labelled prompt set (task + acceptable answer). Only if time.

## Submission checklist
- [ ] Public GitHub repo  - [ ] README run steps work  - [ ] lockfiles committed (uv.lock, pnpm-lock.yaml)
- [ ] LICENSE  - [ ] `docker compose up` works  - [ ] demo video  - [ ] slides  - [ ] DATA_SOURCES.md complete

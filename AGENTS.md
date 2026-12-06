# AGENTS.md

Guide for coding agents working on EcoHarness.
Deadline: submission Sunday 6 Dec 08:00 (Africa/Tunis). A working `docker compose up` demo beats any extra feature.

## What this is
A pre-route, sustainability-aware LLM router. Before any LLM is called, it picks the model, reasoning
effort and host that minimise energy, carbon and water, subject to a quality floor and a TTFT limit,
and reports savings against a fixed baseline: GPT-5 (high), the most capable model in the dataset.
A second baseline, the popular default `GPT-5 (medium)` (the GPT-5 API's default reasoning effort,
`DEFAULT_ROUTE` in `router_core.py`), is reported next to it: route table `default`, API
`default_baseline` / `net_savings_vs_default`, ledger `default*` columns. Savings vs it can be negative
(8 fallback entries keep GPT-5 high); report that, never hide it.
"ML predicts, the graph decides": small models predict task and output length; a constrained search
over the dataset decides. The search is precomputed into `ml-service/artifacts/route_table.json`.

## Layout
```
ml-service/            FastAPI, Python 3.12, uv
  ecoharness/          clean.py, router_core.py, build_table.py, signals.py, train_signals.py
  ecoharness/context_gate.py  drops off-topic parts of an attached file (TF-IDF, no LLM)
  ecoharness/budget.py        org budgets: shadow-price pick over feasible Pareto routes + dual update (GAR-PD idea)
  ecoharness/semantic_cache.py  Redis semantic cache: char n-gram cosine + content-word guard; no Redis -> runs without it
  ecoharness/cache_eval.py      hit rate / wrong-hit rate on eval/cache_prompts.json -> artifacts/cache_eval.json (sets threshold)
  measure_cache_overhead.py     CodeCarbon cost of one lookup + store -> artifacts/cache_overhead.json
  ecoharness/grid_sim.py      Perspective demo: SIMULATED 24 h grid shapes anchored to dataset CIF (not used by /route)
  ecoharness/evaluate.py      baselines (popular default, random feasible, GAR, oracle footprint) + PGR/APGR curve
  app/main.py          /health, /route (optional `context` = file text), /graph, /summary, /estimate, /estimate/options, /perspective (simulated grid demo)
  artifacts/           route_table.json, graph.json, comparison.csv, summary.csv (committed, prebuilt)
  build_artifacts.sh   rebuild artifacts from data/master_environmental_dataset.csv
  tests/               pytest
api/                   NestJS 11 + Prisma 6 + PostgreSQL, pnpm
  src/router/          POST /route, GET /graph, GET /summary (proxies ml-service, writes RouteLog)
  src/usage/           GET /usage/totals (ledger aggregates, simulated rows excluded)
  src/budget/          POST /orgs, GET /orgs/:id, POST /orgs/:id/simulate, POST /orgs/:id/reset
  prisma/schema.prisma RouteLog, Org models
web/                   Next.js 16 static export (output: 'export'), served by nginx. UI only.
data/                  master_environmental_dataset.csv (72 MB, committed; source of every number)
docs/EDA_FINDINGS.md   data findings and offline results
docker-compose.yml     db, redis (cache, optional), ml-service (:8000), api (:3001), web (:3000)
```

## Setup, run, test
Whole stack:
```bash
docker compose up --build        # web :3000, api :3001/docs, ml-service :8000/docs
```
ml-service:
```bash
cd ml-service
uv sync --group dev
uv run uvicorn app.main:app --reload --port 8000
uv run pytest -q
./build_artifacts.sh ../data/master_environmental_dataset.csv   # only if routing logic or data changes
```
api (needs Postgres and ml-service running):
```bash
cd api
pnpm install
export DATABASE_URL=postgresql://eco:eco@localhost:5432/ecoharness ML_SERVICE_URL=http://localhost:8000
pnpm prisma db push && pnpm prisma generate
pnpm start:dev
```
web:
```bash
cd web
pnpm install
NEXT_PUBLIC_API_URL=http://localhost:3001 pnpm dev
pnpm build    # must succeed: static export to out/
```
Before you finish a change: `uv run pytest -q`, `pnpm build` in `api/` and `web/`.
After you add a dependency, commit the updated `uv.lock` / `pnpm-lock.yaml` (the Dockerfiles use frozen installs).

## Conventions
- Business logic lives in ml-service (decisions) and api (ledger, auth, rate limiting). `web/` only renders. No Next.js API routes.
- web talks only to api (`NEXT_PUBLIC_API_URL`), never directly to ml-service.
- Footprint units everywhere: `energy_wh`, `carbon_g` (gCO2e), `water_ml` (site + source). Quality is the task benchmark as a 0-1 share, or the Intelligence Index for `general`.
- Route fields come from `route_table.json`: `route_id, Host, Hardware, reasoning_effort, quality, energy_wh, carbon_g, water_ml, *_std, ttft_s`. Keep the names snake_case end to end.
- Prisma schema changes: edit `schema.prisma`; the container runs `prisma db push` on start.
- Every technical choice should be defensible in one line (README "Architecture" table). Add a line when you add a service or a library.

## Hard rules (do not change)
- Never call an LLM inside the router. Task detection = keywords or TF-IDF + logistic regression.
- The decision is a constrained search over the dataset, not a trained "best model" classifier.
- No prompt optimizer or rewriter.
- Keep NestJS as the main API.
- Every footprint, quality and latency number comes from `master_environmental_dataset.csv`. Never hardcode or invent a figure, including savings and overhead.
- Report NET savings (after router overhead, measured with CodeCarbon) vs the baseline, in Wh, gCO2e and mL water. State that CodeCarbon estimates on CPU.
- Any external dataset, model or API goes in `DATA_SOURCES.md` with its licence.
- Any model trained across models (e.g. a footprint estimator) is validated with GroupKFold by model: no model in both train and test.

## Data caveats (get these wrong and the jury will catch it)
- **Footprint data is frozen after 2026-05-18.** Later rows are identical daily copies. The "latest" numbers are the 2026-05-18 measurement. No trend or forecast claims on 2026 data.
- **Intelligence Index was rebased around 2026-01-06** (GPT-5 high 68 to 44). Never compare or plot index values across that date. The router only compares within one 7-day window, as a ratio to the same-day baseline.
- **Extra Long (2000 tokens) only exists 2026-04-13 to 2026-07-07.** Team decision: the router caps at Long (1500 tokens). Predictions above map to Long.
- **CIF is not constant per host over time**: AWS/Anthropic 0.385 to 0.300 and Azure 0.3528 to 0.340 on 2025-10-26. Use each row's own CIF, PUE, WUE.
- **Energy is not linear in tokens.** Interpolate between a model's measured lengths (300/1000/1500); never extrapolate outside them (10 routes have only 1-2 lengths).
- **Uncertainty is large** (Std Combined / Mean Combined: median 21% over all rows, 28% on the latest snapshot, max 166%; quote "about 20 to 30% of the mean"). Routing uses mean + 1 std; each table entry flags whether the saving exceeds 1 sigma.
- Raw CSV quirks handled by `clean.py`: "76%" strings, "--", "1,079", ContextWindow "128k"; DeepSeek-hosted duplicate rows (disambiguated by `route_id`). Don't use HumanEval, AIME 2024, Math 500, MMLU-Pro, Chatbot Arena (79-100% empty).
- **Do not claim EcoHarness beats GAR on savings.** On this data a carbon-only GAR picks the same route in 21/21 cells (impacts are near-collinear). The claim is: GAR's idea on 61 commercial routes, plus reasoning-effort and host routing, water, uncertainty, explainable graph.

## Evaluation and citations
`python -m ecoharness.evaluate artifacts/routes.parquet artifacts` writes `baselines.csv`, `pgr_curve.csv`,
`apgr.csv`. PGR/APGR is adapted from RouteLLM: integrated over energy share of the baseline, not share of
strong-model calls; say so when quoting it. There is no per-prompt oracle (no correctness labels).
Cite papers only with the figures and conditions in `REFERENCES.md`; never present a paper's number as ours.

## Context gate (attached files)
`POST /route` accepts `context` (file text). `context_gate.py` chunks it (~150 words), scores each chunk
against the prompt with TF-IDF cosine, and returns `kept_context`: only chunks with score >= 0.08.
If no chunk passes, the file is `off_topic` and nothing from it is sent. Send `kept_context`, never the
raw file, to the LLM. Limits: lexical matching misses synonyms (a prompt with no word in common with
the file can drop a relevant file); threshold is untuned. Input-token savings are reported as tokens
only: the dataset has no per-input-token energy, so do not convert them to Wh/gCO2e/mL without a cited
source added to DATA_SOURCES.md. This is the brief's "context compression" stretch goal, kept minimal.

## Footprint estimator (models not in the dataset)
`POST /estimate` (ml-service, proxied by the api) loads `ecoharness/models/footprint_est.joblib`. Inputs: host
(must be a dataset host; its CIF/PUE come from `artifacts/footprint_domain.json`), hardware, size, tokens/s,
TTFT, output tokens. Output: estimate + band = +/- GroupKFold MAPE, and `outside_training_range` flags.
Always label results as estimates. Never feed them into routing or savings: those use measured rows only.
If you retrain (`python -m ecoharness.footprint_model artifacts/routes.parquet artifacts`), commit the
joblib, `footprint_metrics.json` and `footprint_domain.json` together.

## Semantic cache (Redis)
`/route` looks the prompt up in Redis (`REDIS_URL`) within partition task|floor|ttft|tools. Hit = cosine
(char 3-5-gram hashing) >= threshold from `artifacts/cache_eval.json` AND same content words
(`same_content`). On a hit the cached route is reused and the client serves the cached answer (stored with
`POST /cache/answer`), so the saving is the routed footprint. Cache overhead (`cache_overhead.json`) is
subtracted on every lookup. Never cache requests with `context` or `budget`; the api disables the cache for
`?log=false` and simulations. Redis down = `cache.enabled: false`, 30 s back-off, never an error.
Quote the hit rate only with its condition (team-written synthetic set, 47% repeats); no vendor figures.
Redis is pinned to 7.2 (BSD-3); 7.4+ is RSALv2/SSPL.

## Organisation budgets
`POST /route` with `org_id`: the api reads the org's budget, shadow prices and this month's spend from the
ledger and sends them as `budget` to ml-service. `budget.py` picks from the entry's feasible Pareto routes
(quality floor and TTFT stay hard), returns the next shadow prices, and the api stores them on `Org`.
Budget guard: when the pick could overrun what is left, take the greenest feasible route (never refuse).
Without `org_id` routing is unchanged. Do not describe it as carbon-aware scheduling or renewable-aware
routing: the dataset has one constant factor per host, no hourly grid data. Cite GAR-PD as the idea.
Known limit: the price update is a read-then-write, so concurrent requests of one org can race (fine for the demo).

## Perspective demo (simulated grid, planned extension)
`POST /perspective` (ml-service, proxied by the api) and the `/perspective/` page: `grid_sim.py` gives each host a
made-up 24 h intensity shape scaled so its daily mean equals the route's own dataset CIF (`carbon_g / energy_wh`),
then picks the (feasible route, hour) with the least carbon within `max_delay_h`. Every response carries
`simulated: true` and the disclaimer. Never feed it into `/route`, savings, the ledger, the dashboard or any
reported figure; always call it simulated in the UI, README and slides.

## Where things stand
Done: semantic cache (Redis, measured hit rate and overhead), second baseline (popular default GPT-5 medium) in evaluation, API, ledger and UI, data cleaning, decision graph, constrained search, route table (189 entries), trained TF-IDF + logistic-regression classifier with keyword fallback, length regressor, context gate, evaluation (baselines, PGR/APGR), footprint estimator (GroupKFold), CodeCarbon router overhead (`artifacts/overhead.json`), idle footprint (`artifacts/idle.json`), FastAPI service with tests, NestJS ledger with overhead, org carbon/water budgets (shadow price) with `/budget/` page, Next.js playground (waterfall, Pareto, graph), dashboard, evaluation page, compose file.
Open: clean-cache `docker compose up` check on a laptop, demo video and slides links in README.

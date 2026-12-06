<p align="center"><img src="docs/img/logo.png" alt="EcoHarness: route before you generate" width="420"></p>

# EcoHarness

A pre-route, sustainability-aware LLM router (MindShift 3.0, GDSC ENET'Com).
Before any LLM is called, EcoHarness picks the model, reasoning effort and host that minimise
energy, carbon and water, subject to a quality floor and a latency limit. It reports the saving
against a fixed baseline (GPT-5 at high reasoning, the most capable model in the dataset).

**ML predicts, the graph decides.** Small models predict the task and the output length.
A constrained search over a decision graph built from `master_environmental_dataset.csv` makes the
decision. The search is precomputed offline into a lookup table, so the router never calls an LLM.

## Results (offline, 7 tasks x 3 output lengths, quality floor 90% of baseline)
| vs GPT-5 (high) | Energy | Carbon | Water | Quality kept |
|---|---|---|---|---|
| EcoHarness | -87.0% (17.8 Wh/query) | -88.3% (6.1 gCO2e) | -89.3% (84 mL) | 95.1% |

| Policy (90% quality floor, mean of 21 cells) | Energy saved | Carbon saved | Water saved | Quality kept |
|---|---|---|---|---|
| Random route that meets the floor | 59.2% | 57.7% | 57.7% | 96% |
| GAR (carbon-only) | 87.0% | 88.3% | 89.3% | 95% |
| EcoHarness | 87.0% | 88.3% | 89.3% | 95% |
| Oracle footprint (means known exactly) | 87.1% | 88.3% | 89.3% | 95% |

### Second baseline: a popular default (GPT-5 medium)
GPT-5 (high) is the strongest case for savings. A fairer comparison is what most apps actually run:
**GPT-5 at medium reasoning effort**, which is what you get when you call the GPT-5 API without setting
`reasoning_effort` (OpenAI documents `medium` as the default:
[reasoning guide](https://developers.openai.com/api/docs/guides/reasoning)). It is in the latest snapshot
(route `GPT-5 (medium)`, Azure). The quality floor stays relative to GPT-5 (high).

| vs GPT-5 (medium), 90% floor, mean of 21 cells | Energy | Carbon | Water | Quality vs default |
|---|---|---|---|---|
| EcoHarness, gross | -76.3% (8.44 Wh/query) | -78.6% (2.96 gCO2e) | -80.3% (41.2 mL) | 100.0% |
| Router overhead + idle (as above) | 0.0046 Wh | 0.0026 g | not measured | |
| **EcoHarness, net** | **8.44 Wh** | **2.96 gCO2e** | 41.2 mL gross | |

Savings are about half of those vs GPT-5 (high) in absolute terms. In 8 of the 189 table entries
(math and long-context at a 95% floor with a TTFT limit) no lighter route meets the floor, the router keeps
GPT-5 (high), and it uses **more** than the default: the API returns a negative `net_savings_vs_default`
and the UI says so. Sources: `summary.csv` (`*_vs_default`), `baselines.csv` (`*_reduction_vs_default_pct`).

Quality-gap recovered (PGR, adapted from RouteLLM): APGR = 0.94 for EcoHarness vs 0.50 for a random
weak/strong mix. At a 90% floor the router recovers 90% of the quality gap for 13% of the baseline's energy
(`ml-service/artifacts/pgr_curve.csv`).

### Net of the router's own footprint
The router's footprint is measured, not assumed (CodeCarbon estimates CPU/RAM power with a model; it
has no hardware sensors and no water figure).
| Per request | Energy | Carbon | Water |
|---|---|---|---|
| Gross saving vs GPT-5 (high), mean of 21 cells | 17.79 Wh | 6.14 gCO2e | 84.4 mL |
| Router overhead (`ml-service/measure_overhead.py`, 198,000 routed requests, TUN grid) | 0.0000011 Wh | 0.0000006 g | not measured |
| Idle stack amortised at 1 request/s (`measure_idle.py`, 10 min, upper bound) | 0.0046 Wh | 0.0026 g | not measured |
| **Net saving** | **17.79 Wh (-87.0%)** | **6.14 gCO2e (-88.3%)** | 84.4 mL gross (-89.3%) |

Even with the idle stack charged to it, the router costs about 1/3,900 of the energy and 1/2,400 of the carbon it saves.
Sources: `ml-service/artifacts/overhead.json`, `ml-service/artifacts/idle.json`, `ml-service/artifacts/summary.csv`.

A carbon-only router (GAR) picks the same route in 21/21 cells on this data, so we do not claim to
beat GAR on savings; see `docs/EDA_FINDINGS.md`. What EcoHarness adds is listed under Related work.

## Semantic cache (Redis, stretch goal)
If almost the same prompt was routed before, the earlier answer is reused and **no model runs**: the saving
is the routed model's whole footprint, from the dataset. No LLM and no downloaded embedding model:
prompts are compared with character 3-5-gram hashing vectors (cosine), only within the same detected task,
quality floor, latency limit and tools flag. A **content-word guard** also requires the same key words, so
"sorts a linked list" never reuses "reverses a linked list". Requests with a file or an org budget are
never cached. If Redis is down, routing carries on without the cache (tested: `tests/test_cache.py`).

Measured on our own prompt set (`ml-service/eval/cache_prompts.json`: 72 team-written prompts in 40 intent
groups, with look-alike "hard negatives"; synthetic, not real traffic). Threshold tuned on the dev half,
reported on the test half, 20 random orders (`python -m ecoharness.cache_eval`, `artifacts/cache_eval.json`):

| Test half (38 prompts, 47% repeat an earlier intent) | Hit rate | Wrong hits | Repeats caught |
|---|---|---|---|
| Cosine >= 0.79 + content-word guard (shipped) | 26.3% | 0% | 56% |
| Cosine >= 0.79 alone | 44.2% | 24.4% | 71% |

The guard halves the hits but removes every wrong reuse on this set. The hit rate depends on how often
users repeat themselves, so it is **not** a forecast; no vendor figure is quoted.

Cost: one lookup over a full partition (500 entries) + store = **0.000072 Wh, 0.000040 gCO2e** per request
(`measure_cache_overhead.py`, CodeCarbon CPU estimate, TUN grid, 1,363 requests; water not measured), 22 ms.
It is subtracted from every request that uses the cache, hit or miss. One hit on the average route saves
2.70 Wh (mean EcoHarness route, `baselines.csv`), so the cache pays for itself above a 0.003% hit rate.
Illustration only: at the test-set hit rate, the cache would save a further 0.71 Wh, 0.22 gCO2e and 2.7 mL
per request on top of routing. The Redis container's idle footprint is not yet in `idle.json` (re-run
`measure_idle.py`; it picks up every `ecoharness-*` container).

## Related work
- **RouteLLM** (Ong et al., arXiv:2406.18665) routes between one strong and one weak model; up to 3.66x
  cost saving at 95% of GPT-4 quality on MT Bench, and its router adds at most 0.4% of GPT-4 generation cost.
  We adapt its PGR/APGR metric to energy.
- **Chain Routing** (Wheeler et al., KONVENS 2025) cuts emissions 39% vs the strongest single model while
  gaining 3.3% quality, and finds a reasoning-distilled model costs 35% more from ~3x more output tokens.
  This supports routing reasoning effort and output length.
- **GAR** (Sheshanarayana et al., arXiv:2605.11603): carbon-only routing; our reimplemented baseline.
  Its GAR-PD variant holds a carbon budget with a primal-dual shadow price; our org budgets build on that idea
  (see "Organisation budgets").
- EcoHarness adds: 61 commercial routes, reasoning effort and host as routing dimensions, energy + carbon +
  water, uncertainty-aware routing, an explainable decision graph. Full citations: `REFERENCES.md`.

## Organisation budgets (shadow price, after GAR-PD)
An organisation sets a monthly carbon budget (gCO2e), a water budget (mL) and the requests it expects
in the month N. Each request then takes the best quality the budget can afford:
- Candidates are the table entry's feasible Pareto routes, so the quality floor and TTFT limit stay hard.
- The router minimises `-q/q_base + lambda_c * c/c_base + lambda_w * w/w_base` (c, w = mean + 1 std).
  lambda = 0: budget not binding, highest-quality route on the frontier. Large lambda: the lowest-footprint route.
- After each request: `lambda <- max(0, lambda + eta * (spend - B/N) / (B/N))`. lambda rises while the org
  spends faster than its pace and falls when it spends slower (eta = 0.5 by default).
- Budget guard: if the pick could overrun what is left of the month's budget, the router takes the greenest
  feasible route. It never refuses a request, so spend can still pass 100% when even the greenest routes cost
  more than what is left. The page shows that in red.
- State lives in the NestJS ledger (`Org` table, `RouteLog.orgId`, spend per calendar month, UTC); the
  decision runs in ml-service (`ecoharness/budget.py`, a loop over at most 8 routes, no LLM, no search).
- Budgets, N and eta are policy inputs, not data. Every footprint and quality figure still comes from the dataset.
- Demo: `/budget/` creates an org, simulates requests from a fixed prompt mix (rows flagged `simulated`, kept
  out of the dashboard totals) and shows the gauges, the shadow prices and carbon per request.
- API: `POST /orgs`, `GET /orgs/:id`, `POST /orgs/:id/simulate {n}`, `POST /orgs/:id/reset`, and
  `POST /route` with `org_id`.

One demo run (150 gCO2e and 2,200 mL for 100 expected requests, then 20 more): 161.6 gCO2e and 2,167 mL
over 120 requests, vs 752.2 gCO2e and 10,217 mL on the baseline. Mean quality kept: 97% of the baseline.
The first 100 requests stayed under budget; the last 20 ran on the budget guard.

## Future work: renewable-aware routing (Perspective demo, simulated data)

**Simulated grid profiles, not measured data; shows the planned extension.** The dataset has one carbon
factor (CIF) per host and no hourly or renewable data, so the router does not do this today and no reported
figure uses it. The `/perspective/` page shows the mechanism we would ship with real hourly grid data:

1. Give each host's region a 24 h carbon-intensity curve. In the demo the *shape* is made up (solar-heavy:
   clean at midday; wind-heavy: clean at night; gas or coal: nearly flat), and each curve is rescaled so its
   daily mean equals the host's real dataset CIF (`ml-service/ecoharness/grid_sim.py`).
2. Keep the router's decision set: the chosen route and the Pareto routes that already meet the quality
   floor and TTFT limit. Energy per request is the dataset value.
3. Pick the (route, hour) that minimises `energy_wh x intensity(host, hour)` within the time the request may
   wait (`POST /perspective`, read-only: no cache, no ledger, no change to `/route` or the savings).

To make it real: replace the simulated shapes with hourly intensity per data-centre region from a grid-data
API, and add that source with its licence to `DATA_SOURCES.md`. Limit: the host is fixed per model in the
dataset, so "move to a cleaner cloud" means "pick another feasible model on that cloud".

## Status of the ML signals
- Task detection in the running service: the shipped TF-IDF + logistic-regression classifier
  (`ml-service/ecoharness/models/task_clf.joblib`), trained on Dolly-15k, GSM8K and MBPP. Macro-F1 is
  0.820 vs 0.406 for the keyword fallback on the same 1,793-prompt stratified holdout.
- Output length uses the shipped TF-IDF + Ridge regressor: 51-token MAE (median baseline: 62) and 0.992
  length-category accuracy. Both metrics are in `ml-service/artifacts/signals_metrics.json`; keyword and
  heuristic fallbacks remain in `ml-service/ecoharness/signals.py` if the model files are absent.
- Footprint estimator for models outside the dataset (`footprint_model.py`), GroupKFold by model,
  51 models: R2 0.75 energy / 0.81 carbon / 0.74 water, MAPE 37% / 43% / 41%
  (`ml-service/artifacts/footprint_metrics.json`). Served by `POST /estimate` and the "Estimate a model
  not in the dataset" box on `/evaluation/`: give host, hardware, size, tokens/s, TTFT and output length,
  get energy/carbon/water with a band of +/- the MAPE above. Host CIF/PUE come from the dataset; inputs
  outside the training range are flagged (`artifacts/footprint_domain.json`). Results are labelled as
  estimates, and the router never decides on them: it routes only on measured dataset rows.

## Screenshots
| Landing | Playground | Evaluation |
|---|---|---|
| ![Landing](docs/img/landing.png) | ![Playground](docs/img/playground.png) | ![Evaluation](docs/img/evaluation.png) |

Organisation budget (`/budget/`): ![Budget](docs/img/budget.png)

Footprint estimator (`/evaluation/`): ![Estimator](docs/img/estimator.png)

Pages: `/` (product page), `/playground/` (route a prompt), `/dashboard/` (usage ledger), `/budget/` (org carbon/water budget), `/evaluation/` (offline results).
Every number on every page comes from the API, which reads the dataset.

## Demo and slides
- Demo video: TODO link
- Slides: TODO link

## Run
```bash
docker compose up --build
```
- Web UI: http://localhost:3000 (playground at /playground/)
- API + Swagger: http://localhost:3001/docs
- ML service: http://localhost:8000/docs

## Rebuild the artifacts from the dataset
The dataset is in `data/master_environmental_dataset.csv`.
```bash
cd ml-service && ./build_artifacts.sh ../data/master_environmental_dataset.csv
```

## Architecture
| Service | Stack | Why |
|---|---|---|
| web | Next.js static export + nginx | UI only; static files keep the container's idle footprint tiny |
| api | NestJS + Prisma + PostgreSQL | Typed modular REST API, Swagger, rate limiting, usage ledger with type-safe migrations |
| ml-service | FastAPI (Python, uv) | ML lives in Python; FastAPI gives typed endpoints with little overhead; uv lockfile for reproducible builds |
| db | PostgreSQL | Durable usage ledger (baseline vs actual footprint per request) and per-org budgets and shadow prices |
| redis + semantic cache | Redis 7.2 (BSD-3), char n-gram cosine (scikit-learn HashingVectorizer) | In-memory store shared across restarts of ml-service; stateless hashing needs no training or download; optional, the router works without it |
| org budgets | Primal-dual shadow price (GAR-PD idea) | Holds a monthly budget with one number per impact, updated in O(1) per request; no retraining, no LLM |

## Data notes
- Footprint values are frozen after 2026-05-18; the "latest" numbers are that measurement.
- Intelligence Index was rebased around 2026-01-06; values are compared only within one window.
- Extra Long (2000 tokens) only exists Apr-Jul 2026: the router caps at Long (1500 tokens).
- Routing uses mean + 1 std (pessimistic) and flags whether each saving exceeds the uncertainty.

## Licence
MIT. Data sources: `DATA_SOURCES.md`.

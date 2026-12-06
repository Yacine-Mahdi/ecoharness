<p align="center"><img src="docs/img/logo.png" alt="EcoHarness: route before you generate" width="420"></p>

# EcoHarness

**A pre-route, sustainability-aware LLM router.** Before any LLM is called, EcoHarness picks the model,
reasoning effort and host that use the least energy, carbon and water while still meeting your quality
floor and latency limit. It then reports the saving, net of its own footprint, against a clearly defined baseline.

MindShift 3.0 (GDSC ENET'Com, IIT Sfax, 5-6 Dec 2026) · Team **Résonance** · Licence MIT

## In one screen

| | |
|---|---|
| **Problem** | Apps send every prompt to the most capable model at high reasoning effort. In the challenge dataset, GPT-5 (high) uses 20.5 Wh, 6.97 gCO2e and 94.6 mL of water per query (mean of 21 task x length cells), even for a short email. |
| **Who it is for** | Developers and organisations that call LLM APIs and must hold quality, latency and a carbon/water budget. |
| **Solution** | A router that runs **before** generation. Small ML models predict the task and the output length; a constrained search over a decision graph built from `master_environmental_dataset.csv` picks the lowest-footprint route that keeps quality >= the floor. No LLM call inside the router. |
| **Success metric** | Net % reduction of energy, carbon and water vs the baseline, at >= 90% quality retention. |
| **Result** | **-87.0% energy, -88.3% carbon, -89.3% water vs GPT-5 (high)**, 95.1% quality kept. **-76.3% / -78.6% / -80.3% vs GPT-5 (medium)**, the API default. The router plus the idle stack cost ~1/3,900 of the energy they save. |

| vs baseline (90% floor, mean of 21 cells, per query) | Energy saved | Carbon saved | Water saved | Quality kept |
|---|---|---|---|---|
| GPT-5 (high): most capable model | **17.79 Wh (-87.0%)** | **6.14 gCO2e (-88.3%)** | **84.4 mL (-89.3%)** | 95.1% |
| GPT-5 (medium): what the API runs by default | **8.43 Wh (-76.3%)** | **2.96 gCO2e (-78.6%)** | **41.2 mL (-80.3%)** | 99.96% of the default |

Net of router overhead and idle stack (energy, carbon). Water overhead is not measured, so water is gross.
Sources: `ml-service/artifacts/summary.csv`, `baselines.csv`, `overhead.json`, `idle.json`.

<p align="center"><img src="docs/img/playground.png" alt="Playground: a prompt is routed, with signals, chosen route and net savings" width="820"></p>

## Contents
[Team](#team) · [Demo and slides](#demo-and-slides) · [Quick start](#quick-start) · [Architecture](#architecture) ·
[How the router works](#how-the-router-works) · [Results](#results) · [Extensions](#extensions) ·
[Limitations](#data-caveats-and-limitations) · [Reproduce](#reproduce) · [Related work](#related-work) ·
[Data sources](#data-sources-and-licence)

## Team
Team **Résonance**
- Hamza KRID
- Eya MOUSSI
- Yacine MAHDI

## Demo and slides
- Demo video: [EcoHarness_demo.mp4](docs/demo/EcoHarness_demo.mp4) in this repo (2:33, 1080p, captions, no audio), also in the [Google Drive folder](https://drive.google.com/drive/folders/1sIbE6y0NODBo4FS7skkVAZfmhH3tfhCQ?usp=sharing)
- Slides: [EcoHarness_Resonance.pdf](docs/slides/EcoHarness_Resonance.pdf) (PowerPoint source: [EcoHarness_Resonance.pptx](docs/slides/EcoHarness_Resonance.pptx))

Demo flow: landing page, then the Playground (type a coding prompt, see the detected task and length, the
chosen route, the savings waterfall with the router overhead, and the same request priced on 9 popular models), then raise the quality floor from 0.90
to 0.95 and watch the route change, then the decision graph, the usage ledger, and the evaluation page.

## Quick start
Requirements: Docker with Compose v2. Everything else is built in the containers.
```bash
git clone https://github.com/Yacine-Mahdi/ecoharness.git
cd ecoharness
docker compose up --build
```

| URL | What |
|---|---|
| http://localhost:3000 | Web UI: `/` product page, `/playground/` route a prompt, `/dashboard/` usage ledger, `/budget/` org carbon/water budget, `/evaluation/` offline results and footprint estimator, `/perspective/` renewable-aware demo (simulated) |
| http://localhost:3001/docs | NestJS API + Swagger |
| http://localhost:8000/docs | ML service (FastAPI) |

Try the API directly:
```bash
curl -X POST localhost:3001/route -H 'content-type: application/json' \
  -d '{"prompt":"Write a Python function that merges two sorted lists"}'
```
**Nothing else to download or configure.** The repo contains everything the stack needs: the dataset
(`data/`), the trained models (`ml-service/ecoharness/models/*.joblib`: task classifier, length regressor,
footprint estimator), the precomputed route table and evaluation artifacts (`ml-service/artifacts/`), and all
settings in `docker-compose.yml`. No `.env`, no API key, no LLM call. The prebuilt artifacts come from the
dataset, so start-up does not re-read the 72 MB CSV.

## Architecture
```mermaid
flowchart LR
    U[User / app] --> W["web<br/>Next.js static export + nginx"]
    W --> A["api<br/>NestJS + Prisma"]
    A --> DB[("PostgreSQL<br/>usage ledger, org budgets")]
    A --> M["ml-service<br/>FastAPI"]
    M --> R[("Redis 7.2<br/>semantic cache, optional")]
    subgraph offline ["Offline, from master_environmental_dataset.csv"]
      D[clean.py] --> G[decision graph + Pareto search] --> T[route_table.json<br/>189 entries]
      D --> E[evaluation, baselines, PGR]
    end
    T -. loaded at start .-> M
```

| Component | Choice | Why (one line) |
|---|---|---|
| web | Next.js static export served by nginx | UI only: static files mean no Node server running, so the idle footprint stays tiny. |
| api | NestJS + Prisma | Typed, modular REST API with Swagger and rate limiting; Prisma gives type-safe migrations for the ledger. |
| db | PostgreSQL 16 | Durable ledger of baseline vs actual footprint per request, plus org budgets and shadow prices. |
| ml-service | FastAPI (Python, uv) | The ML lives in Python; FastAPI adds little overhead; `uv.lock` makes builds reproducible. |
| cache | Redis 7.2 (BSD-3) | Shared in-memory store for the semantic cache; 7.2 is the last BSD release (7.4+ is RSALv2/SSPL). Optional: routing works without it. |
| signals | TF-IDF + logistic regression / Ridge | Milliseconds on CPU, no GPU, no LLM: the router must cost far less than it saves. |
| decision | Constrained graph search, precomputed | The decision is auditable (each step is a dataset row) and a request is a table lookup. |
| packaging | Docker Compose | One command for the jury; same stack on any laptop. |

Dependencies and lockfiles: `ml-service/pyproject.toml` + `uv.lock`, `api/package.json` + `pnpm-lock.yaml`,
`web/package.json` + `pnpm-lock.yaml`.

## How the router works
**ML predicts, the graph decides.**

<p align="center"><img src="docs/img/pipeline.png" alt="Request flow: prompt, pre-route signals (task, length, footprint), EcoHarness router under quality, latency and budget constraints, route pool, greener route" width="900"></p>

<sub>Example from `route_table.json`: coding, Short answer, 90% quality floor. Footprint figures from `master_environmental_dataset.csv`; router + idle cost from `idle.json` (CodeCarbon estimate).</sub>

1. **Predict the task** (coding, math, reasoning, writing, long context, tool use, general) with a TF-IDF +
   logistic-regression classifier trained on Dolly-15k, GSM8K and MBPP. Macro-F1 **0.820** vs 0.406 for a
   keyword baseline on a 1,793-prompt stratified holdout. Keyword rules remain as a fallback.
2. **Predict the output length** with a TF-IDF + Ridge regressor: 51-token MAE (median baseline: 62),
   0.992 length-category accuracy. Lengths map to Short (300), Medium (1,000) or Long (1,500 tokens).
   Sources: `ml-service/artifacts/signals_metrics.json`.
3. **Look up the route.** Offline, each task maps to one dataset benchmark (LiveCodeBench, AIME 2025,
   GPQA Diamond, IFBench, AA-LCR, tau2-Bench Telecom, Intelligence Index). For every task x length x quality
   floor (80/90/95%) x TTFT limit (none/10 s/30 s) = **189 entries**, a constrained search over 61 commercial
   routes (model x reasoning effort x host) keeps the routes whose benchmark score is >= floor x baseline and
   whose TTFT fits, builds their Pareto front on energy, carbon and water, and picks the lowest footprint.
   Footprints use **mean + 1 std** (pessimistic), and each result is flagged if the saving exceeds 1 sigma.
4. **Report** the chosen route, the Pareto alternatives, the decision graph, and the net saving per request
   vs both baselines, after subtracting the measured router overhead and the amortised idle stack.
   The API logs each request to the ledger shown on `/dashboard/`.

Design decisions, kept on purpose: no LLM inside the router, no prompt rewriter, and the decision is a graph
search over dataset rows, not a trained "best model" classifier, so every pick can be traced to the data.

### How the graph conditions work
Think of it as a filter, then a ranking. For one request, the router walks
**Task -> Benchmark -> Route (model x reasoning effort) -> Host -> Hardware** and applies these rules
(`ml-service/ecoharness/router_core.py`, `candidates()` and `route()`):

```mermaid
flowchart TD
    A["61 routes in the latest 7-day window"] --> B{"Measured at this output length?<br/>(interpolate between 300 / 1,000 / 1,500 tokens, never extrapolate)"}
    B -- no --> X1[dropped]
    B -- yes --> C{"Score on the task's benchmark<br/>>= floor x GPT-5 (high) score?"}
    C -- "no, or no score" --> X2[infeasible]
    C -- yes --> D{"Median time to first token<br/><= TTFT limit? (if set)"}
    D -- no --> X3[infeasible]
    D -- yes --> E["Feasible set"]
    E --> F["Pessimistic footprint = mean + 1 std<br/>score = 1/3 E/E_base + 1/3 C/C_base + 1/3 W/W_base"]
    F --> G["Pick the lowest score<br/>tie: higher quality wins"]
    E -- "empty" --> H["Fall back to GPT-5 (high)<br/>never to a weaker model"]
    G --> I["Pareto front of the feasible set = alternatives shown in the UI<br/>1-sigma flag: saving > sqrt(std_base^2 + std_pick^2)?"]
```

| Condition | Rule | Why |
|---|---|---|
| Length | Output tokens predicted, capped at Long (1,500). Footprint interpolated between the route's measured lengths; a route not measured around that length is dropped. | Energy is not linear in tokens; Extra Long only exists Apr-Jul 2026. |
| Quality floor | Route's score on the task benchmark >= floor x GPT-5 (high)'s score, same 7-day window. No score = infeasible. | Quality is relative to the baseline, so the index rebase never mixes windows. |
| Latency | Median time to first chunk <= max TTFT, when the user sets one. | Reasoning models can wait > 200 s before the first token. |
| Uncertainty | Rank on mean + 1 std of energy, carbon and water. | Std is ~20-30% of the mean: we route on a pessimistic estimate. |
| Objective | Equal-weight sum of energy, carbon, water, each divided by the baseline's value. | Unit-free; the three impacts are near-collinear, so weights rarely change the pick. |
| Tie-break | Lower score first, then higher quality. | Same footprint, better answer. |
| Fallback | No feasible route: keep GPT-5 (high). | Never trade below the floor; reported as zero (or negative vs medium) saving. |
| Snapping | The table has floors 80/90/95% and TTFT none/10 s/30 s. A request snaps to the next **stricter** entry (floor rounds up, TTFT rounds down). | The guarantee the user asked for always holds. |

All 189 combinations are solved offline into `route_table.json`; at request time the router only predicts
task and length, then looks up the entry.

## Results
Offline evaluation over 7 tasks x 3 output lengths (21 cells), 90% quality floor, all figures from the
dataset's latest window. Full table: `ml-service/artifacts/baselines.csv`.

| Policy (per query, mean of 21 cells) | Energy | Carbon | Water | Energy saved vs GPT-5 (high) | Quality kept |
|---|---|---|---|---|---|
| Baseline: GPT-5 (high) | 20.49 Wh | 6.97 g | 94.6 mL | 0% | 100% |
| Popular default: GPT-5 (medium) | 11.14 Wh | 3.79 g | 51.4 mL | 46.0% | 95.4% |
| Accuracy-max route meeting the floor | 12.00 Wh | 4.03 g | 56.1 mL | 41.7% | 102.2% |
| Random route meeting the floor | 8.35 Wh | 2.93 g | 39.9 mL | 59.2% | 96.1% |
| Smallest model | 4.38 Wh | 1.52 g | 19.5 mL | 78.7% | 93.6% |
| GAR (carbon-only, reimplemented) | 2.70 Wh | 0.83 g | 10.2 mL | 87.0% | 95.1% |
| **EcoHarness** | **2.70 Wh** | **0.83 g** | **10.2 mL** | **87.0%** | **95.1%** |
| Oracle (true means known) | 2.68 Wh | 0.82 g | 10.2 mL | 87.1% | 94.8% |

**Quality-gap recovered (PGR, adapted from RouteLLM):** APGR = **0.94** for EcoHarness vs 0.50 for a random
weak/strong mix. At a 90% floor the router recovers 90% of the quality gap for 13% of the baseline's energy
(`artifacts/apgr.csv`, `artifacts/pgr_curve.csv`).

**vs the popular default.** In 8 of the 189 table entries (math and long context at a 95% floor with a TTFT
limit) no lighter route meets the floor, the router keeps GPT-5 (high), and it uses **more** than GPT-5
(medium). The API returns a negative `net_savings_vs_default` and the UI says so.

### Versus always using one popular model
What if an app hard-codes one model instead of routing? Same 21 cells; EcoHarness keeps its 90% floor of
GPT-5 (high), the fixed model does not have to. Saved = 1 - EcoHarness mean / model mean (EcoHarness: 2.70 Wh,
0.83 g, 10.2 mL, 95% quality). **Negative = EcoHarness uses more.**

| Always use | Host | Its energy | Its quality | Meets 90% floor | Energy saved | Carbon saved | Water saved | Cells where EcoHarness uses more energy |
|---|---|---|---|---|---|---|---|---|
| Claude 4.5 Sonnet | Anthropic | 6.59 Wh | 90% | 57% of cells | 59.1% | 58.2% | 70.5% | 0/21 |
| DeepSeek R1 (Azure) | Azure | 6.95 Wh | 71% | 29% | 61.2% | 65.0% | 68.1% | 0/21 |
| Grok 3 Fast | xAI | 6.17 Wh | 63% | 0% | 56.3% | 65.2% | 50.9% | 4/21 |
| o3 | Azure | 3.77 Wh | 93% | 86% | 28.5% | 35.6% | 41.2% | 4/21 |
| GPT-5 mini (medium) | Azure | 3.06 Wh | 89% | 43% | 11.9% | 20.7% | 27.6% | 5/21 |
| Gemini 2.5 Pro (AI Studio) | Google | 2.11 Wh | 83% | 43% | -28.0% | -69.8% | -253.6% | 11/21 |
| GPT-4.1 | Azure | 1.99 Wh | 60% | 0% | -35.8% | -22.4% | -11.7% | 11/21 |
| GPT-4o (Nov) | Azure | 1.44 Wh | 37% | 0% | -87.2% | -68.6% | -53.9% | 18/21 |
| Llama 4 Maverick | AWS | 0.15 Wh | 47% | 0% | -1679% | -1716% | -1180% | 21/21 |

Read it as a trade-off, not a win everywhere: against models that reach GPT-5-class quality, EcoHarness saves
12-61% energy. Lighter models (Gemini 2.5 Pro, GPT-4.1, GPT-4o, Llama 4 Maverick) use less, but they miss the
90% floor in most cells (Llama 4 Maverick keeps 47% of the quality). Google has the dataset's lowest grid
carbon (0.231 kg/kWh) and source-water factor (1.10 L/kWh), so Gemini is far lighter on carbon and water. Where
it does meet the floor, EcoHarness already picks it (Gemini 2.5 Pro is the route in 12 of the 63 entries at the
90% floor; GPT-4.1 in 5 of 63 at the 80% floor). Source: `ml-service/artifacts/model_baselines.csv` (also on `/evaluation/`).

### Net of the router's own footprint
Measured with CodeCarbon on the FastAPI service. **CodeCarbon estimates CPU/RAM power with a model; it has
no hardware sensors and gives no water figure.**

| Per request | Energy | Carbon | Water |
|---|---|---|---|
| Gross saving vs GPT-5 (high) | 17.79 Wh | 6.14 gCO2e | 84.4 mL |
| Router overhead (`ml-service/measure_overhead.py`, 198,000 routed requests, TUN grid) | 0.0000011 Wh | 0.0000006 g | not measured |
| Idle stack amortised at 1 request/s (`measure_idle.py`, 10 min, upper bound) | 0.0046 Wh | 0.0026 g | not measured |
| **Net saving** | **17.79 Wh (-87.0%)** | **6.14 gCO2e (-88.3%)** | 84.4 mL gross (-89.3%) |

The router and its idle stack cost about 1/3,900 of the energy and 1/2,400 of the carbon they save.
Sources: `artifacts/overhead.json`, `artifacts/idle.json`, `artifacts/summary.csv`.

**GAR ties.** A carbon-only router (GAR) picks the same route in 21/21 cells: on this data energy, carbon and
water are nearly collinear. We do not claim to beat GAR on savings. EcoHarness adds water, reasoning effort and
host as routing dimensions, uncertainty-aware routing, an explainable graph, org budgets and a semantic cache.
See `docs/EDA_FINDINGS.md`.

## Extensions
<details>
<summary><b>Organisation budgets</b> (shadow price, after GAR-PD), page <code>/budget/</code></summary>

An organisation sets a monthly carbon budget (gCO2e), a water budget (mL) and the requests N it expects.
Each request then takes the best quality the budget can afford:
- Candidates are the entry's feasible Pareto routes, so the quality floor and TTFT limit stay hard.
- The router minimises `-q/q_base + lambda_c * c/c_base + lambda_w * w/w_base` (c, w = mean + 1 std).
  lambda = 0: highest-quality route on the frontier. Large lambda: the lowest-footprint route.
- After each request: `lambda <- max(0, lambda + eta * (spend - B/N) / (B/N))`, eta = 0.5 by default.
- Budget guard: if the pick could overrun what is left, the router takes the greenest feasible route. It never
  refuses a request, so spend can pass 100%; the page shows that in red.
- State lives in the NestJS ledger; the decision runs in `ml-service/ecoharness/budget.py` (a loop over at most 8 routes).
- Budgets, N and eta are policy inputs, not data.

One demo run (150 gCO2e and 2,200 mL for 100 expected requests, then 20 more): 161.6 gCO2e and 2,167 mL
over 120 requests, vs 752.2 gCO2e and 10,217 mL on the baseline, 97% mean quality kept.

![Budget](docs/img/budget.png)
</details>

<details>
<summary><b>Semantic cache</b> (Redis, optional)</summary>

If almost the same prompt was routed before, the earlier answer is reused and no model runs. Prompts are
compared with character 3-5-gram hashing vectors (cosine >= 0.79), only within the same task, floor, TTFT limit
and tools flag, plus a content-word guard so "sorts a linked list" never reuses "reverses a linked list". No
LLM and no downloaded embedding model. Requests with a file or an org budget are never cached.

On our own synthetic prompt set (`ml-service/eval/cache_prompts.json`, 72 team-written prompts, threshold tuned on
the dev half, reported on the test half): **26.3% hit rate, 0% wrong hits** (44.2% hits but 24.4% wrong without
the guard). This depends on how often users repeat themselves, so it is not a forecast.
Cost: 0.000072 Wh, 0.000040 gCO2e per request (`measure_cache_overhead.py`), subtracted hit or miss.
</details>

<details>
<summary><b>Footprint estimator</b> for models outside the dataset, on <code>/evaluation/</code></summary>

`POST /estimate` predicts energy/carbon/water from host, hardware, size, tokens/s, TTFT and output length.
GroupKFold by model (no leakage across models), 51 models: R2 0.75 energy / 0.81 carbon / 0.74 water, MAPE
37% / 43% / 41% (`artifacts/footprint_metrics.json`). Results are labelled estimates, with a +/- MAPE band;
inputs outside the training range are flagged. **The router never decides on estimates**, only on measured dataset rows.

![Estimator](docs/img/estimator.png)
</details>

<details>
<summary><b>Perspective: renewable-aware routing</b> (simulated data, future work), page <code>/perspective/</code></summary>

**Simulated grid profiles, not measured data.** The dataset has one carbon factor per host and no hourly data,
so the router does not do this today and no reported figure uses it. The demo gives each host a made-up 24 h
carbon-intensity shape (solar-heavy, wind-heavy or flat), rescaled so its daily mean equals the host's dataset
CIF (`ml-service/ecoharness/grid_sim.py`). It then picks the (feasible route, hour) that minimises
`energy x intensity(host, hour)` within the time the request may wait. `POST /perspective` is read-only.
To make it real: replace the shapes with hourly intensity from a grid-data API and add it to `DATA_SOURCES.md`.

![Perspective](docs/img/perspective.png)
</details>

## Data caveats and limitations
- **Long cap.** Extra Long (2,000 tokens) exists only from Apr to Jul 2026, so the router caps at Long
  (1,500 tokens); longer predictions map to Long.
- **Frozen data.** Footprint values are identical daily copies after 2026-05-18. The "latest" numbers are that
  measurement; we make no trend claims on 2026.
- **Index rebase.** The Intelligence Index was rebased around 2026-01-06; we only compare values within one window.
- **Uncertainty.** Std / mean of combined energy and carbon is 21% (median, all rows), 28% on the latest
  snapshot, up to 166%. The router uses mean + 1 std and flags savings that do not exceed 1 sigma.
- **Ties GAR.** Same route as a carbon-only router in 21/21 cells (impacts near-collinear).
- **Quality proxy.** Quality is a public benchmark score per task, not a judgement of each answer.
- **Cache hit rate** is measured on our own synthetic prompts, not real traffic.
- **Overhead** is a CodeCarbon CPU/RAM estimate; water overhead is not measured; the Redis container's idle
  footprint is not yet in `idle.json`.
- **`/perspective/` is simulated** and feeds no reported figure.
- **Duplicates.** 519 DeepSeek rows share (date, model, length) and differ by context window; `clean.py` keeps them
  apart with a `route_id`.

## Reproduce
```bash
# 1. Rebuild every artifact (route table, graph, baselines, per-model baselines, PGR) from the dataset
cd ml-service && ./build_artifacts.sh ../data/master_environmental_dataset.csv

# 2. Tests
uv run pytest -q

# 3. Router overhead and idle footprint (CodeCarbon, CPU estimate)
uv run python measure_overhead.py
uv run python measure_cache_overhead.py
cd .. && PODMAN_CMD=docker python measure_idle.py   # with the compose stack running, 10 min

# 4. Optional: retrain the shipped models (committed, so not needed to run the demo)
cd ml-service
uv run --group train python -m ecoharness.train_signals          # task classifier + length regressor; downloads Dolly-15k, GSM8K, MBPP from Hugging Face
uv run python -m ecoharness.footprint_model artifacts/routes.parquet artifacts   # footprint estimator, GroupKFold by model (needs step 1)
```
The dataset is committed at `data/master_environmental_dataset.csv`. Cleaning (`%` strings, `--`, `1,079`
thousands separators) is in `ml-service/ecoharness/clean.py`.

## Related work
- **RouteLLM** (Ong et al., arXiv:2406.18665): strong/weak routing, up to 3.66x cost saving at 95% of GPT-4
  quality on MT Bench. We adapt its PGR/APGR metric to energy.
- **Chain Routing** (Wheeler et al., KONVENS 2025): -39% emissions vs the strongest single model with +3.3%
  quality; a reasoning-distilled model costs 35% more from ~3x more output tokens. Supports routing reasoning
  effort and output length.
- **GAR** (Sheshanarayana et al., arXiv:2605.11603): carbon-only routing, our inspiration and reimplemented
  baseline. Its GAR-PD shadow price underlies our org budgets.
- **What EcoHarness adds:** 61 commercial routes, reasoning effort and host as routing dimensions, energy + carbon
  + water, uncertainty-aware routing, an explainable decision graph, net reporting after measured overhead.

Full citations with verified figures: [`REFERENCES.md`](REFERENCES.md).

## Data sources and licence
- `master_environmental_dataset.csv` (MindShift 3.0) for every footprint, quality and latency number.
- External data and tools, with licences: [`DATA_SOURCES.md`](DATA_SOURCES.md) (Dolly-15k, GSM8K, MBPP for the
  classifier; CodeCarbon; Redis 7.2; cited papers).
- Code licence: [MIT](LICENSE).

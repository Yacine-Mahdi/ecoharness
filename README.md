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

Quality-gap recovered (PGR, adapted from RouteLLM): APGR = 0.94 for EcoHarness vs 0.50 for a random
weak/strong mix. At a 90% floor the router recovers 90% of the quality gap for 13% of the baseline's energy
(`ml-service/artifacts/pgr_curve.csv`).

Gross numbers, before router overhead (CodeCarbon measurement: TODO). A carbon-only router (GAR)
picks the same route in 21/21 cells on this data; see `docs/EDA_FINDINGS.md`.

## Related work
- **RouteLLM** (Ong et al., arXiv:2406.18665) routes between one strong and one weak model; up to 3.66x
  cost saving at 95% of GPT-4 quality on MT Bench, and its router adds at most 0.4% of GPT-4 generation cost.
  We adapt its PGR/APGR metric to energy.
- **Chain Routing** (Wheeler et al., KONVENS 2025) cuts emissions 39% vs the strongest single model while
  gaining 3.3% quality, and finds a reasoning-distilled model costs 35% more from ~3x more output tokens.
  This supports routing reasoning effort and output length.
- **GAR** (Sheshanarayana et al., arXiv:2605.11603): carbon-only routing; our reimplemented baseline.
- EcoHarness adds: 61 commercial routes, reasoning effort and host as routing dimensions, energy + carbon +
  water, uncertainty-aware routing, an explainable decision graph. Full citations: `REFERENCES.md`.

## Run
```bash
docker compose up --build
```
- Web UI: http://localhost:3000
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
| db | PostgreSQL | Durable usage ledger (baseline vs actual footprint per request) |

## Data notes
- Footprint values are frozen after 2026-05-18; the "latest" numbers are that measurement.
- Intelligence Index was rebased around 2026-01-06; values are compared only within one window.
- Extra Long (2000 tokens) only exists Apr-Jul 2026: the router caps at Long (1500 tokens).
- Routing uses mean + 1 std (pessimistic) and flags whether each saving exceeds the uncertainty.

## Licence
MIT. Data sources: `DATA_SOURCES.md`.

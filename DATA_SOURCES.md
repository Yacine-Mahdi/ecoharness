# Data sources

Every external dataset, model and API used by EcoHarness.

| Source | Use | Licence | Status |
|---|---|---|---|
| `data/master_environmental_dataset.csv` (MindShift 3.0 challenge, included in the repo) | All footprint (energy, carbon, water), quality and latency numbers | Provided by the organisers | Used |
| databricks/databricks-dolly-15k | Task classifier (writing, reasoning, general) and output-length predictor | CC BY-SA 3.0 | Training script only (`train_signals.py`, needs internet). Not shipped yet: the running router uses the keyword classifier |
| openai/gsm8k (main) | Task classifier, math class | MIT | Training script only (`train_signals.py`, needs internet). Not shipped yet: the running router uses the keyword classifier |
| google-research-datasets/mbpp (full) | Task classifier, coding class | CC BY 4.0 | Training script only (`train_signals.py`, needs internet). Not shipped yet: the running router uses the keyword classifier |
| CodeCarbon | Router overhead measurement (CPU/RAM power model, estimate; `ml-service/measure_overhead.py`, TUN grid, N=1000 batches) | MIT | Used |
| GAR, Sheshanarayana et al., arXiv:2605.11603 | Comparison method, reimplemented (no code released) | Paper, cited | Used |
| Jegham et al. (dataset methodology) | Source methodology of the footprint numbers | Paper, cited | Cited |
| RouteLLM, Ong et al., arXiv:2406.18665 | PGR/APGR metric adapted to energy; related work | Paper, cited | Used |
| Chain Routing, Wheeler et al., KONVENS 2025 | Related work: reasoning/output length as footprint levers | Paper, cited | Cited |

No LLM API is called inside the router. If the demo calls an LLM for real answers, add it here.

Full references with verified figures: `REFERENCES.md`. No figure from these papers is used as an EcoHarness result.

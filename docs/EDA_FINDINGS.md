# EDA findings: master_environmental_dataset.csv (targeted, for the router)

Cleaning: `ml/clean.py` (`python clean.py master_environmental_dataset.csv clean.parquet`).
After cleaning: 59,461 rows, 84 route ids, 402 snapshots (2025-09-10 to 2026-11-18).

## Data issues found (and how they are handled)
- Benchmarks stored as "76%" strings, "--" for missing, tokens/s with "1,079" commas, ContextWindow as "128k"/"1m": parsed in `clean.py`.
- **Duplicates**: 519 rows share (date, model, length), all DeepSeek-hosted (DeepSeek V3, R1, R1 [128k]). They differ by context window. `clean.py` adds a `route_id` with the context window and drops 465 exact duplicates.
- **Extra Long (2000 tokens) exists only from 2026-04-13 to 2026-07-07** (85 snapshots, 56 models). The latest snapshot has Short/Medium/Long only. Decision needed: use the last available XL value per model, or cap the router at Long (1500).
- Latest snapshot: 61 models but uneven lengths (Short 57, Medium 55, Long 52). DeepSeek-hosted models appear only at Short.
- **CIF is not constant over time**: AWS/Anthropic 0.385 -> 0.300 and Azure 0.3528 -> 0.340 on 2025-10-26. Google 0.231, DeepSeek 0.60, xAI 0.385 constant. Use the snapshot's own CIF, never a fixed per-host value.
- Missing quality: Intelligence Index 27% missing overall; on the latest Medium day 43 of 55 models have it. Per-task benchmarks with good coverage (latest day): GPQA 53, HLE 52, LiveCodeBench 52, SciCode 52, IFBench 48, tau2-Bench 48, AA-LCR 47, Terminal-Bench 46, AIME 2025 43, MMMU-Pro 29. Do not use HumanEval, AIME 2024, Math 500, MMLU-Pro (79-91% missing), APEX-Agents and Omniscience Index (97-100% missing).

## Levers (latest snapshot, Medium = 1000 output tokens)
- **Baseline**: GPT-5 (high), Azure, Intelligence Index 45 (highest): 21.72 Wh, 7.39 gCO2e, 100.3 mL water, TTFT 97 s.
- **Reasoning effort**, same model GPT-5: high 21.72 Wh, medium 11.22, low 5.01, minimal 3.21 (index 45 / 42 / 39 / 24).
- **Smaller variant**: GPT-5 mini (medium), index 39: 2.93 Wh, 1.00 gCO2e, 13.5 mL, TTFT 14 s. That is -87% energy, -86% carbon, -87% water for 6 points of index.
- **Host**: Gemini 2.5 Pro AI Studio 1.81 Wh vs Vertex 2.20 Wh (-18%), same model and index 35.
- **Water differs from carbon**: Google (TPU) has very low water per query (Gemini 2.5 Pro AI Studio 2.49 mL vs GPT-5 mini medium 13.5 mL). A multi-impact objective can pick differently from carbon-only GAR.
- Output length: median energy Short 1.24 Wh, Medium 2.97, Long 4.95, Extra Long 6.17.
- GPT-5 (high) Medium energy drifts month to month before June 2026 (16.2 to 26.4 Wh).

## Routing results (ml/router_core.py, last 7 days, quality floor = 90% of baseline on the task benchmark)
Files: results/comparison.csv (21 cells: 7 tasks x Short/Medium/Long), results/summary.csv, results/graph.json.
- EcoHarness vs baseline GPT-5 (high): -87.1% energy (17.8 Wh/query), -88.3% carbon (6.14 g), -89.3% water (84.4 mL); mean quality retention 94.8%. Router overhead NOT yet subtracted.
- **EcoHarness vs GAR (carbon-only) on the same routes: same pick in 21/21 cells.** Energy, carbon and water are near-collinear because carbon and water are energy x per-host constants (PUE, CIF, WUE).
- Picks differ only with other settings: water-only weights 1/21, 95% floor 1/21, 80% floor 1/21 (tool_use Medium: -30% water for +7% carbon).
- GAR without the reasoning-effort dimension (one variant per model): differs in 2/21 cells (writing Medium/Long), extra saving 0.035 gCO2e/query on average.
- Implication: our gain over GAR is not extra savings on average. It is the multi-impact trade-off when water matters, effort/host routing, 61 commercial routes, uncertainty, explainability and budgets.
- Data oddities: Grok 3 mini Reasoning (high) Short 0.32 Wh vs Medium 2.97 Wh (9x jump) and TTFT ~0.56 s for a reasoning model. 10 routes have only 1-2 lengths in the window; router never extrapolates outside measured lengths.

## Team X-ray findings, verified and applied
- **Data frozen after 2026-05-18** (verified: 0% of rows change energy day-to-day from June; last change 2026-05-18; last Intelligence Index change 2026-02-27). The "latest snapshot" is effectively the 2026-05-18 measurement. No trend or forecast claims on 2026 data. Temporal adaptation is shown on Sep 2025 to May 2026 only.
- **Intelligence Index rebased ~2026-01-06** (GPT-5 high 68 to 44). Router compares index values only inside its 7-day window and as a ratio to the same-day baseline, so it is safe. Never plot the index across that date.
- **Energy is roughly time x power** (energy vs output tokens / throughput + TTFT, R2 0.94-0.999). Use these as the footprint-estimator features (GroupKFold by model).
- **Reasoning effort is a routing dimension**: every effort variant is its own route. GPT-5 low beats medium on LiveCodeBench (76% vs 70%) at about half the energy.
- **Uncertainty**: router now routes on mean + 1 x Std Combined (k_std=1, pessimistic). Each table entry has *_saving_significant flags (saving > combined 1-sigma). 180 of 181 routed entries have a significant carbon saving. Results with k=1: -87.0% energy, -88.3% carbon, -89.3% water, 95.1% quality retention; still identical to GAR.
- Lookup table: results/route_table.json, 189 entries (7 tasks x 3 lengths x floors 0.8/0.9/0.95 x TTFT none/10/30 s); 8 fall back to the baseline (no route meets the floor).

## Measured proof (2026-12-06, dev laptop, CodeCarbon estimates on CPU)
- Router overhead (`ml-service/measure_overhead.py`, OfflineEmissionsTracker TUN, 198 batches x 1000 requests / 30 s): 1.12e-6 Wh and 6.25e-7 gCO2e per request; water 0 (CodeCarbon measures no water). `/route` reports `overhead` and `net_savings` = gross - overhead; the ledger stores both. Net ~= gross: the decision is signals + a dict lookup (~0.5 ms).
- Idle stack (`measure_idle.py`, podman stats 20 samples x 30 s, no requests): avg 16.4 W (6.4 W CPU = CodeCarbon 10%-TDP idle floor, 10 W RAM = 2-DIMM floor; TDP 64 W generic for the unknown Ultra 7 255H, PUE 1.0). 2.73 Wh / 1.53 gCO2e per 10 min. At an assumed 1 request/s: 4.6 mWh / 2.6 mgCO2e per request (~0.2% of a routed query). The floors make this an upper bound on the stack's share. Water not estimated (no cited WUE).
- Trained signals (`train_signals.py`, dolly-15k + gsm8k + mbpp): task macro-F1 0.820 (coding 1.00, math 0.98; general/reasoning/writing 0.69-0.74 — math/coding partly learn source style). Length MAE 51 tokens vs 62 for the median baseline; category accuracy 0.992.
- Footprint estimator for unseen models (`ecoharness/footprint_model.py`, GroupKFold by base model, 51 groups / 164 rows): gradient-boosted trees on log1p targets, features gen-time/TTFT/Size/CIF/PUE/Hardware/Host. Energy MAPE 0.368 R2 0.751; carbon MAPE 0.430 R2 0.810; water MAPE 0.411 R2 0.737. Ridge on the same features: energy MAPE 0.527 R2 -3.97 (too few rows for a linear cross-model fit). Estimates only; measured numbers still come from the dataset.
- Context gate tuned (`tune_gate.py`, 10 real repo file+prompt pairs): THRESHOLD 0.08 -> 0.04, keep/drop accuracy 70% -> 100% (off-topic files score 0.000; relevant files 0.043-0.235). Small sample; lexical matching still misses synonyms.
- GAR-style baselines added (`evaluate.py`): smallest-model -78.7% Wh, accuracy-max -41.7% Wh vs EcoHarness/GAR -87.0% at the 90% floor. APGR 0.935 vs 0.50 random.

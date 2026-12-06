# References

Figures below were checked against the papers (6 Dec 2026). Quote them with their conditions.

1. **RouteLLM.** I. Ong, A. Almahairi, V. Wu, W.-L. Chiang, T. Wu, J. E. Gonzalez, M. W. Kadous, I. Stoica.
   *RouteLLM: Learning to Route LLMs with Preference Data.* arXiv:2406.18665. https://arxiv.org/abs/2406.18665
   - Routes between one strong (GPT-4) and one weak model. Defines PGR = (r(router) - r(weak)) / (r(strong) - r(weak))
     and APGR = area under PGR vs share of calls to the strong model.
   - "Cost savings of up to 3.66x": MT Bench, at 95% of GPT-4's score, vs a random router, cost = share of GPT-4 calls.
     Lower elsewhere: MMLU 1.41x, GSM8K 1.49x at their 50% CPT setting.
   - Router overhead: the most expensive router "adds an extra cost of no more than 0.4% as compared to GPT-4 generation".
   - Used in EcoHarness: PGR/APGR adapted to energy (`ml-service/ecoharness/evaluate.py`); support for a lightweight pre-route router.

2. **Chain Routing.** S. Wheeler, M. Torgbi, H. Tayyar Madabushi (University of Bath).
   *Reducing Environmental Costs whilst Maintaining Operational Effectiveness in Large Language Models through Chain Routing.*
   KONVENS 2025, Vol. 2 (Workshops), pp. 250-273. https://aclanthology.org/2025.konvens-2.20.pdf
   - BERT router vs the strongest single model (DeepSeek-distilled Qwen-32B): +3.3% quality and -39% emissions (lambda = 0.7, their test split).
   - Unseen dataset (SQuAD): -0.51% similarity, -12.5% environmental cost. Chain routing (exploration / reasoning / conclusion stages) vs largest model: +0.43% similarity, -18.7% cost.
   - Reasoning-distilled Qwen 2.5 32B has a 35% higher environmental cost than the base model, attributed to ~3x more output tokens.
   - Measured with CodeCarbon on A5000/3090 GPUs, UK grid 237.6 gCO2/kWh.
   - Used in EcoHarness: independent support for routing reasoning effort and output length as footprint levers.

3. **GAR, Green-Aware Routing.** Sheshanarayana et al. arXiv:2605.11603. Carbon-only routing under accuracy and latency constraints; reimplemented as our carbon-only baseline (no code released).
   - GAR-PD adds a primal-dual "shadow price" that holds a rolling carbon budget. Per the project brief's reading of the paper:
     GAR-PD 0.737 accuracy at 0.712 gCO2/request vs the largest model 0.741 at 2.750 g, on 5 open models (7B-70B) and 6 academic benchmarks. Their numbers, not ours.
   - Used in EcoHarness: the shadow-price idea for organisation budgets (`ml-service/ecoharness/budget.py`), extended to water
     and applied over our feasible Pareto routes. Our update rule and step size are our own; no GAR code was used.

4. **Jegham et al.** Source methodology of the footprint numbers in `master_environmental_dataset.csv`.

5. **CodeCarbon.** Courty et al. Used to measure router overhead (CPU/RAM power model: an estimate).

6. **OpenAI reasoning guide** (https://developers.openai.com/api/docs/guides/reasoning). Documents
   `medium` as the default `reasoning_effort` for GPT-5. Used only to justify the second baseline,
   GPT-5 (medium), as the "popular default"; all its footprint and quality figures come from the dataset.

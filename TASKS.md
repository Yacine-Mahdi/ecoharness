# Handoff for omp: what is left before 08:00 (Africa/Tunis)

Read `AGENTS.md` first (setup, hard rules, data caveats). The code works natively: `uv run pytest -q`
passes (5 tests), `pnpm build` passes in `api/` and `web/`, and `POST /route` on ml-service returns routes
with net savings. Compose ran once on a team laptop; re-check it after merging, so P0.1 comes first.

Do not reopen: no LLM in the router, graph search (not a "best model" classifier), no prompt rewriter,
NestJS stays, router caps at Long (1500 tokens), no claim that we beat GAR, no trend claims on 2026 data,
no Intelligence Index comparison across the 2026-01-06 rebase.

## P0: pre-selection blockers (finish by 06:00)
1. **Re-check `docker compose up` after merging the UI redesign.** It already ran once (team, 02:30). Not testable in Claude's sandbox (its proxy
   blocks registries inside image builds).
   ```bash
   docker compose down -v
   docker compose build --no-cache
   docker compose up
   ```
   Then check: http://localhost:3000 (landing page), /playground/ (route a prompt: waterfall, Pareto list, graph),
   /dashboard/ and /evaluation/, http://localhost:3001/docs,
   `curl -X POST localhost:3001/route -H 'content-type: application/json' -d '{"prompt":"Write a Python function that merges two sorted lists"}'`.
   Then `docker compose exec db psql -U eco ecoharness -c 'select count(*) from "RouteLog";'` must be > 0.
   uv image and pnpm are now pinned (`uv:0.11.32`, `pnpm@10.28.0`). Fix anything that breaks and push.
   Done when: a teammate who never ran it gets all four pages working from a fresh clone.
2. **Record the demo video (3 min max).** Script: problem (GPT-5 high ~21.7 Wh per medium query) ->
   landing page -> Playground, type a coding prompt -> show task/length signals, chosen route, waterfall with router overhead ->
   change quality floor 0.9 to 0.95 and max TTFT, show the route change -> decision graph -> dashboard
   ledger -> evaluation page (baselines table, PGR curve). Put the link in README "Demo and slides".
3. **Slides** (11-slide outline from the project chat). Every number must come from
   `ml-service/artifacts/*.csv|json` or README. Put the link in README. Must include: baseline definition,
   success metric (% net reduction at >= 90% quality retention), net savings table, router overhead
   + idle slide with "CodeCarbon estimates on CPU", limitations (keyword classifier, Long cap, data frozen
   after 2026-05-18, std ~35% of mean).

## P1: credibility (only after P0.1 passes, time box 1 h)
4. **Trained classifier: ship it or stay honest.** On a laptop with internet, from `ml-service/`:
   `uv run --group train python -m ecoharness.train_signals`. Use `uv run` so scikit-learn matches
   `uv.lock` (the Docker image unpickles the files). If macro-F1 beats the keyword rules:
   remove `ml-service/ecoharness/models/` from `.gitignore`, commit the two `.joblib` files (check size
   < 20 MB), save the printed macro-F1 and length MAE to `ml-service/artifacts/signals_metrics.json`,
   update the README "Status of the ML signals" section and the methodology line at the bottom of `web/app/page.tsx` (it says "Task detection uses keyword rules") and set the three dataset rows in
   `DATA_SOURCES.md` back to "Used". Rebuild ml-service and re-run `uv run pytest -q`.
   If it does not finish by 05:30, drop it: keywords stay, slides say "keyword rules; trained
   classifier script included".
5. **Idle footprint in the per-request net (optional).** `app/main.py` subtracts only `overhead.json`.
   If wanted, also load `artifacts/idle.json` and return `idle_per_request` (`idle_wh_per_request`,
   `idle_carbon_g_per_request`, load 1 req/s) and subtract it in `net_savings`; show it as a second
   orange segment in `web/app/page.tsx`. Update `tests/test_api.py`. README already reports it.
6. ~~README screenshots~~ done (`docs/img/`). Retake them if the UI changes.

## P2: only if everything above is done
7. Re-run `measure_idle.py` with only the 4 stack containers (the current run also counted the
   `ecoharness-dev` container; the CPU/RAM floors dominate, so the figure is an upper bound either way).
8. Tune `THRESHOLD` in `context_gate.py` on 5-10 real file + prompt pairs.

## Submission checklist (owner: whoever submits)
- [x] Public GitHub repo
- [x] README with run steps (verify after P0.1)
- [x] Lockfiles: `uv.lock`, `api/pnpm-lock.yaml`, `web/pnpm-lock.yaml`; LICENSE (MIT)
- [x] `docker compose up` ran (re-check after merge, P0.1)
- [ ] Demo video link in README (P0.2)
- [ ] Slides submitted and linked (P0.3)
- [x] Uses `master_environmental_dataset.csv` (in `data/`)
- [x] DATA_SOURCES.md complete (update if P1.4 ships trained models)

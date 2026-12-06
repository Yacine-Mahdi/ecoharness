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
   + idle slide with "CodeCarbon estimates on CPU", limitations (TF-IDF+LR classifier with keyword fallback, Long cap, data frozen
   after 2026-05-18, std about 20 to 30% of the mean).

## Laptop checks for PR 9 (second baseline) and PR 10 (semantic cache)
- `docker compose up --build`: the new `redis` service must be healthy; `curl localhost:8000/health` shows `"cache": {"enabled": true}`.
- Playground: send the same prompt twice. The second shows "Cache hit" in the "After the semantic cache" step;
  a table row "Popular default" appears. Dashboard shows the cache card and the GPT-5 (medium) table.
- `docker compose stop redis`, send a prompt: it must still route (cache shows "off"). `docker compose start redis` and it comes back within 30 s.
- Re-run `measure_idle.py` so `idle.json` includes the redis container, then update the README idle line.

## P1: credibility (only after P0.1 passes, time box 1 h)
4. ~~Trained classifier: ship it or stay honest.~~ Done: TF-IDF + logistic-regression classifier
   (macro-F1 0.820) and length regressor are committed in `ml-service/ecoharness/models/`, with metrics
   in `ml-service/artifacts/signals_metrics.json`; keyword rules remain as the fallback. README,
   DATA_SOURCES.md, AGENTS.md and the landing methodology describe the shipped classifier.
5. **Idle footprint in the per-request net (optional).** `app/main.py` subtracts only `overhead.json`.
   If wanted, also load `artifacts/idle.json` and return `idle_per_request` (`idle_wh_per_request`,
   `idle_carbon_g_per_request`, load 1 req/s) and subtract it in `net_savings`; show it as a second
   orange segment in `web/app/page.tsx`. Update `tests/test_api.py`. README already reports it.
6. ~~README screenshots~~ done (`docs/img/`). Retake them if the UI changes.

## P2: only if everything above is done
7. Re-run `measure_idle.py` with only the 4 stack containers (the current run also counted the
   `ecoharness-dev` container; the CPU/RAM floors dominate, so the figure is an upper bound either way).
8. Tune `THRESHOLD` in `context_gate.py` on 5-10 real file + prompt pairs.

## UI review fixes (from `.unslop-anything/visits/2026-12-06-0247-web-ui.md`, commit c41e417)

All review batches are implemented. All anchors were re-verified against the tree.
Order matters: U1–U4 must land **before** the demo video (P0.2) and slides (P0.3), because the video
shows the landing headline and the playground controls. U5–U8 next. U9–U12 only if time remains.
Every batch ends with `pnpm build` in `web/` (static export must pass) and a browser pass at 375 px
and 1280 px, plus one API-down run (`docker compose stop api` or kill the local api process).
No ml-service logic changes here, so `uv run pytest -q` is only needed if U2 touches service docs.

### Batch A — truth and demo safety (before P0.2/P0.3)
- **U1. Kill the false headline.** `web/app/page.tsx:19` "Same answers." contradicts the playground's
  own quality numbers (0.80 vs 0.85 at the 80% floor). Replace with
  "Answers that meet your quality bar. A fraction of the energy, carbon and water."
  Done when: no page claims identical answers; grep `Same answers` returns nothing in `web/`.
- **U2. Close P1.4 (classifier already shipped).** Models, `signals_metrics.json` and DATA_SOURCES
  rows are done; only stale text remains. Fix together, one commit:
  - `web/app/page.tsx:117` methodology: "Task detection uses keyword rules" →
    "Task detection uses a TF-IDF + logistic-regression classifier (macro-F1 0.82), keyword fallback."
    (figure from `ml-service/artifacts/signals_metrics.json` / README, not invented).
  - `AGENTS.md:108` "keyword classifier and length heuristic" → trained TF-IDF+LR classifier and
    length regressor (keyword fallback); `AGENTS.md:109` drop "trained classifier shipped or not".
  - This file: mark item 4 (P1.4) done; item 3 slides limitations line 32 "keyword classifier" →
    "TF-IDF+LR classifier, keyword fallback".
  Done when: `POST /route` `"method":"tfidf_lr"` matches every doc line; no file still says the
  classifier is unshipped.
- **U3. Segmented controls: label-click bug + aria-pressed.** `web/app/playground/page.tsx:116-125`.
  Each `.seg` sits in a `<label>`, so clicking the label text activates the first button (verified:
  "Quality floor" silently switches 90%→80%). Change both wrappers to
  `<div className="field">` with `<span id="...">` + `role="group" aria-labelledby` on the `.seg`,
  and add `aria-pressed={retention === v}` / `aria-pressed={ttft === v}` to the buttons.
  Done when: clicking the label text changes nothing; selected segment is exposed to AT, not only
  by background color. Keep the `.field` styling identical (check `globals.css` selector targets).
- **U4. Landing API-down message.** `web/app/page.tsx:9` swallows the fetch error; tiles show "–"
  with no explanation. Add an error state in the catch and render
  "Results unavailable: the API is not reachable" under the tiles.
  Done when: with api stopped, the landing shows the message instead of bare dashes.

### Batch B — states and honesty
- **U5. DecisionGraph error state.** `web/app/components/DecisionGraph.tsx:19-21` shows
  "Loading decision graph…" forever when the API is down. Catch → error state →
  "Decision graph unavailable". Done when: API-down run shows the message, not infinite loading.
- **U6. Friendly fetch errors, one helper.** Raw `TypeError: Failed to fetch` / `500 {json}` at
  `playground/page.tsx:97`, `dashboard/page.tsx:18`, `evaluation/page.tsx:55`. Add a shared
  `describeError(e)` in `web/app/lib/api.ts` mapping to
  "Can't reach the EcoHarness API at <API>. Is docker compose up running?" (HTTP errors: keep status
  + short message), render raw text in a `<details>` under it. Use it in all three pages.
  Done when: no page prints a raw exception string as the primary error.
- **U7. Label the enlarged overhead bar.** `playground/page.tsx:57` `minWidth: 3` draws
  ~0.0000011 Wh as ~0.5% of the baseline bar. Keep the enlargement (honest direction) but extend the
  legend (line 65) to "Router overhead (enlarged to be visible; <actual Wh from the response>)".
  Done when: the legend states the real figure and that the bar is not to scale.
- **U8. Fix 12 px text contrast.** `globals.css:10` `--text-3: #7c887f` = 3.69:1 on white,
  3.46:1 on the page bg (used by `.tiny`, `.stat-sub`, footer). Darken to `#5f6b62` or darker.
  Done when: computed contrast ≥ 4.5:1 against both white and `--bg` (verify with a contrast
  calculator, not by eye).

### Batch C — polish (only after A+B, time permitting)
- **U9. DecisionGraph on phones.** `DecisionGraph.tsx:52` fixed 1,140 px SVG, ~1,300 px tall; at
  375 px only the task column is visible. Either render a narrow variant (highlighted path +
  neighbours only, reusing the existing `hi`/`hiLinks` sets) behind a width check, or add a visible
  "scroll sideways" hint on the `overflowX: auto` wrapper. Prefer the hint first (cheap, no layout
  risk); the narrow variant is the stretch.
- **U10. Landing specificity: live routed example in the hero.** Replace/augment the stat tiles
  (`page.tsx:30-45`) with one live example: prompt → chosen route → mini waterfall, fetched from
  `POST /route` on mount. Extract `Waterfall` from `playground/page.tsx:39-71` into
  `web/app/components/` so both pages share it (no second convention). Biggest change in this list;
  skip if Batch A+B ran long. Must keep the API-down path working (U4/U6).
- **U11. Template residue.** Drop the tracked-caps eyebrows on the 4 landing sections
  (`page.tsx:51,66,80,92`; the H2s already say it), replace the `◆` placeholder logo
  (`layout.tsx:14`), and give the mobile nav a scroll cue (nav hides Evaluation/API at 375 px with
  no hint). Explicitly NOT doing: Inter font swap, custom `:focus-visible` rings (visit: fine for now).
- **U12. Retake README screenshots** (`docs/img/`, existing item 6) after whatever UI changes land.

### Already tracked elsewhere — do not duplicate
- Demo video + slides links in README (visit "Repo" item) = P0.2 / P0.3 above.
- Clean-cache `docker compose up` check = P0.1 above (visit could not build images in its sandbox).
- Performance profiling, 200% zoom, screen-reader pass: not checked by the visit; out of scope
  tonight unless a judge-facing bug appears.

## Org budgets (brief item 7): done
Shadow-price routing per organisation is merged with tests (`ml-service/tests/test_budget.py`) and the `/budget/` page.
For the demo video: open `/budget/`, create the demo org, press "Simulate 50" twice, then "Simulate 10" twice:
the gauges fill to the pace marker, grey (higher-quality) bars thin out, and after request 100 every bar is the
budget guard (dark green). The Prisma schema changed: `docker compose up` runs `prisma db push`, nothing else to do.

## Footprint estimator in the app: done
`POST /estimate` + "Estimate a model not in the dataset" box at the bottom of `/evaluation/`. Optional demo beat:
press "Estimate footprint" on the prefilled hypothetical model and point at the ±37-43% error band (GroupKFold).

## Submission checklist (owner: whoever submits)
- [x] Public GitHub repo
- [x] README with run steps (verify after P0.1)
- [x] Lockfiles: `uv.lock`, `api/pnpm-lock.yaml`, `web/pnpm-lock.yaml`; LICENSE (MIT)
- [x] `docker compose up` ran (re-check after merge, P0.1)
- [ ] Demo video link in README (P0.2)
- [ ] Slides submitted and linked (P0.3)
- [x] Uses `master_environmental_dataset.csv` (in `data/`)
- [x] DATA_SOURCES.md complete (trained classifier datasets marked Used)

"""Measure the semantic cache's hit rate and wrong-hit rate on our own prompt set. No vendor figure.

  python -m ecoharness.cache_eval eval/cache_prompts.json artifacts/cache_eval.json

Protocol:
- Prompt set: eval/cache_prompts.json, written by the team (synthetic, NOT real traffic). Groups of
  prompts with the same intent; "hard negative" groups differ by a few words that change the answer.
- Split by family (a group plus its hard negatives) into dev and test halves, so the threshold is tuned
  on dev and reported on test (no prompt and no near-duplicate in both).
- Simulated traffic: the split's prompts in random order (20 seeds). Each prompt looks up earlier stored
  prompts in its partition (same detected task, as in production); a miss is stored.
- hit_rate = hits / prompts. wrong_hit_rate = hits matched to another group / hits.
  recall = correct hits / prompts whose group had already been seen.
- A hit also needs the same content words (semantic_cache.same_content); the run without that guard
  is reported too, to show what it buys.
- Threshold = highest dev hit rate with zero wrong hits on dev; among ties, the highest (safest) threshold.
The hit rate depends on how often traffic repeats itself: in this set about half the prompts repeat an
earlier intent, so the hit rate is NOT a forecast for real traffic. Quote it with that condition.
"""
import json
import random
import sys

import numpy as np

from ecoharness.semantic_cache import same_content, vectorise
from ecoharness.signals import pre_route_signals

THRESHOLDS = [round(x, 2) for x in np.arange(0.60, 0.99, 0.01)]
SEEDS = range(20)
GUARD = True  # content-word guard on (as in production); main() also reports the run without it


def families(groups):
    root = {g["id"]: g.get("hard_negative_of", g["id"]) for g in groups}
    fam = {}
    for g in groups:
        fam.setdefault(root[g["id"]], []).append(g)
    return list(fam.values())


def simulate(items, thresholds, seed):
    """items: list of (prompt, group). Returns per-threshold counts."""
    rnd = random.Random(seed)
    order = items[:]
    rnd.shuffle(order)
    vecs = vectorise([p for p, _ in order])
    parts = [pre_route_signals(p)["task"] for p, _ in order]
    out = {}
    for t in thresholds:
        stored = []  # indices of stored prompts
        seen = set()
        hits = wrong = possible = 0
        for i, (_, grp) in enumerate(order):
            cand = [j for j in stored if parts[j] == parts[i]]
            if grp in seen:
                possible += 1
            hit = False
            if cand:
                sims = (vecs[cand] @ vecs[i].T).toarray().ravel()
                for k in np.argsort(-sims):  # same rule as SemanticCache.lookup
                    if sims[k] < t:
                        break
                    if GUARD and not same_content(order[i][0], order[cand[k]][0]):
                        continue
                    hit = True
                    hits += 1
                    if order[cand[k]][1] != grp:
                        wrong += 1
                    break
            if not hit:
                stored.append(i)
            seen.add(grp)
        out[t] = (len(order), hits, wrong, possible)
    return out


def evaluate(items):
    agg = {t: np.zeros(4) for t in THRESHOLDS}
    for s in SEEDS:
        for t, c in simulate(items, THRESHOLDS, s).items():
            agg[t] += c
    rows = []
    for t, (n, h, w, p) in agg.items():
        rows.append({"threshold": t, "hit_rate": h / n, "wrong_hit_rate": (w / h) if h else 0.0,
                     "recall": ((h - w) / p) if p else 0.0, "repeat_share": p / n})
    return rows


def main(src, dst):
    groups = json.load(open(src))["groups"]
    fams = families(groups)
    random.Random(0).shuffle(fams)
    dev_f, test_f = fams[::2], fams[1::2]
    items = lambda fs: [(p, g["id"]) for f in fs for g in f for p in g["prompts"]]
    dev, test = items(dev_f), items(test_f)
    dev_rows = evaluate(dev)
    ok = [r for r in dev_rows if r["wrong_hit_rate"] == 0.0]
    best = max(ok, key=lambda r: (r["hit_rate"], r["threshold"])) if ok else max(dev_rows, key=lambda r: r["threshold"])
    thr = best["threshold"]
    test_rows = evaluate(test)
    test_at = next(r for r in test_rows if r["threshold"] == thr)
    global GUARD
    GUARD = False
    no_guard = next(r for r in evaluate(test) if r["threshold"] == thr)
    GUARD = True
    out = {"threshold": thr, "test_without_guard": no_guard, "dev": best, "test": test_at,
           "n_prompts": {"dev": len(dev), "test": len(test)},
           "n_groups": {"dev": sum(len(f) for f in dev_f), "test": sum(len(f) for f in test_f)},
           "seeds": len(SEEDS), "prompt_set": src,
           "note": "team-written synthetic prompts; hit rate depends on how often traffic repeats (repeat_share); not a forecast",
           "test_curve": test_rows}
    json.dump(out, open(dst, "w"), indent=2)
    print(json.dumps({k: v for k, v in out.items() if k != "test_curve"}, indent=2))


if __name__ == "__main__":
    main(sys.argv[1], sys.argv[2])

"""Context relevance gate: drop the parts of an attached file that are off-topic for the prompt,
BEFORE anything is sent to an LLM. No LLM call: TF-IDF cosine similarity, a few ms on CPU.

An LLM cannot "stop reading" mid-context (it processes the whole prompt at once), so the only way to
save the input tokens is to not send them. This gate:
  1. splits the file into chunks of ~CHUNK_WORDS words (paragraph-aware),
  2. scores each chunk against the prompt (TF-IDF fitted on prompt + chunks, English stop words),
  3. if no chunk reaches THRESHOLD, the file is off-topic: nothing from it is sent,
  4. otherwise keeps only chunks with score >= THRESHOLD (in original order), capped at MAX_KEEP.
Scoring every chunk costs milliseconds on CPU; stopping after the first off-topic chunks would save
nothing measurable and would drop files whose relevant part comes late.

Footprint: the dataset gives energy per OUTPUT length only; input tokens enter only through TTFT.
So we report input tokens saved (exact) and do NOT convert them to Wh/gCO2e/mL here. See TASKS.md.
"""
import re

from sklearn.feature_extraction.text import TfidfVectorizer
from sklearn.metrics.pairwise import cosine_similarity

from ecoharness.signals import count_tokens

CHUNK_WORDS = 150
THRESHOLD = 0.04  # tuned on 10 real file+prompt pairs (tune_gate.py): 100% keep/drop vs 70% at 0.08
MAX_KEEP = 20


def chunk(text: str, size: int = CHUNK_WORDS) -> list[str]:
    paras = [p.strip() for p in re.split(r"\n\s*\n", text) if p.strip()]
    chunks, cur = [], []
    for p in paras:
        words = p.split()
        while words:
            room = size - len(cur)
            cur += words[:room]
            words = words[room:]
            if len(cur) >= size:
                chunks.append(" ".join(cur))
                cur = []
    if cur:
        chunks.append(" ".join(cur))
    return chunks


def gate(prompt: str, context: str) -> dict:
    chunks = chunk(context)
    before = count_tokens(context) if context.strip() else 0
    if not chunks:
        return {"decision": "empty", "chunks_total": 0, "chunks_kept": 0,
                "input_tokens_before": 0, "input_tokens_after": 0, "input_tokens_saved": 0,
                "saved_pct": 0.0, "kept_context": "", "max_score": 0.0, "scores": []}
    vec = TfidfVectorizer(stop_words="english", sublinear_tf=True)
    try:
        m = vec.fit_transform([prompt] + chunks)
        scores = cosine_similarity(m[0], m[1:]).ravel().tolist()
    except ValueError:  # empty vocabulary (prompt and file only stop words)
        scores = [0.0] * len(chunks)

    kept = [i for i, s in enumerate(scores) if s >= THRESHOLD]
    if len(kept) > MAX_KEEP:
        kept = sorted(sorted(kept, key=lambda i: scores[i], reverse=True)[:MAX_KEEP])

    kept_text = "\n\n".join(chunks[i] for i in kept)
    after = count_tokens(kept_text) if kept else 0
    decision = "off_topic" if not kept else ("all_relevant" if len(kept) == len(chunks) else "filtered")
    return {
        "decision": decision,
        "chunks_total": len(chunks),
        "chunks_kept": len(kept),
        "input_tokens_before": before,
        "input_tokens_after": after,
        "input_tokens_saved": before - after,
        "saved_pct": round(100 * (before - after) / before, 1) if before else 0.0,
        "kept_context": kept_text,
        "max_score": round(max(scores), 3),
        "scores": [round(s, 3) for s in scores],
    }

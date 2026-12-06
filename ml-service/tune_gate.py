"""Tune context_gate.THRESHOLD on real file + prompt pairs (TASKS.md 12).

10 pairs from this repo, labelled relevant / off-topic by hand. Sweeps the cosine
threshold and reports file-level keep/drop accuracy. Run: uv run python tune_gate.py
"""
from pathlib import Path

from sklearn.feature_extraction.text import TfidfVectorizer
from sklearn.metrics.pairwise import cosine_similarity

from ecoharness.context_gate import chunk

ROOT = Path(__file__).parent.parent
PAIRS = [
    ("AGENTS.md", "How do I run the ml-service tests?", True),
    ("AGENTS.md", "What is the capital of France?", False),
    ("TASKS.md", "What is the P0 demo checklist before the deadline?", True),
    ("api/prisma/schema.prisma", "Which fields does the RouteLog model store?", True),
    ("api/prisma/schema.prisma", "Write a poem about the sea", False),
    ("docker-compose.yml", "Which port is the web container published on?", True),
    ("docker-compose.yml", "Explain photosynthesis in plants", False),
    ("ml-service/ecoharness/context_gate.py", "How does the context gate chunk an attached file?", True),
    ("ml-service/ecoharness/evaluate.py", "What baselines are compared in the offline evaluation?", True),
    ("README.md", "How do I start the whole stack with compose?", True),
]


def main() -> None:
    scored = []
    for rel, prompt, relevant in PAIRS:
        text = (ROOT / rel).read_text()
        chunks = chunk(text)
        vec = TfidfVectorizer(stop_words="english", sublinear_tf=True)
        m = vec.fit_transform([prompt] + chunks)
        scores = cosine_similarity(m[0], m[1:]).ravel()
        scored.append((rel, prompt, relevant, float(scores.max())))
    print(f"{'file':55} {'relevant':8} max_score")
    for rel, _, relevant, s in scored:
        print(f"{rel:55} {str(relevant):8} {s:.3f}")
    print("\nthreshold  keep/drop accuracy  errors")
    best = (0.0, None)
    for t in [round(0.02 * i, 2) for i in range(1, 11)]:
        errs = [rel for rel, _, relevant, s in scored if (s >= t) != relevant]
        acc = 1 - len(errs) / len(scored)
        print(f"{t:.2f}       {acc:.0%}                {errs}")
        if acc > best[0]:
            best = (acc, t)
    print(f"\nbest accuracy {best[0]:.0%} at threshold {best[1]}")


if __name__ == "__main__":
    main()

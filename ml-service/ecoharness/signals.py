"""Pre-route signals: prompt -> task type, predicted output tokens. No LLM call.

If models/task_clf.joblib / models/length_reg.joblib exist (from train_signals.py), they are used.
Otherwise keyword rules and a heuristic are used, so the demo always works.
"""
import re
from pathlib import Path

MODEL_DIR = Path(__file__).parent / "models"
LONG_CONTEXT_TOKENS = 8_000  # input above this -> long_context task (AA-LCR benchmark)

KEYWORDS = {
    "coding": [r"\bcode\b", r"\bpython\b", r"\bjavascript\b", r"\btypescript\b", r"\bjava\b", r"\bc\+\+",
               r"\bsql\b", r"\bfunction\b", r"\bbug\b", r"\bdebug", r"\bcompile", r"\bregex\b", r"\bapi\b",
               r"\bclass\b", r"\bscript\b", r"\balgorithm\b", r"```", r"\berror:", r"traceback", r"\bdef \w+\("],
    "math": [r"\bsolve\b", r"\bequation\b", r"\bintegral\b", r"\bderivative\b", r"\bprobability\b",
             r"\bprove\b", r"\btheorem\b", r"\bcalculate\b", r"\bcompute\b", r"\bmatrix\b", r"\bsum of\b",
             r"\d+\s*[\+\-\*/\^]\s*\d+", r"\bhow many\b", r"\bpercent", r"\bx\s*="],
    "reasoning": [r"\bwhy\b", r"\bexplain\b", r"\bcompare\b", r"\bdifference between\b", r"\banaly[sz]e\b",
                  r"\bpros and cons\b", r"\bevaluate\b", r"\bphysics\b", r"\bchemistry\b", r"\bbiology\b",
                  r"\bstep by step\b", r"\blogic", r"\bpuzzle\b"],
    "writing": [r"\bwrite\b", r"\bessay\b", r"\bstory\b", r"\bpoem\b", r"\bemail\b", r"\bletter\b",
                r"\brewrite\b", r"\bparaphrase\b", r"\bsummari[sz]e\b", r"\btranslate\b", r"\bblog\b",
                r"\bcover letter\b", r"\btone\b", r"\bdraft\b", r"\bslogan\b"],
    "tool_use": [r"\bbook\b.*\b(flight|hotel|table)\b", r"\bcall the\b", r"\buse the tool\b",
                 r"\bsearch the web\b", r"\bsend (an )?email to\b", r"\bschedule\b", r"\bweather in\b"],
}
_COMPILED = {t: [re.compile(p, re.I) for p in ps] for t, ps in KEYWORDS.items()}

# Output-length cues -> expected output tokens (heuristic fallback)
LONG_CUES = re.compile(r"\b(essay|detailed|in detail|comprehensive|full|complete|report|article|tutorial|"
                       r"step by step|implement|build|program|story)\b", re.I)
SHORT_CUES = re.compile(r"\b(one word|yes or no|short|brief|briefly|in one sentence|tl;?dr|name|which|"
                        r"what is|who is|when|true or false)\b", re.I)


def count_tokens(text: str) -> int:
    """Cheap token estimate (~0.75 words per token). Same function for every model, so it is fair."""
    return max(1, round(len(text.split()) / 0.75))


def _load(name):
    p = MODEL_DIR / name
    if p.exists():
        import joblib
        return joblib.load(p)
    return None


_TASK_CLF = _load("task_clf.joblib")
_LEN_REG = _load("length_reg.joblib")


def classify_task(prompt: str, has_tools: bool = False) -> dict:
    n_in = count_tokens(prompt)
    if has_tools:
        return {"task": "tool_use", "method": "request_flag", "confidence": 1.0}
    if n_in >= LONG_CONTEXT_TOKENS:
        return {"task": "long_context", "method": "input_length", "confidence": 1.0}
    if _TASK_CLF is not None:
        proba = _TASK_CLF.predict_proba([prompt])[0]
        i = int(proba.argmax())
        return {"task": str(_TASK_CLF.classes_[i]), "method": "tfidf_lr", "confidence": float(proba[i])}
    scores = {t: sum(1 for p in ps if p.search(prompt)) for t, ps in _COMPILED.items()}
    best = max(scores, key=scores.get)
    if scores[best] == 0:
        return {"task": "general", "method": "keywords", "confidence": 0.0}
    total = sum(scores.values())
    return {"task": best, "method": "keywords", "confidence": scores[best] / total}


def predict_output_tokens(prompt: str, task: str) -> dict:
    """Expected output tokens. The router caps at 1500 (Long), the dataset's longest current category."""
    if _LEN_REG is not None:
        import numpy as np
        tok = float(np.expm1(_LEN_REG.predict([prompt])[0]))
        method = "tfidf_ridge"
    else:
        base = {"coding": 1000, "math": 700, "reasoning": 800, "writing": 900, "tool_use": 300,
                "long_context": 1000, "general": 500}[task]
        if LONG_CUES.search(prompt):
            base *= 1.6
        if SHORT_CUES.search(prompt):
            base *= 0.4
        tok, method = base, "heuristic"
    tok = float(min(max(tok, 50), 1500))
    category = "Short" if tok <= 650 else "Medium" if tok <= 1250 else "Long"
    return {"tokens": round(tok), "category": category, "method": method}


def pre_route_signals(prompt: str, has_tools: bool = False) -> dict:
    t = classify_task(prompt, has_tools)
    length = predict_output_tokens(prompt, t["task"])
    return {"input_tokens": count_tokens(prompt), **t, "output": length}


if __name__ == "__main__":
    tests = [
        "Write a Python function that reverses a linked list",
        "Solve 3x + 7 = 22 for x",
        "Explain why the sky is blue",
        "Write a cover letter for a junior data scientist job",
        "What is the capital of Tunisia?",
        "Write a detailed essay on climate change and AI",
        "Book a table for two at a restaurant in Sfax tonight",
    ]
    for p in tests:
        print(pre_route_signals(p), "|", p)

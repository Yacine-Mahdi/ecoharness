"""Train the pre-route models on a laptop with internet (Hugging Face is needed).

  uv run --group train python -m ecoharness.train_signals

Writes models/task_clf.joblib and models/length_reg.joblib; signals.py picks them up automatically.

Data (add all three to DATA_SOURCES.md):
- databricks/databricks-dolly-15k (CC BY-SA 3.0): categories -> writing / reasoning / general; responses -> lengths
- openai/gsm8k, config "main" (MIT): math
- google-research-datasets/mbpp, config "full" (CC BY 4.0): coding
Tool use and long context are not learned: they come from the request flag and the input length.

Limitation: Dolly responses are human-written and short, so the length model under-predicts long answers.
"""
from pathlib import Path

import joblib
import numpy as np
import pandas as pd
from datasets import load_dataset
from sklearn.feature_extraction.text import TfidfVectorizer
from sklearn.linear_model import LogisticRegression, Ridge
from sklearn.metrics import classification_report, f1_score, mean_absolute_error
from sklearn.model_selection import train_test_split
from sklearn.pipeline import make_pipeline

OUT = Path(__file__).parent / "models"
OUT.mkdir(exist_ok=True)
SEED = 42
PER_CLASS = 2000  # balance classes

DOLLY_MAP = {
    "creative_writing": "writing", "brainstorming": "writing", "summarization": "writing",
    "general_qa": "reasoning", "classification": "reasoning",
    "open_qa": "general", "closed_qa": "general", "information_extraction": "general",
}

dolly = load_dataset("databricks/databricks-dolly-15k", split="train").to_pandas()
dolly["task"] = dolly["category"].map(DOLLY_MAP)
dolly["text"] = dolly["instruction"] + " " + dolly["context"].fillna("")
gsm = load_dataset("openai/gsm8k", "main", split="train").to_pandas()
gsm = pd.DataFrame({"text": gsm["question"], "task": "math"})
mbpp = load_dataset("google-research-datasets/mbpp", "full", split="train+validation+test").to_pandas()
mbpp = pd.DataFrame({"text": mbpp["text"], "task": "coding"})

data = pd.concat([dolly[["text", "task"]], gsm, mbpp], ignore_index=True).dropna()
# pandas >= 2.2 groupby.apply drops the grouping column; sample per class explicitly
data = pd.concat([g.sample(min(len(g), PER_CLASS), random_state=SEED) for _, g in data.groupby("task")],
                 ignore_index=True)
X_tr, X_te, y_tr, y_te = train_test_split(data["text"], data["task"], test_size=0.2, stratify=data["task"],
                                          random_state=SEED)
clf = make_pipeline(TfidfVectorizer(ngram_range=(1, 2), min_df=2, sublinear_tf=True, max_features=50_000),
                    LogisticRegression(max_iter=2000, C=4.0, class_weight="balanced"))
clf.fit(X_tr, y_tr)
pred = clf.predict(X_te)
print(classification_report(y_te, pred, digits=3))
print(f"TASK macro-F1: {f1_score(y_te, pred, average='macro'):.3f}")
# Note: math and coding come from different sources than the rest, so the classifier can partly learn
# the source style. Say this on the slide; check on a few real prompts.
joblib.dump(clf, OUT / "task_clf.joblib")

# Output length: Dolly instruction -> response tokens (same token estimate as signals.count_tokens)
dl = dolly.dropna(subset=["response"])
y = np.log1p(dl["response"].str.split().str.len() / 0.75)
Xl_tr, Xl_te, yl_tr, yl_te = train_test_split(dl["instruction"], y, test_size=0.2, random_state=SEED)
reg = make_pipeline(TfidfVectorizer(ngram_range=(1, 2), min_df=2, sublinear_tf=True), Ridge(alpha=2.0))
reg.fit(Xl_tr, yl_tr)
p = np.expm1(reg.predict(Xl_te))
t = np.expm1(yl_te)
cat = lambda v: np.digitize(np.minimum(v, 1500), [650, 1250])
print(f"LENGTH MAE: {mean_absolute_error(t, p):.0f} tokens | category accuracy: {(cat(p) == cat(t)).mean():.3f}")
base = np.full_like(t, np.median(np.expm1(yl_tr)))
print(f"  baseline (median) MAE: {mean_absolute_error(t, base):.0f} tokens")
joblib.dump(reg, OUT / "length_reg.joblib")
print("saved to", OUT)

"""Semantic cache: reuse an earlier answer when a new prompt is nearly the same as a cached one.

Why: a cache hit skips the LLM call entirely, so the saving is the whole routed footprint, not a
cheaper model. No LLM and no downloaded embedding model: prompts are compared with a stateless
character n-gram hashing vector (TF-IDF-style, l2-normalised) and cosine similarity.

Storage: Redis (one list per partition, newest first, capped and with a TTL). If REDIS_URL is unset or
Redis is down, every call returns a "disabled" result and routing carries on without the cache: the
cache can never make a request fail.

Partition = constraint key without the length + the detected task + has_tools. A hit can only reuse an
entry routed under the same quality floor, latency limit and task, so it never weakens the constraints.
Requests with an attached file or an org budget are never cached (their answer depends on more than the prompt).

Limits (say them in Q&A): lexical similarity, not meaning. Paraphrases with different words can miss,
and prompts that differ in one key word ("sorts" vs "reverses") can score high: the threshold is set
to keep wrong reuse rare on our test set (see cache_eval.py and artifacts/cache_eval.json).
"""
import json
import os
import time
import uuid

import re

import numpy as np
from sklearn.feature_extraction.text import ENGLISH_STOP_WORDS, HashingVectorizer

THRESHOLD = float(os.getenv("CACHE_THRESHOLD", "0.85"))  # tuned on the dev half of cache_eval prompts
MAX_ENTRIES = 500  # per partition; LTRIM keeps the newest
TTL_S = 24 * 3600
RETRY_S = 30.0  # after a Redis failure, do not try again for this long (no latency hit while down)
PREFIX = "eh:cache:"

_VEC = HashingVectorizer(analyzer="char_wb", ngram_range=(3, 5), n_features=2**18, alternate_sign=False,
                         norm="l2", lowercase=True)


def normalise(text: str) -> str:
    return " ".join(text.split())


def vectorise(texts: list[str]):
    return _VEC.transform([normalise(t) for t in texts])


FILLER = {"please", "pls", "thanks", "thank", "kindly", "just", "quick", "quickly"}
_WORD = re.compile(r"[a-z0-9]+")


def content_words(text: str) -> frozenset:
    """Content words, crudely stemmed (first 5 letters), without stop words and politeness fillers."""
    return frozenset(w[:5] for w in _WORD.findall(text.lower()) if w not in ENGLISH_STOP_WORDS and w not in FILLER)


def same_content(a: str, b: str) -> bool:
    """Guard against near-identical prompts that ask for something else ("sorts" vs "reverses",
    "Tunis" vs "Sfax", "Friday" vs "Monday"): a hit needs the same content words, not just similar characters."""
    return content_words(a) == content_words(b)


def similarity(a: str, b: str) -> float:
    m = vectorise([a, b])
    return float((m[0] @ m[1].T).toarray()[0, 0])


class SemanticCache:
    def __init__(self, url: str | None = None, threshold: float = THRESHOLD, client=None):
        self.url = url if url is not None else os.getenv("REDIS_URL")
        self.threshold = threshold
        self._client = client
        self._down_until = 0.0
        self.last_error: str | None = None

    def _redis(self):
        if self._client is not None:
            return self._client
        if not self.url or time.monotonic() < self._down_until:
            return None
        import redis  # imported lazily so the service starts without it
        self._client = redis.Redis.from_url(self.url, socket_timeout=0.2, socket_connect_timeout=0.2,
                                            decode_responses=True)
        return self._client

    def _fail(self, e: Exception):
        self.last_error = f"{type(e).__name__}: {e}"
        self._client = None if self.url else self._client
        self._down_until = time.monotonic() + RETRY_S

    def status(self) -> dict:
        r = self._redis()
        if r is None:
            return {"enabled": False, "reason": "REDIS_URL not set" if not self.url else f"redis down ({self.last_error})"}
        try:
            r.ping()
            return {"enabled": True, "threshold": self.threshold}
        except Exception as e:  # noqa: BLE001 - any Redis error means: run without the cache
            self._fail(e)
            return {"enabled": False, "reason": f"redis down ({self.last_error})"}

    def lookup(self, partition: str, prompt: str) -> dict:
        """Best match in the partition. Returns {enabled, hit, similarity, entry?}."""
        r = self._redis()
        if r is None:
            return {"enabled": False, "hit": False, "reason": "REDIS_URL not set" if not self.url else "redis down"}
        try:
            raw = r.lrange(PREFIX + partition, 0, MAX_ENTRIES - 1)
        except Exception as e:  # noqa: BLE001
            self._fail(e)
            return {"enabled": False, "hit": False, "reason": "redis down"}
        if not raw:
            return {"enabled": True, "hit": False, "similarity": 0.0, "threshold": self.threshold, "entries": 0}
        entries = [json.loads(x) for x in raw]
        m = vectorise([prompt] + [e["prompt"] for e in entries])
        sims = (m[1:] @ m[0].T).toarray().ravel()
        best = int(np.argmax(sims))
        out = {"enabled": True, "hit": False, "similarity": round(float(sims[best]), 4),
               "threshold": self.threshold, "entries": len(entries)}
        # Best candidate above the threshold that also passes the content-word guard
        for i in np.argsort(-sims):
            if sims[i] < self.threshold:
                break
            if same_content(prompt, entries[i]["prompt"]):
                out.update(hit=True, similarity=round(float(sims[i]), 4), entry=entries[i])
                break
        return out

    def store(self, partition: str, prompt: str, payload: dict) -> str | None:
        r = self._redis()
        if r is None:
            return None
        eid = uuid.uuid4().hex[:12]
        try:
            key = PREFIX + partition
            p = r.pipeline()
            p.lpush(key, json.dumps({"id": eid, "prompt": prompt, "created": time.time(), "payload": payload}))
            p.ltrim(key, 0, MAX_ENTRIES - 1)
            p.expire(key, TTL_S)
            p.execute()
            return eid
        except Exception as e:  # noqa: BLE001
            self._fail(e)
            return None

    def set_answer(self, partition: str, entry_id: str, answer: str) -> bool:
        """Attach the LLM answer the client got for a cached entry, so later hits can return it."""
        r = self._redis()
        if r is None:
            return False
        try:
            key = PREFIX + partition
            for i, x in enumerate(r.lrange(key, 0, MAX_ENTRIES - 1)):
                e = json.loads(x)
                if e["id"] == entry_id:
                    e["answer"] = answer
                    r.lset(key, i, json.dumps(e))
                    return True
            return False
        except Exception as e:  # noqa: BLE001
            self._fail(e)
            return False

    def clear(self) -> int:
        r = self._redis()
        if r is None:
            return 0
        try:
            keys = list(r.scan_iter(PREFIX + "*"))
            return r.delete(*keys) if keys else 0
        except Exception as e:  # noqa: BLE001
            self._fail(e)
            return 0

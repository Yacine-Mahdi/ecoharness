"""Semantic cache: hits on near-duplicates, guard against look-alike prompts, never fails without Redis."""
from fastapi.testclient import TestClient

import app.main as main
from ecoharness.semantic_cache import SemanticCache, same_content


class FakeRedis:
    """In-memory stand-in for the few Redis list commands the cache uses."""

    def __init__(self):
        self.d = {}

    def ping(self):
        return True

    def lrange(self, k, a, b):
        return self.d.get(k, [])[a:b + 1]

    def lset(self, k, i, v):
        self.d[k][i] = v

    def scan_iter(self, pattern):
        return [k for k in self.d if k.startswith(pattern.rstrip("*"))]

    def delete(self, *ks):
        return sum(self.d.pop(k, None) is not None for k in ks)

    def pipeline(self):
        r = self

        class P:
            def lpush(self, k, v):
                r.d.setdefault(k, []).insert(0, v)

            def ltrim(self, k, a, b):
                r.d[k] = r.d[k][a:b + 1]

            def expire(self, k, t):
                pass

            def execute(self):
                pass
        return P()


def client_with(cache):
    main.CACHE = cache
    return TestClient(main.app)


def test_guard_rejects_lookalikes():
    assert same_content("Write a Python function that reverses a linked list",
                        "write a python function to reverse a linked list, please")
    assert not same_content("Write a Python function that reverses a linked list",
                            "Write a Python function that sorts a linked list")
    assert not same_content("What is the weather in Tunis tomorrow?", "What is the weather in Sfax tomorrow?")


def test_hit_reuses_route_and_counts_saving():
    c = client_with(SemanticCache(url="", threshold=0.79, client=FakeRedis()))
    first = c.post("/route", json={"prompt": "Write a Python function that reverses a linked list"}).json()
    assert first["cache"]["enabled"] and not first["cache"]["hit"] and first["cache"]["entry_id"]
    again = c.post("/route", json={"prompt": "write a python function that reverses a linked list."}).json()
    ca = again["cache"]
    assert ca["hit"] and ca["similarity"] >= 0.79
    assert again["route"]["route_id"] == first["route"]["route_id"]
    # the skipped LLM call = the routed model's footprint from the dataset
    for k in ("energy_wh", "carbon_g", "water_ml"):
        assert ca["saved"][k] == again["route"][k] > 0
        assert ca["net_savings_after_cache"][k] > again["net_savings"][k]
    # a look-alike prompt with a different request is a miss
    other = c.post("/route", json={"prompt": "Write a Python function that sorts a linked list"}).json()
    assert not other["cache"]["hit"]


def test_answer_is_returned_on_hit():
    c = client_with(SemanticCache(url="", threshold=0.79, client=FakeRedis()))
    m = c.post("/route", json={"prompt": "What is the capital of Tunisia?"}).json()["cache"]
    assert c.post("/cache/answer", json={"partition": m["partition"], "entry_id": m["entry_id"], "answer": "Tunis"}).json()["stored"]
    h = c.post("/route", json={"prompt": "what is the capital of tunisia"}).json()["cache"]
    assert h["hit"] and h["answer"] == "Tunis"


def test_no_redis_falls_back_without_error():
    # Nothing listens on port 1: lookup must fail fast and routing must still answer
    c = client_with(SemanticCache(url="redis://127.0.0.1:1/0", threshold=0.79))
    r = c.post("/route", json={"prompt": "Write a Python function that reverses a linked list"})
    assert r.status_code == 200
    body = r.json()
    assert body["cache"]["enabled"] is False and body["cache"]["hit"] is False
    assert body["net_savings"]["energy_wh"] > 0
    assert c.get("/health").json()["cache"]["enabled"] is False


def test_file_and_budget_requests_skip_cache():
    c = client_with(SemanticCache(url="", threshold=0.79, client=FakeRedis()))
    r = c.post("/route", json={"prompt": "Summarise this", "context": "Some text about plants. " * 20}).json()
    assert r["cache"] is None

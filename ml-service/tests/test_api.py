from fastapi.testclient import TestClient

from app.main import app

client = TestClient(app)


def test_health():
    assert client.get("/health").json()["status"] == "ok"


def test_route_saves_vs_baseline():
    r = client.post("/route", json={"prompt": "Write a Python function that reverses a linked list"}).json()
    assert r["signals"]["task"] == "coding"
    assert r["gross_savings"]["energy_wh"] >= 0
    assert r["route"]["quality"] >= 0.9 * r["baseline"]["quality"] - 1e-9


MATH_FILE = "\n\n".join([
    "The quadratic formula gives the roots of ax^2 + bx + c = 0 as x = (-b +- sqrt(b^2 - 4ac)) / 2a.",
    "An integral computes the area under a curve. The derivative of x^n is n x^(n-1).",
    "A matrix is invertible when its determinant is non-zero. Eigenvalues solve det(A - lambda I) = 0.",
] * 20)


def test_off_topic_file_is_dropped():
    r = client.post("/route", json={"prompt": "How does photosynthesis produce oxygen in plant cells?",
                                    "context": MATH_FILE}).json()
    g = r["context_gate"]
    assert g["decision"] == "off_topic"
    assert g["input_tokens_after"] == 0 and g["input_tokens_saved"] == g["input_tokens_before"] > 0


def test_relevant_file_is_kept():
    r = client.post("/route", json={"prompt": "Use the quadratic formula to find the roots of a quadratic",
                                    "context": MATH_FILE}).json()
    assert r["context_gate"]["chunks_kept"] > 0


def test_mixed_file_keeps_only_relevant_part():
    bio = "Photosynthesis in chloroplasts uses light energy to split water, releasing oxygen. " * 30
    r = client.post("/route", json={"prompt": "How does photosynthesis release oxygen?",
                                    "context": MATH_FILE + "\n\n" + bio}).json()
    g = r["context_gate"]
    assert g["decision"] == "filtered" and g["saved_pct"] > 50

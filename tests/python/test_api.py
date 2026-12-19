"""The API end to end: queue, process, decide, audit."""
from __future__ import annotations

import pytest
from fastapi.testclient import TestClient

from apps.api import main
from core.seed import seed


@pytest.fixture
def client(db_url, engine, tx):
    with tx() as s:
        seed(s)  # the queue as the demo opens it — nothing processed yet
    main.configure(db_url)
    with TestClient(main.app) as c:
        yield c


def as_(user):
    return {"X-Demo-User": user}


def test_health_names_the_database(client, engine):
    assert client.get("/health").json() == {"status": "ok", "database": engine.dialect.name}


def test_queue_and_case_detail(client):
    ready = client.get("/cases", params={"status": "ready"}).json()
    assert {c["case_id"] for c in ready} >= {"AP-2026-04871"}
    case = client.get("/cases/AP-2026-04871").json()
    assert case["customer"]["name"] == "David Okonkwo" and case["recommendation"] is None
    tfn = [f for d in case["documents"] for f in d["fields"] if f["label"] == "Tax file number"]
    assert tfn == [{"label": "Tax file number", "value": None, "confidence": tfn[0]["confidence"],
                    "personal": True, "not_stored": "tfn"}]


def test_process_then_human_decision(client):
    assert client.post("/cases/AP-2026-04871/process").status_code == 401  # no identity
    r = client.post("/cases/AP-2026-04871/process", headers=as_("p.kaur"))
    assert r.status_code == 202 and r.json()["status"] == "APPROVAL"
    case = client.get("/cases/AP-2026-04871").json()
    assert case["recommendation"]["outcome"] == "APPROVE WITH CONDITIONS"
    assert len(client.get("/cases/AP-2026-04871/findings", params={"kind": "conflict"}).json()) >= 1

    # operations staff cannot decide credit
    r = client.post("/cases/AP-2026-04871/decision", headers=as_("a.lim"),
                    json={"outcome": "APPROVE", "reasoning": "Looks fine to me"})
    assert r.status_code == 403

    r = client.post("/cases/AP-2026-04871/decision", headers=as_("p.kaur"),
                    json={"outcome": "approve", "reasoning": "Serviceable on verified income; payout condition set."})
    assert r.status_code == 201
    assert r.json() == {"case_id": "AP-2026-04871", "outcome": "APPROVE", "status": "APPROVED",
                        "agreed_with_recommendation": True}

    # a decided case cannot be decided twice
    r = client.post("/cases/AP-2026-04871/decision", headers=as_("p.kaur"),
                    json={"outcome": "decline", "reasoning": "Changed my mind entirely"})
    assert r.status_code == 409

    events = client.get("/cases/AP-2026-04871/events").json()
    assert events[-2]["type"] == "human.decision_made" and events[-2]["actor"] == "human:p.kaur"
    assert client.get("/cases/AP-2026-04871/verify").json()["intact"] is True


def test_fraud_hold_blocks_a_credit_decision(client):
    client.post("/cases/AP-2026-04888/process", headers=as_("d.osei"))
    r = client.post("/cases/AP-2026-04888/decision", headers=as_("d.osei"),
                    json={"outcome": "decline", "reasoning": "Documents are falsified."})
    assert r.status_code == 409 and "fraud hold" in r.json()["detail"]


def test_approval_limit_is_enforced(client):
    # the senior assessor's limit is $75,000; find a processed case above it, if the scenarios have one
    big = [c for c in client.get("/cases", params={"status": "ready"}).json() if c["amount"] > 75000]
    if not big:
        pytest.skip("no ready scenario above the senior assessor limit")
    ref = big[0]["case_id"]
    client.post(f"/cases/{ref}/process", headers=as_("p.kaur"))
    if client.get(f"/cases/{ref}").json()["status"] != "APPROVAL":
        pytest.skip(f"{ref} does not route to approval")
    r = client.post(f"/cases/{ref}/decision", headers=as_("p.kaur"),
                    json={"outcome": "approve", "reasoning": "Within appetite, conditions met."})
    assert r.status_code == 403 and "approval limit" in r.json()["detail"]


def test_waiting_case_cannot_be_processed(client):
    waiting = client.get("/cases", params={"status": "awaiting"}).json()[0]["case_id"]
    r = client.post(f"/cases/{waiting}/process", headers=as_("p.kaur"))
    assert r.status_code == 409


def test_customer_view_lists_applications(client):
    cid = client.get("/cases/AP-2026-04871").json()["customer"]["customer_id"]
    cust = client.get(f"/customers/{cid}").json()
    assert [a["case_id"] for a in cust["applications"]] == ["AP-2026-04871"]


def test_demo_bootstrap_migrates_and_seeds_an_empty_database(tmp_path, monkeypatch):
    """The Vercel demo starts from an empty /tmp database on every cold start."""
    monkeypatch.setenv("APERTURE_DEMO_BOOTSTRAP", "1")
    monkeypatch.setattr(main, "_factory", None)
    monkeypatch.setenv("DATABASE_URL", f"sqlite:///{tmp_path / 'boot.db'}")
    with TestClient(main.app) as c:
        assert c.get("/", follow_redirects=False).headers["location"] == "/docs"
        assert len(c.get("/cases").json()) == 18
    main.configure(f"sqlite:///{tmp_path / 'boot.db'}")  # a second boot does not seed twice
    with TestClient(main.app) as c:
        assert len(c.get("/cases").json()) == 18

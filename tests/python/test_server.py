"""The combined server: console at /, API at /api."""
from __future__ import annotations

import base64
import hashlib
import re

import pytest
from fastapi.testclient import TestClient

from apps import server
from apps.api import main
from core.seed import seed


@pytest.fixture
def client(db_url, engine, tx):
    with tx() as s:
        seed(s)
    main.configure(db_url)
    with TestClient(server.app) as c:
        yield c


def test_console_is_served_with_the_api_switched_on(client):
    r = client.get("/")
    assert r.status_code == 200 and r.text.startswith("<!doctype html>")
    assert '<meta name="aperture-api" content="/api">' in r.text
    assert "API BRIDGE" in r.text


def test_every_inline_script_is_covered_by_the_csp(client):
    r = client.get("/")
    csp = r.headers["content-security-policy"]
    assert "unsafe-inline" not in csp.split("script-src")[1].split(";")[0]
    assert "connect-src 'self'" in csp
    for m in re.finditer(r"<script(?![^>]*\bsrc=)[^>]*>([\s\S]*?)</script>", r.text):
        h = base64.b64encode(hashlib.sha256(m.group(1).encode()).digest()).decode()
        assert f"'sha256-{h}'" in csp


def test_api_lives_under_api(client):
    assert client.get("/api/health").json()["status"] == "ok"
    assert client.get("/api/", follow_redirects=False).headers["location"] == "/api/docs"
    state = {x["case_id"]: x for x in client.get("/api/console/state").json()}
    assert state["AP-2026-04871"] == {"case_id": "AP-2026-04871", "status": "READY", "processed": False, "decision": None}


def test_console_state_reflects_processing_and_the_decision(client):
    h = {"X-Demo-User": "p.kaur"}
    client.post("/api/cases/AP-2026-04871/process", headers=h)
    client.post("/api/cases/AP-2026-04871/decision", headers=h,
                json={"outcome": "approve", "reasoning": "Serviceable; payout condition set."})
    x = {s["case_id"]: s for s in client.get("/api/console/state").json()}["AP-2026-04871"]
    assert x["status"] == "APPROVED" and x["processed"] is True
    assert x["decision"]["decided_by"] == "p.kaur" and x["decision"]["agreed_with_recommendation"] is True

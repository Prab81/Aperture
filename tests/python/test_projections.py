"""Projections are derived: rebuilding them from the log gives the same tables."""
from __future__ import annotations

from decimal import Decimal

import pytest
from sqlalchemy import func, select

from core import services
from core.db.models import (PROJECTION_TABLES, AgentRun, Application, Case, Decision, EventRecord, Finding,
                            PolicyPack, Recommendation)
from core.kernel.projector import rebuild
from core.seed import seed


def _snapshot(s):
    snap = {}
    for model in PROJECTION_TABLES:
        cols = [c for c in model.__table__.columns if c.name != "id"]  # surrogate keys are renumbered on replay
        rows = s.execute(select(*cols)).all()
        snap[model.__tablename__] = sorted(tuple(str(v) for v in r) for r in rows)
    return snap


def test_seed_matches_the_scenarios(seeded, tx):
    assert seeded["cases"] == 18 and seeded["processed"] == 12
    with tx() as s:
        assert s.scalar(select(func.count()).select_from(Case)) == 18
        c = s.get(Case, "AP-2026-04871")
        assert c.status == "APPROVAL" and c.policy_pack_id == "au_unsecured_pl@2.3.0"
        assert s.get(Application, "AP-2026-04871").amount == Decimal("30000.00")
        assert s.get(Recommendation, "AP-2026-04871").outcome == "APPROVE WITH CONDITIONS"
        assert s.get(Case, "AP-2026-04888").status == "FRAUD"
        assert s.scalar(select(func.count()).select_from(Finding).where(Finding.case_id == "AP-2026-04871")) > 10


def test_secured_cases_run_the_collateral_agent(seeded, tx):
    with tx() as s:
        secured = s.scalars(select(Case).where(Case.product_code.in_(["AUTO", "HOME"]),
                                               Case.status == "APPROVAL")).first()
        assert s.get(AgentRun, (secured.case_id, "collat")).status == "completed"


def test_rebuild_reproduces_every_projection(seeded, tx):
    with tx() as s:
        services.decide(s, "AP-2026-04871", "p.kaur", "APPROVE", "Serviceable; payout condition accepted.")
    with tx() as s:
        before = _snapshot(s)
    with tx() as s:
        n = rebuild(s)
        assert n == s.scalar(select(func.count()).select_from(EventRecord))
    with tx() as s:
        assert _snapshot(s) == before


def test_seed_is_idempotent(seeded, tx):
    with tx() as s:
        events = s.scalar(select(func.count()).select_from(EventRecord))
        again = seed(s, process=True)
        assert again["cases"] == 0
        assert s.scalar(select(func.count()).select_from(EventRecord)) == events


def test_published_policy_pack_cannot_be_changed(seeded, tx, monkeypatch):
    from core import config
    original = config.load("policy_packs/au_unsecured_pl.json")
    edited = dict(original, severities=original["severities"] + ["NEW"])
    real = config.load.__wrapped__
    monkeypatch.setattr(config, "load", lambda rel: edited if rel == "policy_packs/au_unsecured_pl.json" else real(rel))
    with pytest.raises(config.PolicyPackChanged), tx() as s:
        config.load_reference(s)
    with tx() as s:
        assert s.get(PolicyPack, "au_unsecured_pl@2.3.0").content == original


def test_processing_waits_for_documents(seeded, tx):
    with tx() as s:
        waiting = s.scalars(select(Case).where(Case.status == "AWAITING")).first()
    with pytest.raises(services.Conflict, match="waiting for documents"), tx() as s:
        services.process_case(s, waiting.case_id, {}, {"v": "APPROVE"})


def test_no_decision_without_a_person(seeded, tx):
    with tx() as s:
        assert s.scalar(select(func.count()).select_from(Decision)) == 0
        actors = set(s.scalars(select(EventRecord.actor_type).where(EventRecord.type == "human.decision_made")))
        assert actors <= {"human"}

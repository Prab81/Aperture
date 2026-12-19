"""Seed a database from config/scenarios — the same cases the demonstrator shows.

    seed(session)                  the work queue as the demo opens it
    seed(session, process=True)    and replay every scripted agent trace
"""
from __future__ import annotations

from datetime import datetime, timedelta, timezone

from sqlalchemy.orm import Session

from core import config, services
from core.db.models import Case


def scenarios() -> list[dict]:
    unsecured = [dict(c, pr="PL") for c in config.load("scenarios/cases-unsecured.json")["cases"]]
    return unsecured + config.load("scenarios/cases-secured.json")["cases"]


def scenario(case_id: str) -> dict:
    hit = next((c for c in scenarios() if c["ref"] == case_id), None)
    if hit is None:
        raise services.NotFound(f"no scripted trace for {case_id}")
    return hit


def bundle(name: str | None) -> list[dict]:
    """Document bundles authored in config. The console generates the others
    at runtime for display only; they are not seeded."""
    b = config.load("scenarios/document-bundles.json")["bundles"].get(name or "")
    return b["split"] if b else []


def seed(s: Session, process: bool = False, now: datetime | None = None) -> dict:
    now = now or datetime.now(timezone.utc)
    config.load_reference(s)
    report = {"customers": 0, "cases": 0, "documents": 0, "processed": 0, "redactions": []}
    for c in scenarios():
        if s.get(Case, c["ref"]):
            continue  # idempotent: an existing case is left alone
        arrived = now - timedelta(minutes=c.get("arr", 0))
        cid, created = services.register_customer(s, c["nm"].strip('"'), occurred_at=arrived)
        report["customers"] += created
        services.create_case(s, c["ref"], cid, c["pr"], amount=c["amt"], term_months=c["term"], purpose=c["purp"],
                             occupation=c.get("occ"), applicant_age=c.get("age"), channel=c.get("chan"),
                             status=c["st"], occurred_at=arrived)
        report["cases"] += 1
        docs = bundle(c.get("bundle"))
        if docs:
            report["redactions"] += [f"{c['ref']}: {r}" for r in services.receive_documents(s, c["ref"], docs, occurred_at=arrived)]
            report["documents"] += len(docs)
        if process and c["st"] == "READY" and c.get("ag") and c.get("out"):
            services.process_case(s, c["ref"], c["ag"], c["out"])
            report["processed"] += 1
    return report

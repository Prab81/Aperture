"""Projections: the read model, folded from the event log.

``project`` applies one event; ``rebuild`` deletes every projection table and
replays the whole log in global order. If a rebuild ever produces something
different from the live tables, a projection is reading state it should not —
the test suite checks exactly that.
"""
from __future__ import annotations

import re
from datetime import date
from decimal import Decimal
from typing import Callable

from sqlalchemy import delete, select
from sqlalchemy.orm import Session

from core.db.models import (PROJECTION_TABLES, AgentRun, Application, Artefact, Case, Customer, CustomerMerge,
                            Decision, EventRecord, ExtractedField, Finding, IntegrityCheck, Recommendation)

Handler = Callable[[Session, EventRecord, dict], None]
HANDLERS: dict[str, Handler] = {}

FINDING_KINDS = {"f": "finding", "c": "conflict", "x": "flag"}


def handles(event_type: str):
    def deco(fn: Handler) -> Handler:
        HANDLERS[event_type] = fn
        return fn
    return deco


def name_key(full_name: str) -> str:
    """Normalised name for matching a returning customer: case, punctuation and
    spacing do not create a second customer."""
    return re.sub(r"\s+", " ", re.sub(r"[^\w\s]", "", full_name)).strip().lower()


def case_id_of(rec: EventRecord) -> str:
    if not rec.stream_id.startswith("case:"):
        raise ValueError(f"{rec.type} must be written to a case stream, not {rec.stream_id}")
    return rec.stream_id[len("case:"):]


def _touch(session: Session, rec: EventRecord) -> Case | None:
    case = session.get(Case, case_id_of(rec))
    if case:
        case.updated_at = rec.occurred_at
        case.last_sequence = rec.sequence
    return case


# ── customers ──────────────────────────────────────────────────────────────

@handles("customer.registered")
def _customer_registered(s: Session, rec: EventRecord, p: dict) -> None:
    s.add(Customer(customer_id=p["customer_id"], full_name=p["full_name"], name_key=name_key(p["full_name"]),
                   date_of_birth=date.fromisoformat(p["date_of_birth"]) if p.get("date_of_birth") else None,
                   lender_system=p.get("lender_system"), lender_ref=p.get("lender_ref"),
                   created_at=rec.occurred_at))


@handles("customer.merged")
def _customer_merged(s: Session, rec: EventRecord, p: dict) -> None:
    merged = s.get(Customer, p["merged_id"])
    merged.merged_into = p["survivor_id"]
    for case in s.scalars(select(Case).where(Case.customer_id == p["merged_id"])):
        case.customer_id = p["survivor_id"]
    s.add(CustomerMerge(survivor_id=p["survivor_id"], merged_id=p["merged_id"], reason=p["reason"],
                        merged_by=rec.actor_id, merged_at=rec.occurred_at, event_id=rec.event_id))


# ── case and application ───────────────────────────────────────────────────

@handles("case.created")
def _case_created(s: Session, rec: EventRecord, p: dict) -> None:
    s.add(Case(case_id=case_id_of(rec), customer_id=p["customer_id"], product_code=p["product_code"],
               status=p["status"], channel=p.get("channel"), policy_pack_id=p["policy_pack_id"],
               plan_id=p["plan_id"], created_at=rec.occurred_at, updated_at=rec.occurred_at,
               last_sequence=rec.sequence))


@handles("application.captured")
def _application_captured(s: Session, rec: EventRecord, p: dict) -> None:
    s.add(Application(case_id=case_id_of(rec), amount=Decimal(str(p["amount"])), term_months=p["term_months"],
                      purpose=p["purpose"], occupation=p.get("occupation"), applicant_age=p.get("applicant_age"),
                      captured_at=rec.occurred_at))
    _touch(s, rec)


@handles("case.status_changed")
def _status_changed(s: Session, rec: EventRecord, p: dict) -> None:
    _touch(s, rec).status = p["status"]


# ── evidence ───────────────────────────────────────────────────────────────

@handles("evidence.artefact_received")
def _artefact_received(s: Session, rec: EventRecord, p: dict) -> None:
    case_id = case_id_of(rec)
    artefact_id = f"{case_id}/{p['doc_id']}"
    s.add(Artefact(artefact_id=artefact_id, case_id=case_id, doc_type=p["doc_type"],
                   description=p.get("description"), pages=p.get("pages"),
                   classification_confidence=p.get("confidence"), storage_uri=p.get("storage_uri"),
                   content_sha256=p.get("content_sha256"), received_at=rec.occurred_at))
    s.flush()
    for e in p.get("entities", []):
        s.add(ExtractedField(artefact_id=artefact_id, field_key=e.get("f"), label=e["k"],
                             value=None if e.get("redacted") else e.get("v"), confidence=e.get("c"),
                             locator=e.get("loc"), is_personal=bool(e.get("pii")),
                             redacted_reason=e.get("redacted")))
    for c in p.get("checks", []):
        s.add(IntegrityCheck(artefact_id=artefact_id, name=c["n"], result=c["r"], detail=c.get("d")))
    _touch(s, rec)


# ── agents ─────────────────────────────────────────────────────────────────

@handles("agent.started")
def _agent_started(s: Session, rec: EventRecord, p: dict) -> None:
    s.add(AgentRun(case_id=case_id_of(rec), agent_id=p["agent_id"], status="running", steps=0,
                   provider=p.get("provider")))
    _touch(s, rec)


def _run(s: Session, rec: EventRecord, agent_id: str) -> AgentRun:
    run = s.get(AgentRun, (case_id_of(rec), agent_id))
    if run is None:
        raise ValueError(f"{rec.type} for {agent_id} before agent.started")
    run.steps += 1
    return run


@handles("agent.activity")
def _agent_activity(s: Session, rec: EventRecord, p: dict) -> None:
    _run(s, rec, p["agent_id"])
    _touch(s, rec)


@handles("agent.finding_emitted")
def _finding(s: Session, rec: EventRecord, p: dict) -> None:
    _run(s, rec, p["agent_id"])
    s.add(Finding(case_id=case_id_of(rec), agent_id=p["agent_id"], kind=p["kind"], title=p["title"],
                  detail=p.get("detail"), evidence_ref=p.get("evidence_ref"), event_id=rec.event_id))
    _touch(s, rec)


@handles("agent.completed")
def _agent_completed(s: Session, rec: EventRecord, p: dict) -> None:
    s.get(AgentRun, (case_id_of(rec), p["agent_id"])).status = "completed"
    _touch(s, rec)


@handles("agent.recommendation_made")
def _recommendation(s: Session, rec: EventRecord, p: dict) -> None:
    s.add(Recommendation(case_id=case_id_of(rec), outcome=p["outcome"], confidence=p.get("confidence"),
                         rationale=p.get("rationale"), conditions=p.get("conditions", []),
                         policy_results=p.get("policy_results", []), assessment=p.get("assessment", {}),
                         conflicts=p.get("conflicts", []), route_to=p["route_to"], event_id=rec.event_id))
    _touch(s, rec)


# ── the human decision ─────────────────────────────────────────────────────

@handles("human.decision_made")
def _decision(s: Session, rec: EventRecord, p: dict) -> None:
    s.add(Decision(case_id=case_id_of(rec), outcome=p["outcome"], reasoning=p["reasoning"],
                   decided_by=rec.actor_id, decided_role=p["decided_role"],
                   agreed_with_recommendation=p.get("agreed_with_recommendation"),
                   decided_at=rec.occurred_at, event_id=rec.event_id))
    _touch(s, rec)


# ── entry points ───────────────────────────────────────────────────────────

def project(session: Session, rec: EventRecord) -> None:
    handler = HANDLERS.get(rec.type)
    if handler is None:
        raise ValueError(f"no projection for event type {rec.type}")
    handler(session, rec, rec.payload)


def rebuild(session: Session) -> int:
    """Delete every projection and replay the log. Returns events replayed."""
    for table in PROJECTION_TABLES:
        if table is Customer:
            session.execute(Customer.__table__.update().values(merged_into=None))
        session.execute(delete(table))
    n = 0
    for rec in session.scalars(select(EventRecord).order_by(EventRecord.position)):
        project(session, rec)
        session.flush()
        n += 1
    return n

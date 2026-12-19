"""Aperture API.

    uvicorn apps.api.main:app --reload

Identity is SIMULATED: the caller names a demo user in the X-Demo-User header
(see config/scenarios/demo-users.json). That stands in for the OIDC token a
real deployment receives from the lender's identity provider — swap
``current_user`` for token validation; nothing else changes.

APERTURE_DEMO_BOOTSTRAP=1 makes the first request migrate the database and,
if it holds no cases, seed the demo scenarios. The Vercel demo deployment
uses it with SQLite in /tmp, which is per instance and resets on a cold
start — demo data only.
"""
from __future__ import annotations

import os
import threading
from typing import Annotated, Iterator

from fastapi import Depends, FastAPI, Header, HTTPException, Query, Request
from fastapi.responses import JSONResponse, RedirectResponse
from pydantic import BaseModel, Field
from sqlalchemy import func, select
from sqlalchemy.orm import Session

from core import seed as scenarios
from core import services
from core.db import database_url, make_engine, make_sessionmaker, transaction
from core.db.models import (AgentRun, Application, Artefact, Case, Customer, Decision, EventRecord, ExtractedField,
                            Finding, IntegrityCheck, Recommendation)
from core.kernel import ChainBroken, ConcurrencyError, EventStore

app = FastAPI(title="Aperture API", version="0.10.0",
              description="Origination cases, the customer registry, the event log and the human decision.")
_factory = None
_boot_lock = threading.Lock()


def configure(url: str | None = None) -> None:
    """Point the app at a database (tests call this with a throwaway one)."""
    global _factory
    url = url or database_url()
    if os.environ.get("APERTURE_DEMO_BOOTSTRAP") == "1":
        from core.cli import migrate
        migrate(url)
    _factory = make_sessionmaker(make_engine(url))
    if os.environ.get("APERTURE_DEMO_BOOTSTRAP") == "1":
        with transaction(_factory) as s:
            if not s.scalar(select(func.count()).select_from(Case)):
                scenarios.seed(s)


def db() -> Iterator[Session]:
    if _factory is None:
        with _boot_lock:  # one bootstrap per process, however many requests arrive at once
            if _factory is None:
                configure()
    s = _factory()
    try:
        yield s
        s.commit()
    except Exception:
        s.rollback()
        raise
    finally:
        s.close()


DB = Annotated[Session, Depends(db)]


def current_user(x_demo_user: Annotated[str | None, Header()] = None) -> str:
    if not x_demo_user:
        raise HTTPException(401, "X-Demo-User header required (simulated sign-in)")
    return x_demo_user


@app.exception_handler(services.DomainError)
def _domain_error(_, exc: services.DomainError):
    return JSONResponse({"detail": str(exc)}, status_code=exc.status)


@app.exception_handler(ConcurrencyError)
def _concurrency(_, exc: ConcurrencyError):
    return JSONResponse({"detail": str(exc)}, status_code=409)


# ── views ──────────────────────────────────────────────────────────────────

def _case_summary(s: Session, c: Case) -> dict:
    a = s.get(Application, c.case_id)
    cust = s.get(Customer, c.customer_id)
    return {"case_id": c.case_id, "status": c.status, "product": c.product_code, "channel": c.channel,
            "customer": {"customer_id": cust.customer_id, "name": cust.full_name},
            "amount": float(a.amount) if a else None, "term_months": a.term_months if a else None,
            "purpose": a.purpose if a else None, "policy_pack": c.policy_pack_id,
            "created_at": c.created_at.isoformat(), "updated_at": c.updated_at.isoformat()}


@app.get("/", include_in_schema=False)
def root(request: Request):
    # root_path is "/api" when this app is mounted under the console server
    return RedirectResponse(request.scope.get("root_path", "") + "/docs")


@app.get("/health")
def health(s: DB):
    s.execute(select(1))
    return {"status": "ok", "database": s.get_bind().dialect.name}


@app.get("/cases")
def list_cases(s: DB, status: str | None = Query(None)):
    q = select(Case).order_by(Case.created_at)
    if status:
        q = q.where(Case.status == status.upper())
    return [_case_summary(s, c) for c in s.scalars(q)]


@app.get("/console/state")
def console_state(s: DB):
    """What the console needs at load: each case's status, whether the agents
    have run, and the recorded decision if there is one."""
    out = []
    for c in s.scalars(select(Case).order_by(Case.created_at)):
        d = s.get(Decision, c.case_id)
        out.append({"case_id": c.case_id, "status": c.status,
                    "processed": s.get(Recommendation, c.case_id) is not None,
                    "decision": None if not d else {
                        "outcome": d.outcome, "decided_by": d.decided_by, "role": d.decided_role,
                        "reasoning": d.reasoning, "agreed_with_recommendation": d.agreed_with_recommendation}})
    return out


@app.get("/cases/{case_id}")
def get_case(case_id: str, s: DB):
    c = s.get(Case, case_id)
    if not c:
        raise HTTPException(404, f"no case {case_id}")
    out = _case_summary(s, c)
    a = s.get(Application, case_id)
    out["application"] = {"occupation": a.occupation, "applicant_age": a.applicant_age} if a else None
    out["documents"] = []
    for art in s.scalars(select(Artefact).where(Artefact.case_id == case_id).order_by(Artefact.artefact_id)):
        out["documents"].append({
            "artefact_id": art.artefact_id, "type": art.doc_type, "description": art.description,
            "pages": art.pages, "confidence": art.classification_confidence,
            "fields": [{"label": f.label, "value": f.value, "confidence": f.confidence, "personal": f.is_personal,
                        **({"not_stored": f.redacted_reason} if f.redacted_reason else {})}
                       for f in s.scalars(select(ExtractedField).where(ExtractedField.artefact_id == art.artefact_id)
                                          .order_by(ExtractedField.id))],
            "checks": [{"name": k.name, "result": k.result, "detail": k.detail}
                       for k in s.scalars(select(IntegrityCheck).where(IntegrityCheck.artefact_id == art.artefact_id)
                                          .order_by(IntegrityCheck.id))]})
    out["agents"] = [{"agent": r.agent_id, "status": r.status, "steps": r.steps, "provider": r.provider}
                     for r in s.scalars(select(AgentRun).where(AgentRun.case_id == case_id))]
    rec = s.get(Recommendation, case_id)
    out["recommendation"] = None if not rec else {
        "outcome": rec.outcome, "confidence": rec.confidence, "rationale": rec.rationale,
        "conditions": rec.conditions, "conflicts": rec.conflicts, "policy_results": rec.policy_results,
        "assessment": rec.assessment, "route_to": rec.route_to}
    d = s.get(Decision, case_id)
    out["decision"] = None if not d else {
        "outcome": d.outcome, "reasoning": d.reasoning, "decided_by": d.decided_by, "role": d.decided_role,
        "agreed_with_recommendation": d.agreed_with_recommendation, "decided_at": d.decided_at.isoformat()}
    return out


@app.get("/cases/{case_id}/findings")
def case_findings(case_id: str, s: DB, kind: str | None = None):
    q = select(Finding).where(Finding.case_id == case_id).order_by(Finding.id)
    if kind:
        q = q.where(Finding.kind == kind)
    return [{"agent": f.agent_id, "kind": f.kind, "title": f.title, "detail": f.detail,
             "evidence": f.evidence_ref, "event_id": f.event_id} for f in s.scalars(q)]


@app.get("/cases/{case_id}/events")
def case_events(case_id: str, s: DB, from_sequence: int = 1):
    return [{"sequence": e.sequence, "event_id": e.event_id, "type": e.type,
             "actor": f"{e.actor_type}:{e.actor_id}", "at": e.occurred_at.isoformat(), "payload": e.payload,
             "hash": e.hash} for e in EventStore.read(s, f"case:{case_id}", from_sequence)]


@app.get("/cases/{case_id}/verify")
def verify_case(case_id: str, s: DB):
    try:
        n = EventStore.verify(s, f"case:{case_id}")
    except ChainBroken as exc:
        return JSONResponse({"intact": False, "detail": str(exc)}, status_code=409)
    if n == 0:
        raise HTTPException(404, f"no case {case_id}")
    return {"intact": True, "events": n}


@app.get("/customers/{customer_id}")
def get_customer(customer_id: str, s: DB):
    c = s.get(Customer, customer_id)
    if not c:
        raise HTTPException(404, f"no customer {customer_id}")
    if c.merged_into:
        return JSONResponse({"detail": "merged", "merged_into": c.merged_into}, status_code=301,
                            headers={"Location": f"/customers/{c.merged_into}"})
    return {"customer_id": c.customer_id, "name": c.full_name,
            "date_of_birth": c.date_of_birth.isoformat() if c.date_of_birth else None,
            "lender_system": c.lender_system, "lender_ref": c.lender_ref,
            "applications": [_case_summary(s, k) for k in services.customer_history(s, customer_id)]}


# ── commands ───────────────────────────────────────────────────────────────

class MergeRequest(BaseModel):
    merged_id: str
    reason: str = Field(min_length=3)


@app.post("/customers/{survivor_id}/merge", status_code=201)
def merge(survivor_id: str, body: MergeRequest, s: DB, user: Annotated[str, Depends(current_user)]):
    who = services.officer(s, user)
    if "case:process" not in who.scopes:
        raise HTTPException(403, f"{user} cannot merge customer records")
    services.merge_customers(s, survivor_id, body.merged_id, body.reason, user)
    return {"survivor_id": survivor_id, "merged_id": body.merged_id}


@app.post("/cases/{case_id}/process", status_code=202)
def process(case_id: str, s: DB, user: Annotated[str, Depends(current_user)]):
    """Run the agent plan. Today the scripted provider replays the recorded
    trace for the case; a live model provider emits the same events."""
    if "case:process" not in services.officer(s, user).scopes:
        raise HTTPException(403, f"{user} cannot process cases")
    sc = scenarios.scenario(case_id)
    if not sc.get("ag") or not sc.get("out"):
        raise HTTPException(409, f"{case_id} has no scripted trace to replay")
    services.process_case(s, case_id, sc["ag"], sc["out"])
    return {"case_id": case_id, "status": s.get(Case, case_id).status}


class DecisionRequest(BaseModel):
    outcome: str = Field(pattern="^(?i:approve|decline)$")
    reasoning: str = Field(min_length=10)


@app.post("/cases/{case_id}/decision", status_code=201)
def decision(case_id: str, body: DecisionRequest, s: DB, user: Annotated[str, Depends(current_user)]):
    services.decide(s, case_id, user, body.outcome, body.reasoning)
    d = s.get(Decision, case_id)
    return {"case_id": case_id, "outcome": d.outcome, "status": s.get(Case, case_id).status,
            "agreed_with_recommendation": d.agreed_with_recommendation}

"""Commands. Each one checks its rules against the projections, then appends
events — it never writes a projection table directly."""
from __future__ import annotations

from dataclasses import dataclass
from datetime import datetime
from decimal import Decimal
from typing import Any

from sqlalchemy import and_, select
from sqlalchemy.orm import Session
from ulid import ULID

from core import config
from core.db.models import Application, Case, Customer, Recommendation, Role
from core.kernel import EventStore, NewEvent
from core.kernel.projector import FINDING_KINDS, name_key, project


class DomainError(RuntimeError):
    status = 400


class NotFound(DomainError):
    status = 404


class Forbidden(DomainError):
    status = 403


class Conflict(DomainError):
    status = 409


def store() -> EventStore:
    return EventStore(projector=project)


# ── customers ──────────────────────────────────────────────────────────────

def find_customer(s: Session, full_name: str, date_of_birth: str | None = None,
                  lender_system: str | None = None, lender_ref: str | None = None) -> Customer | None:
    """A returning customer is matched on the lender's own reference first,
    then on normalised name AND date of birth. Name alone never matches —
    two people can share a name."""
    if lender_system and lender_ref:
        hit = s.scalar(select(Customer).where(and_(Customer.lender_system == lender_system,
                                                   Customer.lender_ref == lender_ref)))
        if hit:
            return _survivor(s, hit)
    if date_of_birth:
        hit = s.scalars(select(Customer).where(and_(
            Customer.name_key == name_key(full_name),
            Customer.date_of_birth == datetime.fromisoformat(date_of_birth).date()))
            .order_by(Customer.merged_into.is_(None).desc())).first()
        if hit:
            return _survivor(s, hit)  # a merged-away record resolves to the one it was merged into
    return None


def _survivor(s: Session, c: Customer) -> Customer:
    while c.merged_into:
        c = s.get(Customer, c.merged_into)
    return c


def register_customer(s: Session, full_name: str, *, date_of_birth: str | None = None,
                      lender_system: str | None = None, lender_ref: str | None = None,
                      actor: tuple[str, str] = ("system", "aperture"),
                      occurred_at: datetime | None = None) -> tuple[str, bool]:
    """Returns (customer_id, created)."""
    existing = find_customer(s, full_name, date_of_birth, lender_system, lender_ref)
    if existing:
        return existing.customer_id, False
    cid = f"CUS-{ULID()}"
    store().append(s, f"customer:{cid}", 0, [NewEvent(
        "customer.registered",
        {"customer_id": cid, "full_name": full_name, "date_of_birth": date_of_birth,
         "lender_system": lender_system, "lender_ref": lender_ref},
        actor_type=actor[0], actor_id=actor[1], occurred_at=occurred_at)])
    return cid, True


def merge_customers(s: Session, survivor_id: str, merged_id: str, reason: str, actor_id: str) -> None:
    if survivor_id == merged_id:
        raise Conflict("a customer cannot be merged into itself")
    survivor, merged = s.get(Customer, survivor_id), s.get(Customer, merged_id)
    if not survivor or not merged:
        raise NotFound("unknown customer")
    if merged.merged_into or survivor.merged_into:
        raise Conflict("one of these customers has already been merged")
    stream = f"customer:{survivor_id}"
    store().append(s, stream, EventStore.current_sequence(s, stream), [NewEvent(
        "customer.merged", {"survivor_id": survivor_id, "merged_id": merged_id, "reason": reason},
        actor_type="human", actor_id=actor_id)])


def customer_history(s: Session, customer_id: str) -> list[Case]:
    """Every application this customer has made, including declined ones and
    those filed under records since merged into this one."""
    return list(s.scalars(select(Case).where(Case.customer_id == customer_id).order_by(Case.created_at)))


# ── cases ──────────────────────────────────────────────────────────────────

def create_case(s: Session, case_id: str, customer_id: str, product_code: str, *, amount: float, term_months: int,
                purpose: str, occupation: str | None = None, applicant_age: int | None = None,
                channel: str | None = None, status: str = "NEW", occurred_at: datetime | None = None) -> None:
    product = config.catalogue()["products"].get(product_code)
    if product is None:
        raise NotFound(f"unknown product {product_code}")
    stream = f"case:{case_id}"
    if EventStore.current_sequence(s, stream):
        raise Conflict(f"case {case_id} already exists")
    store().append(s, stream, 0, [
        NewEvent("case.created", {"customer_id": customer_id, "product_code": product_code, "channel": channel,
                                  "status": status, "policy_pack_id": product["pack"], "plan_id": product["plan"]},
                 occurred_at=occurred_at),
        NewEvent("application.captured", {"amount": amount, "term_months": term_months, "purpose": purpose,
                                          "occupation": occupation, "applicant_age": applicant_age},
                 occurred_at=occurred_at),
    ])


def receive_documents(s: Session, case_id: str, documents: list[dict[str, Any]],
                      occurred_at: datetime | None = None) -> list[str]:
    """documents: [{id, type, sub, pg, conf, ent:[…], checks:[…]}] as produced by
    document intelligence. Returns what the privacy guard removed."""
    stream = f"case:{case_id}"
    res = store().append(s, stream, EventStore.current_sequence(s, stream), [NewEvent(
        "evidence.artefact_received",
        {"doc_id": d["id"], "doc_type": d["type"], "description": d.get("sub"), "pages": d.get("pg"),
         "confidence": d.get("conf"), "storage_uri": d.get("storage_uri"),
         "content_sha256": d.get("content_sha256"), "entities": d.get("ent", []), "checks": d.get("checks", [])},
        actor_type="agent", actor_id="docint", occurred_at=occurred_at) for d in documents])
    return [r.replace("evidence.artefact_received: payload.", "") for r in res.redactions]


def _case(s: Session, case_id: str) -> Case:
    case = s.get(Case, case_id)
    if case is None:
        raise NotFound(f"no case {case_id}")
    return case


def process_case(s: Session, case_id: str, trace: dict[str, list], outcome: dict[str, Any],
                 provider: str = "scripted") -> None:
    """Run the plan for a case. With the scripted provider the agents replay a
    recorded trace; a live provider will emit the same event types."""
    case = _case(s, case_id)
    # Gate B: nothing runs until the payslips and statements are in.
    if case.status in ("NEW", "AWAITING"):
        raise Conflict(f"{case_id} is waiting for documents — processing pauses until they arrive")
    if case.status != "READY":
        raise Conflict(f"{case_id} is {case.status}; only a case with documents received can be processed")
    events: list[NewEvent] = [NewEvent("case.status_changed", {"status": "PROCESSING"})]
    for agent_id in config.run_order(case.product_code):
        steps = trace.get(agent_id)
        if not steps:
            continue
        a = ("agent", agent_id)
        events.append(NewEvent("agent.started", {"agent_id": agent_id, "provider": provider},
                               actor_type=a[0], actor_id=a[1]))
        for step in steps:
            kind, title, detail, ref = (list(step) + [None, None, None])[:4]
            if kind == "a":
                events.append(NewEvent("agent.activity", {"agent_id": agent_id, "text": title},
                                       actor_type=a[0], actor_id=a[1]))
            else:
                events.append(NewEvent("agent.finding_emitted",
                                       {"agent_id": agent_id, "kind": FINDING_KINDS.get(kind, "finding"),
                                        "title": title, "detail": detail, "evidence_ref": ref},
                                       actor_type=a[0], actor_id=a[1]))
        events.append(NewEvent("agent.completed", {"agent_id": agent_id}, actor_type=a[0], actor_id=a[1]))
    route_to = outcome.get("end", "APPROVAL")
    events.append(NewEvent("agent.recommendation_made", {
        "outcome": outcome["v"], "confidence": (outcome.get("conf") or 0) / 100, "rationale": outcome.get("lede"),
        "conditions": outcome.get("cond", []),
        "policy_results": [dict(zip(("rule_id", "rule", "value", "result", "source"), r)) for r in outcome.get("rules", [])],
        "assessment": {"serviceability": outcome.get("serv", []), "ratios": outcome.get("ratios", [])},
        "conflicts": [dict(zip(("title", "detail", "severity", "resolution"), c)) for c in outcome.get("cflicts", [])],
        "route_to": route_to}, actor_type="agent", actor_id="memo"))
    events.append(NewEvent("case.status_changed", {"status": route_to}))
    stream = f"case:{case_id}"
    store().append(s, stream, case.last_sequence, events)


@dataclass
class Officer:
    user_id: str
    role: str
    scopes: list[str]
    limit: Decimal


def officer(s: Session, user_id: str) -> Officer:
    user = next((u for u in config.users() if u["id"] == user_id), None)
    if user is None:
        raise Forbidden(f"unknown user {user_id}")
    role = s.get(Role, user["role"])
    return Officer(user_id, role.code, list(role.scopes), Decimal(role.approval_limit))


def decide(s: Session, case_id: str, user_id: str, outcome: str, reasoning: str) -> None:
    """The human decision. A person decides every case: there is no code path
    that records a decision with an agent or system actor."""
    outcome = outcome.upper()
    if outcome not in ("APPROVE", "DECLINE"):
        raise DomainError("outcome must be APPROVE or DECLINE")
    if not reasoning or not reasoning.strip():
        raise DomainError("a decision needs recorded reasoning")
    case = _case(s, case_id)
    if case.status == "FRAUD":
        raise Conflict(f"{case_id} is on fraud hold; financial-crime must clear it before a credit decision")
    if case.status != "APPROVAL":
        raise Conflict(f"{case_id} is {case.status}, not ready for a decision")
    who = officer(s, user_id)
    if "decision:approve" not in who.scopes:
        raise Forbidden(f"{user_id} ({who.role}) cannot record a credit decision")
    amount = s.get(Application, case_id).amount
    if outcome == "APPROVE" and Decimal(amount) > who.limit:
        raise Forbidden(f"${amount:,.0f} is above {user_id}'s approval limit of ${who.limit:,.0f}")
    rec = s.get(Recommendation, case_id)
    rec_dir = None
    if rec:
        rec_dir = "APPROVE" if rec.outcome.startswith("APPROVE") else "DECLINE" if rec.outcome.startswith("DECLINE") else None
    stream = f"case:{case_id}"
    store().append(s, stream, case.last_sequence, [
        NewEvent("human.decision_made", {"outcome": outcome, "reasoning": reasoning.strip(), "decided_role": who.role,
                                         "agreed_with_recommendation": None if rec_dir is None else rec_dir == outcome},
                 actor_type="human", actor_id=user_id),
        NewEvent("case.status_changed", {"status": "APPROVED" if outcome == "APPROVE" else "DECLINED"},
                 actor_type="human", actor_id=user_id),
    ])

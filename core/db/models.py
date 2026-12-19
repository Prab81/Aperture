"""Schema.

Three groups of tables:

1. ``event_log`` — the source of truth. Append-only, enforced by database
   triggers (see the initial migration), hash-chained per stream.
2. Projections — cases, customers, applications, artefacts, findings,
   recommendations, decisions. Derived from the log, rebuilt by
   ``core.kernel.projector.rebuild``. Deleting them loses nothing.
3. Reference data — policy packs, products and roles, loaded from config/.

What is deliberately NOT here: tax file numbers, full bank account numbers,
card numbers, and identity-document numbers (licence, passport, Medicare).
``core.privacy.guard`` strips them before any event is written, so no table
has a column for them. Where a document carried one, ``extracted_fields``
records that it was seen and discarded (``redacted_reason``), never the value.
"""
from __future__ import annotations

from datetime import date, datetime
from decimal import Decimal

from sqlalchemy import (BigInteger, Boolean, Date, DateTime, ForeignKey, Integer, JSON, Numeric,
                        String, Text, UniqueConstraint)
from sqlalchemy.dialects.postgresql import JSONB
from sqlalchemy.orm import DeclarativeBase, Mapped, mapped_column

# JSONB on Postgres (indexable, binary), plain JSON text on SQLite.
JSONType = JSON().with_variant(JSONB(), "postgresql")
# Postgres BIGINT identity; SQLite needs exactly INTEGER PRIMARY KEY to autoincrement.
PositionType = BigInteger().with_variant(Integer(), "sqlite")


class Base(DeclarativeBase):
    pass


# ── 1. The log ─────────────────────────────────────────────────────────────

class EventRecord(Base):
    """One immutable fact. ``position`` is the global order; ``sequence`` is the
    order within a stream (a case, or a customer)."""
    __tablename__ = "event_log"
    __table_args__ = (UniqueConstraint("stream_id", "sequence", name="uq_event_stream_sequence"),)

    position: Mapped[int] = mapped_column(PositionType, primary_key=True, autoincrement=True)
    event_id: Mapped[str] = mapped_column(String(26), unique=True, nullable=False)  # ULID
    stream_id: Mapped[str] = mapped_column(String(64), index=True, nullable=False)  # case:AP-… | customer:CUS-…
    sequence: Mapped[int] = mapped_column(Integer, nullable=False)
    type: Mapped[str] = mapped_column(String(64), index=True, nullable=False)
    actor_type: Mapped[str] = mapped_column(String(16), nullable=False)  # agent | human | system | external
    actor_id: Mapped[str] = mapped_column(String(64), nullable=False)
    payload: Mapped[dict] = mapped_column(JSONType, nullable=False)
    causation_id: Mapped[str | None] = mapped_column(String(26))
    correlation_id: Mapped[str] = mapped_column(String(26), nullable=False)
    occurred_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), nullable=False)
    prev_hash: Mapped[str | None] = mapped_column(String(64))
    hash: Mapped[str] = mapped_column(String(64), nullable=False)


# ── 2. Projections ─────────────────────────────────────────────────────────

class Customer(Base):
    """The hybrid customer registry: Aperture's own id, optionally linked to the
    lender's customer system. Personal data here is the minimum needed to match
    a returning customer — no government identifiers."""
    __tablename__ = "customers"
    __table_args__ = (UniqueConstraint("lender_system", "lender_ref", name="uq_customer_lender_ref"),)

    customer_id: Mapped[str] = mapped_column(String(32), primary_key=True)  # CUS-<ULID>
    full_name: Mapped[str] = mapped_column(String(200), nullable=False)
    name_key: Mapped[str] = mapped_column(String(200), index=True, nullable=False)  # normalised, for matching
    date_of_birth: Mapped[date | None] = mapped_column(Date)
    lender_system: Mapped[str | None] = mapped_column(String(64))
    lender_ref: Mapped[str | None] = mapped_column(String(64))
    merged_into: Mapped[str | None] = mapped_column(ForeignKey("customers.customer_id"))
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), nullable=False)


class CustomerMerge(Base):
    __tablename__ = "customer_merges"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    survivor_id: Mapped[str] = mapped_column(ForeignKey("customers.customer_id"), nullable=False)
    merged_id: Mapped[str] = mapped_column(ForeignKey("customers.customer_id"), nullable=False)
    reason: Mapped[str] = mapped_column(Text, nullable=False)
    merged_by: Mapped[str] = mapped_column(String(64), nullable=False)
    merged_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), nullable=False)
    event_id: Mapped[str] = mapped_column(String(26), nullable=False)


class Case(Base):
    __tablename__ = "cases"

    case_id: Mapped[str] = mapped_column(String(32), primary_key=True)  # AP-2026-04871
    customer_id: Mapped[str] = mapped_column(ForeignKey("customers.customer_id"), index=True, nullable=False)
    product_code: Mapped[str] = mapped_column(String(16), nullable=False)
    status: Mapped[str] = mapped_column(String(16), index=True, nullable=False)
    channel: Mapped[str | None] = mapped_column(String(100))
    policy_pack_id: Mapped[str] = mapped_column(String(64), nullable=False)  # pinned at creation
    plan_id: Mapped[str] = mapped_column(String(64), nullable=False)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), nullable=False)
    updated_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), nullable=False)
    last_sequence: Mapped[int] = mapped_column(Integer, nullable=False)


class Application(Base):
    __tablename__ = "applications"

    case_id: Mapped[str] = mapped_column(ForeignKey("cases.case_id"), primary_key=True)
    amount: Mapped[Decimal] = mapped_column(Numeric(14, 2), nullable=False)
    term_months: Mapped[int] = mapped_column(Integer, nullable=False)
    purpose: Mapped[str] = mapped_column(String(200), nullable=False)
    occupation: Mapped[str | None] = mapped_column(String(200))
    applicant_age: Mapped[int | None] = mapped_column(Integer)
    captured_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), nullable=False)


class Artefact(Base):
    """A document. The file itself belongs in object storage; the row keeps a
    pointer and a content hash, never the bytes."""
    __tablename__ = "artefacts"

    artefact_id: Mapped[str] = mapped_column(String(64), primary_key=True)  # <case>/<doc id>
    case_id: Mapped[str] = mapped_column(ForeignKey("cases.case_id"), index=True, nullable=False)
    doc_type: Mapped[str] = mapped_column(String(64), nullable=False)
    description: Mapped[str | None] = mapped_column(String(300))
    pages: Mapped[str | None] = mapped_column(String(32))
    classification_confidence: Mapped[float | None] = mapped_column()
    storage_uri: Mapped[str | None] = mapped_column(String(500))
    content_sha256: Mapped[str | None] = mapped_column(String(64))
    received_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), nullable=False)


class ExtractedField(Base):
    __tablename__ = "extracted_fields"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    artefact_id: Mapped[str] = mapped_column(ForeignKey("artefacts.artefact_id"), index=True, nullable=False)
    field_key: Mapped[str | None] = mapped_column(String(64))
    label: Mapped[str] = mapped_column(String(200), nullable=False)
    value: Mapped[str | None] = mapped_column(Text)  # NULL whenever redacted_reason is set
    confidence: Mapped[float | None] = mapped_column()
    locator: Mapped[str | None] = mapped_column(String(200))
    is_personal: Mapped[bool] = mapped_column(Boolean, nullable=False, default=False)
    redacted_reason: Mapped[str | None] = mapped_column(String(32))  # e.g. "tfn" — seen, not stored


class IntegrityCheck(Base):
    __tablename__ = "integrity_checks"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    artefact_id: Mapped[str] = mapped_column(ForeignKey("artefacts.artefact_id"), index=True, nullable=False)
    name: Mapped[str] = mapped_column(String(200), nullable=False)
    result: Mapped[str] = mapped_column(String(16), nullable=False)  # pass | warn | fail
    detail: Mapped[str | None] = mapped_column(Text)


class AgentRun(Base):
    __tablename__ = "agent_runs"

    case_id: Mapped[str] = mapped_column(ForeignKey("cases.case_id"), primary_key=True)
    agent_id: Mapped[str] = mapped_column(String(32), primary_key=True)
    status: Mapped[str] = mapped_column(String(16), nullable=False)  # running | completed
    steps: Mapped[int] = mapped_column(Integer, nullable=False, default=0)
    provider: Mapped[str | None] = mapped_column(String(32))  # scripted | claude | …


class Finding(Base):
    __tablename__ = "findings"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    case_id: Mapped[str] = mapped_column(ForeignKey("cases.case_id"), index=True, nullable=False)
    agent_id: Mapped[str] = mapped_column(String(32), nullable=False)
    kind: Mapped[str] = mapped_column(String(16), nullable=False)  # finding | conflict | flag
    title: Mapped[str] = mapped_column(Text, nullable=False)
    detail: Mapped[str | None] = mapped_column(Text)
    evidence_ref: Mapped[str | None] = mapped_column(String(200))
    event_id: Mapped[str] = mapped_column(String(26), nullable=False)


class Recommendation(Base):
    """What the agents recommend. Kept apart from Decision on purpose: the gap
    between the two is the dataset that governs any future autonomy."""
    __tablename__ = "recommendations"

    case_id: Mapped[str] = mapped_column(ForeignKey("cases.case_id"), primary_key=True)
    outcome: Mapped[str] = mapped_column(String(64), nullable=False)
    confidence: Mapped[float | None] = mapped_column()
    rationale: Mapped[str | None] = mapped_column(Text)
    conditions: Mapped[list] = mapped_column(JSONType, nullable=False, default=list)
    policy_results: Mapped[list] = mapped_column(JSONType, nullable=False, default=list)
    assessment: Mapped[dict] = mapped_column(JSONType, nullable=False, default=dict)
    conflicts: Mapped[list] = mapped_column(JSONType, nullable=False, default=list)
    route_to: Mapped[str] = mapped_column(String(16), nullable=False)  # APPROVAL | FRAUD
    event_id: Mapped[str] = mapped_column(String(26), nullable=False)


class Decision(Base):
    """The human decision. Every case gets one, made by a person."""
    __tablename__ = "decisions"

    case_id: Mapped[str] = mapped_column(ForeignKey("cases.case_id"), primary_key=True)
    outcome: Mapped[str] = mapped_column(String(16), nullable=False)  # APPROVE | DECLINE
    reasoning: Mapped[str] = mapped_column(Text, nullable=False)
    decided_by: Mapped[str] = mapped_column(String(64), nullable=False)
    decided_role: Mapped[str] = mapped_column(String(32), nullable=False)
    agreed_with_recommendation: Mapped[bool | None] = mapped_column(Boolean)
    decided_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), nullable=False)
    event_id: Mapped[str] = mapped_column(String(26), nullable=False)


PROJECTION_TABLES = [  # child tables first, so deletes respect foreign keys
    Decision, Recommendation, Finding, AgentRun, IntegrityCheck, ExtractedField, Artefact,
    Application, Case, CustomerMerge, Customer,
]


# ── 3. Reference data (loaded from config/) ────────────────────────────────

class PolicyPack(Base):
    """A published policy pack version is never edited: loading different
    content under an existing version id is refused."""
    __tablename__ = "policy_packs"

    pack_id: Mapped[str] = mapped_column(String(64), primary_key=True)  # au_unsecured_pl@2.3.0
    content: Mapped[dict] = mapped_column(JSONType, nullable=False)
    content_sha256: Mapped[str] = mapped_column(String(64), nullable=False)
    loaded_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), nullable=False)


class Product(Base):
    __tablename__ = "products"

    code: Mapped[str] = mapped_column(String(16), primary_key=True)
    name: Mapped[str] = mapped_column(String(100), nullable=False)
    secured: Mapped[bool] = mapped_column(Boolean, nullable=False)
    live: Mapped[bool] = mapped_column(Boolean, nullable=False)
    policy_pack_id: Mapped[str] = mapped_column(String(64), nullable=False)
    plan_id: Mapped[str] = mapped_column(String(64), nullable=False)


class Role(Base):
    __tablename__ = "roles"

    code: Mapped[str] = mapped_column(String(32), primary_key=True)
    name: Mapped[str] = mapped_column(String(100), nullable=False)
    approval_limit: Mapped[Decimal] = mapped_column(Numeric(14, 2), nullable=False)
    scopes: Mapped[list] = mapped_column(JSONType, nullable=False)

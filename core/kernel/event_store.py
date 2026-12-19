"""The event store — the only way anything is written.

    store.append(session, stream_id, expected_sequence, [NewEvent(...)])

* Optimistic concurrency: the caller states the last sequence it saw. If
  another writer got there first the append is refused, never interleaved.
  The (stream_id, sequence) unique constraint backs this up under a race.
* Privacy: every payload goes through ``core.privacy.scrub`` first.
* Tamper evidence: each event's hash covers its content and the previous
  event's hash in the same stream. ``verify`` recomputes the chain.
* Projections are updated in the same transaction, so a reader never sees an
  event without its projection or a projection without its event.
"""
from __future__ import annotations

import hashlib
import json
from dataclasses import dataclass, field
from datetime import datetime, timezone
from typing import Any, Callable, Iterable

from sqlalchemy import func, select
from sqlalchemy.orm import Session
from ulid import ULID

from core.db.models import EventRecord
from core.privacy import scrub

UTC = timezone.utc
ACTOR_TYPES = {"agent", "human", "system", "external"}


class ConcurrencyError(RuntimeError):
    """The stream moved on since the caller last read it."""


class ChainBroken(RuntimeError):
    pass


@dataclass
class NewEvent:
    type: str
    payload: dict[str, Any]
    actor_type: str = "system"
    actor_id: str = "aperture"
    causation_id: str | None = None
    occurred_at: datetime | None = None


@dataclass
class AppendResult:
    events: list[EventRecord]
    redactions: list[str] = field(default_factory=list)


def _utc(ts: datetime) -> datetime:
    return ts.replace(tzinfo=UTC) if ts.tzinfo is None else ts.astimezone(UTC)


def _canonical(obj: Any) -> str:
    return json.dumps(obj, sort_keys=True, separators=(",", ":"), ensure_ascii=False)


def event_hash(prev_hash: str | None, *, event_id: str, stream_id: str, sequence: int, type: str,
               actor_type: str, actor_id: str, payload: dict, causation_id: str | None,
               correlation_id: str, occurred_at: datetime) -> str:
    body = _canonical({
        "prev": prev_hash, "id": event_id, "stream": stream_id, "seq": sequence, "type": type,
        "actor": [actor_type, actor_id], "payload": payload, "causation": causation_id,
        "correlation": correlation_id,
        "at": _utc(occurred_at).isoformat(timespec="microseconds"),
    })
    return hashlib.sha256(body.encode("utf-8")).hexdigest()


Projector = Callable[[Session, EventRecord], None]


class EventStore:
    def __init__(self, projector: Projector | None = None):
        self.projector = projector

    @staticmethod
    def current_sequence(session: Session, stream_id: str) -> int:
        return session.scalar(
            select(func.coalesce(func.max(EventRecord.sequence), 0)).where(EventRecord.stream_id == stream_id)
        ) or 0

    def append(self, session: Session, stream_id: str, expected_sequence: int,
               events: Iterable[NewEvent], correlation_id: str | None = None) -> AppendResult:
        events = list(events)
        if not events:
            return AppendResult([])
        current = self.current_sequence(session, stream_id)
        if current != expected_sequence:
            raise ConcurrencyError(f"{stream_id}: expected sequence {expected_sequence}, found {current}")

        prev_hash = session.scalar(
            select(EventRecord.hash).where(EventRecord.stream_id == stream_id, EventRecord.sequence == current)
        ) if current else None
        correlation_id = correlation_id or str(ULID())

        written: list[EventRecord] = []
        redactions: list[str] = []
        for i, e in enumerate(events, start=1):
            if e.actor_type not in ACTOR_TYPES:
                raise ValueError(f"unknown actor type {e.actor_type}")
            clean, report = scrub(e.payload)
            redactions += [f"{e.type}: {r}" for r in report.redactions]
            rec = EventRecord(
                event_id=str(ULID()), stream_id=stream_id, sequence=current + i, type=e.type,
                actor_type=e.actor_type, actor_id=e.actor_id, payload=clean,
                causation_id=e.causation_id, correlation_id=correlation_id,
                occurred_at=_utc(e.occurred_at or datetime.now(UTC)), prev_hash=prev_hash,
            )
            rec.hash = event_hash(
                prev_hash, event_id=rec.event_id, stream_id=stream_id, sequence=rec.sequence, type=rec.type,
                actor_type=rec.actor_type, actor_id=rec.actor_id, payload=clean,
                causation_id=rec.causation_id, correlation_id=correlation_id, occurred_at=rec.occurred_at)
            session.add(rec)
            session.flush()  # assigns position; surfaces a sequence race as an IntegrityError
            if self.projector:
                self.projector(session, rec)
            written.append(rec)
            prev_hash = rec.hash
        return AppendResult(written, redactions)

    @staticmethod
    def read(session: Session, stream_id: str, from_sequence: int = 1) -> list[EventRecord]:
        return list(session.scalars(
            select(EventRecord).where(EventRecord.stream_id == stream_id, EventRecord.sequence >= from_sequence)
            .order_by(EventRecord.sequence)))

    @staticmethod
    def verify(session: Session, stream_id: str) -> int:
        """Recompute the stream's hash chain. Returns the number of events
        verified; raises ChainBroken at the first event that does not match."""
        prev = None
        n = 0
        for rec in EventStore.read(session, stream_id):
            expected = event_hash(
                prev, event_id=rec.event_id, stream_id=rec.stream_id, sequence=rec.sequence, type=rec.type,
                actor_type=rec.actor_type, actor_id=rec.actor_id, payload=rec.payload,
                causation_id=rec.causation_id, correlation_id=rec.correlation_id, occurred_at=rec.occurred_at)
            if rec.prev_hash != prev or rec.hash != expected:
                raise ChainBroken(f"{stream_id} breaks at sequence {rec.sequence} ({rec.type})")
            prev = rec.hash
            n += 1
        return n

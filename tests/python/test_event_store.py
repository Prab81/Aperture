"""The log: ordering, concurrency, append-only enforcement, tamper evidence."""
from __future__ import annotations

import pytest
from sqlalchemy import text
from sqlalchemy.exc import DBAPIError, IntegrityError

from core.kernel import ChainBroken, ConcurrencyError, EventStore, NewEvent

STREAM = "test:stream"


def _append(s, expected, *types):
    return EventStore().append(s, STREAM, expected, [NewEvent(t, {"n": i}) for i, t in enumerate(types)])


def test_append_and_read_in_order(tx):
    with tx() as s:
        _append(s, 0, "a", "b")
    with tx() as s:
        _append(s, 2, "c")
    with tx() as s:
        evs = EventStore.read(s, STREAM)
        assert [(e.sequence, e.type) for e in evs] == [(1, "a"), (2, "b"), (3, "c")]
        assert evs[0].prev_hash is None and evs[1].prev_hash == evs[0].hash
        assert EventStore.verify(s, STREAM) == 3


def test_stale_writer_is_refused(tx):
    with tx() as s:
        _append(s, 0, "a")
    with pytest.raises(ConcurrencyError), tx() as s:
        _append(s, 0, "b")  # thought the stream was empty


def test_duplicate_sequence_is_refused_by_the_database(tx):
    with tx() as s:
        _append(s, 0, "a")
    with pytest.raises(IntegrityError), tx() as s:
        s.execute(text("INSERT INTO event_log (event_id, stream_id, sequence, type, actor_type, actor_id, payload, "
                       "correlation_id, occurred_at, hash) VALUES ('01J00000000000000000000000', :s, 1, 'x', "
                       "'system', 't', '{}', '01J00000000000000000000000', CURRENT_TIMESTAMP, 'h')"), {"s": STREAM})


@pytest.mark.parametrize("sql", ["UPDATE event_log SET type = 'edited'", "DELETE FROM event_log"])
def test_log_cannot_be_edited_or_deleted(tx, sql):
    with tx() as s:
        _append(s, 0, "a")
    with pytest.raises(DBAPIError, match="append-only"), tx() as s:
        s.execute(text(sql))


def test_tampering_is_detected_even_with_the_trigger_removed(tx, engine):
    """Someone with DBA rights drops the protection and rewrites history: the
    hash chain still catches it."""
    with tx() as s:
        _append(s, 0, "a", "b", "c")
    with engine.begin() as c:
        if engine.dialect.name == "postgresql":
            c.execute(text("ALTER TABLE event_log DISABLE TRIGGER event_log_append_only"))
        else:
            c.execute(text("DROP TRIGGER event_log_no_update"))
        payload = "'{\"n\": 99}'" + ("::jsonb" if engine.dialect.name == "postgresql" else "")
        c.execute(text(f"UPDATE event_log SET payload = {payload} WHERE sequence = 2"))
    with pytest.raises(ChainBroken, match="sequence 2"), tx() as s:
        EventStore.verify(s, STREAM)


def test_unknown_actor_type_is_refused(tx):
    with pytest.raises(ValueError), tx() as s:
        EventStore().append(s, STREAM, 0, [NewEvent("a", {}, actor_type="robot")])

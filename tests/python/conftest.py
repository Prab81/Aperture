"""Every test runs against a fresh, migrated database — once on SQLite and,
when APERTURE_TEST_PG is set, once on PostgreSQL.

    APERTURE_TEST_PG="postgresql+psycopg://postgres@localhost:5432/postgres" pytest

The Postgres URL names an admin database; each test creates and drops its own.
"""
from __future__ import annotations

import os
import uuid

import pytest
from sqlalchemy import create_engine, text
from sqlalchemy.engine import make_url

from core.cli import migrate
from core.db import make_engine, make_sessionmaker, transaction

PG_ADMIN = os.environ.get("APERTURE_TEST_PG")
BACKENDS = ["sqlite"] + (["postgresql"] if PG_ADMIN else [])


@pytest.fixture(params=BACKENDS)
def db_url(request, tmp_path):
    if request.param == "sqlite":
        yield f"sqlite:///{tmp_path / 'aperture.db'}"
        return
    name = f"aperture_t_{uuid.uuid4().hex[:12]}"
    admin = create_engine(PG_ADMIN, isolation_level="AUTOCOMMIT")
    with admin.connect() as c:
        c.execute(text(f'CREATE DATABASE "{name}"'))
    try:
        yield make_url(PG_ADMIN).set(database=name).render_as_string(hide_password=False)
    finally:
        with admin.connect() as c:
            c.execute(text(f'DROP DATABASE IF EXISTS "{name}" WITH (FORCE)'))
        admin.dispose()


@pytest.fixture
def engine(db_url):
    migrate(db_url)
    eng = make_engine(db_url)
    yield eng
    eng.dispose()


@pytest.fixture
def factory(engine):
    return make_sessionmaker(engine)


@pytest.fixture
def tx(factory):
    """tx() opens one committed unit of work."""
    return lambda: transaction(factory)


@pytest.fixture
def seeded(factory, tx):
    from core.seed import seed
    with tx() as s:
        report = seed(s, process=True)
    return report

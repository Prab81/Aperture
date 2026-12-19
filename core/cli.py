"""Operator commands.

    python -m core.cli migrate              create / upgrade the schema
    python -m core.cli seed [--process]     load reference data and the demo cases
    python -m core.cli rebuild              drop and replay every projection
    python -m core.cli verify [CASE_ID]     check the hash chain of one case, or all

DATABASE_URL selects the database (default sqlite:///aperture.db).
"""
from __future__ import annotations

import argparse
from pathlib import Path

from alembic import command
from alembic.config import Config
from sqlalchemy import select

from core.db import database_url, make_engine, make_sessionmaker, transaction
from core.db.models import EventRecord
from core.kernel import EventStore
from core.kernel.projector import rebuild
from core.seed import seed

ROOT = Path(__file__).resolve().parent.parent


def migrate(url: str | None = None) -> None:
    cfg = Config(str(ROOT / "alembic.ini"))
    cfg.set_main_option("script_location", str(ROOT / "migrations"))
    cfg.attributes["url"] = url or database_url()
    command.upgrade(cfg, "head")


def main(argv: list[str] | None = None) -> None:
    p = argparse.ArgumentParser(prog="aperture")
    sub = p.add_subparsers(dest="cmd", required=True)
    sub.add_parser("migrate")
    sp = sub.add_parser("seed")
    sp.add_argument("--process", action="store_true", help="also replay the scripted agent traces")
    sub.add_parser("rebuild")
    vp = sub.add_parser("verify")
    vp.add_argument("case_id", nargs="?")
    args = p.parse_args(argv)

    if args.cmd == "migrate":
        migrate()
        print("schema at head")
        return
    factory = make_sessionmaker(make_engine())
    with transaction(factory) as s:
        if args.cmd == "seed":
            r = seed(s, process=args.process)
            print(f"{r['cases']} cases · {r['customers']} customers · {r['documents']} documents · "
                  f"{r['processed']} processed")
            if r["redactions"]:
                print(f"privacy guard removed {len(r['redactions'])} values before storage:")
                for line in r["redactions"]:
                    print("  -", line)
        elif args.cmd == "rebuild":
            print(f"replayed {rebuild(s)} events")
        elif args.cmd == "verify":
            streams = [f"case:{args.case_id}"] if args.case_id else list(
                s.scalars(select(EventRecord.stream_id).distinct().order_by(EventRecord.stream_id)))
            total = sum(EventStore.verify(s, st) for st in streams)
            print(f"hash chain intact: {len(streams)} streams, {total} events")


if __name__ == "__main__":
    main()

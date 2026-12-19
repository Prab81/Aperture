"""Reads config/ — the same files the demonstrator console is generated from."""
from __future__ import annotations

import hashlib
import json
import os
from datetime import datetime, timezone
from decimal import Decimal
from functools import lru_cache
from pathlib import Path
from typing import Any

from sqlalchemy.orm import Session

from core.db.models import PolicyPack, Product, Role

ROOT = Path(os.environ.get("APERTURE_CONFIG_DIR", Path(__file__).resolve().parent.parent / "config"))


class PolicyPackChanged(RuntimeError):
    """A published pack version may not be edited — publish a new version."""


@lru_cache(maxsize=None)
def load(rel: str) -> dict[str, Any]:
    return json.loads((ROOT / rel).read_text(encoding="utf-8"))


def plan() -> dict: return load("plans/agent-graph.json")
def catalogue() -> dict: return load("products/catalogue.json")
def roles() -> dict: return load("access/roles.json")["roles"]
def users() -> list[dict]: return load("scenarios/demo-users.json")["users"]


# Which policy pack file holds which pinned pack id. Only the unsecured
# personal loan pack is authored so far; secured packs are pinned by id.
POLICY_FILES = {"au_unsecured_pl": "policy_packs/au_unsecured_pl.json"}


def run_order(product_code: str) -> list[str]:
    """The agent run order for a product — the secured products add the
    collateral agent ahead of document intelligence (as the console does)."""
    order = list(plan()["order"])
    if catalogue()["products"][product_code]["secured"]:
        order.insert(order.index("docint"), plan()["collateralAgent"]["id"])
    return order


def _sha(obj: Any) -> str:
    return hashlib.sha256(json.dumps(obj, sort_keys=True, separators=(",", ":")).encode()).hexdigest()


def load_reference(session: Session) -> None:
    """Upsert products and roles; insert policy packs, refusing to change a
    published version."""
    now = datetime.now(timezone.utc)
    for code, p in catalogue()["products"].items():
        row = session.get(Product, code) or Product(code=code)
        row.name, row.secured, row.live = p["n"], bool(p["secured"]), bool(p["live"])
        row.policy_pack_id, row.plan_id = p["pack"], p["plan"]
        session.merge(row)
    for code, r in roles().items():
        row = session.get(Role, code) or Role(code=code)
        row.name, row.approval_limit, row.scopes = r["n"], Decimal(str(r["limit"])), r["scopes"]
        session.merge(row)
    for p in catalogue()["products"].values():
        name = p["pack"].split("@")[0]
        if name not in POLICY_FILES:
            continue
        content = load(POLICY_FILES[name])
        digest = _sha(content)
        existing = session.get(PolicyPack, p["pack"])
        if existing is None:
            session.add(PolicyPack(pack_id=p["pack"], content=content, content_sha256=digest, loaded_at=now))
        elif existing.content_sha256 != digest:
            raise PolicyPackChanged(
                f"{p['pack']} is already published with different content. "
                f"Bump the version in config/products/catalogue.json instead of editing it in place.")
    session.flush()

"""Sensitive identifiers are never stored — not in the log, not in a projection."""
from __future__ import annotations

import json

import pytest
from sqlalchemy import inspect, select, text

from core import config
from core.db.models import ExtractedField
from core.privacy import classify, is_card, is_tfn, mask_text, scrub


# ── the guard on its own ───────────────────────────────────────────────────

@pytest.mark.parametrize("name,reason", [
    ("tfn", "tfn"), ("tfn_declared", "tfn"), ("Tax file number", "tfn"), ("TaxFileNumber", "tfn"),
    ("acct_no", "bank_account_number"), ("Account number", "bank_account_number"),
    ("card_no", "card_number"), ("Card number", "card_number"),
    ("lic_no", "licence_number"), ("Licence number", "licence_number"), ("license_number", "licence_number"),
    ("passport", "passport_number"), ("medicare_number", "medicare_number"), ("otp", "credential"),
])
def test_prohibited_names_are_recognised(name, reason):
    assert classify(name) == reason


@pytest.mark.parametrize("name", ["BSB", "acct_name", "Employer ABN", "Employee ID", "Date of birth", "Address",
                                  "Gross YTD", "Driver ID", "Superannuation YTD", "Taxable income"])
def test_ordinary_fields_are_not_removed(name):
    assert classify(name) is None


def test_checksums():
    assert is_tfn("123456782") and not is_tfn("123456789")
    assert not is_tfn("300174923")  # the tail of an ABN
    assert is_card("4111111111111111") and not is_card("4111111111111112")


def test_free_text_is_masked_but_other_numbers_survive():
    out = mask_text("TFN 123 456 782 · card 4111 1111 1111 1111 · ABN 40 300 174 923 · ph 0412 345 678 · $30,000")
    assert "123 456 782" not in out and "4111" not in out
    assert "40 300 174 923" in out and "0412 345 678" in out and "$30,000" in out


@pytest.mark.parametrize("ident", ["AP-2026-04912", "2026-04-12", "01JFXK2026049120000000000A", "ref202604912x"])
def test_identifiers_that_happen_to_pass_a_checksum_are_left_alone(ident):
    assert is_tfn("202604912"), "fixture: these digits do pass the TFN checksum"
    assert mask_text(f"see {ident} for detail") == f"see {ident} for detail"


def test_structured_entity_keeps_a_marker_not_the_value():
    clean, report = scrub({"ent": [{"k": "Tax file number", "v": "123 456 782", "f": "tfn"},
                                   {"k": "BSB", "v": "082-401", "f": "bsb"}], "account_number": "12345678"})
    assert clean["ent"][0] == {"k": "Tax file number", "f": "tfn", "v": None, "redacted": "tfn"}
    assert clean["ent"][1]["v"] == "082-401"
    assert clean["account_number"] is None
    assert len(report.redactions) == 2


# ── nothing reaches the database ───────────────────────────────────────────

def _prohibited_source_values() -> set[str]:
    """Every value in the scenario documents that names a prohibited identifier."""
    vals = set()
    for b in config.load("scenarios/document-bundles.json")["bundles"].values():
        for d in b["split"]:
            for e in d["ent"]:
                if classify(e.get("f")) or classify(e.get("k")):
                    vals.add(e["v"])
    return vals


def _all_text(session) -> list[tuple[str, str]]:
    """(table.column, value) for every string and JSON value in the database."""
    out = []
    insp = inspect(session.get_bind())
    for table in insp.get_table_names():
        if table == "alembic_version":
            continue
        cols = [c["name"] for c in insp.get_columns(table)]
        for row in session.execute(text(f'SELECT * FROM "{table}"')).mappings():
            for col in cols:
                v = row[col]
                if isinstance(v, (dict, list)):
                    v = json.dumps(v, ensure_ascii=False)
                if isinstance(v, str):
                    out.append((f"{table}.{col}", v))
    return out


def test_seed_strips_every_prohibited_identifier(seeded, tx):
    assert any("(tfn)" in r for r in seeded["redactions"]), "fixture: the scenarios do contain a TFN"
    secrets = _prohibited_source_values()
    assert secrets, "fixture: the scenario documents carry prohibited identifiers"
    with tx() as s:
        for where, value in _all_text(s):
            for secret in secrets:
                assert secret not in value, f"{secret!r} stored in {where}"
            assert mask_text(value) == value, f"TFN- or card-shaped number stored in {where}"


def test_redacted_fields_record_that_they_were_seen(seeded, tx):
    with tx() as s:
        redacted = list(s.scalars(select(ExtractedField).where(ExtractedField.redacted_reason.is_not(None))))
        assert {f.redacted_reason for f in redacted} >= {"tfn", "bank_account_number", "card_number", "licence_number"}
        assert all(f.value is None for f in redacted)
        kept = s.scalars(select(ExtractedField).where(ExtractedField.redacted_reason.is_(None)))
        for f in kept:
            assert classify(f.label) is None and classify(f.field_key) is None, f"{f.label} kept with a value"

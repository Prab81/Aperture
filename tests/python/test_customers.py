"""The customer registry: own id, lender link, matching, merge, history."""
from __future__ import annotations

import pytest

from core import config, services
from core.db.models import Case, Customer


def _setup(tx):
    with tx() as s:
        config.load_reference(s)


def test_lender_reference_and_name_plus_dob_match_a_returning_customer(tx):
    _setup(tx)
    with tx() as s:
        a, new_a = services.register_customer(s, "Priya Sharma", date_of_birth="1988-03-14",
                                              lender_system="core-banking", lender_ref="C-1001")
        b, new_b = services.register_customer(s, "PRIYA  SHARMA.", date_of_birth="1988-03-14")
        c, new_c = services.register_customer(s, "Someone Else", lender_system="core-banking", lender_ref="C-1001")
        d, new_d = services.register_customer(s, "Priya Sharma")  # name alone never matches
    assert new_a and not new_b and not new_c and new_d
    assert a == b == c != d


def test_merge_moves_applications_and_keeps_declined_history(tx):
    _setup(tx)
    with tx() as s:
        keep, _ = services.register_customer(s, "Tom Barros", date_of_birth="1990-01-01")
        dup, _ = services.register_customer(s, "Thomas Barros", date_of_birth="1990-01-01")
        services.create_case(s, "AP-T-1", keep, "PL", amount=10000, term_months=36, purpose="Car repairs",
                             status="DECLINED")
        services.create_case(s, "AP-T-2", dup, "PL", amount=12000, term_months=36, purpose="Debt consolidation")
    with tx() as s:
        services.merge_customers(s, keep, dup, "Same person — lender CRM confirms", "p.kaur")
    with tx() as s:
        assert s.get(Customer, dup).merged_into == keep
        assert s.get(Case, "AP-T-2").customer_id == keep
        history = services.customer_history(s, keep)
        assert [c.case_id for c in history] == ["AP-T-1", "AP-T-2"]
        assert history[0].status == "DECLINED"
        # the duplicate's details now resolve to the survivor, not a fresh registration
        assert services.find_customer(s, "Thomas Barros", date_of_birth="1990-01-01").customer_id == keep
        again, created = services.register_customer(s, "Thomas Barros", date_of_birth="1990-01-01")
        assert again == keep and not created


def test_a_merged_record_cannot_be_merged_again(tx):
    _setup(tx)
    with tx() as s:
        a, _ = services.register_customer(s, "A", date_of_birth="1980-01-01")
        b, _ = services.register_customer(s, "B", date_of_birth="1980-01-01")
        services.merge_customers(s, a, b, "dup", "p.kaur")
    with pytest.raises(services.Conflict), tx() as s:
        services.merge_customers(s, a, b, "dup again", "p.kaur")

"""The sensitive-data guard.

Every event payload passes through ``scrub`` before it is hashed and written.
It sits at the single write path (``EventStore.append``) rather than in each
agent, because per-caller redaction leaks the first time someone adds a caller.

Never stored, in any form, masked or not:
    tax file number · full bank account number · payment card number ·
    driver licence, passport and Medicare numbers · passwords, one-time codes

Principle: keep the *result* of a check, not the identifier that was checked.
A DVS match on a licence is stored; the licence number is not. A Notice of
Assessment's income figures are stored; its TFN is not.

Two layers:
1. Structured fields — an extracted entity or payload key that names a
   prohibited identifier has its value removed. The entity is kept with
   ``redacted: <reason>`` so the record shows it was seen and discarded.
2. Free text — any string is scanned for numbers that pass the TFN checksum
   or the payment-card (Luhn) checksum, and those digits are masked. Checksums
   keep false positives down: an ABN or a phone number does not trip them.

Personal data that lending genuinely needs (name, date of birth, address, BSB,
employer) is NOT removed here; it is flagged ``pii`` and belongs behind access
control and encryption at rest.
"""
from __future__ import annotations

import re
from dataclasses import dataclass, field
from typing import Any

# reason → patterns matched against a field key or a human label
PROHIBITED: dict[str, tuple[str, ...]] = {
    "tfn": (r"\btfn\b", r"tax[\s_-]*file[\s_-]*(number|no)?"),
    "bank_account_number": (r"\bacct[\s_-]*no\b", r"account[\s_-]*(number|no)\b", r"\bbank[\s_-]*account[\s_-]*number"),
    "card_number": (r"\bcard[\s_-]*(number|no)\b", r"\bpan\b", r"credit[\s_-]*card[\s_-]*number"),
    "licence_number": (r"\blic[\s_-]*no\b", r"licen[cs]e[\s_-]*(number|no)\b"),
    "passport_number": (r"passport[\s_-]*(number|no)?",),
    "medicare_number": (r"medicare[\s_-]*(card[\s_-]*)?(number|no)\b",),
    "credential": (r"\bpassword\b", r"\bpasscode\b", r"\botp\b", r"one[\s_-]*time[\s_-]*code", r"\bsecret\b"),
}
_PROHIBITED_RE = {reason: re.compile("|".join(p), re.I) for reason, p in PROHIBITED.items()}

# Keys a guard must never inspect as "names" — they describe, they do not hold.
_STRUCTURAL_KEYS = {"type", "kind", "label", "k", "n", "redacted", "reason"}

# Free-text candidates. A number glued to letters or a leading hyphen is part of
# an identifier (AP-2026-04912, a ULID, a hash, a date) and is never a candidate.
_EDGE_L, _EDGE_R = r"(?<![\w-])", r"(?![\w-])"
_TFN_TEXT = re.compile(_EDGE_L + r"\d{3} ?\d{3} ?\d{2,3}" + _EDGE_R)   # 123 456 782 · 123456782
_CARD_TEXT = re.compile(_EDGE_L + r"\d(?:[ -]?\d){12,18}" + _EDGE_R)   # 4111 1111 1111 1111


@dataclass
class ScrubReport:
    redactions: list[str] = field(default_factory=list)  # "path (reason)"

    def add(self, path: str, reason: str) -> None:
        self.redactions.append(f"{path} ({reason})")


def classify(name: str | None) -> str | None:
    """Return the prohibited category a key or label names, or None."""
    if not name:
        return None
    # "acct_no", "tfnDeclared", "Tax-File-Number" → "acct no", "tfn declared", "tax file number"
    norm = re.sub(r"([a-z])([A-Z])", r"\1 \2", name)
    norm = re.sub(r"[_\-.]+", " ", norm).lower()
    for reason, rx in _PROHIBITED_RE.items():
        if rx.search(norm):
            return reason
    return None


def is_tfn(digits: str) -> bool:
    """ATO check-digit algorithm for 8- and 9-digit TFNs."""
    d = [int(c) for c in digits]
    weights = {9: (1, 4, 3, 7, 5, 8, 6, 9, 10), 8: (10, 7, 8, 4, 6, 3, 5, 1)}.get(len(d))
    return bool(weights) and sum(a * b for a, b in zip(d, weights)) % 11 == 0 and any(d)


def is_card(digits: str) -> bool:
    """Luhn check for 13–19 digit payment card numbers."""
    if not 13 <= len(digits) <= 19:
        return False
    total = 0
    for i, c in enumerate(reversed(digits)):
        n = int(c)
        if i % 2:
            n = n * 2 - 9 if n > 4 else n * 2
        total += n
    return total % 10 == 0


def mask_text(text: str, report: ScrubReport | None = None, path: str = "") -> str:
    def card(m: re.Match[str]) -> str:
        if not is_card(re.sub(r"\D", "", m.group(0))):
            return m.group(0)
        if report is not None:
            report.add(path, "card number in text")
        return "[removed: card number]"

    def tfn(m: re.Match[str]) -> str:
        if not is_tfn(m.group(0).replace(" ", "")):
            return m.group(0)
        if report is not None:
            report.add(path, "tfn in text")
        return "[removed: tax file number]"

    return _TFN_TEXT.sub(tfn, _CARD_TEXT.sub(card, text))


def _scrub(value: Any, path: str, report: ScrubReport) -> Any:
    if isinstance(value, str):
        return mask_text(value, report, path)
    if isinstance(value, list):
        return [_scrub(v, f"{path}[{i}]", report) for i, v in enumerate(value)]
    if not isinstance(value, dict):
        return value

    # An extracted entity: {k: label, v: value, f: field key, ...}
    if "v" in value and ("k" in value or "f" in value):
        reason = classify(value.get("f")) or classify(value.get("k"))
        if reason:
            report.add(f"{path}.v", reason)
            kept = {k: _scrub(v, f"{path}.{k}", report) for k, v in value.items() if k != "v"}
            kept["v"] = None
            kept["redacted"] = reason
            return kept

    out: dict[str, Any] = {}
    for k, v in value.items():
        reason = None if k in _STRUCTURAL_KEYS else classify(k)
        if reason and v not in (None, "", [], {}):
            report.add(f"{path}.{k}", reason)
            out[k] = None
            continue
        out[k] = _scrub(v, f"{path}.{k}", report)
    return out


def scrub(payload: dict[str, Any]) -> tuple[dict[str, Any], ScrubReport]:
    """Return a copy of ``payload`` with prohibited identifiers removed."""
    report = ScrubReport()
    return _scrub(payload, "payload", report), report

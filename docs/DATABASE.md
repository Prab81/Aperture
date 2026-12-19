# Database — Aperture

Persistence for the production build: an append-only event log, projections
derived from it, a customer registry, and reference data loaded from
`config/`. Runs on **SQLite** (local, demo, tests) or **PostgreSQL** (pilot,
production) from the same code; one setting chooses.

## Quick start

```bash
pip install -e ".[dev]"                 # Python 3.11+

python -m core.cli migrate              # create the schema  (aperture.db by default)
python -m core.cli seed                 # the 18 demo cases, as the console opens them
python -m core.cli seed --process       # …and replay every scripted agent trace
python -m core.cli verify               # check every hash chain
python -m core.cli rebuild              # drop and replay all projections

uvicorn apps.server:app --reload        # console on http://127.0.0.1:8000, API docs at /api/docs
```

On Postgres:

```bash
docker compose up -d db
export DATABASE_URL="postgresql+psycopg://aperture:aperture@localhost:5432/aperture"
python -m core.cli migrate && python -m core.cli seed
```

Tests run on SQLite, and on Postgres too when given an admin URL (each test
creates and drops its own database):

```bash
pytest
APERTURE_TEST_PG="postgresql+psycopg://aperture:aperture@localhost:5432/postgres" pytest
```

## What is stored

| Group | Tables | Notes |
|---|---|---|
| Source of truth | `event_log` | Append-only. Global `position`, per-stream `sequence`, per-stream SHA-256 hash chain. Streams are `case:<ref>` and `customer:<id>`. |
| Customer registry | `customers`, `customer_merges` | Aperture's own id (`CUS-<ULID>`), optional link to the lender's system (`lender_system`, `lender_ref`). Merges repoint applications and keep the history. |
| Case projections | `cases`, `applications`, `artefacts`, `extracted_fields`, `integrity_checks`, `agent_runs`, `findings`, `recommendations`, `decisions` | Rebuilt from the log at any time. `recommendations` and `decisions` are separate on purpose. |
| Reference | `policy_packs`, `products`, `roles` | Loaded from `config/`. A published policy pack version cannot be edited — publish a new version. |

Documents themselves belong in object storage. `artefacts` keeps a pointer
(`storage_uri`) and a hash (`content_sha256`), never the file.

## What is never stored

Enforced by `core/privacy/guard.py`, which every event passes through inside
`EventStore.append` — the only write path.

| Never stored | How it is caught |
|---|---|
| Tax file number | Field or label names it (`tfn`, "Tax file number"); or free text contains a number that passes the ATO TFN check digit |
| Full bank account number | Field or label names it (`acct_no`, "Account number") |
| Payment card number | Field or label names it; or free text contains a 13–19 digit number that passes the Luhn check |
| Driver licence, passport and Medicare numbers | Field or label names them |
| Passwords, passcodes, one-time codes, secrets | Field name |

**Keep the result of a check, not the identifier checked.** A DVS match on a
licence is stored; the licence number is not. A Notice of Assessment's income
figures are stored; its TFN is not. Where a document carried a prohibited
identifier, `extracted_fields` keeps the row with `value = NULL` and
`redacted_reason` set (`tfn`, `card_number`, …) so the record shows it was
seen and discarded. Seeding the demo scenarios removes 10 such values: 2 TFNs,
2 account numbers, 2 card numbers, 4 licence numbers.

The test suite seeds every scenario and then scans **every text and JSON
value in every table** for the original identifiers and for any TFN- or
card-shaped number. Numbers inside identifiers (`AP-2026-04912`, dates, ULIDs,
hashes) are never treated as candidates, even when their digits happen to pass
a checksum.

Personal data that lending needs — name, date of birth, address, BSB,
employer — is stored and flagged (`extracted_fields.is_personal`). Before real
applicant data flows it still needs: encryption at rest (managed Postgres
storage encryption at minimum; column-level for date of birth and address),
access logging on reads, a retention schedule, and an Australian region for
both the database and object storage.

## Guarantees and how they are enforced

| Guarantee | Enforcement |
|---|---|
| The log is never edited | Database triggers refuse `UPDATE` and `DELETE` on `event_log` (and `TRUNCATE` on Postgres). Tested on both databases. |
| Tampering is detectable even by a DBA | Each event's hash covers its content and the previous hash. `verify` recomputes the chain; a test drops the trigger, rewrites an event, and confirms the break is found at the right sequence. |
| No lost or interleaved writes | `append` takes the last sequence the caller saw and refuses if the stream moved; a unique `(stream_id, sequence)` constraint backs it under a race. |
| Projections are honest | `rebuild` deletes every projection and replays the log; a test confirms the result is identical. |
| A person decides every case | `human.decision_made` is only ever written by `services.decide`, with a human actor, a role holding `decision:approve`, and the amount within that role's approval limit. Fraud hold blocks it. |
| Nothing runs before documents arrive | `process_case` refuses `NEW` and `AWAITING` cases. |
| Policy pinned per case | `cases.policy_pack_id` is fixed at creation; packs are immutable. |

## Identity in the API is simulated

The API takes a demo user from the `X-Demo-User` header
(`config/scenarios/demo-users.json`). That stands in for validating the
lender's OIDC token; replace `current_user` in `apps/api/main.py` and nothing
else changes. Roles, scopes and limits come from `config/access/roles.json`.

## The console on the API

`apps/server.py` serves the console at `/` and this API at `/api`, from one
address, so the console's CSP keeps `connect-src 'self'`. The server adds
`<meta name="aperture-api" content="/api">`, which switches on the console's
API bridge (the last script in `mocks/aperture-console.html`):

- at load, each case's status, processing state and decision come from `/api/console/state`;
- **Process** calls `/api/cases/{ref}/process` first, then plays the same trace on screen;
- **Approve / Decline** call `/api/cases/{ref}/decision` with the reasoning typed into the
  decision pane, as the signed-in demo user. The API's refusals (scope, approval limit,
  fraud hold) are shown on screen. Refer is not recorded by the backend yet.

Without the meta tag (Artifact host, static site, test suite) the bridge does
nothing and the console runs on its built-in data.

## Changing the schema

```bash
# edit core/db/models.py, then:
DATABASE_URL=sqlite:///scratch.db alembic revision --autogenerate -m "what changed"
# review the file; alembic check confirms models and migrations agree
```

On SQLite, Alembic's batch mode rebuilds a table to alter it, which drops its
triggers. Any migration that alters `event_log` or `policy_packs` must call
`_protect([...])` again (see `0001_initial_schema.py`).

## Not built yet

- Agents calling live models — processing currently replays the scripted
  traces from `config/scenarios` (the `scripted` provider in ARCHITECTURE.md §8)
- Object storage for document files
- The rest of the console on the API: the work queue, Process and the credit
  decision run through it (see below); policy, licensing, new applications and
  presenter mode still use the console's built-in data
- Real OIDC sign-in

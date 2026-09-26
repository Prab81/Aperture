# API Reference — Aperture

**Version:** 1.0
**Last Updated:** 2026-09-27
**Machine-readable:** [`openapi/control-plane.v1.yaml`](openapi/control-plane.v1.yaml) · [`openapi/agent-contract.v1.yaml`](openapi/agent-contract.v1.yaml) — both validate clean against OpenAPI 3.1

---

## 0. Status — read this first

Aperture is a **specification plus a working browser demonstrator**. There is no `src/`, no running platform and no live integration. This document is the target contract, not a description of deployed software.

| Layer | State |
|---|---|
| Agent service contract | **Specified.** Behaviour demonstrated in `mocks/aperture-console.html` |
| Control plane API | **Specified.** The console's own interactions follow its shape |
| Port auth mechanisms | **Real.** These are the mechanisms each provider actually uses |
| Port request/response shapes | **Modelled**, not verified byte-for-byte against current vendor docs — see §6.0 |
| Anything actually deployed | **No** |

Two things follow. A buyer's architect can review this and tell you whether the design is sound. Nobody can point a client at it and get a response.

---

## 1. Service topology

### 1.1 Four planes

```
┌─ CONTROL PLANE ─────────────────────────────────────────────────┐
│  Orchestrator API    cases · plans · decisions · entitlement     │
│  Event Bus           append-only, hash-chained, the audit trail  │
│  Policy Engine       deterministic; NO model inference           │
└──────────────────────────┬──────────────────────────────────────┘
                           │  mTLS, SPIFFE identity
┌─ AGENT PLANE ────────────▼──────────────────────────────────────┐
│  12 specialists + orchestrator, ONE contract each                │
│  intake ident bureau docoll docint bank income fraud collat      │
│  serv risk memo                                                  │
└──────────────────────────┬──────────────────────────────────────┘
                           │  per-port credentials
┌─ INTEGRATION PLANE ──────▼──────────────────────────────────────┐
│  8 ports, each: live adapter | scenario-driven simulator         │
│  bureau identity aml banking employer valuation register nevdis  │
└──────────────────────────┬──────────────────────────────────────┘
                           │
┌─ PLATFORM ───────────────▼──────────────────────────────────────┐
│  LLM Gateway (PII redaction choke point) · Artefact Store ·      │
│  Identity (OIDC RP) · Observability (CIM log → SIEM)             │
└─────────────────────────────────────────────────────────────────┘
```

### 1.2 Why agents are services

Each agent owns a distinct capability with its own failure mode, scaling profile and release cadence. Document Intelligence is OCR-bound and wants memory; Serviceability & Policy is pure arithmetic and must never call a model at all; Fraud & Integrity is the one facing deliberately adversarial input. Those want different blast radii.

### 1.3 But the contract is uniform — deployment is configuration

**Every agent implements exactly the same interface** (`openapi/agent-contract.v1.yaml`): `POST /v1/execute`, `GET /v1/capabilities`, `GET /v1/healthz`, `GET /v1/readyz`, plus execution retrieval and cancellation. Nothing in it is agent-specific.

The consequence is the useful part: **where an agent runs stops being an architectural decision.** Four agents can share a container today and be split onto their own nodes tomorrow without any caller changing a line.

### 1.4 Recommended grouping — not thirteen deployments

Thirteen separately deployed services would be a mistake at this stage. They share one case context (chatty), sit inside a five-minute end-to-end budget (NREQ-001), and would buy thirteen CI pipelines and on-call surfaces for a team that does not yet have one running service.

Group along seams that are actually different:

| Service | Agents | Why grouped | Scales on |
|---|---|---|---|
| `orchestrator` | orch | Control plane; different availability class | Case arrival rate |
| `evidence` | docoll, docint | OCR/vision-bound; needs memory, benefits from GPU | Pages/minute |
| `verification` | intake, ident, bureau, bank, income | I/O-bound on external providers; identical retry and backoff behaviour | Concurrent external calls |
| `adjudication` | fraud, collat | Adversarial input; strictest egress controls; DEEP model tier | Case complexity |
| `decisioning` | serv, risk | **Deterministic — no model inference, ever.** Separate so that property is enforced by deployment, not discipline | CPU, trivially |
| `narrative` | memo | DEEP tier, latency-tolerant, runs last | Cost, not latency |

Six services, not thirteen. `decisioning` being its own deployment is the one that matters: NREQ-009 says LLMs never compute the number that decides the loan, and a service with no model-gateway credential *cannot*, regardless of what anyone writes in it later.

### 1.5 Where MCP sits

Per `ARCHITECTURE.md` §7.2: **MCP is not used for any of the above.** The eight core ports are plain typed interfaces because they are called from a deterministic plan, not chosen by a model, and MCP tool descriptions are model-readable text — a prompt-injection surface on the most consequential calls in a regulated decision.

MCP is the **extension boundary** for lender-supplied services (their fraud engine, their core banking). Those tools are advisory only: they may contribute evidence, never a decision.

---

## 2. Conventions

| | |
|---|---|
| Base URL | `https://api.aperture.{tenant}.com.au/v1` |
| Versioning | Major in the path. Additive changes never bump it; removing a field or tightening a type does |
| Media types | `application/json`; `application/problem+json` on error; `application/x-ndjson` for log export; `text/event-stream` for the case stream |
| Dates | RFC 3339, UTC, always with offset |
| Money | Integer minor-unit-free AUD (`34000` is $34,000). Never floats |
| Pagination | Opaque cursor. `?cursor=&limit=` → `{ data, next_cursor }` |
| Idempotency | `Idempotency-Key` required on every POST that creates or costs money. Retention 24h |
| Correlation | `X-Correlation-Id` = `case_ref`, propagated everywhere including the log |
| Tracing | W3C `traceparent` propagated to every downstream call including external providers |

### 2.1 Errors — RFC 9457 Problem Details

```json
{
  "type": "https://aperture.dev/problems/beyond-delegation",
  "title": "Decision exceeds delegated lending authority",
  "status": 403,
  "detail": "Approval of $180,000 exceeds the $75,000 limit on role 'senior'.",
  "instance": "/v1/cases/AP-2026-04871/decision",
  "case_ref": "AP-2026-04871",
  "required_scope": "decision:approve",
  "delegated_limit": 75000,
  "retryable": false
}
```

`type` is a stable URI and the thing clients should switch on — never the human-readable `title`.

### 2.2 Status codes that carry meaning

| Code | Means specifically |
|---|---|
| `403` | Refused on **entitlement** (tenant licence) or **authority** (officer delegation). `type` distinguishes them |
| `409` | State conflict — already decided, already running, duplicate idempotency key |
| `422` | The request was well-formed but the *plan* was wrong — a dependency was not satisfied. An orchestration bug |
| `424` | A dependency was unavailable — an upstream provider outage. The plan was right, the world was not |
| `429` | Rate limited. `Retry-After` always present |
| `504` | An agent exceeded `max_duration_s` and was terminated rather than allowed to block the graph |

`422` versus `424` is worth keeping apart: one pages an engineer, the other pages nobody and retries.

---

## 3. Authentication

### 3.1 Humans — OIDC, and Aperture holds no passwords

Authorization-code flow with PKCE against the lender's IdP. Aperture is a relying party: it validates signature, issuer, audience and expiry, maps claims to role/scopes/delegated authority, and issues nothing of its own. Swapping Ping for Entra ID, Okta or ForgeRock changes configuration, not code.

Full event sequence and the failure/lockout path: `ARCHITECTURE.md` §15.2.

### 3.2 Services — mTLS with SPIFFE identity

```
spiffe://aperture.internal/ns/agents/sa/bureau
```

The orchestrator is the **only** principal authorised to call an agent's `/execute`. Agent-to-agent calls are refused at the mesh — a dependency graph enforced only by convention is not enforced.

### 3.3 Scopes

| Scope | Grants | Held by |
|---|---|---|
| `queue:read` | Read the work queue | all roles |
| `case:process` | Dispatch and watch cases | assessor, senior, manager |
| `doc:read` | Read artefacts | assessor, senior, manager, compliance |
| `doc:reveal_pii` | Reveal redacted fields | senior, manager |
| `decision:recommend` | Record a recommendation | assessor, senior, manager |
| `decision:approve` | Approve **within delegation** | senior, manager |
| `decision:override` | Override a failing policy rule | manager |
| `finding:correct` | Correct a finding, triggering re-derivation | senior, manager |
| `policy:read` / `policy:write` | Read / author policy | manager (write), compliance (read) |
| `application:create` | Submit applications | ops |
| `portal:write` | Issue and chase document requests | ops |
| `audit:read` | Read the audit trail | compliance |
| `log:read` / `log:export` | Read / export the system log | manager, ops, compliance |

A scope grants the *action*. The **delegated limit** separately bounds the *amount*. Holding `decision:approve` with a $75,000 limit does not permit approving $180,000, and the attempt is logged as a rejected action naming the delegation that blocked it.

---

## 4. Control plane API

Full spec: [`openapi/control-plane.v1.yaml`](openapi/control-plane.v1.yaml).

| Method | Path | Purpose | Scope |
|---|---|---|---|
| `POST` | `/cases` | Submit an application (JSON or LIXI2 CAL) | `application:create` |
| `GET` | `/cases` | Work queue, scoped to entitled books | `queue:read` |
| `GET` | `/cases/{ref}` | One case in full | `queue:read` |
| `POST` | `/cases/{ref}/dispatch` | Compile the plan and begin processing | `case:process` |
| `GET` | `/cases/{ref}/events` | SSE event stream; `replay=true` folds from the start | `queue:read` |
| `POST` | `/cases/{ref}/documents` | Attach an artefact (merged scans accepted) | `portal:write` |
| `GET` | `/cases/{ref}/findings` | Every finding with its evidence | `doc:read` |
| `POST` | `/cases/{ref}/findings/{id}/correct` | Supersede and re-derive | `finding:correct` |
| `POST` | `/cases/{ref}/decision` | Record the human decision | `decision:approve` |
| `GET` | `/cases/{ref}/memo` | Credit memo, JSON or PDF | `doc:read` |
| `GET` | `/policy-packs` | List packs | `policy:read` |
| `POST` | `/policy-packs/{id}/backtest` | Replay over history — a publication gate | `policy:write` |
| `GET` | `/entitlements` | What this caller may actually do | — |
| `GET` | `/logs/export` | System log as Splunk-ready JSON Lines | `log:export` |

**The console uses these endpoints with the signed-in officer's own token.** There is no privileged back door — anything the UI can do the API can do, and anything it refuses the API refuses too.

Three behaviours worth calling out because they are easy to get wrong:

**`/dispatch` returns `202`, not a result.** Processing is a graph, not a request. Progress arrives on the event stream.

**`/correct` appends, never mutates.** Both values survive with who chose between them. Every agent downstream is invalidated and re-run — a corrected income that left the old serviceability ratio on screen would be worse than no correction.

**`/decision` on a `FRAUD_HOLD` case returns `403` regardless of scope.** Clearing a fraud hold needs financial-crime authority; approving the loan is not a way to resolve it.

---

## 5. Agent services

Full spec: [`openapi/agent-contract.v1.yaml`](openapi/agent-contract.v1.yaml).

### 5.1 The contract

| Method | Path | Purpose |
|---|---|---|
| `POST` | `/v1/execute` | Run against one case. Idempotent by `execution_id` |
| `GET` | `/v1/executions/{id}` | Retrieve an execution |
| `POST` | `/v1/executions/{id}/cancel` | Cooperative cancellation |
| `GET` | `/v1/capabilities` | Self-description — dependencies, emitted findings, ports, tier |
| `GET` | `/v1/healthz` | Liveness |
| `GET` | `/v1/readyz` | Readiness, including each port's reachability |

**Liveness and readiness are separate deliberately.** An agent whose provider is down is alive but not ready: it should stop receiving work without being restarted.

**The dependency graph is built from `/capabilities`**, not a central table. An agent declares what it needs; the orchestrator cannot dispatch it early.

**An agent never receives the whole case file.** The orchestrator projects context per agent — the findings its declared dependencies produced, plus artefacts it declares it reads. Least privilege applies inside the system, not only at its edge.

### 5.2 The roster

`depends_on` is transcribed from `DEPS` in the demonstrator; `ports` from `AGENT_PORT`.

| Agent | Name | Tier | Depends on | Ports | Emits (examples) |
|---|---|---|---|---|---|
| `orch` | Orchestrator | DET | — | — | plan admitted, dispatch record |
| `intake` | Intake | FAST | orch | — | knockout evaluation, application completeness |
| `ident` | Identity & KYC | FAST | intake | `identity` | identity verified, document authenticity |
| `bureau` | Credit Bureau | BAL | intake | `bureau` | score, RHI, defaults, enquiries, undisclosed liabilities |
| `docoll` | Document Collection | FAST | intake | — | bundle received, outstanding items |
| `bank` | Banking & Expense | BAL | intake | `banking` | verified expenses, income credits, conduct signals |
| `docint` | Document Intelligence | FAST | docoll | — | classification, entity extraction, integrity checks |
| `income` | Income Verification | BAL | docint, bank | `employer` | assessable income, shading applied |
| `fraud` | Fraud & Integrity | DEEP | income, bureau, ident | `aml` | falsification signals, PEP/sanctions, **dissent** |
| `collat` | Collateral & Security | BAL | intake *(secured only)* | `valuation`, `register`, `nevdis` | valuation, LVR, encumbrances, write-off status |
| `serv` | Serviceability & Policy | **DET** | fraud (+collat) | — | NSR, UMI, DTI, rule results |
| `risk` | Risk Scoring | **DET** | serv (+collat) | — | risk grade, PD band |
| `memo` | Credit Memo | DEEP | risk (+serv, fraud) | — | recommendation, obligation map |
| `human` | Assessor Decision | HUMAN | memo | — | the decision |

**`serv` and `risk` are `DETERMINISTIC`** — they run no model inference. This is NREQ-009 and it is the answer to the model-risk question that ends most AI-in-credit conversations. In the recommended grouping they deploy without a model-gateway credential, so the property is enforced by infrastructure rather than by discipline.

**`fraud` is the only agent with standing to raise a `Dissent`**, which escalates rather than being averaged away.

### 5.3 Two rules enforced in the runtime, not requested in prompts

**A finding cannot exist without evidence.** `evidence` must be non-empty; the runtime raises otherwise. This is what makes the trail a ledger rather than a log.

**Idempotency is not optional.** Agents make billable external calls. A bureau enquiry written twice appears on the applicant's credit file twice — visible to every subsequent lender. A retry with the same `execution_id` returns the original result without re-running.

---

## 6. Integration ports — the eight upstream APIs

### 6.0 Accuracy caveat

The **authentication mechanisms below are correct** — each is what that provider actually uses. The **request and response shapes are modelled** from the providers' published patterns and are contract-*plausible* rather than verified byte-for-byte against current vendor documentation. Field names must be confirmed against the live specification before any adapter is written. Most of these APIs are behind commercial agreements and their specs are not public.

Every port has two adapters: a live one and a **scenario-driven simulator** (`ARCHITECTURE.md` §7.1). The simulator is not a stub returning fixtures — it is driven by YAML scenarios with expected outcomes, which is what makes the system demonstrable and regression-testable before a single data agreement is signed.

### 6.1 Summary

| Port | Provider | Auth | Token TTL | Consent | Cost model |
|---|---|---|---|---|---|
| `bureau` | Equifax AU | OAuth2 client-credentials | 900 s | Permissible purpose logged **before** the call | Per enquiry, billable |
| `identity` | DVS (Attorney-General's) | mTLS + SAML assertion | 1800 s | Applicant consent | Per verification |
| `aml` | Dow Jones Risk & Compliance | OAuth2 client-credentials | 3600 s | — | Per screen, tiered |
| `banking` | CDR / Basiq | OAuth2 authorization-code | 600 s | **CDR consent, asserted first** | Per active consent |
| `employer` | ATO Single Touch Payroll | mTLS | 1800 s | Applicant consent | Free, rate-limited |
| `valuation` | CoreLogic AU | API key + HMAC-SHA256 | n/a (per-request) | — | Per AVM, billable |
| `register` | PPSR (AFSA) | mTLS | 1200 s | — | Per search, statutory fee |
| `nevdis` | NEVDIS (Austroads) | mTLS | 1200 s | — | Per lookup |

**No external call leaves without a credential.** Acquisition and use are logged as separate events — one is a security concern, the other availability, and different people read them.

### 6.2 `bureau` — Equifax AU

Comprehensive Credit Reporting under Privacy Act 1988 Part IIIA and the CR Code.

```http
POST https://api.equifax.com.au/cir/v1/enquiries
Authorization: Bearer <client_credentials token>
Content-Type: application/json
X-Correlation-Id: AP-2026-04871
```
```json
{
  "enquiryType": "CONSUMER_CREDIT",
  "permissiblePurpose": "ASSESS_APPLICATION_CONSUMER_CREDIT",
  "consentReference": "cns_9f2b...",
  "subject": {
    "familyName": "Mitchell", "givenName": "Sarah",
    "dateOfBirth": "1991-04-22",
    "addresses": [{ "type": "CURRENT", "line1": "14 Elliott St", "suburb": "Brunswick",
                    "state": "VIC", "postcode": "3056" }]
  },
  "productCode": "CCR_FULL"
}
```
```json
{
  "enquiryId": "ENQ-8821-4471",
  "score": { "value": 683, "scoreType": "EQUIFAX_APPLY_SCORE", "band": "AVERAGE" },
  "fileAgeMonths": 94,
  "enquiries": [{ "date": "2026-06-02", "creditProvider": "Latitude", "amount": 12000, "type": "PERSONAL_LOAN" }],
  "accounts": [{
    "accountId": "ACC-771", "creditProvider": "CommBank", "accountType": "CREDIT_CARD",
    "openDate": "2019-03-01", "creditLimit": 15000, "status": "OPEN",
    "repaymentHistory": [0,0,0,1,0,0,0,0,0,0,0,0]
  }],
  "defaults": [], "courtJudgments": [], "bankruptcies": []
}
```

`repaymentHistory` is the RHI array, most recent first — `0` current, `1` 30+ days, `2` 60+. It is the single most load-bearing field the bureau returns, and the one most often misread.

**Permissible purpose is recorded as a case event *before* the call, enforced in the adapter rather than by convention.** No recorded purpose, no call.

Errors: `404` no file found (a thin-file applicant, not an error condition); `409` subject ambiguous, needs more identifiers; `429` rate limited.

### 6.3 `identity` — DVS

```http
POST https://dvs.gov.au/api/v2/verify
<mTLS client certificate + SAML assertion>
```
```json
{
  "documentType": "DRIVERS_LICENCE",
  "consentObtained": true,
  "document": { "licenceNumber": "0412 8847", "stateOfIssue": "VIC",
                "cardNumber": "F9927741", "familyName": "Mitchell",
                "givenName": "Sarah", "dateOfBirth": "1991-04-22" }
}
```
```json
{ "verificationId": "DVS-2026-88213", "result": "VERIFIED",
  "matchedFields": ["familyName","givenName","dateOfBirth","licenceNumber","cardNumber"],
  "sourceAgency": "VicRoads", "verifiedAt": "2026-09-27T03:14:22Z" }
```

DVS returns a **match/no-match only** — it never returns data. Ask it to confirm what you already hold; you cannot use it to look anything up. Results: `VERIFIED`, `NOT_VERIFIED`, `DOCUMENT_CANCELLED`, `UNAVAILABLE` (source agency offline — a `424`, not a decline).

### 6.4 `aml` — Dow Jones Risk & Compliance

```http
POST https://api.dowjones.com/riskcenter/v2/screen
```
```json
{ "name": "Sarah Mitchell", "dateOfBirth": "1991-04-22", "country": "AU",
  "lists": ["SANCTIONS","PEP","ADVERSE_MEDIA","SOE"], "threshold": 0.85 }
```
```json
{ "screeningId": "SCR-44192", "matches": [
    { "profileId": "DJ-2214887", "matchScore": 0.91, "matchType": "PEP",
      "name": "Sara Mitchel", "position": "Board member, state infrastructure authority",
      "country": "AU", "requiresReview": true }] }
```

A match is a **candidate**, never a finding. It escalates to enhanced due diligence and a human; the system never auto-declines on a screening hit. False positives on common names are routine and treating them as determinative would be both a compliance failure and a customer-harm event.

### 6.5 `banking` — CDR / Basiq

The only port carrying **consumer consent**, and the only one where consent is asserted as its own logged event before data moves (Competition and Consumer Act 2010 Pt IVD).

```http
POST https://au-api.basiq.io/users/{userId}/consents
GET  https://au-api.basiq.io/users/{userId}/transactions?filter=transaction.postDate.gte('2026-06-27')
```
```json
{ "data": [{ "type": "transaction", "id": "tr_88213",
    "amount": "-142.50", "class": "payment", "direction": "debit",
    "postDate": "2026-09-14T00:00:00Z",
    "description": "SPORTSBET PTY LTD",
    "enrich": { "category": { "anzsic": { "class": { "title": "Gambling" }}}}}]}
```

Consent constraints enforced in the adapter, not just documented: purpose-bound, duration-bound (default 90 days, never beyond the CDR Rules maximum), withdrawable through a channel no harder than the one that granted it, and on withdrawal or expiry the data is deleted or de-identified **with the deletion itself recorded as an event**.

### 6.6 `employer` — ATO Single Touch Payroll

```http
POST https://api.ato.gov.au/stp/v1/employment-summary
<mTLS>
```
```json
{ "tfn": "<hashed>", "consentReference": "cns_9f2b...", "periodMonths": 12 }
```
```json
{ "employers": [{ "abn": "51824753556", "name": "Northern Health",
    "employmentType": "FULL_TIME", "startDate": "2020-02-17",
    "ytdGross": 96420.00, "ytdTax": 22114.00, "payFrequency": "FORTNIGHTLY",
    "lastPayDate": "2026-09-18" }] }
```

The strongest income evidence available — it is the employer's own lodgement to the ATO, not a document the applicant handed over. Where STP and a payslip disagree, the payslip is the suspect artefact.

### 6.7 `valuation` — CoreLogic AU

```http
POST https://api.corelogic.asia/avm/v1/valuation
X-Api-Key: <key>
X-Signature: <HMAC-SHA256 of body + timestamp>
```
```json
{ "propertyId": "CL-VIC-8827411",
  "valuation": { "estimate": 742000, "low": 698000, "high": 786000,
                 "confidence": "HIGH", "fsd": 0.09, "asAt": "2026-09-26" },
  "lastSale": { "price": 615000, "date": "2021-11-12" } }
```

`fsd` (forecast standard deviation) is the field that matters. A `HIGH` confidence AVM with an FSD above ~0.15 should not support an LVR decision on its own — policy escalates to a physical valuation.

Signature: `HMAC-SHA256(secret, timestamp + "\n" + method + "\n" + path + "\n" + sha256(body))`, with the timestamp inside the signed payload so a captured request cannot be replayed later.

### 6.8 `register` — PPSR (AFSA)

```http
POST https://api.ppsr.gov.au/registrations/v1/search
<mTLS>
```
```json
{ "searchType": "SERIAL_NUMBER", "serialNumberType": "VIN", "serialNumber": "JTDBR32E870123456" }
```
```json
{ "searchNumber": "S-2026-771882",
  "registrations": [{ "registrationNumber": "202104220001234",
    "securedParty": "Macquarie Leasing Pty Ltd",
    "collateralClass": "MOTOR_VEHICLE", "purchaseMoneySecurityInterest": true,
    "registrationStartDate": "2021-04-22", "endDate": "2028-04-22" }],
  "certificateUri": "https://api.ppsr.gov.au/certificates/S-2026-771882" }
```

Retain `certificateUri`. The search certificate is the evidence that the search was performed at a given moment, and it is what gets produced if priority is ever disputed.

### 6.9 `nevdis` — Austroads

```http
POST https://nevdis.austroads.com.au/api/v1/vehicle/status
<mTLS>
```
```json
{ "vin": "JTDBR32E870123456",
  "writtenOff": { "status": "STATUTORY_WRITE_OFF", "recordedDate": "2024-08-03", "jurisdiction": "QLD" },
  "stolen": { "status": "NOT_RECORDED" },
  "registration": { "status": "EXPIRED", "jurisdiction": "QLD" } }
```

`STATUTORY_WRITE_OFF` is a hard stop, not a risk input — the vehicle cannot lawfully be re-registered in most jurisdictions and is therefore ineligible security. A `REPAIRABLE_WRITE_OFF` is a policy question.

---

## 7. Events

Case events (`ARCHITECTURE.md` §2) are the audit trail and the UI's data source. System log events (`docs/SPLUNK.md`) are the operational record. They are different streams for different readers.

```
case.*      created, plan_selected, suspended, resumed, decision_ready, closed
agent.*     dispatched, started, finding_emitted, dissent_raised, completed, failed
evidence.*  artefact_received, classified, extracted, contradiction_detected, superseded
policy.*    pack_pinned, rule_evaluated, exception_raised, override_applied
human.*     viewed, document_requested, override_recorded, decision_made
external.*  call_started, call_succeeded, call_failed, call_timed_out
```

Every event carries `case_ref`. One search returns everything that ever happened to one application — the question a regulator actually asks.

---

## 8. Rate limits and SLOs

| | Target |
|---|---|
| Control plane read | p95 < 200 ms |
| `POST /cases` | p95 < 400 ms (creation only; processing is async) |
| Agent `/execute` | p95 < 20 s, hard ceiling `max_duration_s` (default 90 s) |
| End-to-end, complete application | p50 < 5 min (NREQ-001) |
| Event stream delivery | p95 < 250 ms from emission |

Per-tenant: 100 rps control plane, 20 rps case creation. `429` always carries `Retry-After`.

Upstream limits are the provider's and are the real constraint — bureau enquiries are billable and rate-capped, and the ATO's limits are tighter than anything we impose. Backoff is exponential with jitter; **a failed external call never silently becomes a negative finding.** It becomes a `424` and a suspended node.

---

## 9. Implementation order

If this gets built, the order that de-risks fastest:

1. **Control plane skeleton + event bus.** Everything else is a client of these.
2. **One agent end to end** — `bureau`, against its simulator. Proves the contract.
3. **The orchestrator's plan compiler.** Dependency resolution from `/capabilities`.
4. **`serv` (deterministic).** Proves NREQ-009 by deploying it without a model credential.
5. **The remaining agents**, which are then repetitions of a solved problem.
6. **Live adapters**, one port at a time, behind the same interface the simulator already satisfies.

Steps 1–4 are Milestone 1 in `docs/STORIES.md` and are the vertical slice worth building before anything is promised to a customer.

# PRD: Aperture — Agentic Loan Origination Platform

**Version:** 0.1
**Last Updated:** 2026-07-25
**Status:** Draft
**Market:** Australia / New Zealand
**Codename:** "Aperture" — working name only. Brand is a single config file + design-token set; rebranding is a 10-minute job.

---

## Problem Statement

Consumer lenders in Australia run loan origination as a relay race between disconnected humans and systems. A typical unsecured personal loan application touches a lead system, a document portal, a bureau terminal, an open-banking dashboard, a serviceability spreadsheet, a policy manual and a credit memo template — with a human copying data between all of them.

The consequences are structural, not incidental:

| Symptom | Cost to the lender |
|---|---|
| 30–90 minutes of assessor time per application, most of it data transcription | Assessor capacity is the throughput ceiling; growth requires linear headcount |
| Median time-to-decision measured in days, driven by document-chasing round trips | Applicants abandon and take the competitor's offer; conversion leaks at every wait state |
| Verification depth varies by who picks up the file | Inconsistent risk outcomes and an NCCP responsible-lending exposure that only surfaces at audit or AFCA |
| Decision rationale reconstructed after the fact from notes | Cannot evidence "reasonable inquiries" and "reasonable steps to verify" (NCCP s128–130) at the required standard |
| Rules embedded in assessor heads and legacy code | Policy changes take a release cycle, so pricing and risk appetite cannot move at market speed |

The market has answered this with **decision engines** — rules engines that score a pre-assembled data package. That solves the last 10% of the problem. The other 90% — *assembling* the package, chasing what is missing, reconciling evidence that disagrees, and writing down why — is still manual.

**Aperture automates the assembly, not just the scoring.**

---

## Product Thesis

A loan origination file is not a form to be scored. It is an **investigation** — gather evidence, verify it against independent sources, resolve contradictions, apply policy, and write a defensible recommendation.

Investigations decompose naturally into specialists. So Aperture is built as a **team of specialist AI agents** operating on a shared case file, coordinated by an orchestrator, supervised by a human who makes the final call.

Three principles hold the product together:

1. **Every conclusion is traceable to evidence.** No agent output is accepted without a citation to a source artefact — a payslip line, a bureau field, a bank transaction. The evidence ledger *is* the audit trail.
2. **The human decides; the machine prepares.** Aperture takes the file to the decision point with a recommendation and a complete rationale. An accountable human approves, declines or refers. Straight-through processing is a configurable delegation, never the default.
3. **Disagreement is a feature.** When agents reach conflicting conclusions, the system surfaces the conflict prominently rather than averaging it away. A confident wrong answer is the most expensive failure mode in credit.

---

## Goals

- [ ] **G1 — Time to decision.** Take a complete unsecured personal loan application from submission to a decision-ready credit memo in under 5 minutes of wall-clock processing.
- [ ] **G2 — Assessor leverage.** Reduce assessor touch-time per application to under 6 minutes: read the memo, interrogate the evidence, decide.
- [ ] **G3 — Provable compliance.** Produce, automatically and for every application, an artefact that evidences NCCP s128–130 compliance and can be handed to ASIC, an auditor or AFCA unedited.
- [ ] **G4 — Product-agnostic core.** The same orchestration engine runs secured and unsecured lending. Adding auto finance or a mortgage means adding agents and a policy pack, not forking the platform.
- [ ] **G5 — Observable autonomy.** A non-technical assessor can watch the work happen, see what each agent concluded and why, and understand exactly what the system is waiting on at any moment.
- [ ] **G6 — Policy at business speed.** A credit manager changes a lending rule and sees the effect on a replayed portfolio of past applications without an engineering release.
- [ ] **G7 — Demonstrable value.** The system quantifies its own contribution per file — assessor minutes saved, verification steps automated, evidence items collected — because that number is the business case.

## Non-Goals (v1)

- Loan servicing, collections, hardship management or arrears — Aperture stops at the decision point and hands off.
- Contract generation, e-signature and settlement/disbursement — integration points are specified, execution is out of scope.
- Lead generation, marketing, or broker CRM.
- Being the system of record for customer data — Aperture is a processing and decisioning layer over the lender's core.
- Fully autonomous approval with no human accountability. Delegated straight-through processing is supported as an explicit, bounded configuration; it is not the product's default posture.
- Live production integrations to bureaus, DVS or CDR in v1. All external dependencies run against a **simulator layer** with contract-accurate request/response shapes (see NREQ-004).

---

## User Personas

**Priya — Credit Assessor** (primary)
Assesses 12–20 personal loan applications a day. Judged on decision quality and turnaround. Spends most of her day transcribing data between systems and chasing missing payslips. She does not want an AI that hides its reasoning — she is personally accountable for every decision and will not sign off on a black box. Her question is always the same: *"Where did that number come from?"*

**Daniel — Credit Risk Manager**
Owns the credit policy and the loss curve. Needs to change serviceability buffers, income shading rates and risk-grade cut-offs in response to market conditions, and needs to know the portfolio impact before he ships the change. Today that is a spreadsheet exercise and a two-week IT queue.

**Angela — Head of Lending Operations**
Owns throughput, cost-to-originate and SLA. Cares about queue depth, where files stall, and how many applications she can process without adding headcount. She is the economic buyer.

**Marcus — Compliance & Risk Officer**
Answers to ASIC, AUSTRAC and AFCA. Needs to prove, for any application chosen at random and possibly years later, what inquiries were made, what was verified, what policy version applied, and why the decision was made. Automated decisioning is a risk to him unless it is more auditable than the humans it replaces — which is Aperture's core claim.

**Sam — Applicant** (indirect)
Wants a decision fast, wants to be asked for documents once, and wants to know where the application stands without phoning anyone.

---

## Requirements

### Functional — Case Lifecycle

- **REQ-001** — Accept a loan application via API or UI capture, covering applicant identity, employment, income, expenses, existing liabilities, loan purpose, amount and term. Support single and joint applicants.
- **REQ-002** — Instantiate a **case** with an immutable, append-only event log. Every state change, agent action, tool call, external call and human interaction is an event. All views are projections of this log.
- **REQ-003** — Select an **origination plan** (the agent execution graph) based on product type, applicant profile and requested amount. Unsecured personal loan is the v1 reference plan; the plan is data, not code.
- **REQ-004** — Execute agents concurrently wherever the dependency graph allows, and serially where it does not. Bureau, banking and identity checks must run in parallel, not in sequence.
- **REQ-005** — Support case suspension and resumption at any node when human or applicant input is required, without losing agent context or restarting completed work.
- **REQ-006** — Support full deterministic **replay** of a case from its event log, for demonstration, debugging, regression testing and policy back-testing.

### Functional — Agent Roster

- **REQ-010** — **Orchestrator Agent.** Owns the case plan. Dispatches agents, manages concurrency and dependencies, handles retries and timeouts, escalates on failure, and decides when the case is decision-ready.
- **REQ-011** — **Intake Agent.** Normalises and validates the application. Derives the required-evidence checklist from product, amount, employment type and declared circumstances. Flags internal inconsistencies before any external call is spent.
- **REQ-012** — **Identity & KYC Agent.** Verifies identity against DVS-shaped document checks, performs biometric/liveness assessment, and screens against PEP, sanctions and adverse-media lists per AML/CTF Act obligations. Assigns a KYC risk rating and triggers Enhanced Customer Due Diligence where warranted.
- **REQ-013** — **Document Collection Agent.** Owns the outstanding-items register. Generates applicant-facing requests in plain language, tracks receipt, chases on SLA, and is the primary source of human-in-the-loop wait states. Re-requests on quality failure with a specific reason.
- **REQ-014** — **Document Intelligence Agent.** Classifies every uploaded artefact, extracts structured fields with per-field confidence and source coordinates, and assesses legibility and authenticity signals. Never asserts a value without a citation.
- **REQ-015** — **Income Verification Agent.** Establishes assessable income by reconciling declared income against payslip YTD, bank salary credits and employer confirmation. Applies product-specific shading to variable, overtime, commission, bonus and self-employed income. Reports the reconciliation variance explicitly.
- **REQ-016** — **Banking & Expense Agent.** Ingests transaction data via a CDR-shaped open-banking connection or statement parsing. Categorises transactions, derives actual living expenses, compares against the HEM benchmark, and detects conduct risk signals: dishonours, gambling velocity, BNPL stacking, payday lending, overdrawn days.
- **REQ-017** — **Credit Bureau Agent.** Retrieves a Comprehensive Credit Reporting file. Parses Repayment History Information, Financial Hardship Information, defaults, court judgments, enquiry velocity and existing credit limits. Reconciles bureau-disclosed liabilities against applicant-declared liabilities and reports undisclosed debt.
- **REQ-018** — **Fraud & Integrity Agent.** Adversarial by design. Cross-examines every evidence item against every other for inconsistency, assesses document tampering signals, and detects synthetic-identity, first-party-fraud and application-farming patterns. Explicitly empowered to dissent from other agents' conclusions.
- **REQ-019** — **Serviceability & Policy Agent.** Executes the versioned credit policy rule pack and the responsible-lending assessment. Computes Net Surplus Ratio, Uncommitted Monthly Income, Debt-to-Income and Loan-to-Income. Returns every rule evaluated — passes, fails and near-misses — never only the failures.
- **REQ-020** — **Risk Scoring Agent.** Produces a probability-of-default estimate, risk grade and risk-based pricing tier, with per-factor attribution showing what drove the score in which direction.
- **REQ-021** — **Credit Memo Agent.** Synthesises the complete case into an assessor-ready credit memo: recommendation, structure, conditions precedent, strengths, weaknesses, mitigants, unresolved conflicts and confidence. Cites evidence throughout.
- **REQ-022** — **Compliance & Audit Agent.** Runs continuously alongside the case rather than as a stage. Records provenance for every assertion, verifies responsible-lending obligations were discharged, generates statutory disclosures, and prepares adverse-action reasons where the outcome is a decline.
- **REQ-023** — **Collateral Agent** *(present in the graph, dormant for unsecured v1).* Asset identification and valuation, PPSR encumbrance search, title/lien verification, LVR computation. Ships as a working stub so the secured-lending path is demonstrable and the graph is proven product-agnostic.

### Functional — Work Queue & Case Management

The operational reality of a lending floor: applications arrive continuously from brokers, direct channels and partners. They sit in a queue in varying states of readiness. Officers pick work up. Aperture's primary surface is that queue, not a single case.

- **REQ-060** — A live **work queue** showing every application in flight with: reference, applicant, product, amount, channel, arrival time, current status, SLA position and (once processed) the AI recommendation. New arrivals appear without a refresh.
- **REQ-061** — Case status is an explicit, filterable lifecycle state:

  | Status | Meaning | Actionable by |
  |---|---|---|
  | `NEW` | Received, evidence checklist being derived | — |
  | `AWAITING_DOCUMENTS` | Upload link issued to the applicant, SLA running | Ops (chase) |
  | `DOCUMENTS_RECEIVED` | Complete evidence bundle in hand — **ready for processing** | Ops (process) |
  | `PROCESSING` | Agent graph executing | — |
  | `READY_FOR_APPROVAL` | Decision-ready with a recommendation | Credit officer (decide) |
  | `FRAUD_HOLD` | Blocked pending financial crime review; cannot proceed to decision | Financial crime |
  | `AUTO_DECLINED` | Terminated on a hard policy knockout without reaching an officer | — (review only) |
  | `APPROVED` / `DECLINED` | Closed | — |

- **REQ-062** — Processing is initiated per case. v1 is manual pick-up ("Process"); the same trigger is designed to be driven by an auto-dispatch rule so the queue can later run itself under a configurable policy.
- **REQ-063** — Only cases in `DOCUMENTS_RECEIVED` may be processed. Attempting to process an incomplete case states precisely what is outstanding.
- **REQ-064** — **Auto-decline.** A hard policy knockout identified at intake (undischarged bankruptcy, outside product bounds, failed identity, prohibited purpose) terminates the case at `AUTO_DECLINED` without consuming downstream agents or officer time. Adverse action reasons are still generated, and the case remains fully auditable and reviewable.
- **REQ-065** — **Fraud hold** is a terminal-until-cleared state distinct from decline. A case on fraud hold cannot be approved, cannot be auto-declined, and routes to financial crime rather than to credit.
- **REQ-066** — Queue filtering and grouping by status, SLA breach, product, channel and recommendation. Officers work a filtered view, not a firehose.
- **REQ-067** — Multiple cases process concurrently. The queue reflects live progress per case without the officer needing to sit on any one of them.

### Functional — Document Intake & Intelligence

*Extends REQ-013 and REQ-014. This is where most manual origination effort is actually spent, and where the most demonstrable automation value sits.*

- **REQ-070** — **Applicant upload link.** Outstanding evidence requests are issued as a secure, expiring upload link. The case records issue time, first open, device, and every upload event. No email attachments, no portal account required.
- **REQ-071** — **Document portal view.** Officers can see exactly what the applicant submitted, as submitted — original filenames, sizes, page counts, receipt timestamps and channel — before any processing is applied.
- **REQ-072** — **Bundle splitting.** Applicants routinely submit one scanned PDF containing several distinct documents — payslips, bank statements, a driver licence, a Notice of Assessment. The system must detect logical document boundaries within a single file, split it, and treat each fragment as an independent document with its own type, confidence and extraction schema.
- **REQ-073** — **Classification with confidence.** Every logical document is classified to a type with an explicit confidence score. Below-threshold classification routes to human confirmation rather than force-fitting a schema.
- **REQ-074** — **Per-entity extraction with per-entity confidence.** Each extracted field carries its own confidence, independent of the document's classification confidence. A document classified at 0.99 can still contain a field extracted at 0.61, and that distinction must survive to the reviewer.
- **REQ-075** — **Field-level source provenance.** Every extracted entity resolves to its page and bounding box within the source document. A reviewer can click any field and see precisely where it was read from.
- **REQ-076** — **Redaction.** PII is identified and masked before document content is sent to any non-local model, and a redacted view is available to roles that do not require full PII. Redaction is recorded per field so it is auditable.
- **REQ-077** — **Document-level fraud checks.** Per document: font and metrics consistency, embedded metadata and producer analysis, arithmetic self-consistency (do the totals foot), digital alteration signals, duplicate and re-use detection across cases. Results feed the Fraud & Integrity Agent.
- **REQ-078** — Extraction quality gates: an unreadable, wrong-period or wrong-type document triggers a specific re-request through REQ-013 stating the actual problem.

### Functional — Rule Library & Policy Ingestion

*Extends REQ-050 to REQ-053. Answers the question of whether origination logic is finite or subjective: it is **both**, and separating the two is the architecture.*

| Layer | Nature | Owner |
|---|---|---|
| Policy and serviceability rules | **Finite, enumerable, deterministic.** ~34 rules for unsecured personal lending. | Credit risk manager, editable without a release |
| Evidence interpretation | **Subjective, unbounded.** Is this income stable? Omission or concealment? How many documents are in this scan? | Agents reason and produce facts *into* the rules |

The rules decide the loan. The agents establish the facts the rules run on. Keeping the deciding layer finite is what makes the system auditable (NREQ-009); keeping the interpreting layer open is what lets it handle real-world evidence.

- **REQ-080** — A **rule library** presents every rule in the active pack to a business user in plain language, grouped by category, showing identifier, description, expression, severity, regulatory or policy citation, and active/archived state.
- **REQ-081** — Business users with the appropriate authority may **add, edit and archive** rules without engineering involvement. Archiving is reversible; deletion is not offered, because a rule that once applied must remain reconstructable.
- **REQ-082** — Any change publishes a **new immutable pack version**. Cases already in flight retain the version pinned at their creation (REQ-051), so a decision remains reproducible after the policy moves on.
- **REQ-083** — **Credit policy ingestion.** A lender uploads their existing credit policy document; the system extracts normative clauses, maps them to the rule schema, and presents them as **candidate rules** for review. Nothing takes effect until published.
- **REQ-084** — Every candidate rule carries its **own extraction confidence** and cites the **source clause** — document, section and page — so a credit manager can verify it against the policy they wrote. Candidates below the review threshold are flagged.
- **REQ-085** — **Conflict detection.** A candidate that contradicts, duplicates or narrows an active rule is identified as such, naming the rule it affects and what would happen on activation.
- **REQ-086** — A pending change set is **back-tested** before publication (REQ-052), reporting outcomes changed, approval-rate shift and risk-grade migration, with every flipped case inspectable down to the rule that flipped it.

### Functional — Channel & Fulfilment Integration

*Added 2026-07-26. Straight-through processing is an end-to-end claim or it is not a claim at all. Today the application arrives through a route the platform does not define, and the approval leaves through a human re-keying it into the core banking system. Both ends are re-key points, and a re-key point is exactly where the audit trail breaks and the time saving is given back.*

- **REQ-090** — **Channel-agnostic inbound contract.** A single `ChannelIngestionPort` accepts submissions from every origination channel — broker aggregator, direct web capture, public API, dealer point-of-sale and comparison-site referral — as a versioned envelope carrying channel identifier, submitting party, payload format, payload and an idempotency key. Re-posting the same idempotency key returns the original outcome rather than creating a second case. Channel-specific handling lives only in the adapter: no agent, rule, scorecard or projection may branch on channel except where a requirement says so explicitly (REQ-095).
- **REQ-091** — **LIXI2 CAL ingestion.** Broker submissions arriving as LIXI2 CAL XML are schema-validated against the declared LIXI schema version before any other processing. Validation reports **every** violation in one response with the XPath of each offending element, not the first failure only. Supported schema versions are configuration; an unsupported or undeclared version is rejected as such rather than parsed optimistically. Aggregator-specific extension elements are retained verbatim on the case even where the mapping does not consume them.
- **REQ-092** — **Mapping to the internal application schema.** Every inbound payload is mapped to the internal application schema by a declarative, versioned mapping per channel and format. Each mapped field records the source path it came from, so an assessor can trace an internal value back to the element the broker actually submitted. Values the mapping cannot place are retained as unmapped data on the case, never discarded. A mapping version is pinned to the case at instantiation exactly as a policy pack is (REQ-051), so a submission remains reproducible after the mapping moves on.
- **REQ-093** — **Machine-readable submission response.** Every submission receives a structured acknowledgement or rejection that the aggregator can render to the broker without a human reading it: outcome, Aperture case reference, and — for a rejection — an itemised list of reason codes, each with a plain-language message, the offending field, and whether the fault is correctable and resubmittable. Reason codes are a published, versioned enumeration. A rejection is never a bare HTTP status or free text, because the broker's next action depends entirely on knowing which field to fix.
- **REQ-094** — **Cross-channel duplicate detection.** Before a case is instantiated, the submission is matched against in-flight and recently closed applications on identity, contact, employment and loan attributes. Detected relationships are **typed** — exact resubmission, same applicant via a second broker, same applicant via broker and direct, household or shared-attribute cluster — and each type has a defined handling: block, link to the existing case, or flag for human decision. Multi-broker submission of the same applicant is surfaced to operations with both channels named, because it changes the commission position and the risk picture simultaneously.
- **REQ-095** — **Channel attribution and broker quality scoring.** Every case permanently records originating channel, aggregator, broker entity, individual broker and any referral identifier. Per broker and per aggregator the system reports submission volume, validation rejection rate, document re-request rate, decline rate, fraud-flag rate, verified-versus-declared income variance and time to a complete evidence bundle. Attribution is a reporting and broker-management capability only: it must not be an input to any credit rule, risk score or pricing decision on an individual application.
- **REQ-096** — **Contract and disclosure generation.** On approval, the approved structure — amount, rate, term, repayment, fees, conditions and security — generates the executable document set: the credit contract, the pre-contractual statement and information statement required by the National Credit Code, direct debit authority, and any product-specific schedule. Documents render from the decisioned figures held on the case, never from re-entered values; any discrepancy between the approved structure and a generated document blocks issue rather than being reconciled downstream. Every generated document is versioned, immutable once issued, and attached to the case.
- **REQ-097** — **E-signature dispatch and tracking.** An `ESignaturePort` (Annature- and DocuSign-shaped) dispatches the document set to each signatory and tracks envelope state — `DISPATCHED`, `VIEWED`, `PARTIALLY_SIGNED`, `COMPLETED`, `DECLINED`, `EXPIRED`, `VOIDED` — with every transition recorded as a case event. Consent to sign electronically is captured and retained per the Electronic Transactions Act 1999. Joint applications and guarantors are tracked per signatory, not per envelope. Signed artefacts and the provider's completion certificate are retrieved and stored on the case. Expiry triggers a re-issue decision rather than a silent lapse, and withdrawing an offer voids any outstanding envelope.
- **REQ-098** — **Core banking account creation and disbursement.** A `CoreBankingPort` (Ultracs-, Sandstone-, Mambu- and Temenos-shaped) creates or links the customer record, opens the loan account against the approved structure, and issues the settlement and disbursement instruction — payee, amount, method, value date, and for a refinance or consolidation the payout instruction for each liability being retired. Every operation is idempotent under a case-scoped instruction key, so a retry after a timeout cannot disburse twice. Disbursement releases only when all signatures are complete, all conditions precedent are evidenced as satisfied, security is registered where required (REQ-099) and no fraud hold is open (REQ-065).
- **REQ-099** — **Security registration and fulfilment reconciliation.** For secured products a `SecurityRegistrationPort` registers the security interest — on the PPSR for personal property under the PPS Act 2009, and by title lodgement for a mortgage — within the window required to perfect the interest and preserve priority, and stores the registration identifier against the case. Once the core is updated, a reconciliation compares what the core holds — account, principal, rate, term, fee set, repayment, security and customer link — against the approved structure, field by field. A mismatch raises a blocking exception to operations naming the field, the approved value and the core value. It is never auto-corrected in either direction, because silently amending either side is how an unapproved loan comes into existence.

### Functional — Customer, Authority & Offer Management

*Added 2026-07-26. Three assumptions the v1 design made that a real lender cannot: that the applicant is a stranger, that `REFER` has somewhere to go, and that a recommended counter-offer is the same thing as an offer the applicant can accept. Consent belongs in this section too, because it is the permission on which every other item in the file rests.*

- **REQ-100** — **Customer master lookup and identity resolution.** Before assessment, a `CustomerMasterPort` is queried against the lender's core for an existing customer matching the applicant. Resolution returns candidates with a match confidence and the attributes that matched. An ambiguous outcome — multiple candidates above threshold, or a single candidate in the ambiguous band — is presented for human confirmation and never auto-linked, because merging two customers is materially harder to undo than failing to merge them. A resolved customer brings forward existing facilities, prior applications, prior declines and any current hardship arrangement. The resolution outcome is recorded as a case event either way: *no existing relationship found* is a finding, not an absence of one.
- **REQ-101** — **Total relationship exposure and concentration.** All facilities held by the resolved customer — drawn balances, undrawn limits, contingent exposures and exposures held jointly or as guarantor — aggregate deterministically into a total relationship exposure figure. Policy rules evaluate the proposed facility against total exposure rather than against the application in isolation: single-name exposure ceilings, product-level sub-limits, and defined attribution rules for joint and guaranteed exposure. Every exposure input carries an evidence reference to the core record it was read from, on the same terms as every other number in the system (REQ-042).
- **REQ-102** — **Existing commitments in serviceability; refinance and cross-sell detection.** Repayments on facilities held with the lender enter the serviceability calculation from the core record automatically, and are reconciled against both the applicant's declaration and the bureau file (REQ-017). A commitment visible in the core but absent from the declaration is raised as a `Conflict`, not silently corrected — the omission is itself information. Where the application would retire an existing facility, the case is typed as a refinance or consolidation, each retiring facility is identified with its payout figure, and serviceability is computed on the post-settlement commitment position rather than double-counting. Retention and cross-sell signals are surfaced to operations as commercial information only; they must not influence the assessment of whether the contract is unsuitable (NCCP s128–131).
- **REQ-103** — **Delegated lending authority matrix.** Approval authority is versioned configuration expressed as a matrix over role, product, amount band, risk grade, security position and exception type. The matrix is an enforcement point, not a display: an officer cannot record a decision exceeding their delegation through the UI or the API, and an attempt is logged as a rejected action naming the delegation that blocked it. Each officer's delegation records the instrument that granted it, an effective-from date and an expiry; an expired delegation confers no authority.
- **REQ-104** — **Referral routing, dual approval and escalation.** A `REFER` outcome routes to the specific authority queue the matrix identifies, carrying the reason for referral and the precise decision being asked of the approver. Above configured thresholds, approval requires two distinct authorised officers; the second approver may be neither the recommending officer nor the case's assessor, and both approvals are recorded individually with their own reasoning. Every referral carries an SLA, and breach escalates up a configured ladder. Reassignment, cover and out-of-office are first-class: an unavailable approver's queue does not stall, cover is time-bounded and recorded, and holding cover never widens the covering officer's own authority.
- **REQ-105** — **Pricing configuration and discretion.** Rate cards, risk-based pricing tiers, fee schedules and margin floors are versioned configuration pinned to the case at instantiation, exactly as the policy pack is (REQ-051, REQ-053). The comparison rate is computed deterministically to the method prescribed under the National Credit Code and its regulations for the product's benchmark amount and term, and is regenerated whenever rate or fees change. Discretionary pricing below the carded rate requires an authority level drawn from the delegation matrix (REQ-103), a recorded justification selected from a defined list plus free text, and produces a margin impact figure at the point of approval rather than in a monthly report.
- **REQ-106** — **Offer and counter-offer issuance.** An approval produces an **offer**: a first-class case entity carrying structure, pricing, comparison rate, fees, conditions, the disclosure set required before contract, a validity period and an explicit expiry. Where the recommendation is to approve on terms other than those applied for — a reduced amount, a longer term, added security, a guarantor — the offer is issued as a **counter-offer** stating plainly what changed and why, in language the applicant can act on. Offer states are `DRAFT`, `ISSUED`, `VIEWED`, `ACCEPTED`, `DECLINED`, `EXPIRED`, `WITHDRAWN`. Acceptance is captured against the applicant's identity with timestamp and channel, and only an accepted, unexpired offer may proceed to contract generation (REQ-096). An expired offer cannot be accepted; it may only be superseded by a new offer, which re-checks that the underlying assessment is still current.
- **REQ-107** — **Consent and disclosure orchestration.** Every permission the case depends on is a tracked object with a lifecycle, not a checkbox:
  - **CDR consent** (Competition and Consumer Act 2010 Pt IVD and the CDR Rules) — granted for a stated purpose, scope and duration; expiring at the configured duration, defaulting to 90 days and never exceeding the maximum the CDR Rules permit; re-consent prompted before expiry; withdrawable at any time through a channel no harder to use than the one that granted it; and on withdrawal or expiry the collected data is deleted or de-identified as the Rules require, with the deletion itself recorded as an event.
  - **Bureau permissible purpose** — recorded as an event *before* the bureau call is made, naming the purpose relied on under Privacy Act 1988 Part IIIA and the CR Code. No recorded purpose, no call — enforced in the adapter rather than by convention.
  - **Privacy consent and collection notice** — issued, acknowledged, and the notice version retained.
  - **Statutory disclosure timing** — the credit guide is issued before any quote, and the credit proposal disclosure before the credit contract is presented. Sequence is enforced: the system will not present a document whose prerequisite disclosure has not been issued and recorded.

  Every state change — grant, amend, expire, renew, withdraw, delete — is an event on the case (REQ-002), so the consent position at any past moment is reconstructable rather than inferred.

### Functional — AI Governance, Adoption & Resilience

*Added 2026-07-26. The preceding sections close the gaps that stop a file flowing. This section closes the gaps that stop a board saying yes. A lender's risk committee does not approve AI in the credit decision because the demonstration was good. It approves it because there is a staged path to autonomy, evidence the outcomes are fair, a model risk regime it recognises, a defensible answer on vulnerable customers, and proof that a supplier outage does not stop lending.*

| Obligation | Source | Where it lands in Aperture |
|---|---|---|
| Operational risk management, critical operations, service provider risk | APRA CPS 230 | Degraded-mode policy and circuit breakers (REQ-118); AI incident register (REQ-115) |
| Data risk management across the data lifecycle | APRA CPG 235 | Model inventory (REQ-113); input and output drift monitoring (REQ-114) |
| Prohibition on discrimination on protected attributes | Racial Discrimination Act 1975; Sex Discrimination Act 1984; Disability Discrimination Act 1992; Age Discrimination Act 2004 | Outcome distribution and proxy monitoring (REQ-110, REQ-111) |
| Limits on collecting and using sensitive information | Privacy Act 1988, APP 3 | The monitoring-use boundary (REQ-111) |
| Hardship notices and assistance | National Credit Code s72 | Vulnerability pathway precedence (REQ-117) |
| Fair treatment of consumers facing vulnerability; internal dispute resolution | ASIC RG 271; ABA Banking Code of Practice (subscribers only) | Vulnerability detection and handling (REQ-116, REQ-117) |
| Responsible lending conduct where automated tools are used | NCCP s128–131; ASIC RG 209 | Automation suppression on vulnerability (REQ-117); autonomy bounds (REQ-108) |

- **REQ-108** — **Autonomy mode ladder.** Decisioning autonomy is a configured mode, not a switch, and the ladder is a product capability rather than an implementation plan:

  | Mode | Agents run | Recommendation shown to the assessor | Who decides | Post-decision review |
  |---|---|---|---|---|
  | `shadow` | Yes | **No** | The human, unaided | 100% comparison, no effect on the case |
  | `assist` | Yes | Yes | The human, on every case | Sampled |
  | `supervised_auto` | Yes | Yes | The system inside configured bounds; the human outside them | **100%** of automated decisions |
  | `auto` | Yes | Yes | The system inside configured bounds; the human outside them | Sampled at a configured rate |

  Mode is configured per product **and** per segment (for example: `auto` for salaried applicants under $15,000 with no conflicts, `assist` for self-employed at any amount). The mode in force is pinned to the case at instantiation and displayed wherever the decision appears. Shadow is the default on first deployment. A downgrade takes effect immediately for every case not yet decided; an upgrade does not apply retrospectively.
- **REQ-109** — **Agreement measurement and the promotion gate.** In every mode the AI recommendation and the human decision are stored as distinct entities (REQ-033) and compared. Reported per product, per segment, per risk grade and per officer: agreement rate; direction of disagreement (AI more conservative or less conservative than the human); and the **material** disagreement rate — approve against decline — separated from differences in conditions or structure. Promotion between modes is gated on published criteria: minimum decided volume in the current mode, minimum observation window, agreement-rate and material-disagreement thresholds, no unremediated fairness alert (REQ-111), and no open severity-1 AI incident (REQ-115). Promotion is a recorded human authorisation against a named accountable role, never an automatic transition. Demotion requires no gate and is available instantly.
- **REQ-110** — **Outcome and pricing distribution monitoring.** Approval rate, decline rate, referral rate, priced-rate average and dispersion, average approved amount, and the distribution of primary decline reasons are monitored continuously across cohorts — including age band, gender where held, postcode and postcode-derived socio-economic band, income band, employment type, channel, language preference where held, and the autonomy mode itself. Every metric is reported with its cohort sample size and a confidence interval; a cohort below the minimum sample size is reported as *insufficient data*, never as a result. The comparison baseline is the lender's own pre-Aperture outcome distribution where available, and otherwise the platform's own first full reporting period.
- **REQ-111** — **Proxy discrimination detection, alerting and the monitoring-use boundary.** For each input consumed by a rule, scorecard or model, the system measures how strongly that input predicts each monitored attribute. Postcode as a proxy for race or ethnicity is the classic case, but employer, school, name-derived features, device and channel signals behave identically. An input above the proxy-strength threshold is flagged for documented review of whether its predictive value for default is justified independently of the correlation, and the justification (or the input's removal) is recorded. Disparity beyond a configured threshold, or drift in disparity beyond a configured rate, raises an alert to a named owner with an SLA; the alert names the specific input, cohort and metric rather than reporting a generic score.

  **Monitoring must not become the harm it monitors.** Attributes collected or derived solely for fairness monitoring are held in a separate store, are unavailable to every agent, rule, scorecard and pricing path, and cannot be joined back to a live case. Access is aggregate and role-restricted, and each access is itself audited. Where an attribute is sensitive information under Privacy Act APP 3, it is derived only where lawful, retained only in aggregate, and the derivation method is documented. An automated test asserts that no monitoring attribute is reachable from the decisioning path — this is enforced in code, not in policy.
- **REQ-112** — **Fairness report for the board risk committee.** A periodic fairness report is generated as a versioned, immutable artefact covering: population and cohort composition; outcome and pricing disparity by cohort with sample sizes and intervals; movement since the previous period; every alert raised in the period with its owner and remediation status; proxy findings and the justification recorded for each retained input; the autonomy mode in force per product with any promotion or demotion; and — stated plainly rather than in a footnote — the limitations of the analysis, including which attributes are not held and are therefore not monitored. The report must be readable by a non-technical director, and every figure in it must be traceable to the case population that produced it.
- **REQ-113** — **Model inventory and independent validation.** Every model used in origination is registered: the LLM behind each agent, the PD scorecard, the document classifier, each extraction model, the transaction categorisation model, the duplicate and proxy detectors, and any third-party score consumed from a supplier. Each entry records purpose, version, provider, training or configuration basis, input data, the decisions it influences, an accountable owner, a risk tier, the date of last validation and the date of next. **A model without a named owner and a current validation date cannot be enabled in any mode above `shadow`** — enforced at configuration time. Independent validation is performed by a party other than the model's owner, is scheduled by risk tier, and its findings and their remediation are recorded against the inventory entry.
- **REQ-114** — **Champion/challenger, drift and override rate.** A challenger model, prompt version or scorecard may run alongside the champion on live cases with its output recorded and never acted upon, so a proposed change is evidenced on real traffic before adoption. Drift is monitored on both sides: **input drift** — distribution shift in the features, documents and payloads arriving — and **output drift** — shift in scores, classifications, confidences and recommendations — each measured against a pinned reference period with its own alert threshold. Human override rate, being how often an assessor departs from the AI recommendation, broken down by agent, model version, product and override reason, is treated as a first-class model quality signal and reported alongside accuracy. A rising override rate is usually the earliest available evidence that a model has degraded, and it arrives before any loss data does.
- **REQ-115** — **AI incident register.** An AI incident is any occurrence where the system produced a materially wrong output, produced a harmful or unfair output, operated outside its designed envelope, or was unavailable to a degree that affected origination. Each entry records detection time and method, affected cases **enumerated rather than estimated**, consumer impact, root cause, containment, remediation, accountable owner and closure. Cases affected by an open incident are identifiable in the work queue. A severity-1 incident automatically forces the affected product down to `assist` mode until the incident is closed. The register is the operational-risk artefact CPS 230 anticipates and the first evidence a regulator will ask for.
- **REQ-116** — **Recognising vulnerability and financial abuse.** People come to a lender in circumstances the application form has no field for. The system's task is to notice and to hand over to a person, never to categorise or to judge. Signals are detected and surfaced privately to trained staff only:
  - **Financial abuse or coercion** — a third party consistently present and answering for the applicant, credit sought whose proceeds are directed to another party, a guarantor with no apparent benefit from the transaction, funds moving persistently to a controlling party, recent changes to authorities on existing accounts.
  - **Difficulty understanding the commitment** — inconsistent or contradictory answers about the purpose and terms, reliance on another party to complete the application, indications the applicant has not grasped the repayment obligation.
  - **Markers consistent with family violence** — recent address suppression, correspondence indicating a protection order, a request to separate or remove a joint party, urgency to establish independent finances.
  - **Severe financial hardship** — an existing hardship arrangement, sustained payday borrowing, escalating dishonours, essential-service arrears, credit sought to service existing credit.

  Every signal is expressed as an observation with its supporting evidence, never as a conclusion about the person, and is worded so that it would cause no harm if the applicant read it. No signal is shown to the applicant, transmitted to a broker or aggregator, or included in a decline reason. Signals never enter a scorecard, never affect pricing, and are never a ground for decline on their own.
- **REQ-117** — **Vulnerability handling pathway.** Where a signal under REQ-116 is raised above the configured threshold:
  - **Automated decisioning is suppressed.** The case cannot be auto-declined (REQ-064) and cannot be straight-through approved (REQ-034, REQ-108) in any autonomy mode. It routes to a human, and that suppression is recorded on the case.
  - **Routing is to a trained officer**, not to the general credit queue, with the reason for routing and the underlying observations stated to that officer.
  - **Where abuse or coercion is indicated**, the pathway supports contacting the applicant alone through a channel they nominate, and no system-generated communication discloses to any other party — joint applicant, guarantor, broker or referrer — that the pathway was invoked.
  - **Where hardship is indicated on an existing facility**, the hardship pathway takes precedence over the new credit decision, and the National Credit Code s72 hardship notice process is initiated rather than a further facility being written.
  - **Interpreter and accessibility needs** are recorded as a case attribute, honoured in every subsequent communication, and carried through to the core on fulfilment (REQ-098). Applicant-facing content meets NREQ-008 and is available in plain language.
  - **A decline on a case where vulnerability is indicated** requires a recorded human rationale and presents the internal dispute resolution pathway (ASIC RG 271) together with a referral to free financial counselling.
- **REQ-118** — **Degraded mode and operational resilience.** A bureau outage at 2pm must not halt origination, and the behaviour when it happens must be a decision made in advance rather than improvised on the day.
  - **Circuit breakers per port.** Every port in ARCHITECTURE.md §7 has independent failure thresholds, `CLOSED` / `OPEN` / `HALF_OPEN` states, and a **defined fallback behaviour** rather than an exception. Breaker state is visible in the UI, and a breaker that affects a case is an event on that case (extends NREQ-007).
  - **Degraded-mode policy.** Which decisions may still be made without which data source is explicit, versioned configuration owned by the credit risk manager and evaluated deterministically — for example: no approval without a bureau file at any amount; approval permitted on parsed statements where the CDR connection is unavailable; an identity check is never degradable. Any case decided in a degraded state records which sources were unavailable and under which degraded-mode rule it proceeded.
  - **Backpressure.** When inbound volume or a downstream outage exceeds capacity, submissions are accepted and queued rather than rejected, with queue depth, expected wait and recovery estimate visible to operations and reflected in the acknowledgement returned to the channel (REQ-093). Any load shedding follows configured priority and never silently drops a submission.
  - **Reprocessing.** Cases whose processing touched a failed dependency are identifiable as a cohort and can be re-run from the point of failure once the dependency recovers, without re-requesting anything from the applicant and without discarding completed agent work (REQ-005).
  - **Inference continuity.** If the inference layer is unavailable the platform falls back down the configured provider chain and finally to the `scripted` provider (NREQ-003). Cases processed on the fallback are marked as such and forced to human decision. Origination itself does not stop: intake, document collection, deterministic policy evaluation and serviceability arithmetic require no inference (NREQ-009) and continue to run.

### Functional — Human-in-the-Loop

- **REQ-030** — Any agent may raise a typed **intervention request**: `APPLICANT_DOCUMENT`, `APPLICANT_CLARIFICATION`, `ASSESSOR_JUDGEMENT`, `ASSESSOR_OVERRIDE`, `EXTERNAL_DEPENDENCY`. Each carries a reason, the blocking impact, an SLA and a resolution channel.
- **REQ-031** — The case continues executing every branch not dependent on the outstanding item. A missing payslip must not stall the bureau pull.
- **REQ-032** — Assessors may intervene at any point in a running case: request additional evidence, override a rule with a mandatory recorded justification, re-run an agent, or force a decision.
- **REQ-033** — The final decision (`APPROVE`, `APPROVE_WITH_CONDITIONS`, `DECLINE`, `REFER`, `WITHDRAW`) is made by an authorised human, recorded against their identity, with their reasoning captured and their agreement or disagreement with the AI recommendation logged.
- **REQ-034** — Delegated straight-through processing is configurable within explicit bounds (amount ceiling, risk grade floor, zero unresolved conflicts, zero policy exceptions). Every automated decision is sampled for post-decision human review.

### Functional — Transparency & Observability

- **REQ-040** — [REVISED 2026-07-25] A real-time **case processing view** showing every agent's live state, current activity, elapsed time, findings as they emerge, and the dependency graph between them. Reached by drilling into a case from the work queue (REQ-060) — it is not the product's entry point. *Superseded wording: "A real-time Mission Control view…" implied the console opened on a single case, which misrepresents how a lending floor works.*
- **REQ-041** — Stream agent reasoning as it happens. The assessor watches the work, not a spinner.
- **REQ-042** — An **Evidence Ledger**: every extracted value links to its source artefact, page and coordinates, plus the agent, model, prompt version and timestamp that produced it. One click from any number in the memo to the pixel it came from.
- **REQ-043** — A **Conflict Register** surfacing every material disagreement — between agents, between declared and verified values, between sources — with severity and resolution status.
- **REQ-044** — Per-agent confidence scoring, aggregated to a case-level confidence with explicit drivers. Low confidence must route to human review regardless of the recommendation.
- **REQ-045** — A **case timeline** reconstructing the full history: what happened, when, which agent, what it cost in time and tokens.
- **REQ-046** — Quantify and display value delivered per case: assessor minutes saved, verification steps automated, evidence items processed, external calls made.

### Functional — Policy & Configuration

- **REQ-050** — Credit policy is authored as a versioned, human-readable rule pack, not application code. Rules carry an identifier, description, expression, severity and regulatory citation.
- **REQ-051** — Policy versions are immutable and pinned to each case at instantiation. A decision made in March is reproducible in September against March's policy.
- **REQ-052** — Back-test a policy change against a corpus of historical cases and report the delta: outcomes changed, approval-rate shift, risk-grade migration.
- **REQ-053** — Product configuration (rate cards, fees, term ranges, amount bands, required evidence, shading rates) is data, not code.

### Functional — Commercial Packaging & Entitlement

*Added 2026-09-11. The product suite was built as one thing a lender either has or does not have. That is a delivery model, not a commercial one: it forces a tier-3 lender who writes only vehicle finance to buy home lending they will never originate, and it gives the vendor nothing to sell into an existing customer. This section separates what a borrower applies for from what a lender buys.*

- **REQ-119** — **Offering as a first-class object, distinct from product.** A **product** is what a borrower applies for (personal loan, vehicle finance). An **offering** is what a lender licenses. They are separate objects with separate identifiers, and the mapping between them is many-to-one: the Personal Loans offering holds the personal loan today and must absorb cards and overdrafts without the commercial model being re-cut. An offering carries a SKU, a commercial name, the products it contains, the agents and policy packs it activates, and the integration ports it requires.
- **REQ-120** — **Every line is independently licensable and independently operable.** Each offering is sold on its own and runs on its own. No offering is a technical or commercial prerequisite for any other: a lender licensing only Vehicle Loans receives a complete origination floor — full agent roster, document intelligence, rule library, decisioning and audit trail — scoped to that book. This is a testable claim, not a marketing one, and is asserted per line in the regression suite.
- **REQ-121** — **Entitlement is enforced at runtime, not displayed.** The licensed set gates what can be opened: an unlicensed book cannot be pinned, its queue is unreachable, and an officer standing in a book whose entitlement is revoked is moved to one they can work rather than left on a dead queue. Entitlement state is distinct from product readiness — *not licensed* and *policy pack not yet built* are different conditions, reported differently, and must never be collapsed into a single unavailable state.
- **REQ-122** — **Bundling discounts on line count, not on named combinations.** Multi-line pricing is a function of how many lines are licensed. Named combinations exist only as labels for recognised go-to-market motions; they never determine price. A combination matrix was specified first and rejected — any table of named combinations leaves holes, and a lender who lands in one reads it as a pricing trick rather than an oversight. Two invariants hold for every possible subset of lines: a multi-line selection always attracts a discount, and a bundled price is never higher than the same lines bought separately.
- **REQ-123** — **An entitlement lapse never destroys lender data.** Revoking a licence removes access, not records. Cases, documents, events and decisions belonging to an unlicensed book are retained intact and become reachable again on re-licensing. Retention obligations under the NCCP and the Privacy Act attach to the lender's records regardless of the vendor's commercial arrangement, so entitlement must not be implemented as deletion.

### Functional — Identity, Access & Observability

*Added 2026-09-27. The platform had no notion of who was using it. Every screen was open to anyone who loaded the page, the delegated authority matrix (REQ-103) had nothing to enforce against, and external calls were depicted without the credentials a real integration cannot move without. This section closes the gap that a security review opens with.*

- **REQ-124** — **Authentication is delegated to the lender's identity provider.** Aperture holds no passwords and maintains no directory of its own. Sign-in runs an OpenID Connect authorization-code flow with PKCE against the lender's IdP — Ping, Entra ID, Okta, ForgeRock or any conformant provider — and receives a signed assertion. The second factor is the IdP's concern, not Aperture's; the platform records which factors were used (`amr`) and never evaluates one itself. Every leg of the flow is a logged event, and a session may not be established before its second factor is verified.
- **REQ-125** — **Entitlement is the intersection of licence and role.** What an officer can open is constrained by two independent layers: the tenant's commercial licence (REQ-120) and the officer's role. Both must permit a book before it appears. A role carries a scope set and a delegated lending authority; the authority is the same object the approval matrix in REQ-103 enforces against. An officer sees only the books they may work — not a locked list of the ones they may not.
- **REQ-126** — **No external call leaves without a credential.** Every integration port declares its authentication mechanism (OAuth2 client-credentials, OAuth2 authorization-code with consumer consent, mTLS, mTLS with SAML assertion, API key with HMAC). A credential is acquired before the call, cached until shortly before expiry, re-acquired when stale, and purged when the session ends. Acquisition and use are recorded as separate events — one is a security concern and the other an availability concern, and they are read by different people. A CDR call additionally asserts the consumer consent it relies on before any data moves.
- **REQ-127** — **A structured system log, separate from the case activity feed.** The activity feed is a case narrative for an assessor. The system log is an operational and security record for an operator: authentication, credential acquisition, every external call, every agent dispatch and completion, every finding, and every access denial. Entries are flat JSON using Splunk Common Information Model field names, so they bind to Enterprise Security data models without a field-alias layer, and are emitted in HTTP Event Collector envelopes so a line forwards without transformation. Every event carries `case_ref`, so one search returns everything that happened to one application.
- **REQ-128** — **A refused action is an event.** Denials are recorded with the scope that was missing, the resource sought, and who was refused. An access control that fails silently cannot be evidenced at audit, and "prove someone tried and was stopped" is a question a regulator asks.
- **REQ-129** — **Orchestration is visible.** The component that selects the plan, resolves the dependency graph and dispatches the specialist agents is itself a node in the execution graph, with its own activity and its own record. Its activity is derived from the case's own plan rather than authored, because dispatch is what it does. A system with twelve specialists and an invisible conductor misrepresents its own architecture.

### Non-Functional

- **NREQ-001 — Performance.** Median wall-clock time from submission to decision-ready under 5 minutes for a complete application. No single agent blocks the graph for more than 90 seconds without emitting progress. UI event latency under 250ms.
- **NREQ-002 — Auditability.** Every assertion the system makes is reconstructable to its source, model, prompt version and policy version, indefinitely. The event log is append-only and tamper-evident.
- **NREQ-003 — Model portability.** No agent is coupled to a specific LLM vendor. A provider gateway abstracts local models (Ollama), hosted APIs (Anthropic, OpenAI-compatible), CLI-driven agents, and a deterministic scripted provider. Agents are model-graded: cheap models for extraction, strong models for synthesis and adjudication.
- **NREQ-004 — Integration isolation.** Every external dependency sits behind a port with two adapters: a live adapter and a **simulator** adapter with contract-accurate schemas, realistic latency, and injectable failure and edge-case scenarios. The demo runs entirely on simulators; production swaps the adapter, not the agent.
- **NREQ-005 — Demo resilience.** The system must run fully offline on a single laptop with no external network, no API keys and no cloud dependency, and must degrade to a deterministic scripted trace rather than fail. A sales demo cannot break on stage.
- **NREQ-006 — Privacy & security.** PII encrypted at rest and in transit. Role-based access control. PII redaction in logs and in prompts sent to any external model. Australian data residency configurable. Compliant with Privacy Act 1988 APPs and the Credit Reporting Code.
- **NREQ-007 — Resilience.** Agent failure degrades the case to human review; it never corrupts the case or produces a silent partial result. All external calls have timeouts, bounded retries and circuit breakers.
- **NREQ-008 — Accessibility & polish.** WCAG 2.2 AA. Dark and light themes. Sub-16ms frame budget on the live views. This product is sold on how it looks as much as what it does.
- **NREQ-009 — Determinism where it matters.** Policy evaluation and serviceability arithmetic are deterministic code, never model inference. LLMs extract, reconcile, reason and explain; they do not compute the answer that decides the loan.

---

## Regulatory Context (Australia)

The design is anchored to a specific obligation set. These are product requirements, not legal advice.

| Obligation | Source | Where it lands in Aperture |
|---|---|---|
| Reasonable inquiries into requirements, objectives and financial situation | NCCP Act s130 | Intake Agent evidence checklist; Compliance Agent verification |
| Reasonable steps to verify financial situation | NCCP Act s130(1)(c) | Income, Banking and Bureau agents; every verification logged with its source |
| Assessment that the contract is not unsuitable | NCCP Act s128–131 | Serviceability & Policy Agent |
| Written assessment provided to the consumer on request | NCCP Act s132 | Compliance Agent generates it automatically for every case |
| Comprehensive Credit Reporting, RHI and FHI handling | Privacy Act Part IIIA, CR Code | Credit Bureau Agent; permissible-purpose enforcement |
| KYC, ECDD, PEP and sanctions screening | AML/CTF Act 2006 | Identity & KYC Agent; AUSTRAC-shaped risk rating |
| Design & Distribution Obligations / Target Market Determination | Corporations Act Pt 7.8A | Intake Agent TMD consistency check |
| Consumer Data Right / open banking consent | Competition and Consumer Act Pt IVD | Banking & Expense Agent; consent lifecycle tracked as events |
| Credit guide, quote and proposal disclosure | National Credit Code | Compliance Agent artefact generation |
| Adverse action reasons and internal dispute resolution | ASIC RG 271 | Compliance Agent on decline |
| Living expense benchmarking | HEM (Melbourne Institute) | Banking & Expense Agent; higher-of declared vs benchmark |

---

## Success Metrics

| Metric | Baseline (typical lender) | Target |
|---|---|---|
| Assessor touch-time per application | 30–90 min | < 6 min |
| Submission to decision (median) | 1–3 days | < 4 hours (< 5 min processing) |
| Applications per assessor per day | 12–20 | 60+ |
| Applications requiring a document re-request | ~40% | < 10% (right ask, first time) |
| Undisclosed-liability detection rate | Variable | > 95% of bureau-visible debt |
| Audit evidence completeness | Reconstructed manually | 100%, automatic |
| Policy change to production | 2–6 weeks | Same day |

---

## Open Questions

- [ ] **OQ-001** — Which bureau is the primary integration target for the first production deployment: Equifax AU, illion, or Experian AU? Determines the concrete adapter built after the simulator. (owner: prabuddh, due: pre-pilot)
- [ ] **OQ-002** — Open-banking route: direct CDR accreditation, or an intermediary such as Basiq or Frollo? Materially different consent-lifecycle handling. (owner: prabuddh, due: pre-pilot)
- [ ] **OQ-003** — Deployment posture for the target buyer: on-premise, private cloud, or SaaS? Drives whether local-model inference is the default or a fallback. (owner: prabuddh, due: pre-pilot)
- [ ] **OQ-004** — Does the first buyer want Aperture to own the applicant-facing document-collection experience, or to hand outstanding-item requests back to their existing portal? (owner: prabuddh)
- [ ] **OQ-005** — NZ variant: CCCFA obligations differ materially from NCCP. Separate policy pack, or a parameterised jurisdiction module? (owner: prabuddh, due: post-v1)
- [ ] **OQ-006** — Model governance: does the target buyer's risk function require model risk management sign-off (APRA CPS 230 / CPG 235 style) before any LLM touches a credit decision? Likely yes for an ADI. (owner: prabuddh)

## Decisions Made

- **[2026-07-25]** **The work queue is the product's primary surface, not the single-case console.** Rationale: an origination platform is used by an officer working a list, not by someone watching one file. A scenario selector that replays a completed case is post-event playback and misrepresents the operating model. Consequence: REQ-040 revised; the case processing view becomes a drill-down; REQ-060–067 added. Rejected: keeping a demo-mode scenario picker as the entry point, which would have shown well once and failed the first question any lending operations lead asks — *"what does my team actually look at all day?"*
- **[2026-07-25]** **Document intake gets first-class product surface area** (REQ-070–078), including merged-bundle splitting, per-entity confidence and field-level provenance. Rationale: this is where the largest share of manual origination effort actually goes, and a single scanned PDF containing four different document types is the normal case in consumer lending, not an edge case. Handling it well is more commercially persuasive than any amount of agent choreography.
- **[2026-07-25]** **Auto-decline and fraud hold are distinct terminal states, neither of which is a credit decision.** Rationale: a hard policy knockout should never consume officer time, and a fraud hold must not be resolvable by approving the loan. Collapsing either into `DECLINED` would lose the operational and regulatory distinction.

- **[2026-07-25]** Market is Australia/NZ. Rationale: user directive. Consequence: NCCP responsible lending, CCR, HEM, DVS, CDR and PPSR shape the integration surface and the policy pack.
- **[2026-07-25]** v1 reference product is the **unsecured personal loan**. Rationale: the shortest complete path through every stage of origination, so it proves the architecture without collateral complexity. Consequence: the Collateral Agent ships as a working stub so the secured path is demonstrable and the graph is proven product-agnostic on day one.
- **[2026-07-25]** Stack is **Next.js 15 + TypeScript front end, FastAPI + Python 3.11 orchestrator**. Rationale: the front end must be visually exceptional (this is a sales asset), the back end must be credible as an AI platform to a technical buyer's architects.
- **[2026-07-25]** **Event-sourced core.** Rationale: one mechanism delivers three requirements — the real-time UI (projection), the audit trail (the log itself), and deterministic demo replay (fold the log). Rejected: conventional CRUD state with a separate audit table, which would have required maintaining three sources of truth that inevitably diverge.
- **[2026-07-25]** **Pluggable LLM gateway, local-first.** Local Ollama (`gpt-oss:20b`) is the default demo provider, with Anthropic API, OpenAI-compatible endpoints, Claude CLI and a deterministic scripted provider as alternatives. Rationale: the demo runs on a laptop with no network or keys; a lender's security review will ask whether customer financial data leaves their perimeter, and "it does not have to" is the strongest possible answer.
- **[2026-07-25]** **Policy arithmetic is deterministic code; LLMs never compute the decision.** Rationale: a regulator will not accept "the model said so" for a serviceability calculation, and neither will a credit risk manager. LLMs extract, reconcile, reason and explain. Rejected: LLM-computed serviceability, which is unauditable and non-reproducible.

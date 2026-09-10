# Test Scenarios — Aperture

**Last Updated:** 2026-07-25

Every scenario is simultaneously a **sales demo** and an **automated regression test**. The same YAML in `config/scenarios/` drives both. If a scenario stops reaching its expected outcome, the build fails — which means the demo cannot silently rot between sales conversations.

**Status legend:** `Pending` (defined, implementation not designed) · `Ready` (implementation defined, awaiting build) · `Passing` · `Failing`

---

## Scenario Matrix

| # | Scenario | Persona | Exercises | Expected | Status |
|---|---|---|---|---|---|
| S1 | Clean approve | Sarah Mitchell, 34, RN, PAYG 6yrs | Happy path, full STP eligibility | `APPROVE` | Pending |
| S2 | Thin file, gig income | Marcus Chen, 26, rideshare 18mo | Variable income, thin bureau file | `REFER` | Pending |
| S3 | Undisclosed debt | David Okonkwo, 41, teacher | Bureau vs declared reconciliation | `APPROVE_WITH_CONDITIONS` | Pending |
| S4 | Income mismatch | Emma Rodriguez, 29, sales | Declared vs verified conflict | `REFER` | Pending |
| S5 | Fraud signals | "James Turner", 33 | Adversarial agent, dissent escalation | `DECLINE` | Pending |
| S6 | Hardship history | Aisha Patel, 45, admin | FHI vs delinquency distinction | `APPROVE_WITH_CONDITIONS` | Pending |
| S7 | Self-employed | Tony Marinos, 52, café owner | Complex income, 2yr averaging | `APPROVE_WITH_CONDITIONS` | Pending |
| S8 | Expense blowout | Chloe Baker, 31, marketing | HEM vs actual, conduct flags | `DECLINE` | Pending |
| S9 | Document quality failure | Ryan Wu, 38, tradesperson | Re-request loop, SLA breach, HITL | `APPROVE` (delayed) | Pending |

---

## S1 — Clean Approve
**Story refs:** STORY-002, 010, 016, 017, 018, 030, 031, 050, 062
**Type:** Happy path

**Persona.** Sarah Mitchell, 34, registered nurse, 6 years at the same public hospital, $98,400 gross. Applying for $25,000 over 5 years for home renovation. Clean bureau file, score 782. Declared expenses within 8% of HEM. One credit card, $8,000 limit, declared correctly.

**Expected agent behaviour.** All four phase-2 agents run concurrently and complete without suspension. Income reconciles within 2% across payslip YTD, bank salary credits and declaration. No conflicts. All policy rules pass, none within near-miss margin. Fraud agent finds nothing and says so explicitly. Case confidence > 0.90.

**Expected outcome.** `APPROVE`. NSR ≈ 1.68, UMI ≈ $2,140/mo, DTI ≈ 2.4. Eligible for STP if enabled.

**Assertions**
- Phase-2 agents show overlapping execution windows in the event log (proves REQ-004 concurrency)
- Zero interventions raised
- Every finding carries at least one evidence ref
- Wall-clock under 5 minutes (NREQ-001)
- Written assessment artefact generated automatically

**Why it matters for the demo.** This is the opener. It has to feel fast, legible and obviously parallel — the buyer's first impression of what "the machine thinking" looks like.

---

## S2 — Thin File, Gig Income
**Story refs:** STORY-016, 017, 018, 020, 041, 042
**Type:** Edge case — insufficient history

**Persona.** Marcus Chen, 26, rideshare and delivery driver, 18 months trading. Income varies $3,200–$5,800/mo. Bureau file 22 months old, score 612, four enquiries in six months, two late months in RHI. Applying for $12,000 over 3 years for a laptop and course fees.

**Expected agent behaviour.** Income Verification takes the variable-income path: 12-month averaging with volatility assessment, not simple extrapolation from the most recent month. Banking Agent confirms platform deposits and computes coefficient of variation. Bureau Agent explicitly marks the file as thin rather than treating it as clean. Risk Scoring applies documented neutral treatment for factors with insufficient data.

**Expected outcome.** `REFER` — serviceable on averaged income but below the confidence threshold for automated approval.

**Assertions**
- Thin file is a distinct state, not a clean-file pass (STORY-018 AC7)
- Income volatility appears explicitly in the memo
- Case confidence below the STP threshold forces `REFER` (STORY-021 AC6)
- Neutral factor treatment is documented in score attribution, not a silent zero

**Why it matters for the demo.** Demonstrates that the system knows what it does not know. This is the scenario that convinces a risk manager the confidence score is real rather than decorative.

---

## S3 — Undisclosed Debt
**Story refs:** STORY-018, 019, 031, 053
**Type:** Conflict detection

**Persona.** David Okonkwo, 41, secondary teacher, 11 years tenure, $91,000. Applying for $30,000 debt consolidation over 5 years. Declares one credit card ($6,000 limit) and one personal loan ($312/mo). Bureau shows an additional $15,000 personal loan at $420/mo taken 8 months ago, plus a BNPL facility. Banking data confirms both.

**Expected agent behaviour.** Bureau Agent reconciles bureau liabilities against declared and emits a `Conflict` for the undisclosed loan. Banking Agent independently identifies the recurring $420 debit and corroborates. Fraud Agent adjudicates: corroborated by two independent sources, pattern consistent with omission rather than concealment, so material but not fraudulent. Serviceability recalculates on total actual commitments.

**Expected outcome.** `APPROVE_WITH_CONDITIONS` — serviceable on true commitments, conditional on the consolidation actually retiring the undisclosed loan.

**Assertions**
- Undisclosed liability appears in the Conflict Register at high severity
- Serviceability uses actual, never declared, commitments
- Both corroborating sources appear in the evidence chain
- Fraud Agent distinguishes omission from concealment rather than flagging reflexively (STORY-019 AC6)

**Why it matters for the demo.** The single most relatable failure mode in consumer lending. Every assessor in the room has been burned by this, and it shows the value of two agents independently finding the same thing.

---

## S4 — Income Mismatch
**Story refs:** STORY-015, 016, 053, 060
**Type:** Conflict — declared vs verified

**Persona.** Emma Rodriguez, 29, sales representative. Declares $96,000 including commission. Payslips show $62,000 base. Bank credits average $6,100/mo gross-equivalent. Commission is genuine but highly variable and declining over the last two quarters. Applying for $40,000 over 5 years.

**Expected agent behaviour.** Income Agent separates base from commission, applies the 80% commission shading from the policy pack, and detects the declining trend. Reconciliation variance exceeds threshold and raises a `Conflict`. An `APPLICANT_CLARIFICATION` intervention requests commission statements. Assessable income lands materially below declared. Serviceability then fails NSR at the requested amount but passes at a lower one.

**Expected outcome.** `REFER` with a counter-offer at a reduced amount.

**Assertions**
- Income components separated and shaded per policy, not aggregated
- Variance raises a conflict rather than silently taking the lower figure (STORY-016 AC6)
- The declining commission trend appears in the memo
- Case suspends on the clarification while other branches continue (STORY-003 AC2)

---

## S5 — Fraud Signals
**Story refs:** STORY-013, 015, 019, 043, 053
**Type:** Adversarial

**Persona.** Applicant presenting as "James Turner", 33. Payslip fonts inconsistent between pages, YTD arithmetic does not foot against period amounts. Bank statement salary credits do not match the payslip employer name. Identity documents pass DVS individually but the address is 3 weeks old. Two applications from the same device fingerprint in 10 days under different names.

**Expected agent behaviour.** Document Intelligence flags tamper signals — font inconsistency, arithmetic failure. Income Agent cannot reconcile payslip to bank credits. Identity Agent notes address recency. Fraud Agent aggregates, detects the device-velocity pattern, raises a high-severity `Dissent` against Income Verification's tentative conclusion, and emits a high fraud score with itemised factors. Case blocks `decision_ready` on unresolved high-severity conflict.

**Expected outcome.** `DECLINE` with a fraud referral, decided by a human. Adverse action reasons generated carefully — no disclosure of detection methodology.

**Assertions**
- Multiple independent tamper signals detected
- Dissent raised and escalated rather than averaged (STORY-019 AC4)
- High-severity unresolved conflict blocks readiness (STORY-053 AC4)
- Adverse action wording does not expose detection logic
- Decision is human, never automated, regardless of confidence

**Why it matters for the demo.** The showpiece. An agent that argues with its colleagues is a thing no competing product demonstrates, and it directly answers the "how do I know it won't confidently approve a bad loan" objection.

---

## S6 — Hardship History
**Story refs:** STORY-018, 021, 071
**Type:** Regulatory nuance

**Persona.** Aisha Patel, 45, administrator. Bureau shows a 6-month hardship arrangement 14 months ago following a marital separation, since fully recovered with 14 consecutive on-time months. FHI flags present. Score depressed to 648 by the hardship period. Applying for $18,000 over 4 years.

**Expected agent behaviour.** Bureau Agent correctly distinguishes FHI from delinquency — a hardship arrangement is a payment arrangement honoured, not a missed payment. Recovery trajectory analysed and reported. Policy rules referencing delinquency do not fire on FHI. Memo explains the distinction in plain language.

**Expected outcome.** `APPROVE_WITH_CONDITIONS` — recovery evidenced, conditional on confirmation the hardship circumstance has resolved.

**Assertions**
- FHI is never treated as delinquency (STORY-018 AC3)
- The 14-month recovery is surfaced as a strength, not buried
- No policy rule misfires on hardship data
- Memo explains the distinction to a reader who does not know the CR Code

**Why it matters for the demo.** Demonstrates regulatory depth. A generic AI product will get this wrong, and a compliance officer in the room will know immediately whether it did.

---

## S7 — Self-Employed
**Story refs:** STORY-015, 016, 017, 031
**Type:** Complex income

**Persona.** Tony Marinos, 52, café owner, trading 7 years. Two years of tax returns and BAS available. Net profit $78,000 and $84,000. Add-backs: depreciation $9,200, one-off equipment write-off $14,000. Business account shows seasonality with a February trough. Applying for $35,000 over 5 years.

**Expected agent behaviour.** Income Agent takes the self-employed path: two-year averaging, legitimate add-backs identified and applied, one-off items excluded from the run rate. Banking Agent distinguishes business from personal accounts and does not double-count drawings against profit. Seasonality analysed so the February trough is not read as income deterioration.

**Expected outcome.** `APPROVE_WITH_CONDITIONS` — conditional on an accountant's declaration and current-year BAS.

**Assertions**
- Add-backs itemised individually with evidence, not applied as a lump
- One-off items excluded with a stated reason
- Business and personal accounts not conflated
- Seasonality explicitly considered, not flagged as decline

---

## S8 — Expense Blowout
**Story refs:** STORY-017, 019, 030, 031
**Type:** Conduct risk

**Persona.** Chloe Baker, 31, marketing manager, $105,000. Strong income and a clean bureau file, score 731. But: gambling transactions averaging 11% of net income over 90 days, three dishonours in 6 months, four active BNPL facilities, 22 overdrawn days. Declares expenses at $2,100/mo; actual is $4,850/mo. Applying for $28,000.

**Expected agent behaviour.** Banking Agent derives true expenses, applies the higher-of rule (EXP-001), and raises conduct flags for gambling ratio, dishonours, BNPL stacking and overdrawn days. Policy rule CND-003 fires at `REFER` on gambling ratio. Serviceability fails NSR on actual expenses. Memo directly contrasts a strong credit profile against materially adverse conduct.

**Expected outcome.** `DECLINE` — not unsuitable cannot be established under NCCP s131.

**Assertions**
- Assessed expenses use actual, not declared (STORY-017 AC4)
- All four conduct flag categories detected
- CND-003 fires with its regulatory citation attached
- Decline reasoning is defensible under responsible-lending obligations
- Adverse action reasons handle gambling disclosure with appropriate care

**Why it matters for the demo.** Shows the system declining an applicant who looks good on paper. Buyers need to see it say no for the right reason.

---

## S9 — Document Quality Failure
**Story refs:** STORY-003, 014, 015, 060, 064
**Type:** Human-in-the-loop stress test

**Persona.** Ryan Wu, 38, self-employed tradesperson. Uploads phone photos: payslip partially cut off, bank statement blurred beyond OCR, ID photographed at an angle with glare. Applying for $22,000.

**Expected agent behaviour.** Document Intelligence rejects each on specific quality grounds. Document Collection re-requests with a precise reason per document, not a generic resend. SLA timer runs; applicant delays 26 hours; a chase fires. Meanwhile bureau, identity and banking agents complete normally — the case visibly keeps working. Second upload succeeds; suspended nodes resume with context intact and no repeated tool calls.

**Expected outcome.** `APPROVE`, delayed. Total elapsed 31 hours; actual processing under 5 minutes.

**Assertions**
- Each rejection states the specific problem (STORY-014 AC5)
- Non-dependent branches complete during suspension (STORY-003 AC2)
- Resumption continues rather than restarts — assert no duplicate tool calls (STORY-003 AC3)
- SLA breach triggers chase then escalation
- Value-delivered metrics separate processing time from waiting time

**Why it matters for the demo.** The most honest scenario. Real origination is mostly waiting, and showing that the system keeps working while it waits is more persuasive than any happy path.

---

## Cross-Cutting Test Requirements

| Area | Requirement |
|---|---|
| **Determinism** | Every scenario produces identical policy evaluation and serviceability output across runs. LLM narrative may vary; numbers may not. |
| **Replay** | Every scenario replays from its event log to byte-identical projected state (STORY-004 AC1). |
| **Evidence** | Automated check across all scenarios: zero findings with an empty evidence list. |
| **Offline** | The full suite passes with no network access, using `ollama` or `scripted` providers. |
| **Performance** | Processing wall-clock under 5 minutes per scenario, excluding deliberate HITL waits. |
| **Accessibility** | Mission Control passes automated WCAG 2.2 AA checks in both themes while agents are actively animating. |

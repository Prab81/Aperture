# Security — Aperture

**Last Updated:** 2026-09-27
**Assessment:** External, public-site-only, 27 September 2026 (v1.0), target `site-chi-ten-91.vercel.app`
**Artefact assessed:** SHA-256 `71411b78d5b331ec04ad58270d784582c739759dd9686a4cd071da10f5a0618b` — superseded by this remediation; retest required

---

## What this deployment is

A **browser demonstrator with synthetic data**. Identity, external integrations and AI inference are simulated and labelled as such on screen. It holds no real applicant data, reaches no backend and makes no network call of any kind.

The assessment's conclusion stands and is repeated here without softening:

> The tested site cannot currently substantiate a claim that production loan data, process nodes or APIs are protected from malicious actors or external AI agents.

Fixing the defects below does **not** change that. They were real bugs and are now fixed; the production assurance gaps (G01–G03) are architecture, not code, and remain open.

---

## Remediation status

| ID | Finding | Status | Verified by |
|---|---|---|---|
| **F01** | Applicant name executes JavaScript in the queue | **Closed** | Suite 13 ×3, plus the report's exact payload on the live site |
| **F02** | Empty second factor opens the console and logs MFA success | **Closed** | Suite 13 ×4 |
| **F03** | CSP and browser hardening headers absent | **Closed** | Suite 13 ×4, plus live header capture |
| **A01** | Correction values reach the activity feed unescaped | **Closed** | Found during remediation. Suite 13 |
| **A02** | Rule id and expression injected into HTML attributes | **Closed** | Found during remediation. Suite 13 |
| G01 | Identity and business authority live in the browser | **Open — by design** | Architectural; see below |
| G02 | Real APIs and AI boundaries not reachable for testing | **Open — nothing to reach** | No backend exists |
| G03 | Audit durability and provenance simulated | **Open** | Ring buffer, no hash chaining |

---

## F01 — output encoding

**Root cause:** values were concatenated into `innerHTML` without encoding. The applicant name was the instance found; the *pattern* was the defect.

**Fix:** escape at the point of render, via a single `esc()` covering `& < > " '`. Applied at every site where a value not authored in this file reaches `innerHTML` — 46 call sites: applicant name, occupation, loan purpose, case reference, uploaded filenames, file sizes, document subtitles, integrity-check descriptions, extracted entity values, correction values, rule fields, and the reflected log search box.

**Why escape at render rather than at input.** Escaping on the way in corrupts the stored value — an applicant really named `O'Brien` is not `O&#39;Brien` — survives only until someone adds a second entry path, and double-encodes when a value is rendered twice. Only the render site knows the output context.

**Acceptance, both halves.** The report's criterion was not just that the payload is inert but that ordinary names still work. Both are asserted: `Siobhán O'Brien & Sons`, `Zoë Müller-Nguyễn`, `李 明` and `D'Angelo <not a tag>` each render exactly as entered.

**One note for whoever retests.** Searching the DOM for the string `XSS_EXECUTED_20260927` will still find it — as escaped text inside the payload. That is not execution. The correct check is whether an `<img>` element exists and whether any element carries an `onerror` attribute. Both are zero.

### Severity, restated

Low **in this demonstrator**, as the report says, because the attacker is the operator typing into their own form.

The same code path in the target architecture is not low. The applicant name arrives from a broker aggregator over LIXI2 and renders in an authenticated credit assessor's session: attacker-controlled input, privileged victim, no operator involvement. And once agents produce real output, **model output rendered through the same pattern is the LLM01 → XSS chain** — a prompt injection in an uploaded payslip becomes script in the assessor's browser. That is the single largest latent risk on the roadmap, and it is why the fix had to be the pattern rather than the field.

---

## F02 — the second factor was never read

**Root cause:** the handler logged `mfa.verified status=success` and signed the officer in without reading the OTP inputs.

This was the worst of the three. A log that asserts a check which did not happen is worse than no log, because it is the artefact an auditor relies on. The report was right to call the log out separately from the bypass.

**Fix:** `verifyOtp()` compares all six digits. Empty, incomplete and wrong are three distinct logged failure reasons (`no_code_entered`, `incomplete_code`, `bad_code`), each at `SECURITY` level with `action_result: failure`. `mfa.verified` is emitted **only** after a real comparison. Failures count toward the same three-strike lockout as the password step — an attacker who has the password and is guessing codes is precisely the case lockout exists for.

**This is still not MFA.** The code is a constant compared in the browser. Fixing F02 made the simulation honest; it did not create authentication. Real deployment validates the IdP's assertion at a trusted server boundary.

**A process finding worth more than the bug.** The regression suite had *codified* F02 — it clicked through MFA with empty boxes and asserted success. A test suite that encodes a vulnerability will actively defend it against being fixed. Fixing the code broke the test, which is how it surfaced.

---

## F03 — headers

Enforced on the document response, generated by `tools/build-site.js` so they cannot drift from the build.

```
default-src 'none'
script-src 'sha256-…' ×6          ← no 'unsafe-inline', no 'unsafe-eval'
style-src 'self' 'unsafe-inline' https://fonts.googleapis.com
font-src https://fonts.gstatic.com
img-src 'self' data:
connect-src 'self'
frame-ancestors 'none'
form-action 'none'
base-uri 'none'
object-src 'none'
upgrade-insecure-requests
```

Plus `X-Frame-Options: DENY`, `X-Content-Type-Options: nosniff`, `Referrer-Policy: strict-origin-when-cross-origin`, a closed `Permissions-Policy`, `Cross-Origin-Opener-Policy`, `Cross-Origin-Resource-Policy` and the existing HSTS.

**Hash-based `script-src` was affordable** because the console has zero inline `on*=` attributes and zero `javascript:` URLs — every handler is a JS property assignment. So no `'unsafe-hashes'` is needed, and the directive that actually closes the XSS class is enforced rather than reported. Hashes are computed at build time from the inline blocks; a test asserts every block in the built page is covered, so an added script fails the build rather than silently breaking the page.

`/.well-known/security.txt` added (RFC 9116).

### Accepted residuals

| Residual | Why | Risk |
|---|---|---|
| `style-src 'unsafe-inline'` | 196 inline `style` attributes | Style injection cannot execute script; script-src is the control that matters |
| Google Fonts not integrity-pinned | SRI cannot pin a mutable CSS endpoint | `font-src`/`style-src` restrict it to that origin |
| Generated API pages get baseline headers, not the hash CSP | Third-party output with its own inline scripts | Static docs, no user input, no session |
| No `Cache-Control: no-store` | Static synthetic content | Must change before any real data renders |

**`connect-src 'self'` is a deliberate tripwire.** Nothing calls out today. The moment a model gateway is introduced — the OpenRouter/Hermes work paused for this — CSP must be widened by hand. That is the point: an exfiltration path should require a conscious edit, not already be open.

---

## What remains open

G01–G03 are unchanged, and no amount of frontend work closes them:

- **G01** — roles, sessions, policy and case data are in the browser. A sign-in gate cannot make already-delivered HTML confidential. Every seed is synthetic; that is the only reason this is acceptable.
- **G02** — there are no real APIs or AI boundaries to test. `docs/API.md` specifies them; none is built.
- **G03** — the log is a 5,000-event browser ring buffer. Hash chaining is specified in `ARCHITECTURE.md` §2 and not built.

Before real data: server-enforced authorization on every action, tenant isolation, IdP validation at a trusted boundary, private document storage, durable server-side audit, and the AI controls in `ARCHITECTURE.md` §7.2 — tool descriptions treated as untrusted, authorization outside the model, advisory-only MCP tools.

**Do not present this remediation as a production security pass.** The defensible statement remains the one the report drafted, with the findings now marked remediated and pending independent retest.

---

## Regression coverage

`tests/13-security.test.js` — 13 tests. The exact recorded payload, the ordinary-names half of the criterion, every person-supplied renderer, the feed and rule-editor sinks, all four OTP paths, lockout, the emitted headers, the absence of `unsafe-inline`, hash coverage of every inline block, and the disclosure route.

Full suite: **187 tests, 13 suites.**

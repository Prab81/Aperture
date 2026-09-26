# Splunk Integration — Aperture

**Version:** 0.1
**Last Updated:** 2026-09-27
**Status:** Log format implemented in the demonstrator · forwarding path documented, not yet stood up

---

## What exists today, honestly

| Piece | State |
|---|---|
| Structured events with CIM field names | **Built** — every auth, token, external call, agent action and access denial |
| Splunk HEC envelope | **Built** — `hec()` wraps each event; the export is already the wire format |
| JSON Lines export from the console | **Built** — *Export JSONL* on the System log screen |
| `inputs.conf` / `props.conf` | **Written** — below, and shown in-app under *Splunk HEC sample* |
| A running Splunk instance ingesting it | **Not done.** Requires an instance on your side — see [Standing it up](#standing-it-up) |

The demonstrator holds its log in a browser ring buffer (5,000 events). That is a demo constraint, not a design one: in a deployment the same records are written to stdout as JSON Lines and collected by a forwarder, or POSTed directly to HEC.

---

## Why the events look the way they do

Field names follow the **Splunk Common Information Model** so Enterprise Security data models bind without a field-alias layer:

| Aperture field | CIM model | Why |
|---|---|---|
| `action` | Authentication, Change | The verb — `session.established`, `token.issued`, `access.denied` |
| `user` | Authentication | The officer's directory id, never a display name |
| `dest` | Network Traffic, Web | The external host — `api.equifax.com.au` |
| `status` | All | `success` / `failure` |
| `duration` | Web | Milliseconds |
| `src_user`, `session_id` | Authentication | Session correlation |
| `case_ref` | *custom* | Correlates every event back to one application |

`case_ref` is the field that matters commercially. It lets an auditor pull **every system event for one loan** — authentication, each credential acquisition, each external call, each finding — in one search:

```
index=lending case_ref="AP-2026-04871" | sort _time
```

That is the query that answers "show me everything that happened on this file", which is what ASIC, AFCA or an internal auditor actually asks for.

---

## Event taxonomy

| `source` | Events |
|---|---|
| `auth` | `authorize.request`, `mfa.challenged`, `mfa.verified`, `token.exchange`, `session.established`, `session.ended` |
| `authz` | `access.denied` |
| `gateway` | `token.request`, `token.issued`, `token.reuse`, `token.cache.purged`, `consent.asserted` |
| `port` | `ext.call` |
| `agent` | `agent.dispatched`, `agent.completed`, `finding.emitted`, `conflict.raised` |
| `log` | `log.exported` |
| `ui` | `screen.viewed` |
| `system` | `console.started` |

Levels: `DEBUG`, `INFO`, `AUDIT`, `SECURITY`, `WARN`, `ERROR`.

`AUDIT` and `SECURITY` are separated deliberately. `SECURITY` is for the identity and credential path — what a SOC watches. `AUDIT` is for the regulatory record — findings, consent, exports — what a compliance officer watches. They belong to different people and often to different retention policies.

---

## Standing it up

### 1. Get a Splunk instance

**Splunk Free** is the no-cost option: full Splunk Enterprise, capped at **500 MB/day** indexing, single user, **no authentication and no scheduled alerting**. That last part matters — Splunk Free has no login, so do not point it at anything real. It is fine for a demo on a laptop or an isolated VM.

**Splunk Enterprise Trial** gives the full feature set including authentication and alerting for 60 days at 500 MB/day, then converts to Free unless licensed.

Both are downloads from splunk.com and require a (free) Splunk account. Docker:

```bash
docker run -d --name splunk -p 8000:8000 -p 8088:8088 \
  -e SPLUNK_START_ARGS=--accept-license \
  -e SPLUNK_PASSWORD='<choose-a-strong-one>' \
  splunk/splunk:latest
```

Web UI on `:8000`, HEC on `:8088`.

> Aperture's log contains applicant references and officer identities. Treat any Splunk instance you point it at as holding personal information under the Privacy Act — which rules out Splunk Free's no-authentication mode for anything but synthetic demo data.

### 2. Create the index and HEC token

```
Settings → Indexes → New Index → name: lending
Settings → Data inputs → HTTP Event Collector → New Token
  Name: aperture
  Source type: aperture:json
  Index: lending
```

Copy the token value.

### 3. Configure Splunk

`$SPLUNK_HOME/etc/system/local/inputs.conf`

```ini
[http://aperture]
disabled = 0
token = <your HEC token>
index = lending
sourcetype = aperture:json
```

`$SPLUNK_HOME/etc/system/local/props.conf`

```ini
[aperture:json]
INDEXED_EXTRACTIONS = json
KV_MODE = none
TIME_PREFIX = "time":
TIME_FORMAT = %s.%3N
SHOULD_LINEMERGE = false
TRUNCATE = 10000
```

`KV_MODE = none` is deliberate — with `INDEXED_EXTRACTIONS = json` already parsing the payload, leaving `KV_MODE` at its default makes Splunk extract every field twice.

### 4. Ship the export

From the console: **System log → Export JSONL**. Then either:

```bash
# one-shot, for a demo
splunk add oneshot aperture-20260927T0130.log -index lending -sourcetype aperture:json

# or POST straight to HEC — the file is already HEC-shaped, one envelope per line
while IFS= read -r line; do
  curl -sk https://localhost:8088/services/collector/event \
    -H "Authorization: Splunk $HEC_TOKEN" -d "$line"
done < aperture-20260927T0130.log
```

`tools/splunk-forward.js` does the second form with batching and retry.

### 5. Verify

```
index=lending sourcetype=aperture:json | stats count by source, action
index=lending action=access.denied | table _time user role required_scope resource
index=lending action=ext.call | stats avg(duration) p95(duration) by dest
```

---

## Searches worth putting on a dashboard

**Everything that happened to one application**
```
index=lending case_ref="AP-2026-04871" | sort _time | table _time source action user dest status
```

**Credential acquisition vs. reuse** — shows the token cache is doing its job
```
index=lending (action=token.request OR action=token.reuse) | timechart count by action
```

**Any external call that left without a credential** — should always be zero
```
index=lending action=ext.call NOT jti=* | stats count
```

**Access denials by officer and scope** — the control an auditor asks to see
```
index=lending action=access.denied | stats count by user role required_scope resource
```

**Agent throughput**
```
index=lending action=agent.completed | stats count avg(findings) by agent_name
```

---

## What is still missing for production

1. **Nothing is signed.** The demonstrator's log is append-only within a page. The event-sourced kernel (`ARCHITECTURE.md` §2) specifies hash chaining; until that is built, the log is evidence of intent, not a tamper-evident record.
2. **No forwarder.** Production wants a universal forwarder or OpenTelemetry collector, not a browser export.
3. **Retention is unset.** NCCP record-keeping is seven years; Splunk index retention has to be configured to match, and that is a licensing cost conversation.
4. **PII in logs is not yet classified.** `case_ref` and `user` are fine. Before any real applicant data flows, the log needs the same redaction pass the LLM gateway already applies (`ARCHITECTURE.md` §8).

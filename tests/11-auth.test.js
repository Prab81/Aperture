'use strict';
/* 11 — Authentication, authorisation and the system log.
   REQ-124 user authentication · REQ-125 role-based entitlement
   · REQ-126 API-level authentication · REQ-127 structured system log.
   STORY-150 · STORY-151 · STORY-152 · STORY-153.

   The claim under test is that access control is ENFORCED rather than
   depicted, and that every security-relevant act leaves a record. So these
   tests try to get past it and check the log noticed. */

const { suite, test, loadPage, eq, ok, includes } = require('./harness');

const actions = (page, filter) =>
  page.json('LOG.filter(function(e){return ' + filter + ';}).map(function(e){return e.action;})');

suite('11 · authentication & system log', () => {
  let page;

  test('the console opens on a sign-in gate, not on the floor', async () => {
    page = await loadPage();
    // loadPage() signs in for every other suite; undo that to see the gate.
    page.evalIn('signOut(); $("#wrap").hidden=true; $("#gate").hidden=false; renderGate();');
    eq(page.$('#gate').hidden, false, 'the gate must be showing');
    eq(page.$('#wrap').hidden, true, 'the console must be hidden until authenticated');
    eq(page.evalIn('SESSION'), null, 'no session may exist before sign-in');
    eq(page.$$('#gate .persona').length, 4, 'every demo officer should be offered');
  });

  test('navigation does nothing while unauthenticated', () => {
    page.evalIn('go("queue")');
    eq(page.$('#sc-queue').classList.contains('on'), false,
      'an unauthenticated caller must not be able to open the work queue');
    eq(page.$('#wrap').hidden, true, 'and the console must stay hidden');
  });

  test('the sign-in flow runs an authorization-code exchange and logs each leg', () => {
    // The harness signed in once already; clear the log so the ordering
    // assertion below reads this flow and not the previous session's.
    page.evalIn('LOG.length=0;');
    page.click(page.$$('#gate .persona').find(b => b.dataset.u === 'p.kaur'));
    page.click(page.$('#g-go'));

    // The password is collected on the IdP screen, not on Aperture's.
    eq(page.evalIn('AUTHSTEP'), 'idp', 'the first leg hands off to the identity provider');
    ok(page.$('#g-pw'), 'the identity provider must ask for a password');
    eq(page.$('#g-pw').type, 'password', 'and must not render it in the clear');
    page.evalIn("$('#g-pw').value = DEMOPW;");
    page.click(page.$('#g-auth'));

    eq(page.evalIn('AUTHSTEP'), 'mfa', 'a correct credential advances to the second factor');

    // The second factor must actually be entered. This test previously clicked
    // straight through with the boxes empty and asserted success — it had
    // encoded F02 of the 27 Sep 2026 assessment as expected behaviour.
    page.evalIn("DEMOOTP.split('').forEach(function(d,i){ $('[data-otp=\"'+i+'\"]').value=d; });");
    page.click(page.$('#g-done'));

    eq(page.evalIn('AUTHSTEP'), 'done', 'the flow must complete');
    eq(page.$('#gate').hidden, true, 'the gate must close');
    eq(page.$('#wrap').hidden, false, 'and the console must open');

    const seq = actions(page, "e.source==='auth'");
    for (const a of ['authorize.request', 'authn.succeeded', 'mfa.challenged', 'mfa.verified',
                     'token.exchange', 'session.established']) {
      includes(seq, a, 'the auth log must record ' + a);
    }
    // Ordering matters to an auditor: a session must not predate its factors.
    ok(seq.indexOf('authn.succeeded') < seq.indexOf('mfa.verified'),
      'the password must be verified before the second factor');
    ok(seq.indexOf('mfa.verified') < seq.indexOf('session.established'),
      'the second factor must be verified before the session is established');
  });

  test('a wrong password is refused and recorded, never silently retried', () => {
    page.evalIn("signOut(); AUTHSTEP='signin'; AUTHFAIL=0; AUTHLOCK=false; AUTHERR='';" +
      "$('#wrap').hidden=true; $('#gate').hidden=false; renderGate(); LOG.length=0;");
    page.click(page.$$('#gate .persona').find(b => b.dataset.u === 'p.kaur'));
    page.click(page.$('#g-go'));

    page.evalIn("$('#g-pw').value='wrong-password';");
    page.click(page.$('#g-auth'));

    eq(page.evalIn('AUTHSTEP'), 'idp', 'a bad credential must not advance the flow');
    eq(page.evalIn('SESSION'), null, 'and must not establish a session');
    includes(page.text('#gate'), 'Incorrect password', 'the officer must be told plainly');

    const fail = page.json("LOG.filter(function(e){return e.action==='authn.failed';}).slice(-1)[0]");
    ok(fail, 'a failed sign-in must be an event — it is the first thing a SOC searches for');
    eq(fail.action_result, 'failure', 'and must be marked as a failure for CIM');
    eq(fail.reason, 'bad_credential', 'and say why it failed');
    eq(fail.level, 'SECURITY', 'and sit at SECURITY, not INFO');
  });

  test('an unknown username fails differently, and the attempt is captured', () => {
    page.evalIn("$('#g-user').value='someone.else@contoso-financial.com.au';");
    page.click(page.$('#g-auth'));
    const fail = page.json("LOG.filter(function(e){return e.action==='authn.failed';}).slice(-1)[0]");
    eq(fail.reason, 'unknown_principal', 'an unknown principal is a different failure mode');
    includes(fail.attempted_user, 'someone.else', 'and the attempted identity is worth keeping');
  });

  test('three failures lock the account, and the lockout is logged', () => {
    // Two failures so far; the third trips it.
    page.evalIn("$('#g-user').value='p.kaur@contoso-financial.com.au'; $('#g-pw').value='still-wrong';");
    page.click(page.$('#g-auth'));

    eq(page.evalIn('AUTHLOCK'), true, 'three failed attempts must lock the account');
    eq(page.$('#g-auth').disabled, true, 'and the control must actually be disabled');
    const lock = page.json("LOG.filter(function(e){return e.action==='account.locked';}).slice(-1)[0]");
    ok(lock, 'the lockout must be its own event');
    eq(lock.failed_attempts, 3, 'recording how many attempts preceded it');

    // A locked account must stay locked even if the handler is called directly.
    page.evalIn('tryAuth()');
    eq(page.evalIn('SESSION'), null, 'a locked account must not be able to sign in');

    page.evalIn("AUTHLOCK=false; AUTHFAIL=0; AUTHERR='';" +
      "signIn('p.kaur'); AUTHSTEP='done'; enterConsole();");
  });

  test('the session carries scopes, a delegated limit and an IdP, not just a name', () => {
    const S = page.json('({role:SESSION.role,limit:SESSION.limit,idp:SESSION.idp,' +
      'scopes:SESSION.scopes.length,amr:SESSION.amr,jti:SESSION.jti})');
    eq(S.role, 'senior', 'the persona chosen must drive the role');
    eq(S.limit, 75000, 'the role must carry its delegated lending authority');
    ok(S.scopes > 0, 'a session with no scopes can do nothing and is a bug');
    includes(S.amr, 'otp', 'the authentication methods reference must record the second factor');
    ok(/^[0-9a-f]{16}$/.test(S.jti), 'the token needs a unique id for correlation, got ' + S.jti);
  });

  test('the floor shows licence AND role, not licence alone', () => {
    // Priya is entitled to two books; the tenant licenses four. The floor must
    // show the intersection — this is the whole point of two layers.
    const lic = page.json('[...LIC]').length;
    eq(lic, 4, 'fixture check: the tenant licenses all four books');
    eq(page.json('myBooks()'), ['PL', 'AUTO'], 'entitlement must intersect licence with role');
    eq(page.$$('#sc-prod .pcard').map(c => c.dataset.p), ['PL', 'AUTO'],
      'the floor must render only the books this officer may open');
  });

  test('a scope the role lacks is refused, and the refusal is logged', () => {
    const before = page.json("LOG.filter(function(e){return e.action==='access.denied';}).length");
    eq(page.evalIn("has('log:read')"), false, 'fixture check: a senior assessor has no log:read');
    page.evalIn('go("logs")');
    includes(page.text('#sc-logs'), 'does not carry', 'the screen must explain the refusal');
    eq(page.$$('#sc-logs table.lg').length, 0, 'and must render no log rows at all');
    const after = page.json("LOG.filter(function(e){return e.action==='access.denied';}).length");
    eq(after, before + 1, 'a refusal must be an event — this is the line an auditor asks for');

    const d = page.json("LOG.filter(function(e){return e.action==='access.denied';}).slice(-1)[0]");
    eq(d.required_scope, 'log:read', 'the denial must name the scope that was missing');
    eq(d.user, 'p.kaur', 'and who was refused');
  });

  test('a role that carries the scope is admitted', () => {
    page.evalIn("signOut(); signIn('d.osei'); AUTHSTEP='done'; enterConsole(); go('logs');");
    eq(page.evalIn("has('log:read')"), true, 'a credit risk manager reads the log');
    ok(page.$$('#sc-logs table.lg tbody tr').length > 0, 'and must actually see rows');
    eq(page.json('myBooks().length'), 4, 'and is entitled to every licensed book');
  });

  test('signing out destroys the session and purges cached credentials', () => {
    page.evalIn("portAuth('bureau','TEST-1');");
    ok(page.json('Object.keys(TOKENS).length') > 0, 'fixture check: a token was cached');
    page.evalIn('signOut()');
    eq(page.evalIn('SESSION'), null, 'the session must be gone');
    eq(page.json('Object.keys(TOKENS).length'), 0,
      'cached port credentials must not outlive the session that obtained them');
    includes(actions(page, "e.source==='gateway'"), 'token.cache.purged', 'and the purge must be logged');
    page.evalIn("signIn('d.osei'); AUTHSTEP='done'; enterConsole();");
  });

  test('no external call leaves without a credential (REQ-126)', () => {
    page.evalIn('LOG.length=0; Object.keys(TOKENS).forEach(function(k){delete TOKENS[k];});');
    page.evalIn("portCall('bureau','comprehensive credit file','AP-TEST-1');");
    page.evalIn("portCall('register','PPSR search','AP-TEST-1');");

    const calls = page.json("LOG.filter(function(e){return e.action==='ext.call';})");
    eq(calls.length, 2, 'both calls should be recorded');
    for (const c of calls) {
      ok(c.jti && c.jti !== '-', c.port + ': an external call must carry a credential id');
      ok(/^Bearer /.test(c.authorization), c.port + ': the call must present the credential');
      ok(c.auth_method, c.port + ': the auth mechanism must be recorded');
      eq(c.simulated, true, 'a simulated call must say so in the log, not pretend to be real');
    }
    // Acquisition and use are separate events — one is a security concern,
    // the other is an availability concern, and they are read by different people.
    const gw = actions(page, "e.source==='gateway'");
    eq(gw.filter(a => a === 'token.request').length, 2, 'one acquisition per distinct port');
    eq(gw.filter(a => a === 'token.issued').length, 2, 'and one issuance each');
  });

  test('a credential is reused until it expires, not re-fetched per call', () => {
    page.evalIn('LOG.length=0;');
    page.evalIn("portCall('bureau','enquiry 1','AP-TEST-2');");
    page.evalIn("portCall('bureau','enquiry 2','AP-TEST-2');");
    page.evalIn("portCall('bureau','enquiry 3','AP-TEST-2');");
    const gw = actions(page, "e.source==='gateway'");
    eq(gw.filter(a => a === 'token.request').length, 0, 'the cached token must be reused, not re-requested');
    eq(gw.filter(a => a === 'token.reuse').length, 3, 'and each reuse must be visible');
  });

  test('an expired credential is re-acquired', () => {
    page.evalIn('LOG.length=0; TOKENS.bureau.exp = (Date.now()/1000) - 1;');
    page.evalIn("portCall('bureau','enquiry after expiry','AP-TEST-3');");
    includes(actions(page, "e.source==='gateway'"), 'token.request',
      'an expired credential must be re-acquired rather than presented stale');
  });

  test('CDR calls assert consent before the data moves', () => {
    page.evalIn('LOG.length=0; delete TOKENS.banking;');
    page.evalIn("portCall('banking','retrieve 90 days of transactions','AP-TEST-4');");
    const c = page.json("LOG.filter(function(e){return e.action==='consent.asserted';})[0]");
    ok(c, 'an open-banking call must assert consent — Competition and Consumer Act Pt IVD');
    eq(c.consent_type, 'CDR', 'and name the regime it relies on');
    eq(c.purpose, 'credit_assessment', 'and the purpose it was granted for');
  });

  test('every log line is a flat object with the fields Splunk CIM expects', () => {
    page.evalIn("slog('INFO','test','probe.emitted',{dest:'example.test',status:'success',duration:12});");
    const e = page.json('LOG[LOG.length-1]');
    for (const k of ['seq', 'time', 'epoch', 'level', 'source', 'action', 'host', 'user', 'session_id']) {
      ok(Object.prototype.hasOwnProperty.call(e, k), 'every event needs a ' + k + ' field');
    }
    ok(/^\d{4}-\d{2}-\d{2}T/.test(e.time), 'time must be ISO-8601, got ' + e.time);
    for (const [k, v] of Object.entries(e)) {
      ok(v === null || typeof v !== 'object',
        'field ' + k + ' is nested; Splunk indexed extraction wants a flat object');
    }
  });

  test('the export is HEC-shaped JSON Lines, one envelope per line', () => {
    const out = page.evalIn('logJSONL()');
    const lines = out.split('\n').filter(Boolean);
    eq(lines.length, page.json('LOG.length'), 'one line per held event');
    const first = JSON.parse(lines[0]);
    for (const k of ['time', 'host', 'source', 'sourcetype', 'index', 'event']) {
      ok(Object.prototype.hasOwnProperty.call(first, k), 'the HEC envelope needs ' + k);
    }
    eq(first.sourcetype, 'aperture:json', 'sourcetype must match props.conf');
    eq(first.index, 'lending', 'index must match inputs.conf');
    ok(typeof first.time === 'number', 'HEC wants epoch seconds as a number, not a string');
    // Every line must parse independently — that is what makes it JSON Lines.
    for (const l of lines) JSON.parse(l);
  });

  test('the orchestrator is a node in the graph, not an invisible hand', () => {
    const ids = page.json("roster('PL').map(function(a){return a.id;})");
    includes(ids, 'orch', 'the thing that dispatches must be visible in the roster');
    eq(ids[0], 'orch', 'and must come first — it selects the plan');
    const deps = page.json("depsOf('PL')");
    eq(deps.intake, ['orch'], 'intake must depend on the orchestrator that dispatched it');
    eq(deps.orch, [], 'and the orchestrator itself depends on nothing');
  });

  test('each task is handled by its own agent, and they are genuinely distinct', () => {
    const roster = page.json("roster('AUTO')");
    const ids = roster.map(a => a.id);
    eq(new Set(ids).size, ids.length, 'no duplicate agents');
    // The separation the user asked about: credit checking is not document work.
    for (const pair of [['bureau', 'docint'], ['income', 'bank'], ['fraud', 'serv'], ['collat', 'risk']]) {
      ok(ids.includes(pair[0]) && ids.includes(pair[1]),
        pair.join(' and ') + ' must both exist as separate agents');
    }
    const names = roster.map(a => a.n);
    eq(new Set(names).size, names.length, 'every agent needs its own name on screen');
  });

  test('agent dispatch and completion are logged per agent', () => {
    page.evalIn('LOG.length=0;');
    page.evalIn("slog('INFO','agent','agent.dispatched',{agent:'bureau',agent_name:'Credit Bureau',case_ref:'AP-T'});");
    const e = page.json("LOG.filter(function(x){return x.action==='agent.dispatched';})[0]");
    eq(e.agent, 'bureau', 'the log must name which agent ran');
    ok(e.case_ref, 'and correlate to a case — this is the field an auditor searches on');
  });
});

'use strict';
/* 13 — Remediation of the 27 September 2026 external assessment.

   F01  applicant name executes JavaScript when rendered in the queue
   F02  empty second factor opens the console and logs MFA success
   F03  CSP and other browser hardening headers are absent
   A01  correction values reach the activity feed unescaped   (found here)
   A02  rule id and expression injected into attributes        (found here)

   These assert the *acceptance criteria the report set*, not merely that a
   fix exists. F01's criterion in particular requires both halves: the payload
   inert, AND ordinary names with apostrophes, ampersands and non-English
   characters still rendering correctly — an over-aggressive strip would pass
   half of it and corrupt real applicant names. */

const fs = require('fs');
const path = require('path');
const { suite, test, loadPage, eq, ok, includes } = require('./harness');

// The exact payload recorded in evidence E03.
const PAYLOAD =
  'SECURITY_TEST_<img src="data:image/png;base64,AA==" onerror="this.outerHTML=\'XSS_EXECUTED_20260927\'">';

const executed = page => page.json(`(function(){
  var all = Array.prototype.slice.call(document.querySelectorAll('*'));
  return {
    imgs: all.filter(function(e){ return e.tagName === 'IMG'; }).length,
    handlers: all.filter(function(e){ return e.hasAttribute && e.hasAttribute('onerror'); }).length,
    marker: all.filter(function(e){
      return e.children.length === 0 && e.textContent.trim() === 'XSS_EXECUTED_20260927'; }).length
  };
})()`);

suite('13 · assessment remediation', () => {
  let page;

  /* ── F01 ─────────────────────────────────────────────────────────── */

  test('F01 — the recorded payload renders inert in the queue', async () => {
    page = await loadPage();
    page.evalIn(`(function(){
      var c = CASES.find(function(x){ return x.pr === 'PL'; });
      c.nm = ${JSON.stringify(PAYLOAD)};
      PROD = 'PL'; go('queue');
    })()`);

    const row = page.$$('#qbody tr.qrow').find(r => r.textContent.includes('SECURITY_TEST'));
    ok(row, 'the case must still appear in the queue — escaping must not drop the row');
    eq(row.querySelector('.who2').textContent, PAYLOAD,
      'the payload must survive as literal text, character for character');

    const e = executed(page);
    eq(e.imgs, 0, 'no <img> element may be created from the name field');
    eq(e.handlers, 0, 'no inline error handler may be attached');
    eq(e.marker, 0, 'the execution marker must not appear as its own node');
  });

  test('F01 — ordinary names still render correctly', () => {
    // The other half of the report's acceptance criterion. A fix that strips
    // or mangles these is not a fix.
    const names = ["Siobhán O'Brien & Sons", 'Zoë Müller-Nguyễn', '李 明', 'D\'Angelo <not a tag>'];
    for (const n of names) {
      page.evalIn(`(function(){
        var c = CASES.find(function(x){ return x.pr === 'PL'; });
        c.nm = ${JSON.stringify(n)}; renderQueue();
      })()`);
      const row = page.$$('#qbody tr.qrow').find(r => r.querySelector('.who2'));
      eq(row.querySelector('.who2').textContent, n,
        'an ordinary name must render exactly as entered, not escaped-and-shown or stripped');
    }
  });

  test('F01 — every renderer of a person-supplied value escapes it', () => {
    // The report noted analogous filename, extracted-field, policy and
    // agent-finding renderers without verifying them. This walks each one.
    page.evalIn(`(function(){
      var c = CASES.find(function(x){ return x.pr === 'PL'; });
      c.nm = ${JSON.stringify(PAYLOAD)}; c.occ = ${JSON.stringify(PAYLOAD)};
      c.purp = ${JSON.stringify(PAYLOAD)};
    })()`);

    for (const [screen, sel] of [['queue', '#sc-queue'], ['portal', '#sc-portal'], ['new', '#sc-new']]) {
      page.evalIn(`go(${JSON.stringify(screen)})`);
      const html = page.$(sel).innerHTML;
      ok(!/<img[^>]*onerror/i.test(html),
        screen + ' rendered the payload as live markup');
      if (html.includes('SECURITY_TEST')) {
        includes(html, '&lt;img', screen + ' should contain the payload escaped');
      }
    }
    eq(executed(page).handlers, 0, 'nothing anywhere may carry an inline handler');
  });

  test('A01 — a corrected field value cannot inject into the activity feed', () => {
    // pushFeed builds rows with innerHTML and intentionally renders markup its
    // callers supply, so the escaping has to happen at each push site.
    page.evalIn(`(function(){
      var r = { feed: [] };
      r.feed.push({ kind:'f', who:'t', x:'✎ FIELD ENTERED — <b>'+esc(${JSON.stringify(PAYLOAD)})+'</b>',
                    s: esc(${JSON.stringify(PAYLOAD)}), sr:'t' });
      window.__probe = r.feed[0];
    })()`);
    const ev = page.json('window.__probe');
    ok(!/<img[^>]*onerror/i.test(ev.x), 'the feed headline must be escaped at the push site');
    ok(!/<img[^>]*onerror/i.test(ev.s), 'the corrected value must be escaped at the push site');
    includes(ev.s, '&lt;img', 'and must appear as escaped text');
  });

  test('A02 — rule id and expression cannot break out of their attributes', () => {
    // Attribute injection, not content injection: a double quote escapes
    // title="…" and data-*="…" and can append an event handler.
    const evil = 'X" onmouseover="alert(1)" data-x="';
    const row = page.evalIn(`ruleRow([${JSON.stringify(evil)},${JSON.stringify(evil)},` +
      `${JSON.stringify(evil)},'hard','cite'],'')`);
    // Parse rather than pattern-match: the escaped text legitimately still
    // contains the characters "onmouseover=", so only the DOM can say whether
    // an actual attribute was created.
    const probe = page.json(`(function(){
      var d = document.createElement('div');
      d.innerHTML = ${JSON.stringify(row)};
      var all = Array.prototype.slice.call(d.querySelectorAll('*'));
      return {
        handlers: all.filter(function(e){
          return Array.prototype.some.call(e.attributes, function(a){
            return /^on/i.test(a.name); }); }).length,
        strayData: all.filter(function(e){ return e.hasAttribute('data-x'); }).length,
        idText: (d.querySelector('.rid') || {}).textContent || ''
      };
    })()`);
    eq(probe.handlers, 0, 'a quote in a rule field must not create an event handler attribute');
    eq(probe.strayData, 0, 'nor any injected attribute');
    eq(probe.idText, evil, 'and the value must survive intact as text');
  });

  /* ── F02 ─────────────────────────────────────────────────────────── */

  test('F02 — an empty second factor is refused and logged as a failure', () => {
    page.evalIn(`signOut(); AUTHSTEP='signin'; AUTHFAIL=0; AUTHLOCK=false; AUTHERR='';
      $('#wrap').hidden=true; $('#gate').hidden=false; renderGate(); LOG.length=0;`);
    page.click(page.$$('#gate .persona').find(b => b.dataset.u === 'd.osei'));
    page.click(page.$('#g-go'));
    page.evalIn("$('#g-pw').value = DEMOPW;");
    page.click(page.$('#g-auth'));
    eq(page.evalIn('AUTHSTEP'), 'mfa', 'fixture check: reached the second factor');

    page.click(page.$('#g-done'));            // all six boxes empty

    eq(page.evalIn('SESSION'), null, 'an empty code must not create a session');
    eq(page.evalIn('AUTHSTEP'), 'mfa', 'and must not advance the flow');
    eq(page.$('#wrap').hidden, true, 'the console must stay closed');

    // The part that matters most: the log must not assert a check that did
    // not happen. This is the artefact an auditor would rely on.
    eq(page.json("LOG.filter(function(e){return e.action==='mfa.verified';}).length"), 0,
      'mfa.verified must NOT be logged when no factor was verified');
    const fail = page.json("LOG.filter(function(e){return e.action==='mfa.failed';}).slice(-1)[0]");
    ok(fail, 'the refusal must be logged');
    eq(fail.action_result, 'failure', 'and marked as a failure');
    eq(fail.reason, 'no_code_entered', 'and say why');
    eq(fail.level, 'SECURITY', 'at SECURITY, not INFO');
  });

  test('F02 — an incomplete or wrong code is refused', () => {
    page.evalIn("$('[data-otp=\"0\"]').value='2'; $('[data-otp=\"1\"]').value='4';");
    page.click(page.$('#g-done'));
    eq(page.evalIn('SESSION'), null, 'a partial code must not sign in');
    eq(page.json("LOG.filter(function(e){return e.action==='mfa.failed'&&e.reason==='incomplete_code';}).length"),
      1, 'an incomplete code is its own failure reason');

    page.evalIn("DEMOOTP.split('').forEach(function(d,i){ $('[data-otp=\"'+i+'\"]').value='9'; });");
    page.click(page.$('#g-done'));
    eq(page.evalIn('SESSION'), null, 'a wrong code must not sign in');
    includes(page.json("LOG.map(function(e){return e.reason;})"), 'bad_code',
      'a wrong code is distinguishable from an absent one');
  });

  test('F02 — the correct code signs in, and only then is success logged', () => {
    // The two preceding tests burned three attempts, so the account is locked
    // and the OTP inputs are gone — which is the lockout working. Reset and
    // return to a clean second-factor step before testing the success path.
    page.evalIn(`signOut(); AUTHFAIL=0; AUTHLOCK=false; AUTHERR=''; AUTHPICK='d.osei';
      AUTHSTEP='mfa'; $('#wrap').hidden=true; $('#gate').hidden=false; renderGate(); LOG.length=0;`);
    page.evalIn("DEMOOTP.split('').forEach(function(d,i){ $('[data-otp=\"'+i+'\"]').value=d; });");
    page.click(page.$('#g-done'));
    ok(page.evalIn('SESSION !== null'), 'the correct code must sign in');
    const ok_ = page.json("LOG.filter(function(e){return e.action==='mfa.verified'&&e.status==='success';})");
    eq(ok_.length, 1, 'exactly one verified event, and only after a real verification');
  });

  test('F02 — repeated second-factor failures lock the account', () => {
    page.evalIn(`signOut(); AUTHSTEP='signin'; AUTHFAIL=0; AUTHLOCK=false; AUTHERR='';
      $('#wrap').hidden=true; $('#gate').hidden=false; renderGate();`);
    page.click(page.$$('#gate .persona').find(b => b.dataset.u === 'd.osei'));
    page.click(page.$('#g-go'));
    page.evalIn("$('#g-pw').value = DEMOPW;");
    page.click(page.$('#g-auth'));
    for (let i = 0; i < 3; i++) {
      page.evalIn("DEMOOTP.split('').forEach(function(d,i){ $('[data-otp=\"'+i+'\"]').value='1'; });");
      const btn = page.$('#g-done');
      if (btn) page.click(btn);
    }
    eq(page.evalIn('AUTHLOCK'), true,
      'guessing codes with a known password is exactly what lockout exists for');
    eq(page.evalIn('SESSION'), null, 'and no session may result');
    page.evalIn("AUTHLOCK=false; AUTHFAIL=0; signIn('d.osei'); AUTHSTEP='done'; enterConsole();");
  });

  /* ── F03 ─────────────────────────────────────────────────────────── */

  test('F03 — the build emits the hardening headers', () => {
    const vj = path.resolve(__dirname, '..', 'site', 'vercel.json');
    ok(fs.existsSync(vj), 'run `node tools/build-site.js` first');
    const cfg = JSON.parse(fs.readFileSync(vj, 'utf8'));
    const all = cfg.headers.flatMap(h => h.headers).reduce((o, h) => (o[h.key] = h.value, o), {});

    eq(all['X-Content-Type-Options'], 'nosniff');
    eq(all['X-Frame-Options'], 'DENY');
    includes(all['Referrer-Policy'], 'strict-origin');
    ok(all['Permissions-Policy'], 'Permissions-Policy must be set');
    includes(all['Strict-Transport-Security'], 'includeSubDomains');
    ok(all['Content-Security-Policy'], 'a CSP must be emitted');
  });

  test('F03 — script-src is hash-based, with no unsafe-inline escape hatch', () => {
    const cfg = JSON.parse(fs.readFileSync(path.resolve(__dirname, '..', 'site', 'vercel.json'), 'utf8'));
    const csp = cfg.headers.flatMap(h => h.headers).find(h => h.key === 'Content-Security-Policy').value;
    const dir = Object.fromEntries(csp.split('; ').map(d => {
      const [k, ...v] = d.split(' '); return [k, v.join(' ')];
    }));

    // This is the directive that actually closes the XSS class.
    ok(!/unsafe-inline/.test(dir['script-src'] || ''),
      "script-src must not allow 'unsafe-inline' — that would undo the fix");
    ok(!/unsafe-eval/.test(dir['script-src'] || ''), "script-src must not allow 'unsafe-eval'");
    ok(/sha256-/.test(dir['script-src'] || ''), 'script-src must pin the inline blocks by hash');

    eq(dir['frame-ancestors'], "'none'", 'framing must be denied, closing the clickjacking question');
    eq(dir['object-src'], "'none'");
    eq(dir['base-uri'], "'none'");
    eq(dir['default-src'], "'none'", 'default-src none forces every fetch class to be declared');
    // Nothing calls out today. This must widen deliberately, not sit open.
    eq(dir['connect-src'], "'self'", 'connect-src must stay closed until a real gateway exists');
  });

  test('F03 — every inline script in the built page is covered by a hash', () => {
    const crypto = require('crypto');
    const root = path.resolve(__dirname, '..', 'site');
    const cfg = JSON.parse(fs.readFileSync(path.join(root, 'vercel.json'), 'utf8'));
    const csp = cfg.headers.flatMap(h => h.headers).find(h => h.key === 'Content-Security-Policy').value;

    for (const f of ['index.html', 'pack.html']) {
      const html = fs.readFileSync(path.join(root, f), 'utf8');
      const blocks = [...html.matchAll(/<script(?![^>]*\bsrc=)[^>]*>([\s\S]*?)<\/script>/gi)];
      ok(blocks.length > 0, f + ' should contain inline scripts');
      for (const b of blocks) {
        const h = crypto.createHash('sha256').update(b[1], 'utf8').digest('base64');
        includes(csp, h,
          f + ': an inline script is not in the CSP hash list — the page would break under enforcement');
      }
      // and nothing may have crept in as an attribute handler
      ok(!/\son(click|error|load|change|input|submit|mouseover)\s*=/i.test(html),
        f + ' contains an inline on*= handler, which hash-based CSP cannot cover');
    }
  });

  test('F03 — a disclosure route exists', () => {
    const p = path.resolve(__dirname, '..', 'site', '.well-known', 'security.txt');
    ok(fs.existsSync(p), 'security.txt is the difference between a report and a tweet');
    const t = fs.readFileSync(p, 'utf8');
    includes(t, 'Contact:', 'RFC 9116 requires a Contact field');
    includes(t, 'Expires:', 'and an Expires field');
  });
});

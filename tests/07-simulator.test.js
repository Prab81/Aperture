'use strict';
/* 07 — The application simulator.
   The claim under test is on the New Application screen: "Every one is
   serviceability-computed, not scripted." This suite recomputes the
   serviceability ratios independently from the rows the memo renders, so a
   regression that hardcoded plausible-looking numbers would be caught.
   Also covers REQ-064 (a generated hard knockout must auto-decline). */

const { suite, test, after, loadPage, runCase, eq, ok, gt, gte, near, includes } = require('./harness');

const DRAWS = 240;
const PRODUCTS = ['PL', 'AUTO', 'HOME'];

/* '$5,842' / '−$3,180' / '$-1,235' → number, sign preserved */
function money(s) {
  const str = String(s);
  const neg = /^[−-]/.test(str) || /\$-/.test(str);
  const digits = str.replace(/[^\d.]/g, '');
  if (!digits) return NaN;
  return (neg ? -1 : 1) * Number(digits);
}

/* '$5,000 – $75,000' → [5000, 75000] */
function range(rng) {
  const parts = String(rng).split(/\s*[–—]\s*/);
  return [money(parts[0]), money(parts[1])];
}

/* Normalise a verdict to its class, discarding the embedded amount so
   'REFER — COUNTER-OFFER $18,000' and '… $24,000' count as one class. */
const verdictClass = v => String(v).replace(/\$[\d,]+/g, '$X').trim();

suite('07 · application simulator', () => {
  let page, draws;

  test('240 draws across all three live products complete without throwing', async () => {
    page = await loadPage();
    const result = page.json(`(function(){
      var products = ${JSON.stringify(PRODUCTS)}, out = [], failures = [];
      for (var i = 0; i < ${DRAWS}; i++) {
        var pr = products[i % products.length];
        try {
          var c = synth(pr);
          out.push({pr: pr, ref: c.ref, nm: c.nm, amt: c.amt, term: c.term, gross: c.gross,
                    st: c.st, bundle: c.bundle, purp: c.purp,
                    verdict: c.out.v, conf: c.out.conf, saved: c.out.saved, end: c.out.end,
                    serv: c.out.serv, ratios: c.out.ratios, rules: c.out.rules,
                    agents: Object.keys(c.ag), memoFindings: (c.ag.memo||[]).length});
        } catch (e) {
          failures.push(pr + ' draw ' + i + ': ' + (e && e.message));
        }
      }
      return {out: out, failures: failures};
    })()`);

    eq(result.failures, [], 'the simulator threw on these draws');
    eq(result.out.length, DRAWS, 'every draw must produce a case');
    draws = result.out;
  });

  test('over 240 draws the simulator produces at least 5 distinct verdict classes', () => {
    const classes = new Map();
    for (const d of draws) classes.set(verdictClass(d.verdict), (classes.get(verdictClass(d.verdict)) || 0) + 1);
    gte(classes.size, 5,
      'only ' + classes.size + ' verdict classes appeared across ' + DRAWS + ' draws: ' +
      Array.from(classes.keys()).join(' | ') + ' — the outcome surface has collapsed');

    // the headline outcomes must all be reachable
    const joined = Array.from(classes.keys()).join(' | ');
    for (const expected of ['APPROVE', 'DECLINE', 'REFER', 'FRAUD HOLD', 'AUTO-DECLINED']) {
      includes(joined, expected, 'no draw ever produced a ' + expected + ' outcome');
    }
    for (const [k, n] of classes) gt(n, 0, k);
  });

  test('serviceability is genuinely computed — NSR recomputed independently matches', () => {
    let checked = 0;
    const mismatches = [];

    for (const d of draws) {
      const nsrRow = d.ratios.find(r => r[0] === 'NSR');
      if (!nsrRow) continue;                                  // knockout draws report a different ratio set
      const income = d.serv.find(r => /^Assessable income/.test(r[0]));
      const outgoings = d.serv.filter(r => /^[−-]/.test(String(r[1])));
      if (!income || outgoings.length < 3) {
        mismatches.push(d.ref + ' memo does not expose the calculation it claims to have performed');
        continue;
      }
      const inc = money(income[1]);
      const spend = outgoings.reduce((a, r) => a + Math.abs(money(r[1])), 0);

      // NSR = net income ÷ (expenses + commitments + repayment)
      const recomputed = inc / spend;
      const reported = Number(nsrRow[1]);
      if (!(Math.abs(recomputed - reported) <= 0.01)) {
        mismatches.push(d.ref + ' NSR reported ' + reported.toFixed(2) + ' but the rows give ' +
          recomputed.toFixed(4) + ' (income ' + inc + ' ÷ outgoings ' + spend + ')');
      }
      checked++;
    }

    gt(checked, 150, 'expected most draws to expose a full serviceability calculation');
    eq(mismatches.slice(0, 8), [], mismatches.length + ' of ' + checked +
      ' draws report an NSR that does not follow from their own serviceability rows');
  });

  test('UMI is the residual of the same rows, and NSR/UMI agree with each other', () => {
    const mismatches = [];
    for (const d of draws) {
      const income = d.serv.find(r => /^Assessable income/.test(r[0]));
      const umiRow = d.serv.find(r => /^Uncommitted monthly income/.test(r[0]));
      const nsrRow = d.ratios.find(r => r[0] === 'NSR');
      if (!income || !umiRow || !nsrRow) continue;

      const inc = money(income[1]);
      const spend = d.serv.filter(r => /^[−-]/.test(String(r[1]))).reduce((a, r) => a + Math.abs(money(r[1])), 0);
      const residual = inc - spend;
      const reported = money(umiRow[1]);
      if (Math.abs(residual - reported) > 2) {
        mismatches.push(d.ref + ' UMI reported ' + reported + ' but income − outgoings = ' + residual);
      }
      // Internal consistency: NSR > 1 exactly when UMI > 0. NSR is printed to
      // 2dp, so any true ratio in [1.000, 1.005) displays as "1.00" while the
      // dollar residual is still positive. Exclude exactly that half-digit
      // band — everything outside it must agree.
      if (Math.abs(Number(nsrRow[1]) - 1) > 0.005 && (Number(nsrRow[1]) > 1) !== (reported > 0)) {
        mismatches.push(d.ref + ' NSR ' + nsrRow[1] + ' and UMI ' + reported + ' disagree on whether the loan services');
      }
    }
    eq(mismatches.slice(0, 8), [], mismatches.length + ' draws have an internally inconsistent serviceability block');
  });

  test('the numbers vary — they are not a fixed script with a name substituted', () => {
    // Observed spread is ~105-120 distinct 2dp NSR values per 240 draws; a
    // scripted mock would show single digits. 70 is a floor well clear of
    // sampling noise but nowhere near a hardcoded outcome set.
    const nsrs = draws.map(d => (d.ratios.find(r => r[0] === 'NSR') || [])[1]).filter(Boolean).map(Number);
    gt(new Set(nsrs).size, 70, 'NSR takes only ' + new Set(nsrs).size + ' distinct values across ' + DRAWS + ' draws');
    gt(Math.max(...nsrs) - Math.min(...nsrs), 0.5, 'NSR barely moves across the corpus');
    ok(nsrs.some(n => n < 1.1), 'no draw ever fails the serviceability floor');
    ok(nsrs.some(n => n >= 1.1), 'no draw ever passes the serviceability floor');

    const amounts = new Set(draws.map(d => d.amt));
    gt(amounts.size, 60, 'loan amounts are barely varying');
    const confidences = new Set(draws.map(d => d.conf));
    gt(confidences.size, 10, 'case confidence is barely varying');
  });

  test('rule outcomes follow from the computed figures, not from the verdict', () => {
    const mismatches = [];
    for (const d of draws) {
      const nsrRow = d.ratios.find(r => r[0] === 'NSR');
      if (!nsrRow) continue;
      const nsr = Number(nsrRow[1]);
      const srv001 = d.rules.find(r => r[0] === 'SRV-001');
      ok(srv001, d.ref + ' has no SRV-001 evaluation');
      const expected = nsr >= 1.1 ? 'ok' : 'bad';
      // The pack evaluates the raw ratio but the memo prints it to 2dp, so a
      // true NSR of 1.0996 displays as "1.10" and reads as a fail against a
      // "minimum 1.10" rule. That presentation quirk is noted in the README;
      // exclude only the rounding band so the assertion stays deterministic.
      if (srv001[3] !== expected && Math.abs(nsr - 1.1) > 0.005) {
        mismatches.push(d.ref + ' NSR ' + nsr + ' should evaluate SRV-001 as ' + expected + ' but it reports ' + srv001[3]);
      }
      eq(srv001[2], nsr.toFixed(2), d.ref + ' SRV-001 must observe the same NSR the ratios panel reports');

      const scoreRow = d.ratios.find(r => r[0] === 'Credit score');
      const bur009 = d.rules.find(r => r[0] === 'BUR-009');
      if (scoreRow && bur009) {
        const exp = Number(scoreRow[1]) >= 600 ? 'ok' : 'bad';
        if (bur009[3] !== exp) mismatches.push(d.ref + ' score ' + scoreRow[1] + ' vs BUR-009 ' + bur009[3]);
      }
    }
    eq(mismatches.slice(0, 8), [], mismatches.length + ' draws evaluate their policy rules inconsistently with their own figures');
  });

  test('loan amounts stay inside every product\'s stated range', () => {
    const bounds = page.json('Object.keys(PRODUCTS).reduce(function(o,k){o[k]=PRODUCTS[k].rng;return o;},{})');
    const out = [];
    for (const d of draws) {
      const [lo, hi] = range(bounds[d.pr]);
      ok(!Number.isNaN(lo) && !Number.isNaN(hi), 'could not parse the stated range for ' + d.pr + ': ' + bounds[d.pr]);
      if (d.amt < lo || d.amt > hi) {
        out.push(d.pr + ' generated ' + d.amt + ' outside its advertised ' + bounds[d.pr]);
      }
    }
    eq(out.slice(0, 8), [], out.length + ' draws sit outside the range the product card advertises');
  });

  test('generated amounts derive from income rather than floating free', () => {
    const pl = draws.filter(d => d.pr === 'PL');
    const ratios = pl.map(d => d.amt / d.gross);
    gt(ratios.length, 50, 'need a decent sample');
    for (const r of ratios) {
      ok(r > 0.05 && r < 1.2, 'a PL applicant borrowed ' + r.toFixed(2) + '× gross income — no real applicant presents like that');
    }
    const home = draws.filter(d => d.pr === 'HOME');
    for (const d of home) {
      const mult = d.amt / d.gross;
      ok(mult > 2 && mult < 8, 'a HOME applicant borrowed ' + mult.toFixed(1) + '× income');
      eq(d.term, 360, 'a residential mortgage should be generated over 30 years');
    }
  });

  test('the generated agent roster matches the product roster', () => {
    for (const d of draws) {
      // The orchestrator's script is derived from the plan at dispatch time,
      // not authored per case, so a freshly generated case has no 'orch' key
      // until buildTimeline() materialises it. Compare the authored roster.
      const expected = page.json('roster("' + d.pr + '").map(function(a){return a.id;})' +
        '.filter(function(i){return i!=="human"&&i!=="orch";})');
      if (d.agents.length === 1) { eq(d.agents, ['intake'], d.ref + ' knockout draws run intake only'); continue; }
      eq(d.agents.slice().sort(), expected.slice().sort(),
        d.ref + ' (' + d.pr + ') generated a roster that does not match the product');
      if (d.pr !== 'PL') includes(d.agents, 'collat', d.ref + ' is secured and must generate collateral work');
    }
  });

  test('every archetype generates a case that runs end to end', () => {
    const archetypes = page.json('ARCH.map(function(a){return a[0];})');
    gte(archetypes.length, 8, 'expected the full archetype set');

    for (const arch of archetypes) {
      for (const pr of PRODUCTS) {
        const ref = page.json(`(function(){
          var c = synth(${JSON.stringify(pr)}, ${JSON.stringify(arch)});
          CASES.push(c); return c.ref;
        })()`);
        const r = runCase(page, ref);
        gt(r.findings, 0, arch + '/' + pr + ' produced no findings');
        gt(r.events, 5, arch + '/' + pr + ' produced a trivial timeline');
        ok(['APPROVAL', 'FRAUD', 'AUTO'].includes(r.st), arch + '/' + pr + ' ended in an unknown state: ' + r.st);
        page.evalIn('CASES.splice(CASES.indexOf(findCase(' + JSON.stringify(ref) + ')),1)');
      }
    }
    const problems = page.errors.map(e => e.type + ': ' + e.message);
    eq(problems, [], 'running generated cases produced errors');
  });

  /* KNOWN DEFECT — see tests/README.md.
     synth() gives a knockout draw `out.end = 'AUTO'` and a memo that reads
     "auto-declined at intake", but it never sets the `auto` flag that
     buildTimeline() checks. The timeline therefore emits 'armed' instead of
     'auto': the case lands in APPROVAL, no agent is marked not-run, and
     renderDecision() leaves all four decision buttons enabled. A generated
     hard knockout is presented to the assessor as a decidable case, which is
     exactly what REQ-064 / STORY-092 AC2+AC4 exist to prevent. */
  test('a generated hard knockout terminates at AUTO_DECLINED (REQ-064)', () => {
    const ref = page.json(`(function(){
      var c = synth('PL','knockout'); CASES.push(c); return c.ref;
    })()`);
    const declared = page.json('(function(){var c=findCase(' + JSON.stringify(ref) + ');' +
      'return {end:c.out.end, verdict:c.out.v, ko:(c.ag.memo===undefined)};})()');
    eq(declared.end, 'AUTO', 'fixture check: the generated knockout declares AUTO as its terminal state');

    const r = runCase(page, ref);
    const detail = page.json('(function(){var st=RT[' + JSON.stringify(ref) + '].ag, o={skip:0,idle:0};' +
      'Object.keys(st).forEach(function(k){ if(st[k].s==="skip")o.skip++; if(st[k].s==="idle")o.idle++; });' +
      'return o;})()');

    page.evalIn('PROD="PL"; openCase(' + JSON.stringify(ref) + ',"dec")');
    const enabled = page.$$('#cp-dec .dbtn').filter(b => !b.disabled).length;

    eq({ status: r.st, agentsNeverRun: detail.skip, enabledDecisionButtons: enabled },
      // −2: the orchestrator and intake both run; every specialist is skipped.
      { status: 'AUTO', agentsNeverRun: page.evalIn('roster("PL").length') - 2, enabledDecisionButtons: 0 },
      'a generated hard knockout (' + declared.verdict + ') must terminate at AUTO_DECLINED with its ' +
      'downstream agents marked not-run and no credit outcome available — instead it reached ' + r.st +
      ' with ' + detail.idle + ' agents left merely queued and ' + enabled + ' decision buttons live');
  });

  test('the New Application screen wires the simulator into the form and the queue', () => {
    page.evalIn('PROD="PL"; go("new");');
    page.click(page.$('#simbtn'));

    const draft = page.json('({nm: window.__draft.nm, amt: window.__draft.amt, term: window.__draft.term, gross: window.__draft.gross})');
    eq(page.$('#f-na').value, draft.nm, 'the simulated applicant must populate the name field');
    eq(Number(page.$('#f-am').value), draft.amt, 'and the loan amount');
    eq(Number(page.$('#f-tm').value), draft.term, 'and the term');
    eq(Number(page.$('#f-in').value), draft.gross, 'and the declared income');
    includes(page.text('#simnote'), draft.nm, 'the note must confirm which applicant was generated');

    const before = page.evalIn('CASES.length');
    page.click(page.$('#addbtn'));
    eq(page.evalIn('CASES.length'), before + 1, 'adding to the queue must create a case');
    const added = page.json('CASES[0]');
    eq(added.nm, draft.nm, 'the created case must be the one that was simulated');
    eq(added.st, 'AWAITING', 'with no documents attached it must land awaiting documents');
    gt((added.outstanding || []).length, 0, 'and state what is outstanding');
    ok(page.$('#sc-queue').classList.contains('on'), 'and land the officer back on the queue');
    page.evalIn('CASES.shift();');
  });

  test('no errors were produced by 240 draws and every archetype run', () => {
    const problems = page.errors.map(e => e.type + ': ' + e.message);
    eq(problems.length, 0, 'the simulator produced errors:\n         ' + problems.join('\n         '));
  });

  after(() => page && page.close());
});

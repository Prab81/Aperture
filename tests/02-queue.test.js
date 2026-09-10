'use strict';
/* 02 — The work queue.
   REQ-060 live queue · REQ-061 lifecycle states · REQ-063 only complete cases
   dispatch · REQ-066 filtering · REQ-067 concurrency.
   STORY-090 (AC1/AC3/AC4/AC6/AC7) · STORY-091 (AC1). */

const { suite, test, after, loadPage, eq, ok, gt, gte, includes } = require('./harness');

const rowsOf = page => page.$$('#qbody tr.qrow').map(tr => ({
  el: tr,
  ref: (tr.querySelector('.ref') || {}).textContent || '',
  status: (tr.querySelector('.st') || {}).textContent || '',
  statusClass: Array.from((tr.querySelector('.st') || { classList: [] }).classList).find(c => c.startsWith('s-')) || '',
  action: (tr.querySelector('.act') || {}).textContent || '',
  actionDisabled: !!(tr.querySelector('.act') || {}).disabled,
  amount: (tr.querySelector('td.amt b') || {}).textContent || ''
}));

suite('02 · work queue', () => {
  let page;

  test('queue renders one row per case in the active product', async () => {
    page = await loadPage();
    page.evalIn('PROD="PL"; go("queue");');
    const rows = rowsOf(page);
    const expected = page.json('CASES.filter(function(c){return c.pr==="PL";}).map(function(c){return c.ref;})');
    eq(rows.length, expected.length, 'row count must equal the number of PL cases');
    eq(rows.map(r => r.ref), expected, 'rows must render in CASES order, one per case');
  });

  test('queues are product-scoped — PL, AUTO and HOME never leak into each other', () => {
    const byProduct = page.json(`
      ['PL','AUTO','HOME'].reduce(function(o,k){
        o[k] = CASES.filter(function(c){return c.pr===k;}).map(function(c){return c.ref;});
        return o;
      }, {})`);

    for (const prod of ['PL', 'AUTO', 'HOME']) {
      page.evalIn('PROD="' + prod + '"; renderQueue();');
      const shown = rowsOf(page).map(r => r.ref);
      gt(shown.length, 0, prod + ' should have at least one case to display');
      eq(shown, byProduct[prod], prod + ' queue must show exactly its own cases');

      // and nothing from the other books
      const foreign = shown.filter(ref => !byProduct[prod].includes(ref));
      eq(foreign, [], prod + ' queue leaked cases from another product');
    }
    page.evalIn('PROD="PL"; renderQueue();');
  });

  test('the queue header names the pinned plan and policy pack of the active product', () => {
    for (const prod of ['PL', 'AUTO', 'HOME']) {
      page.evalIn('PROD="' + prod + '"; renderQueue();');
      const meta = page.json('({plan:PRODUCTS.' + prod + '.plan, pack:PRODUCTS.' + prod + '.pack, secured:PRODUCTS.' + prod + '.secured})');
      const label = page.text('#packlbl');
      includes(label, meta.plan, prod + ' queue must state the pinned plan');
      includes(label, meta.pack, prod + ' queue must state the pinned policy pack');
      if (meta.secured) includes(label, 'collateral agent active', prod + ' is secured and must say the collateral agent is in the roster');
    }
    page.evalIn('PROD="PL"; renderQueue();');
  });

  test('all nine lifecycle statuses render with a distinct pill and label (REQ-061)', () => {
    const ST = page.json('ST');
    const keys = Object.keys(ST);
    eq(keys.length, 9, 'REQ-061 defines nine lifecycle states');
    eq(new Set(keys.map(k => ST[k].k)).size, 9, 'each status needs its own pill class — colour+shape must differ');
    eq(new Set(keys.map(k => ST[k].l)).size, 9, 'each status needs its own human label; colour alone is not an encoding');

    const css = page.styleText();
    for (const k of keys) {
      includes(css, '.st.' + ST[k].k + '{', 'no stylesheet rule for status pill ' + ST[k].k);
    }

    // drive the real renderer through every state and read the pill back
    const original = page.evalIn('CASES.filter(function(c){return c.pr==="PL";})[0].st');
    const ref = page.evalIn('CASES.filter(function(c){return c.pr==="PL";})[0].ref');
    for (const k of keys) {
      page.evalIn('findCase(' + JSON.stringify(ref) + ').st=' + JSON.stringify(k) + '; filter="ALL"; renderQueue();');
      const row = rowsOf(page).find(r => r.ref === ref);
      ok(row, 'case vanished from the queue while in status ' + k);
      eq(row.status, ST[k].l, 'status ' + k + ' must render its own label');
      eq(row.statusClass, ST[k].k, 'status ' + k + ' must render its own pill class');
    }
    page.evalIn('findCase(' + JSON.stringify(ref) + ').st=' + JSON.stringify(original) + '; renderQueue();');
  });

  test('only READY cases expose a Process action (REQ-063 / STORY-091 AC1)', () => {
    page.evalIn('PROD="PL"; filter="ALL"; renderQueue();');
    const rows = rowsOf(page);
    const statuses = page.json('CASES.filter(function(c){return c.pr==="PL";}).reduce(function(o,c){o[c.ref]=c.st;return o;},{})');

    const processRows = rows.filter(r => r.action === 'Process');
    gt(processRows.length, 0, 'the fixture must contain at least one dispatchable case');

    for (const r of processRows) {
      eq(statuses[r.ref], 'READY', 'a Process button appeared on a case in status ' + statuses[r.ref] +
        ' — only DOCUMENTS_RECEIVED may be dispatched');
    }
    for (const r of rows) {
      if (statuses[r.ref] === 'READY') eq(r.action, 'Process', 'READY case ' + r.ref + ' must offer Process');
      else ok(r.action !== 'Process', 'case ' + r.ref + ' in status ' + statuses[r.ref] + ' must not offer Process');
    }
  });

  test('AWAITING cases expose Chase, never Process, and say what is outstanding', () => {
    const rows = rowsOf(page);
    const awaiting = page.json('CASES.filter(function(c){return c.pr==="PL"&&c.st==="AWAITING";}).map(function(c){return {ref:c.ref, n:(c.outstanding||[]).length};})');
    gt(awaiting.length, 0, 'the fixture must contain at least one case blocked on the applicant');

    for (const a of awaiting) {
      const row = rows.find(r => r.ref === a.ref);
      ok(row, 'awaiting case ' + a.ref + ' missing from queue');
      eq(row.action, 'Chase', 'awaiting case must offer Chase');
      ok(row.action !== 'Process', 'awaiting case must never offer Process');
      includes(row.el.textContent, 'blocked on applicant', 'the queue must say who the case is with');
      if (a.n) includes(row.el.textContent, a.n + ' items outstanding', 'and how many items are outstanding');
    }
  });

  test('queue vitals are computed from the data, not hardcoded (STORY-090 AC7)', () => {
    page.evalIn('PROD="PL"; filter="ALL"; renderQueue();');
    const expect = page.json(`(function(){
      var inP = CASES.filter(function(c){return c.pr==="PL";});
      var n = function(k){ return inP.filter(function(c){return c.st===k;}).length; };
      return {
        total: inP.filter(function(c){return ['APPROVED','DECLINED'].indexOf(c.st)<0;}).length,
        await_: n('AWAITING'), ready: n('READY'), proc: n('PROCESSING'), appr: n('APPROVAL'),
        brk: inP.filter(function(c){return c.sla && c.sla[0] > c.sla[1];}).length,
        done: inP.filter(function(c){return ['APPROVED','DECLINED','AUTO','FRAUD'].indexOf(c.st)>=0;}).length
      };
    })()`);
    eq(Number(page.text('#q-total')), expect.total, 'in-flight count');
    eq(Number(page.text('#q-await')), expect.await_, 'awaiting-documents count');
    eq(Number(page.text('#q-ready')), expect.ready, 'ready-to-process count');
    eq(Number(page.text('#q-proc')), expect.proc, 'processing-now count');
    eq(Number(page.text('#q-appr')), expect.appr, 'ready-for-approval count');
    eq(Number(page.text('#q-brk')), expect.brk, 'SLA-breached count');
    eq(Number(page.text('#q-done')), expect.done, 'decided-today count');
    gt(expect.brk, 0, 'the fixture should contain a breached case so the vital is exercised');
  });

  test('filter chips filter the queue and their counts match what they produce (REQ-066)', () => {
    page.evalIn('PROD="PL"; filter="ALL"; renderQueue();');
    const chips = page.$$('.fchip').map(b => ({ f: b.dataset.f, count: Number(b.querySelector('b').textContent) }));
    gte(chips.length, 7, 'expected a chip for ALL plus every filterable status');

    const all = chips.find(c => c.f === 'ALL');
    eq(all.count, rowsOf(page).length, 'the ALL chip count must equal the rendered row count');

    for (const chip of chips) {
      const btn = page.$$('.fchip').find(b => b.dataset.f === chip.f);
      page.click(btn);

      eq(page.evalIn('filter'), chip.f, 'clicking a chip must set the active filter');
      const pressed = page.$$('.fchip').filter(b => b.getAttribute('aria-pressed') === 'true').map(b => b.dataset.f);
      eq(pressed, [chip.f], 'exactly one chip should read as pressed');

      const rows = rowsOf(page);
      eq(rows.length, chip.count, 'the ' + chip.f + ' chip promised ' + chip.count + ' cases but rendered ' + rows.length);

      if (chip.f !== 'ALL') {
        const statuses = page.json('CASES.reduce(function(o,c){o[c.ref]=c.st;return o;},{})');
        for (const r of rows) {
          eq(statuses[r.ref], chip.f, 'filter ' + chip.f + ' leaked a case in status ' + statuses[r.ref]);
        }
      }
    }
    page.click(page.$$('.fchip').find(b => b.dataset.f === 'ALL'));
  });

  test('chasing a case records the reminder and disables the button', () => {
    page.evalIn('PROD="PL"; filter="AWAITING"; renderQueue();');
    const row = rowsOf(page)[0];
    const ref = row.ref;
    const before = page.evalIn('findCase(' + JSON.stringify(ref) + ').chase');
    const btn = row.el.querySelector('.act');
    page.click(btn);
    eq(btn.textContent, 'Sent ✓', 'the chase button must confirm it fired');
    eq(btn.disabled, true, 'and must not be re-firable without a re-render');
    const afterChase = page.evalIn('findCase(' + JSON.stringify(ref) + ').chase');
    ok(afterChase !== before, 'the case record must capture that a reminder was re-sent');
    includes(afterChase, 'Reminder re-sent', 'the chase note must state what happened');
    page.evalIn('filter="ALL"; renderQueue();');
  });

  test('dispatching several cases leaves them all live simultaneously (REQ-067)', () => {
    page.evalIn('PROD="PL"; filter="ALL"; renderQueue();');
    const ready = page.json('CASES.filter(function(c){return c.pr==="PL"&&c.st==="READY";}).map(function(c){return c.ref;})').slice(0, 3);
    gte(ready.length, 3, 'need at least three dispatchable cases to prove concurrency');

    for (const ref of ready) page.evalIn('dispatch(' + JSON.stringify(ref) + ')');

    const state = page.json('(' + JSON.stringify(ready) + ').map(function(ref){ var r=RT[ref]; var c=findCase(ref); return {ref:ref, live:!!(r&&r.live), fin:!!(r&&r.fin), st:c.st, events:r?r.tl.length:0}; })');
    for (const s of state) {
      eq(s.live, true, s.ref + ' should still be executing — dispatching a second case must not stop the first');
      eq(s.fin, false, s.ref + ' should not be finished the instant it is dispatched');
      eq(s.st, 'PROCESSING', s.ref + ' should be in PROCESSING while its agents run');
      gt(s.events, 10, s.ref + ' should have a real timeline, not an empty one');
    }

    // and each keeps its own independent runtime
    const refsInRT = page.json('Object.keys(RT)');
    for (const ref of ready) includes(refsInRT, ref, 'each dispatched case needs its own runtime entry');
    const distinct = page.evalIn('(function(){var a=' + JSON.stringify(ready) + '.map(function(r){return RT[r];}); return new Set(a).size;})()');
    eq(distinct, ready.length, 'dispatched cases must not share a runtime object');

    // the queue reflects all three as live without opening any of them
    page.evalIn('open=null; go("queue");');
    const processing = rowsOf(page).filter(r => r.statusClass === 's-proc').map(r => r.ref);
    for (const ref of ready) includes(processing, ref, 'the queue must show ' + ref + ' as processing without the officer sitting in it');
  });

  test('no errors were produced by any queue interaction', () => {
    const problems = page.errors.map(e => e.type + ': ' + e.message);
    eq(problems.length, 0, 'queue interactions produced errors:\n         ' + problems.join('\n         '));
  });

  after(() => page && page.close());
});

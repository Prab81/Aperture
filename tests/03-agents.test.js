'use strict';
/* 03 — Agent orchestration.
   REQ-004 concurrency where the DAG allows · REQ-010 orchestrator decides
   decision-readiness · REQ-044 per-case confidence · REQ-064 auto-decline.
   Also the product-as-roster-delta claim: secured products add `collat`
   to the same graph rather than forking the engine. */

const { suite, test, after, loadPage, runCase, eq, ok, gt, gte, includes } = require('./harness');

const PHASE2 = ['ident', 'bureau', 'docoll', 'bank'];

/* Reduce a generated timeline to per-agent [startBeat, doneBeat] windows plus
   the flat event list, so scheduling can be asserted independently of the DOM. */
function windows(page, ref) {
  return page.json(`(function(){
    var c = findCase(${JSON.stringify(ref)});
    var tl = buildTimeline(c), w = {};
    tl.forEach(function(e, i){
      var beat = e[0], id = e[1], kind = e[2];
      if (kind === 'start') w[id] = {start: beat, startIdx: i};
      else if (kind === 'done' && w[id]) { w[id].done = beat; w[id].doneIdx = i; }
    });
    return {windows: w, events: tl.map(function(e){ return {beat:e[0], id:e[1], kind:e[2]}; })};
  })()`);
}

suite('03 · agent orchestration', () => {
  let page;

  test('the dependency graph is acyclic and every edge resolves to a real agent', async () => {
    page = await loadPage();
    const g = page.json(`(function(){
      return ['PL','AUTO'].reduce(function(o,pr){
        o[pr] = {roster: roster(pr).map(function(a){return a.id;}),
                 deps: depsOf(pr), edges: edgesOf(pr), order: orderOf(pr)};
        return o;
      }, {});
    })()`);

    for (const pr of ['PL', 'AUTO']) {
      const { roster, deps, edges, order } = g[pr];
      for (const [from, to] of edges) {
        includes(roster, from, pr + ': edge source ' + from + ' is not in the roster');
        includes(roster, to, pr + ': edge target ' + to + ' is not in the roster');
      }
      // topological check against the declared execution order
      for (const id of Object.keys(deps)) {
        for (const d of deps[id]) {
          gt(order.indexOf(id), order.indexOf(d),
            pr + ': ' + id + ' depends on ' + d + ' but is not ordered after it — the DAG would deadlock');
        }
      }
    }
  });

  test('the four phase-2 agents all start after intake completes (REQ-004)', () => {
    const { windows: w } = windows(page, 'AP-2026-04871');
    ok(w.intake && w.intake.done != null, 'intake must have a completion beat');
    for (const id of PHASE2) {
      ok(w[id], 'phase-2 agent ' + id + ' never started');
      gt(w[id].start, w.intake.done,
        id + ' started at beat ' + w[id].start + ' but intake only completed at ' + w.intake.done +
        ' — evidence acquisition must not begin before intake is done');
    }
  });

  test('the four phase-2 agents have overlapping execution windows — the concurrency proof', () => {
    const { windows: w } = windows(page, 'AP-2026-04871');
    const latestStart = Math.max(...PHASE2.map(id => w[id].start));
    const earliestEnd = Math.min(...PHASE2.map(id => w[id].done));

    gt(earliestEnd, latestStart,
      'phase-2 agents are running serially, not concurrently: the last one starts at beat ' + latestStart +
      ' but the first one already finished at ' + earliestEnd + ' (REQ-004)');

    // every pair must genuinely overlap, not merely abut
    for (let i = 0; i < PHASE2.length; i++) {
      for (let j = i + 1; j < PHASE2.length; j++) {
        const a = w[PHASE2[i]], b = w[PHASE2[j]];
        const overlap = Math.min(a.done, b.done) - Math.max(a.start, b.start);
        gt(overlap, 0, PHASE2[i] + ' and ' + PHASE2[j] + ' do not overlap in time (' +
          PHASE2[i] + ' ' + a.start + '→' + a.done + ', ' + PHASE2[j] + ' ' + b.start + '→' + b.done + ')');
      }
    }
  });

  test('phase-2 agents genuinely interleave in the event log, not just on paper', () => {
    const { windows: w, events } = windows(page, 'AP-2026-04871');
    for (const id of PHASE2) {
      const others = events
        .slice(w[id].startIdx + 1, w[id].doneIdx)
        .filter(e => PHASE2.includes(e.id) && e.id !== id);
      gt(others.length, 0,
        'no other phase-2 agent emitted an event while ' + id + ' was running — ' +
        'the event log would show a serial machine to a buyer watching the demo');
    }
  });

  test('dependants wait: income, fraud, serv, risk and memo start after their inputs finish', () => {
    const { windows: w } = windows(page, 'AP-2026-04871');
    const deps = page.json('depsOf("PL")');
    for (const id of Object.keys(deps)) {
      if (!w[id]) continue;
      for (const d of deps[id]) {
        if (!w[d]) continue;
        gt(w[id].start, w[d].done,
          id + ' started at ' + w[id].start + ' but its dependency ' + d + ' only completed at ' + w[d].done);
      }
    }
  });

  test('every seeded case reaches its documented terminal state', () => {
    const refs = page.json(`CASES.filter(function(c){return c.ag && c.out;}).map(function(c){
      return {ref:c.ref, pr:c.pr, end:c.out.end, verdict:c.out.v};})`);
    gte(refs.length, 12, 'expected the full seeded scenario set');

    for (const c of refs) {
      const r = runCase(page, c.ref);
      eq(r.st, c.end, c.ref + ' (' + c.verdict + ') should terminate at ' + c.end + ' but landed in ' + r.st);
    }
  });

  test('agents-complete count equals roster length + 1 for every completed case', () => {
    const results = page.json(`CASES.filter(function(c){return c.ag && c.out && !c.auto && !RT[c.ref+'__x'];})
      .map(function(c){ var r=RT[c.ref];
        return {ref:c.ref, pr:c.pr, done: r?r.V.ag:-1, expected: roster(c.pr).length + 1, auto: !!c.auto}; })`);

    for (const r of results.filter(r => !r.auto)) {
      eq(r.done, r.expected, r.ref + ' (' + r.pr + ') reported ' + r.done + ' of ' + r.expected +
        ' agents complete — the roster count and the completion count must agree');
    }
  });

  test('every completed case emits findings, each carrying at least one evidence ref', () => {
    const results = page.json(`CASES.filter(function(c){return c.ag && c.out;}).map(function(c){
      var r = RT[c.ref];
      var findings = [];
      Object.keys(r.ag).forEach(function(k){ r.ag[k].find.forEach(function(f){ findings.push(f); }); });
      return {ref:c.ref, fi:r.V.fi, ee:r.V.ee,
              unsourced: findings.filter(function(f){ return !f.r; }).map(function(f){ return f.t; })};})`);

    for (const r of results) {
      gt(r.fi, 0, r.ref + ' produced no findings at all');
      gt(r.ee, 0, r.ref + ' produced no evidence references');
      gte(r.ee, r.fi, r.ref + ' has fewer evidence refs (' + r.ee + ') than findings (' + r.fi + ')');
      eq(r.unsourced, [], r.ref + ' has findings with no evidence reference — TEST_SCENARIOS requires ' +
        'zero findings with an empty evidence list, and the inspector claims "the runtime rejects any that does not"');
    }
  });

  /* KNOWN DEFECT — see tests/README.md.
     apply() increments the External-calls vital only on activity ('a') events
     whose text matches /DVS|bureau|credit file|CDR|screening|AFSA|register/i.
     Cases that record their register queries as findings, or word them
     differently ("Ordering title search — Land Use Victoria", "Checking NEVDIS
     write-off and theft status"), report zero external calls despite citing
     search certificates in the memo. */
  test('the External-calls vital counts the register queries a case actually made', () => {
    const results = page.json(`CASES.filter(function(c){return c.ag && c.out;}).map(function(c){
      var r = RT[c.ref], txt = JSON.stringify(c.ag);
      var registers = ['DVS','Equifax','PPSR','NEVDIS','AFSA','CDR','title search','Redbook','corelogic','Helia'];
      var cited = registers.filter(function(k){ return txt.toLowerCase().indexOf(k.toLowerCase()) >= 0; });
      return {ref:c.ref, pr:c.pr, ex:r.V.ex, cited:cited};})`);

    const wrong = results.filter(r => r.cited.length > 0 && r.ex === 0);
    eq(wrong.map(r => r.ref + ' (' + r.pr + ') cites ' + r.cited.join(', ') + ' but reports 0 external calls'), [],
      'the External-calls vital under-reports: these cases queried external registers but the counter stayed at zero');
  });

  test('cases with a conflict register raise conflicts during execution (REQ-043)', () => {
    const results = page.json(`CASES.filter(function(c){return c.ag && c.out && (c.out.cflicts||[]).length;})
      .map(function(c){ return {ref:c.ref, runtime: RT[c.ref].V.cf, declared: c.out.cflicts.length}; })`);
    gt(results.length, 0, 'the fixture must include cases with conflicts');
    for (const r of results) {
      gt(r.runtime, 0, r.ref + ' declares ' + r.declared + ' conflicts in its memo but raised none at runtime — ' +
        'the register would be disconnected from the agents that found them');
    }
  });

  test('secured products insert the collateral node — 14 agents, not 13', () => {
    const sizes = page.json(`({PL: roster('PL').length, AUTO: roster('AUTO').length, HOME: roster('HOME').length,
      SME: roster('SME').length,
      plIds: roster('PL').map(function(a){return a.id;}),
      autoIds: roster('AUTO').map(function(a){return a.id;})})`);
    // 13 = orchestrator + 11 specialists + the human decision node.
    eq(sizes.PL, 13, 'the unsecured roster is 13 nodes including the orchestrator');
    eq(sizes.AUTO, 14, 'a secured product adds exactly one agent');
    eq(sizes.HOME, 14, 'residential mortgage is secured too');
    ok(!sizes.plIds.includes('collat'), 'the unsecured roster must not carry a collateral agent');
    includes(sizes.autoIds, 'collat', 'the secured roster must carry the collateral agent');

    // it is a delta, not a fork: everything else is identical and in the same order
    eq(sizes.autoIds.filter(id => id !== 'collat'), sizes.plIds,
      'the secured roster must be the unsecured roster plus collat — anything else is a forked engine');
  });

  test('the collateral node renders in the graph and produces findings', () => {
    page.evalIn('PROD="AUTO"; go("queue");');
    runCase(page, 'AP-2026-05012');
    page.evalIn('openCase("AP-2026-05012","proc")');

    const nodes = page.$$('#grid .node').map(n => n.id);
    eq(nodes.length, 14, 'the secured graph must draw 14 agent nodes');
    includes(nodes, 'n-collat', 'the collateral agent must appear in the graph');

    const collat = page.json('({findings: RT["AP-2026-05012"].ag.collat.find.length, state: RT["AP-2026-05012"].ag.collat.s})');
    eq(collat.state, 'done', 'the collateral agent must complete');
    gt(collat.findings, 3, 'the collateral agent must actually do work — valuation, PPSR, NEVDIS, LVR');

    const inspectorSources = page.json('RT["AP-2026-05012"].ag.collat.find.map(function(f){return f.r;})');
    for (const src of inspectorSources) ok(src && src.length, 'every collateral finding needs an evidence reference');
    includes(inspectorSources.join(' '), 'ppsr:', 'a secured vehicle case must cite a PPSR search');
    includes(inspectorSources.join(' '), 'nevdis:', 'a secured vehicle case must cite a NEVDIS status check');
  });

  test('secured edges wire the collateral node into serv, fraud and risk', () => {
    const edges = page.json('edgesOf("AUTO").filter(function(e){return e[0]==="collat"||e[1]==="collat";})');
    const targets = edges.filter(e => e[0] === 'collat').map(e => e[1]).sort();
    const sources = edges.filter(e => e[1] === 'collat').map(e => e[0]);
    eq(sources, ['intake'], 'collateral work starts once intake has parsed the application');
    eq(targets, ['fraud', 'risk', 'serv'], 'collateral findings must feed adjudication, fraud and scoring');
  });

  test('drawing the graph produces real edge geometry, one path per declared edge', () => {
    page.evalIn('drawEdges(findCase("AP-2026-05012"))');
    const paths = page.$$('#edges path');
    const declared = page.json('edgesOf("AUTO").length');
    eq(paths.length, declared, 'every declared dependency must be drawn — ' + declared + ' edges expected');
    for (const p of paths) {
      const d = p.getAttribute('d') || '';
      ok(/^M[\d.-]+,[\d.-]+ C/.test(d), 'edge path is not a real cubic curve: ' + d);
      ok(!/NaN/.test(d), 'edge path contains NaN geometry: ' + d);
    }
    // completed graph: every edge should be rendered in its "done" colour
    const done = paths.filter(p => (p.getAttribute('stroke') || '').includes('edge-done'));
    eq(done.length, declared, 'once every agent has completed, all edges should show as traversed');
  });

  test('auto-decline dispatches exactly one agent and marks the rest not-run (REQ-064)', () => {
    page.evalIn('PROD="PL"; go("queue");');
    const r = runCase(page, 'AP-2026-04941');
    eq(r.st, 'AUTO', 'a hard knockout must terminate the case at AUTO_DECLINED');
    // Two nodes run: the orchestrator, which is the thing that decides NOT to
    // dispatch, and intake, where the knockout is evaluated. The requirement is
    // about specialist agent cost, and that is still exactly one.
    eq(r.agentsDone, 2, 'auto-decline must consume the orchestrator plus intake, not a full roster');

    const states = page.json(`(function(){
      var st = RT["AP-2026-04941"].ag, o = {};
      Object.keys(st).forEach(function(k){ o[k] = st[k].s; });
      return o;
    })()`);
    eq(states.intake, 'done', 'intake runs — it is where the knockout is evaluated');
    eq(states.orch, 'done', 'the orchestrator runs — withholding dispatch is its decision to make');
    const skipped = Object.keys(states).filter(k => states[k] === 'skip');
    const rosterSize = page.json('roster("PL").length');
    eq(skipped.length, rosterSize - 2, 'every agent other than the orchestrator and intake must be marked not-run');
    ok(!skipped.includes('intake'), 'intake must not be marked as skipped');
    ok(!skipped.includes('orch'), 'the orchestrator must not be marked as skipped');

    // and the case is still fully auditable
    const findings = page.json('RT["AP-2026-04941"].ag.intake.find.map(function(f){return f.t;})');
    includes(findings.join(' | '), 'Adverse action reasons generated',
      'RG 271 adverse action reasons must still be produced for an auto-decline (STORY-092 AC3)');
  });

  test('the auto-declined case never enters the credit officer action queue (STORY-092 AC4)', () => {
    page.evalIn('PROD="PL"; filter="APPROVAL"; renderQueue();');
    const refs = page.$$('#qbody tr.qrow .ref').map(e => e.textContent);
    ok(!refs.includes('AP-2026-04941'), 'an auto-declined case must not appear in the ready-for-approval view');
    page.evalIn('filter="AUTO"; renderQueue();');
    const autoRefs = page.$$('#qbody tr.qrow .ref').map(e => e.textContent);
    includes(autoRefs, 'AP-2026-04941', 'but it must remain visible and reviewable under its own filter');
    page.evalIn('filter="ALL"; renderQueue();');
  });

  test('no errors were produced by any agent execution', () => {
    const problems = page.errors.map(e => e.type + ': ' + e.message);
    eq(problems.length, 0, 'agent execution produced errors:\n         ' + problems.join('\n         '));
  });

  after(() => page && page.close());
});

'use strict';
/* 01 — Boot integrity, landing screen, product catalogue, theme tokens.
   Covers: REQ-090 (product selector as entry point), NREQ accessibility of
   both themes, and the basic "does it load clean" gate every other suite
   depends on. */

const { suite, test, after, loadPage, eq, ok, gt, includes } = require('./harness');

suite('01 · boot', () => {
  let page;

  test('the page boots with zero jsdom errors and zero console errors', async () => {
    page = await loadPage();
    const problems = page.errors.map(e => e.type + ': ' + e.message);
    eq(problems.length, 0, 'expected a clean boot, but the page reported errors:\n         ' +
      problems.join('\n         '));
  });

  test('all four script blocks executed — engine globals are reachable', () => {
    const missing = page.evalIn(`
      ['CASES','PRODUCTS','PROD','RT','BUNDLES','RULES','CANDIDATES','AGENTS','ST',
       'findCase','rt','apply','buildTimeline','roster','dispatch','openCase',
       'renderQueue','renderDocs','renderDecision','renderRules','renderProducts',
       'renderNew','renderPortal','synth','verdictOf','go']
        .filter(function(n){ try { return typeof eval(n) === 'undefined'; } catch(e){ return true; } })
    `);
    eq(Array.from(missing), [], 'these globals were not defined by the page scripts');
  });

  test('the product selector is the landing screen, not the queue', () => {
    const on = page.$$('.screen').filter(s => s.classList.contains('on')).map(s => s.id);
    eq(on, ['sc-prod'], 'exactly one screen should be visible on load, and it should be the product selector');
    eq(page.$('#sc-queue').classList.contains('on'), false, 'the work queue must not be the entry point (REQ-040 revised)');
    const selected = page.$$('.nv').filter(b => b.getAttribute('aria-selected') === 'true').map(b => b.dataset.nv);
    eq(selected, ['prod'], 'the Products nav tab should be the selected one on load');
  });

  test('four product cards render, exactly one of them disabled', () => {
    const cards = page.$$('#sc-prod .pcard');
    eq(cards.length, 4, 'expected one card per product in PRODUCTS');

    const products = page.json('Object.entries(PRODUCTS).map(function(e){return {k:e[0],n:e[1].n,live:e[1].live};})');
    eq(cards.length, products.length, 'card count must track the PRODUCTS catalogue');

    const disabled = cards.filter(c => c.disabled);
    eq(disabled.length, 1, 'exactly one product should be shown as not yet live');
    eq(disabled[0].dataset.p, 'SME', 'Business Lending is the product whose policy pack is in development');
    ok(disabled[0].classList.contains('off'), 'the disabled card must also be styled as unavailable, not disabled-but-identical');

    // every live card is enabled and carries the product's own copy
    for (const p of products.filter(p => p.live)) {
      const card = cards.find(c => c.dataset.p === p.k);
      ok(card, 'no card rendered for live product ' + p.k);
      eq(card.disabled, false, p.k + ' is live and must be clickable');
      includes(card.textContent, p.n, 'card for ' + p.k + ' should name the product');
    }
  });

  test('product cards report per-product case counts that match the data', () => {
    const expected = page.json(`
      Object.keys(PRODUCTS).map(function(k){
        var cs = CASES.filter(function(c){return c.pr===k;});
        return {k:k, total:cs.length,
                ready:cs.filter(function(c){return c.st==='READY';}).length,
                appr:cs.filter(function(c){return c.st==='APPROVAL';}).length};
      })`);
    for (const e of expected) {
      const card = page.$$('#sc-prod .pcard').find(c => c.dataset.p === e.k);
      const nums = Array.from(card.querySelectorAll('.pm b')).map(b => Number(b.textContent));
      eq(nums.slice(0, 3), [e.total, e.ready, e.appr],
        'in-flight / ready / to-decide counts on the ' + e.k + ' card must be derived from CASES');
    }
  });

  test('both themes define every state colour — 4 declarations each', () => {
    const css = page.styleText();
    const tokens = ['--run-bg', '--wait-bg', '--done-bg', '--flag-bg', '--edge-live', '--edge-done'];
    for (const t of tokens) {
      const declarations = css.match(new RegExp(t.replace(/[-]/g, '\\-') + '\\s*:', 'g')) || [];
      eq(declarations.length, 4,
        t + ' must be declared once per theme block (:root, @media light, [data-theme=light], [data-theme=dark]) — ' +
        'a missing declaration means one theme falls back to an undefined colour');
    }
  });

  test('the theme toggle actually flips the document theme attribute', () => {
    const root = page.document.documentElement;
    const before = root.getAttribute('data-theme');
    page.click(page.$('#thm'));
    const after1 = root.getAttribute('data-theme');
    ok(after1 === 'dark' || after1 === 'light', 'toggle must set an explicit theme, got ' + after1);
    ok(after1 !== before, 'the first toggle must change the theme');
    page.click(page.$('#thm'));
    ok(root.getAttribute('data-theme') !== after1, 'the toggle must be reversible');
  });

  test('selecting a live product navigates to that product\'s queue', () => {
    const auto = page.$$('#sc-prod .pcard').find(c => c.dataset.p === 'AUTO');
    page.click(auto);
    eq(page.evalIn('PROD'), 'AUTO', 'clicking a product card must pin the active product');
    ok(page.$('#sc-queue').classList.contains('on'), 'and land the officer on that product\'s work queue');
    includes(page.text('#prodchip'), 'Vehicle & Asset Finance', 'the queue must state which book is open');
    page.evalIn('PROD="PL"; go("prod");');
  });

  test('no errors accumulated across boot and navigation', () => {
    const problems = page.errors.map(e => e.type + ': ' + e.message);
    eq(problems.length, 0, 'interaction produced errors:\n         ' + problems.join('\n         '));
  });

  after(() => page && page.close());
});

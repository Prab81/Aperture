'use strict';
/* 10 — Offerings, entitlement and bundling.
   REQ-100 independent product lines · REQ-101 entitlement enforced at runtime
   · REQ-102 count-based bundling · REQ-103 entitlement never destroys data.
   STORY-146 · STORY-147 · STORY-148.

   The commercial claim being defended here is "four independently licensed
   books, each of which stands alone". That is only true if the code enforces
   it, so these tests attack the claim rather than the rendering. */

const { suite, test, loadPage, eq, ok, includes } = require('./harness');

const cardFor = (page, k) => page.$$('#sc-prod .pcard').find(c => c.dataset.p === k);
const setLic = (page, keys) =>
  page.evalIn('LIC.clear(); ' + JSON.stringify(keys) + '.forEach(function(k){LIC.add(k);});');

suite('10 · licensing & entitlement', () => {
  let page;

  test('every product line has an offering, and the two are distinct objects', async () => {
    page = await loadPage();
    const prods = page.json('Object.keys(PRODUCTS)');
    const offers = page.json('Object.keys(OFFERINGS)');
    eq(offers, prods, 'every product must be sellable — OFFERINGS must cover PRODUCTS exactly');

    // A product is what a borrower applies for; an offering is what a lender
    // buys. If they were the same object the model could not later hold two
    // products under one line.
    const skus = page.json('Object.values(OFFERINGS).map(function(o){return o.sku;})');
    eq(new Set(skus).size, skus.length, 'every line needs its own SKU code');
    for (const s of skus) ok(/^APX-[A-Z]{2,3}$/.test(s), 'malformed SKU: ' + s);
  });

  test('all four lines are licensed by default, and licensing is separate from readiness', () => {
    eq(page.json('[...LIC].sort()'), ['AUTO', 'HOME', 'PL', 'SME'], 'default tenant licenses every line');

    // SME is bought but not built. Those are different states and the model
    // must keep them apart, or "not licensed" and "not finished" become the
    // same message to a buyer.
    eq(page.evalIn('licensed("SME")'), true, 'Business Loans is licensed');
    eq(page.evalIn('PRODUCTS.SME.live'), 0, 'but its policy pack is not built');
    eq(page.evalIn('enabled("SME")'), false, 'so it cannot be opened');
    eq(page.evalIn('enabled("PL")'), true, 'a licensed, built line is openable');
  });

  test('each line stands alone — no line is a prerequisite for any other', () => {
    for (const k of ['PL', 'AUTO', 'HOME']) {
      setLic(page, [k]);
      eq(page.evalIn('enabled(' + JSON.stringify(k) + ')'), true,
        k + ' must be fully workable as the only licensed line');
      eq(page.evalIn('roster(' + JSON.stringify(k) + ').length'), k === 'PL' ? 13 : 14,
        k + ' must get its complete agent roster when licensed alone');
      page.evalIn('PROD=' + JSON.stringify(k) + '; go("queue");');
      ok(page.$('#sc-queue').classList.contains('on'), k + ' alone must still reach its work queue');
    }
    setLic(page, ['PL', 'AUTO', 'HOME', 'SME']);
  });

  test('an unlicensed book is absent from the floor; an unbuilt one is shown disabled', () => {
    setLic(page, ['PL', 'SME']);
    page.evalIn('go("prod")');

    // Absent, not locked. An officer sees their own shop; a row of padlocks
    // is a sales pitch aimed at someone who cannot act on it.
    eq(cardFor(page, 'AUTO'), undefined, 'an unlicensed line must not appear on the origination floor');
    eq(cardFor(page, 'HOME'), undefined, 'nor must any other unlicensed line');
    eq(page.$$('#sc-prod .pcard').length, 2, 'exactly the licensed books should render');

    const sme = cardFor(page, 'SME'), pl = cardFor(page, 'PL');
    ok(sme, 'a licensed but unbuilt line is still shown — it was paid for');
    eq(sme.disabled, true, 'but it cannot be opened');
    ok(sme.classList.contains('off'), 'and is styled as unavailable');
    includes(sme.textContent, 'pack in development', 'stating the delivery reason, not a commercial one');

    eq(pl.disabled, false, 'the licensed, built line stays open');
    setLic(page, ['PL', 'AUTO', 'HOME', 'SME']);
  });

  test('a tile is the same size whether one book is licensed or four', () => {
    // jsdom has no layout engine, so this asserts the mechanism rather than
    // the pixels: auto-fit collapses empty tracks and lets a lone tile stretch
    // across the whole row, which is what a single-book lender saw.
    // Measured in a real browser at 1440px: 273px per tile at 1, 2 and 4 books.
    const css = page.styleText();
    const rule = (css.match(/\.pcards\{[^}]*\}/) || [''])[0];
    ok(rule, '.pcards rule not found');
    ok(rule.includes('auto-fill'),
      '.pcards must use auto-fill so tiles keep their width when few are licensed — got: ' + rule);
    ok(!rule.includes('auto-fit'),
      '.pcards must not use auto-fit; it collapses empty tracks and stretches a lone tile');
  });

  test('the full catalogue stays visible on the Licensing screen', () => {
    // Hiding unlicensed books from the floor must not hide them from the
    // person deciding what to buy, or nothing could ever be licensed.
    setLic(page, ['PL']);
    page.evalIn('go("lic")');
    eq(page.$$('[data-lic]').length, 4, 'every line must remain listed and re-licensable');
    page.evalIn('go("prod")');
    eq(page.$$('#sc-prod .pcard').length, 1, 'while the floor shows only the licensed one');
    setLic(page, ['PL', 'AUTO', 'HOME', 'SME']);
  });

  test('unlicensing the pinned book moves the officer rather than stranding them', () => {
    page.evalIn('PROD="AUTO"; go("lic");');
    page.click(page.$$('[data-lic]').find(b => b.dataset.lic === 'AUTO'));
    eq(page.evalIn('LIC.has("AUTO")'), false, 'the toggle must actually revoke the line');
    ok(page.evalIn('enabled(PROD)'), 'the officer must be left in a book they can work, not on a dead queue');
    page.click(page.$$('[data-lic]').find(b => b.dataset.lic === 'AUTO'));
    eq(page.evalIn('LIC.has("AUTO")'), true, 'and re-licensing must restore it');
  });

  test('revoking a line never destroys its cases (REQ-103)', () => {
    const before = page.json('CASES.filter(function(c){return c.pr==="HOME";}).map(function(c){return c.ref;})');
    ok(before.length > 0, 'fixture check: HOME has cases');
    setLic(page, ['PL']);
    const during = page.json('CASES.filter(function(c){return c.pr==="HOME";}).map(function(c){return c.ref;})');
    eq(during, before, 'an entitlement lapse must leave the lender\'s data untouched');
    setLic(page, ['PL', 'AUTO', 'HOME', 'SME']);
  });

  test('bundling discounts on count, and leaves no combination without a benefit', () => {
    const keys = ['PL', 'AUTO', 'HOME', 'SME'];
    const combos = [];
    for (let m = 1; m < 16; m++) combos.push(keys.filter((_, i) => m & (1 << i)));

    for (const c of combos) {
      const q = page.json('quote(new Set(' + JSON.stringify(c) + '))');
      const list = c.reduce((s, k) => s + page.json('OFFERINGS.' + k + '.list'), 0);
      eq(q.list, list, 'list total for ' + c.join('+') + ' must be the sum of its lines');

      const expected = c.length >= 4 ? 0.25 : c.length >= 3 ? 0.18 : c.length >= 2 ? 0.12 : 0;
      eq(q.disc, Math.round(list * expected), c.join('+') + ' must discount on line count');
      eq(q.payable, q.list - q.disc, 'payable must reconcile to list minus discount');

      // The reason count beat a combination matrix: every multi-line
      // selection must benefit, including the ones nobody thought to name.
      if (c.length > 1) ok(q.disc > 0, c.join('+') + ' drew no discount — a hole in the pricing model');
    }
  });

  test('a bundle is never dearer than the lines bought separately', () => {
    const keys = ['PL', 'AUTO', 'HOME', 'SME'];
    for (let m = 1; m < 16; m++) {
      const c = keys.filter((_, i) => m & (1 << i));
      const q = page.json('quote(new Set(' + JSON.stringify(c) + '))');
      const apart = c.reduce((s, k) => s + page.json('quote(new Set(["' + k + '"])).payable'), 0);
      ok(q.payable <= apart,
        c.join('+') + ' costs ' + q.payable + ' bundled but ' + apart + ' separately — bundling must never penalise');
    }
  });

  test('recognised combinations are labelled, unnamed ones still price', () => {
    eq(page.json('quote(new Set(["PL","AUTO","HOME","SME"])).label'), 'Full Origination Suite');
    eq(page.json('quote(new Set(["AUTO","HOME"])).label'), 'Secured Portfolio');
    eq(page.json('quote(new Set(["PL"])).label'), 'Single line');
    // The combination that had no home under the old matrix.
    eq(page.json('quote(new Set(["PL","HOME"])).label'), '2-line bundle',
      'an unnamed pair must still be priced and described');
  });

  test('the licence cannot be emptied — at least one line must remain', () => {
    setLic(page, ['PL']);
    page.evalIn('go("lic")');
    const tog = page.$$('[data-lic]').find(b => b.dataset.lic === 'PL');
    eq(tog.disabled, true, 'the last remaining line must not be revocable');
    page.click(tog);
    eq(page.evalIn('LIC.size'), 1, 'clicking it anyway must not empty the licence');
    setLic(page, ['PL', 'AUTO', 'HOME', 'SME']);
  });

  test('a product card\'s accessible name starts with its visible name (WCAG 2.5.3)', () => {
    // The offering name and the product name are close but not identical
    // (the offering is the plural book, the product is singular). If the
    // visible one, voice control cannot address the card at all.
    setLic(page, ['PL', 'AUTO', 'HOME', 'SME']);
    page.evalIn('go("prod")');
    for (const c of page.$$('#sc-prod .pcard')) {
      const visible = page.evalIn('PRODUCTS[' + JSON.stringify(c.dataset.p) + '].n');
      const label = c.getAttribute('aria-label') || '';
      ok(label.startsWith(visible),
        c.dataset.p + ': accessible name "' + label + '" must begin with the visible name "' + visible + '"');
    }
    setLic(page, ['PL', 'AUTO', 'HOME', 'SME']);
  });

  test('the licensing screen is reachable, labelled and keyboard-operable', () => {
    page.evalIn('go("lic")');
    ok(page.$('#sc-lic').classList.contains('on'), 'the Licensing screen must render');
    const selected = page.$$('.nv').filter(b => b.getAttribute('aria-selected') === 'true').map(b => b.dataset.nv);
    eq(selected, ['lic'], 'its nav tab must be the selected one');

    for (const b of page.$$('[data-lic]')) {
      eq(b.getAttribute('role'), 'switch', 'an entitlement toggle must expose switch semantics');
      const k = b.dataset.lic;
      eq(b.getAttribute('aria-checked'), String(page.evalIn('LIC.has(' + JSON.stringify(k) + ')')),
        'aria-checked must track the actual entitlement for ' + k);
      ok((b.getAttribute('aria-label') || '').length > 0, 'a toggle with no label is unusable by screen reader');
    }
    page.evalIn('PROD="PL"; go("prod");');
  });
});

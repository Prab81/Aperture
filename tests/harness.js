'use strict';
/* ═══════════════════════════════════════════════════════════════════════
   Aperture test harness — zero dependencies beyond jsdom.

   Provides:
     suite(name, fn) / test(name, fn) / after(fn)   — collection + ordered run
     eq · ok · gt · gte · includes · throws          — assertions
     loadPage()                                      — boot the mock in jsdom
     runCase(page, ref)                              — drive a case to completion
     runAll() / summary()                            — used by run.js
   ═══════════════════════════════════════════════════════════════════════ */

const fs = require('fs');
const path = require('path');
const { JSDOM, VirtualConsole } = require('jsdom');

const ROOT = path.resolve(__dirname, '..');
const PAGE_PATH = path.join(ROOT, 'mocks', 'aperture-console.html');

/* ── colour ───────────────────────────────────────────────────────────── */
const PLAIN = !!process.env.NO_COLOR;
const wrap = (code, s) => (PLAIN ? s : '[' + code + 'm' + s + '[0m');
const green = s => wrap(32, s);
const red = s => wrap(31, s);
const yellow = s => wrap(33, s);
const cyan = s => wrap(36, s);
const dim = s => wrap(90, s);
const bold = s => wrap(1, s);

/* ── assertions ───────────────────────────────────────────────────────── */
class AssertionError extends Error {}

function fmt(v) {
  if (typeof v === 'string') return JSON.stringify(v);
  if (v && typeof v === 'object') {
    try { return JSON.stringify(v); } catch { return String(v); }
  }
  return String(v);
}

function fail(msg, detail) {
  throw new AssertionError(msg + (detail ? '\n         ' + detail : ''));
}

function eq(actual, expected, msg) {
  const a = actual, e = expected;
  const same = (a && typeof a === 'object') || (e && typeof e === 'object')
    ? JSON.stringify(a) === JSON.stringify(e)
    : Object.is(a, e);
  if (!same) fail(msg || 'values differ', 'expected ' + fmt(e) + '\n         actual   ' + fmt(a));
  return true;
}

function ok(value, msg) {
  if (!value) fail(msg || 'expected a truthy value', 'got ' + fmt(value));
  return true;
}

function gt(actual, bound, msg) {
  if (!(actual > bound)) fail(msg || 'expected greater than', fmt(actual) + ' is not > ' + fmt(bound));
  return true;
}

function gte(actual, bound, msg) {
  if (!(actual >= bound)) fail(msg || 'expected at least', fmt(actual) + ' is not >= ' + fmt(bound));
  return true;
}

function includes(haystack, needle, msg) {
  const has = Array.isArray(haystack) ? haystack.includes(needle) : String(haystack).includes(needle);
  if (!has) {
    const shown = Array.isArray(haystack)
      ? fmt(haystack.slice(0, 12))
      : JSON.stringify(String(haystack).slice(0, 400));
    fail(msg || 'expected to contain ' + fmt(needle), 'in ' + shown);
  }
  return true;
}

function throws(fn, msg) {
  let threw = false;
  try { fn(); } catch { threw = true; }
  if (!threw) fail(msg || 'expected the call to throw, but it returned normally');
  return true;
}

function near(actual, expected, tolerance, msg) {
  if (!(Math.abs(actual - expected) <= tolerance)) {
    fail(msg || 'value outside tolerance',
      'expected ' + fmt(expected) + ' ±' + tolerance + '\n         actual   ' + fmt(actual) +
      '\n         delta    ' + Math.abs(actual - expected).toFixed(6));
  }
  return true;
}

/* ── page boot ────────────────────────────────────────────────────────── */

/* jsdom has no layout engine: every getBoundingClientRect() returns zeroes,
   which makes drawEdges() bail on `if(!box.width)return` and leaves the SVG
   empty. Stub a plausible grid layout so edge geometry is actually exercised. */
function installLayoutStub(window) {
  const NODE_W = 200, NODE_H = 90, COL = 240, ROW = 112;
  window.Element.prototype.getBoundingClientRect = function () {
    const rect = (left, top, width, height) => ({
      x: left, y: top, left, top, width, height,
      right: left + width, bottom: top + height,
      toJSON() { return this; }
    });
    if (this.id === 'edges' || (this.classList && this.classList.contains('grid'))) {
      return rect(0, 0, 1280, 560);
    }
    if (this.classList && this.classList.contains('node')) {
      const col = parseInt(this.style.gridColumn, 10) || 1;
      const row = parseInt(this.style.gridRow, 10) || 1;
      return rect((col - 1) * COL + 8, (row - 1) * ROW + 8, NODE_W, NODE_H);
    }
    if (this.tagName === 'BODY' || this.tagName === 'HTML') return rect(0, 0, 1280, 2400);
    return rect(0, 0, 320, 24);
  };
  if (!window.Element.prototype.scrollIntoView) {
    window.Element.prototype.scrollIntoView = function () {};
  }
}

/* jsdom implements no media-query engine, so window.matchMedia is absent.
   The mock uses it legitimately (theme toggle). Supply a minimal, standards-
   shaped implementation defaulting to a dark-preference environment. */
function installMatchMedia(window, prefersDark = true) {
  if (window.matchMedia) return;
  window.matchMedia = function (query) {
    const q = String(query);
    let matches = false;
    if (/prefers-color-scheme\s*:\s*dark/.test(q)) matches = prefersDark;
    else if (/prefers-color-scheme\s*:\s*light/.test(q)) matches = !prefersDark;
    else if (/prefers-reduced-motion\s*:\s*reduce/.test(q)) matches = false;
    return {
      media: q, matches, onchange: null,
      addListener() {}, removeListener() {},
      addEventListener() {}, removeEventListener() {},
      dispatchEvent() { return false; }
    };
  };
}

async function loadPage() {
  const html = fs.readFileSync(PAGE_PATH, 'utf8');
  const errors = [];

  const vc = new VirtualConsole();
  vc.on('jsdomError', e => errors.push({ type: 'jsdomError', message: e.message, stack: e.stack }));
  vc.on('error', (...args) => errors.push({ type: 'console.error', message: args.map(String).join(' ') }));
  vc.on('warn', () => {});   // warnings are not failures
  vc.on('log', () => {});
  vc.on('info', () => {});
  vc.on('debug', () => {});

  const dom = new JSDOM(html, {
    runScripts: 'dangerously',
    pretendToBeVisual: true,
    virtualConsole: vc,
    url: 'https://aperture.test/console',
    beforeParse(window) {
      installLayoutStub(window);
      installMatchMedia(window);

      /* Record every setInterval so the wall-clock ticker can be stopped —
         tickClock() mutates case ages and injects new work, which would make
         assertions time-dependent. */
      window.__intervals = [];
      const si = window.setInterval;
      window.setInterval = function (fn, ms, ...rest) {
        const id = si.call(window, fn, ms, ...rest);
        window.__intervals.push(id);
        return id;
      };

      /* Suppress only the recursive rAF executor (`loop`). Everything else that
         uses rAF — drawEdges scheduling, theme redraw — keeps working, so the
         page's real code paths are exercised without a self-driving clock. */
      const raf = window.requestAnimationFrame
        ? window.requestAnimationFrame.bind(window)
        : fn => window.setTimeout(() => fn(Date.now()), 0);
      window.requestAnimationFrame = function (fn) {
        if (fn && fn.name === 'loop') return 0;
        return raf(fn);
      };
    }
  });

  const window = dom.window;
  const document = window.document;

  // let any queued microtasks / rAF callbacks settle
  await new Promise(r => setTimeout(r, 30));
  await new Promise(r => setTimeout(r, 30));

  for (const id of window.__intervals || []) window.clearInterval(id);

  const $ = sel => document.querySelector(sel);
  const $$ = sel => Array.from(document.querySelectorAll(sel));
  const click = el => {
    if (!el) fail('click() called with a null element');
    if (typeof el.click === 'function') el.click();
    else el.dispatchEvent(new window.MouseEvent('click', { bubbles: true, cancelable: true }));
  };
  const evalIn = code => window.eval(code);
  const json = code => JSON.parse(window.eval('JSON.stringify(' + code + ')'));

  // The console now opens on a sign-in gate. Every suite below it assumes an
  // authenticated officer, so authenticate one here rather than repeating it.
  // Daniel Osei is the Credit Risk Manager: entitled to all four books and
  // carrying every scope, so suites see the console unrestricted. Tests that
  // care about entitlement sign in as someone else explicitly.
  const signInAs = (uid = 'd.osei') => {
    window.eval(`signIn(${JSON.stringify(uid)}); AUTHSTEP='done'; enterConsole();`);
  };
  signInAs();

  return {
    dom, window, document, errors, $, $$, click, evalIn, json, signInAs,
    text: sel => (($(sel) || {}).textContent || '').trim(),
    styleText: () => $$('style').map(s => s.textContent).join('\n'),
    settle: (ms = 20) => new Promise(r => setTimeout(r, ms)),
    errorsSince(n) { return errors.slice(n); },
    close() { try { dom.window.close(); } catch { /* ignore */ } }
  };
}

/* ── drive a case's whole timeline synchronously ──────────────────────── */
/* Mirrors what loop() does on completion, minus the rAF pacing. */
function runCase(page, ref) {
  return page.json(`(function(){
    const c = findCase(${JSON.stringify(ref)});
    if(!c) throw new Error('no such case: ' + ${JSON.stringify(ref)});
    const r = rt(c);
    r.last = 0;
    while (r.idx < r.tl.length) { apply(c, r, r.tl[r.idx]); r.idx++; }
    r.clk = r.tl.length ? r.tl[r.tl.length-1][0] : 0;
    r.live = false; r.fin = true;
    if (open === c.ref) {
      renderDecision(c);
      document.querySelector('#c-st').innerHTML =
        '<span class="st '+ST[c.st].k+'">'+ST[c.st].l+'</span>';
    }
    renderQueue();
    return {ref:c.ref, st:c.st, agentsDone:r.V.ag, findings:r.V.fi,
            conflicts:r.V.cf, evidence:r.V.ee, external:r.V.ex,
            events:r.tl.length, feed:r.feed.length};
  })()`);
}

/* ── collection + execution ───────────────────────────────────────────── */
const _suites = [];
let _cur = null;

function suite(name, fn) {
  _suites.push({ name, fn, tests: [], afters: [], passed: 0, failed: 0, failures: [] });
}

function test(name, fn) {
  if (!_cur) throw new Error('test() called outside of a suite()');
  _cur.tests.push({ name, fn });
}

function after(fn) {
  if (!_cur) throw new Error('after() called outside of a suite()');
  _cur.afters.push(fn);
}

async function runAll() {
  const started = Date.now();
  for (const s of _suites) {
    _cur = s;
    s.fn();
    _cur = null;

    console.log('');
    console.log(bold(cyan('▸ ' + s.name)));

    for (const t of s.tests) {
      const t0 = Date.now();
      try {
        await t.fn();
        s.passed++;
        console.log('  ' + green('✓') + ' ' + t.name + dim('  ' + (Date.now() - t0) + 'ms'));
      } catch (err) {
        s.failed++;
        s.failures.push({ test: t.name, err });
        console.log('  ' + red('✗') + ' ' + red(t.name) + dim('  ' + (Date.now() - t0) + 'ms'));
        const msg = err instanceof AssertionError
          ? err.message
          : (err && err.stack ? err.stack.split('\n').slice(0, 4).join('\n') : String(err));
        console.log(red('      ' + String(msg).split('\n').join('\n      ')));
      }
    }
    for (const a of s.afters) {
      try { await a(); } catch { /* teardown failures are not test failures */ }
    }
  }
  return { suites: _suites, ms: Date.now() - started };
}

function summary(result) {
  const rows = result.suites.map(s => ({
    name: s.name, passed: s.passed, failed: s.failed, total: s.passed + s.failed
  }));
  const nameW = Math.max(12, ...rows.map(r => r.name.length));
  const line = '─'.repeat(nameW + 26);

  console.log('');
  console.log(bold('  SUITE SUMMARY'));
  console.log('  ' + dim(line));
  console.log('  ' + dim('SUITE'.padEnd(nameW) + '   TOTAL   PASSED   FAILED'));
  console.log('  ' + dim(line));
  for (const r of rows) {
    console.log('  ' + r.name.padEnd(nameW) +
      String(r.total).padStart(8) +
      (r.passed ? green(String(r.passed).padStart(9)) : String(r.passed).padStart(9)) +
      (r.failed ? red(String(r.failed).padStart(9)) : dim(String(r.failed).padStart(9))));
  }
  console.log('  ' + dim(line));

  const passed = rows.reduce((a, r) => a + r.passed, 0);
  const failed = rows.reduce((a, r) => a + r.failed, 0);
  console.log('  ' + 'TOTAL'.padEnd(nameW) +
    String(passed + failed).padStart(8) +
    green(String(passed).padStart(9)) +
    (failed ? red(String(failed).padStart(9)) : dim(String(failed).padStart(9))));
  console.log('');

  if (failed) {
    console.log(bold(red('  FAILURES')));
    for (const s of result.suites) {
      for (const f of s.failures) {
        console.log('  ' + red('✗') + ' ' + dim(s.name + ' › ') + f.test);
        console.log('      ' + String(f.err.message).split('\n').join('\n      '));
      }
    }
    console.log('');
  }

  console.log(failed
    ? red(bold('  ✗ ' + failed + ' failing, ' + passed + ' passing')) + dim('  (' + result.ms + 'ms)')
    : green(bold('  ✓ all ' + passed + ' tests passing')) + dim('  (' + result.ms + 'ms)'));
  console.log('');
  return failed;
}

module.exports = {
  suite, test, after,
  eq, ok, gt, gte, includes, throws, near, fail,
  loadPage, runCase, runAll, summary,
  AssertionError, PAGE_PATH, ROOT,
  colours: { green, red, yellow, cyan, dim, bold }
};

"""Records the Aperture personal-loan flow (David Okonkwo, AP-2026-04871) in light mode.

The page runs on Playwright's fake clock, so every frame lands on an exact
virtual timestamp: 30 fps output, no dropped frames, deterministic agent run.
A drawn cursor and caption overlay are injected into the page.

  python3 record.py            full render  -> out/scene-*.mp4
  python3 record.py --preview  key stills    -> preview/*.jpg
"""
import asyncio, math, os, subprocess, sys
from playwright.async_api import async_playwright

PREVIEW = '--preview' in sys.argv
FPS = 30
DT = 1000 / FPS
VW, VH, DSF = 1760, 990, 1920 / 1760    # -> 1920x1080 frames
OUT = 'out'
os.makedirs(OUT, exist_ok=True); os.makedirs('preview', exist_ok=True)
REF = 'AP-2026-04871'

OVERLAY_JS = r"""
(() => {
  const st = document.createElement('style');
  st.textContent = `
  .drawer:not(.on){visibility:hidden}
  #ov-cur{position:fixed;left:0;top:0;width:26px;height:26px;z-index:2147483647;pointer-events:none;
    filter:drop-shadow(0 2px 3px rgba(0,0,0,.28));transform:translate(-3px,-2px)}
  #ov-rip{position:fixed;z-index:2147483646;pointer-events:none;border-radius:50%;
    border:2px solid #96601A;background:rgba(150,96,26,.14);opacity:0}
  #ov-cap{position:fixed;left:50%;bottom:26px;transform:translateX(-50%);z-index:2147483645;
    pointer-events:none;max-width:980px;min-width:420px;background:rgba(255,255,255,.97);
    border:1px solid #C9D5E0;border-left:4px solid #96601A;border-radius:4px;
    box-shadow:0 10px 34px rgba(16,26,36,.20),0 2px 6px rgba(16,26,36,.10);
    padding:13px 22px 14px 20px;font-family:system-ui,-apple-system,'Segoe UI',Roboto,sans-serif;opacity:0}
  #ov-cap .k{font-family:ui-monospace,'SF Mono',Menlo,Consolas,monospace;font-size:10.5px;letter-spacing:.16em;
    text-transform:uppercase;color:#96601A;font-weight:600;margin-bottom:4px}
  #ov-cap .t{font-size:18.5px;line-height:1.4;color:#101A24;letter-spacing:-.005em}
  #ov-cap .t b{font-weight:650}
  #ov-card{position:fixed;inset:0;z-index:2147483640;background:#F4F2EC;display:flex;align-items:center;
    justify-content:center;opacity:0;pointer-events:none}
  #ov-card .in{width:1040px;font-family:system-ui,-apple-system,'Segoe UI',Roboto,sans-serif;color:#101A24}
  #ov-card .wm{display:flex;align-items:center;gap:12px;margin-bottom:46px}
  #ov-card .wm i{width:30px;height:30px;border:2px solid #96601A;border-radius:50%;position:relative}
  #ov-card .wm i::after{content:"";position:absolute;inset:7px;background:#96601A;border-radius:50%}
  #ov-card .wm b{font-size:24px;font-weight:600;letter-spacing:.02em}
  #ov-card .wm span{font-family:ui-monospace,Menlo,Consolas,monospace;font-size:12px;letter-spacing:.16em;
    text-transform:uppercase;color:#738698;border-left:1px solid #C9D5E0;padding-left:12px}
  #ov-card h1{font-family:'Iowan Old Style','Palatino Linotype',Palatino,Georgia,serif;font-weight:400;
    font-size:56px;line-height:1.08;letter-spacing:-.02em;margin:0 0 22px}
  #ov-card p{font-size:21px;line-height:1.55;color:#4C5D6E;margin:0;max-width:62ch}
  #ov-card .meta{margin-top:40px;padding-top:20px;border-top:1px solid #C9D5E0;display:flex;gap:34px;flex-wrap:wrap;
    font-family:ui-monospace,Menlo,Consolas,monospace;font-size:13px;letter-spacing:.06em;color:#738698}
  #ov-card .stats{display:grid;grid-template-columns:repeat(4,1fr);gap:1px;background:#C9D5E0;border:1px solid #C9D5E0;margin-top:34px}
  #ov-card .stats div{background:#fff;padding:20px 20px 18px}
  #ov-card .stats b{display:block;font-family:'Iowan Old Style',Palatino,Georgia,serif;font-weight:400;font-size:40px;
    line-height:1;letter-spacing:-.03em;color:#101A24}
  #ov-card .stats div.hl b{color:#96601A}
  #ov-card .stats span{display:block;font-family:ui-monospace,Menlo,Consolas,monospace;font-size:11px;letter-spacing:.12em;
    text-transform:uppercase;color:#738698;margin-top:10px;line-height:1.5}
  #ov-card .fine{margin-top:26px;font-size:14px;color:#738698}
  `;
  document.head.appendChild(st);
  const cur = document.createElement('div'); cur.id = 'ov-cur';
  cur.innerHTML = '<svg viewBox="0 0 26 26" width="26" height="26"><path d="M3 2 L3 21 L8.2 16.4 L11.6 24 L15 22.5 L11.7 15.1 L18.6 15.1 Z" fill="#101A24" stroke="#fff" stroke-width="1.6" stroke-linejoin="round"/></svg>';
  const rip = document.createElement('div'); rip.id = 'ov-rip';
  const cap = document.createElement('div'); cap.id = 'ov-cap'; cap.innerHTML = '<div class="k"></div><div class="t"></div>';
  const card = document.createElement('div'); card.id = 'ov-card'; card.innerHTML = '<div class="in"></div>';
  document.body.append(card, cap, rip, cur);
  window.__ov = {
    set(s) {
      if (s.cx != null) { cur.style.left = s.cx + 'px'; cur.style.top = s.cy + 'px'; cur.style.opacity = s.cv == null ? 1 : s.cv; }
      if (s.rp != null) {
        const r = 8 + 26 * s.rp; rip.style.width = rip.style.height = (2 * r) + 'px';
        rip.style.left = (s.rx - r) + 'px'; rip.style.top = (s.ry - r) + 'px'; rip.style.opacity = s.rp >= 1 ? 0 : (1 - s.rp) * .9;
      }
      if (s.co != null) cap.style.opacity = s.co;
      if (s.qo != null) card.style.opacity = s.qo;
    },
    cap(k, t) { cap.querySelector('.k').textContent = k; cap.querySelector('.t').innerHTML = t; },
    card(html) { card.querySelector('.in').innerHTML = html; },
  };
  document.documentElement.setAttribute('data-theme', 'light');
})();
"""

ease = lambda t: 0.5 - 0.5 * math.cos(math.pi * max(0, min(1, t)))


class Rec:
    def __init__(self, pg):
        self.pg = pg; self.ff = None; self.n = 0; self.scene = None
        self.cx, self.cy = VW * 0.62, VH * 0.58
        self.cap_o = 0.0; self.cap_target = 0.0
        self.card_o = 0.0; self.card_target = 0.0
        self.rip = None  # (x, y, progress)

    # ── scene files ──
    def begin(self, name):
        self.scene = name; self.n = 0
        if PREVIEW: return
        self.tmp = f'{OUT}/{name}.tmp.mp4'
        self.ff = subprocess.Popen(['ffmpeg', '-y', '-loglevel', 'error', '-f', 'image2pipe', '-framerate', str(FPS),
            '-c:v', 'mjpeg', '-i', '-', '-c:v', 'libx264', '-preset', 'veryfast', '-crf', '18', '-pix_fmt', 'yuv420p',
            '-r', str(FPS), self.tmp], stdin=subprocess.PIPE)

    def end(self):
        if PREVIEW: return
        self.ff.stdin.close(); rc = self.ff.wait()
        if rc != 0: raise SystemExit(f'ffmpeg failed on {self.scene}')
        os.replace(self.tmp, f'{OUT}/{self.scene}.mp4')
        print(f'  {self.scene}: {self.n} frames ({self.n / FPS:.1f}s)', flush=True)

    async def still(self, label):
        await self.pg.screenshot(path=f'preview/{self.scene}-{label}.jpg', type='jpeg', quality=88)

    # ── one frame ──
    async def frame(self, app_ms=DT, k=None):
        # overlay fades step toward targets
        self.cap_o += max(-0.12, min(0.12, self.cap_target - self.cap_o))
        self.card_o += max(-0.07, min(0.07, self.card_target - self.card_o))
        s = {'cx': self.cx, 'cy': self.cy, 'co': self.cap_o, 'qo': self.card_o}
        if self.rip:
            x, y, p = self.rip; s.update(rx=x, ry=y, rp=p)
            p += 0.075; self.rip = (x, y, p) if p < 1.05 else None
        await self.pg.evaluate('s=>__ov.set(s)', s)
        if app_ms:
            self.acc = getattr(self, 'acc', 0.0) + app_ms
            step = int(self.acc); self.acc -= step
            if step: await self.pg.clock.run_for(step)
        self.n += 1
        if not PREVIEW:
            buf = await self.pg.screenshot(type='jpeg', quality=92)
            self.ff.stdin.write(buf)

    async def hold(self, secs, app_speed=1.0):
        for _ in range(round(secs * FPS)):
            await self.frame(DT * app_speed)

    # ── captions / cards ──
    async def caption(self, k, t):
        if self.cap_o > 0.05:
            self.cap_target = 0
            while self.cap_o > 0.01: await self.frame()
        await self.pg.evaluate('([k,t])=>__ov.cap(k,t)', [k, t])
        self.cap_target = 1

    def caption_off(self): self.cap_target = 0

    # ── cursor ──
    async def center(self, sel, nth=0, dx=0, dy=0):
        box = await self.pg.locator(sel).nth(nth).bounding_box()
        return box['x'] + box['width'] / 2 + dx, box['y'] + box['height'] / 2 + dy

    async def move(self, x, y, secs=0.8, app_speed=1.0):
        x0, y0 = self.cx, self.cy; n = max(1, round(secs * FPS))
        for i in range(1, n + 1):
            e = ease(i / n)
            self.cx = x0 + (x - x0) * e
            self.cy = y0 + (y - y0) * e - math.sin(math.pi * e) * min(60, abs(x - x0) * 0.06)
            await self.frame(DT * app_speed)

    async def click(self, sel, nth=0, secs=0.8, dx=0, dy=0, settle=0.35, app_speed=1.0):
        x, y = await self.center(sel, nth, dx, dy)
        await self.move(x, y, secs, app_speed)
        await self.hold(0.12, app_speed)
        self.rip = (x, y, 0.0)
        await self.pg.locator(sel).nth(nth).click(position=None, force=True)
        await self.hold(settle, app_speed)

    async def type_into(self, sel, text, cps=22):
        await self.pg.locator(sel).click(force=True)
        for ch in text:
            await self.pg.keyboard.type(ch)
            for _ in range(max(1, round(FPS / cps))): await self.frame()

    async def scroll(self, to_y, secs=1.2, el=None):
        js_get = '(e)=>e?e.scrollTop:window.scrollY'
        h = await self.pg.query_selector(el) if el else None
        y0 = await self.pg.evaluate(js_get, h); n = round(secs * FPS)
        for i in range(1, n + 1):
            y = y0 + (to_y - y0) * ease(i / n)
            await self.pg.evaluate('([e,y])=>e?(e.scrollTop=y):window.scrollTo(0,y)', [h, y])
            await self.frame()


TITLE = """
<div class="wm"><i></i><b>Aperture</b><span>Agentic loan origination</span></div>
<h1>A personal loan, from queue to decision.</h1>
<p>A senior credit assessor works a $30,000 debt-consolidation application. Thirteen specialist agents
assemble the evidence, and she makes the call.</p>
<div class="meta"><span>Personal Loan · Unsecured</span><span>AP-2026-04871 · David Okonkwo</span><span>Policy au_unsecured_pl@2.3.0</span></div>
"""

END = """
<div class="wm"><i></i><b>Aperture</b><span>Agentic loan origination</span></div>
<h1>Assessors stop retyping.<br>They start deciding.</h1>
<div class="stats">
  <div><b>68 s</b><span>Submission to<br>decision-ready</span></div>
  <div><b>14</b><span>Agents run,<br>4 in parallel</span></div>
  <div class="hl"><b>$15k</b><span>Undisclosed loan<br>caught &amp; conditioned</span></div>
  <div><b>41 min</b><span>Assessor time<br>saved (modelled)</span></div>
</div>
<p class="fine">Demonstrator build. Agent findings come from a deterministic simulator, and every external call is simulated.</p>
"""


async def main():
    async with async_playwright() as p:
        b = await p.chromium.launch(channel='chrome',
                                    args=['--no-sandbox', '--force-color-profile=srgb', '--hide-scrollbars'])
        ctx = await b.new_context(viewport={'width': VW, 'height': VH}, device_scale_factor=DSF, color_scheme='light')
        pg = await ctx.new_page()
        pg.on('pageerror', lambda e: print('PAGEERR', e, flush=True))
        await pg.clock.install()
        await pg.goto('' + __import__('pathlib').Path(__file__).resolve().parent.parent.joinpath('site','index.html').as_uri() + '')
        await pg.evaluate(OVERLAY_JS)
        await pg.clock.run_for(400)
        R = Rec(pg)

        # ── 01 title ──
        R.begin('01-title')
        await pg.evaluate('h=>__ov.card(h)', TITLE)
        R.card_o = R.card_target = 1; R.cx, R.cy = -50, -50
        await R.hold(4.2, 0)
        if PREVIEW: await R.still('a')
        R.card_target = 0
        await R.hold(0.6, 0)
        R.end()

        # ── 02 sign-in ──
        R.begin('02-signin')
        R.cx, R.cy = VW * 0.66, VH * 0.70
        await R.caption('Sign in', 'Priya Kaur, a <b>senior credit assessor</b>, signs in through the lender’s SSO. Her role decides what she can open and approve.')
        await R.hold(1.0)
        await R.click('[data-u="p.kaur"]', secs=0.9)
        await R.click('.gbtn', secs=0.7, settle=0.6)
        if PREVIEW: await R.still('idp')
        await R.hold(0.6)
        await R.move(*(await R.center('#g-pw')), secs=0.7)
        await R.type_into('#g-pw', 'Aperture#2026', cps=26)
        await R.click('#g-auth', secs=0.5, settle=0.6)
        await R.caption('Second factor', 'A one-time code completes the second factor. Aperture holds no passwords — the identity provider does.')
        await R.move(*(await R.center('[data-otp="0"]')), secs=0.6)
        await pg.locator('[data-otp="0"]').click(force=True)
        for ch in '248913':
            await pg.keyboard.type(ch); await R.hold(0.14)
        if PREVIEW: await R.still('mfa')
        await R.click('#g-done', secs=0.6, settle=0.9)
        R.end()

        # ── 03 book + queue ──
        R.begin('03-queue')
        await R.caption('Products', 'She is entitled to two books. <b>Personal Loan</b> is the reference flow.')
        await R.hold(1.6)
        if PREVIEW: await R.still('products')
        await R.click('.pcard:has-text("Personal Loan")', secs=0.9, settle=0.6)
        await R.caption('Work queue', 'Every application in flight, each with an explicit status. Only files with a complete evidence bundle can be processed.')
        await R.move(*(await R.center('tr.qrow', 0, dx=-420)), secs=1.0)
        await R.hold(2.4)
        await R.caption('The case', '<b>David Okonkwo</b> · $30,000 over 60 months for debt consolidation. His documents arrived as one 14-page scan.')
        await R.move(*(await R.center('tr.qrow', 0, dx=180)), secs=0.9)
        await R.hold(2.4)
        if PREVIEW: await R.still('queue')
        await R.click(f'[data-go="{REF}"]', secs=0.9, settle=0.2)
        R.end()

        # ── 04 processing (agent clock runs at 2x) ──
        R.begin('04-processing')
        SP = 2.0
        beats = [  # (app seconds, label, caption)
            (0.0, 'Orchestrator', 'The orchestrator pins the policy pack to this case and compiles the plan: <b>13 specialist agents</b>, four of them in parallel.'),
            (16.8, 'Evidence · in parallel', 'Identity, credit bureau, banking and document collection start at once. <b>None waits on another.</b>'),
            (24.6, 'Conflict raised', 'The bureau finds a <b>$15,000 loan the applicant didn’t declare</b>. Banking independently finds the matching $420/mo debit.'),
            (37.2, 'Fraud & Integrity', 'The adversarial agent cross-examines the evidence. Two independent sources: <b>omission, not concealment</b>.'),
            (46.8, 'Serviceability', 'Serviceability and policy run as <b>deterministic code</b>. No model computes the number that decides the loan.'),
            (60.0, 'Credit memo', 'The memo agent writes the recommendation, conditions and the NCCP written assessment.'),
            (67.9, 'Decision-ready', 'Decision-ready in about a minute of processing. <b>Now it waits for a human.</b>'),
        ]
        app_t = 0.0; bi = 0; clicked = False; parked = False
        await R.move(VW * 0.40, VH * 0.84, secs=0.5, app_speed=SP); app_t += 0.5 * SP
        while app_t < 71.5:
            if bi < len(beats) and app_t >= beats[bi][0]:
                await R.caption(beats[bi][1], beats[bi][2]); bi += 1
            if not parked and app_t >= 18:
                parked = True
                x, y = await R.center('.node:has-text("Credit Bureau")', dx=60, dy=20)
                await R.move(x, y, secs=1.0, app_speed=SP); app_t += 1.0 * SP; continue
            if not clicked and app_t >= 27.6:
                clicked = True
                await R.click('.node:has-text("Credit Bureau")', secs=0.4, dx=60, dy=20, settle=0.2, app_speed=SP)
                app_t += 0.72 * SP
                await R.move(VW * 0.86, VH * 0.86, secs=1.0, app_speed=SP); app_t += 1.0 * SP; continue
            if PREVIEW and abs(app_t - 34) < 0.05: await R.still('bureau')
            await R.frame(DT * SP); app_t += SP / FPS
        if PREVIEW: await R.still('ready')
        await R.hold(1.0)
        R.end()

        # ── 05 documents ──
        R.begin('05-documents')
        await R.click('.ctab[data-ct="docs"]', secs=0.9, settle=0.5)
        await R.caption('Document intelligence', 'One 14-page scan from the applicant’s phone, <b>split into five documents</b>. Each is classified with its own confidence.')
        await R.move(*(await R.center('.ditem', 0)), secs=0.9)
        for i in range(1, 5):
            await R.move(*(await R.center('.ditem', i)), secs=0.45); await R.hold(0.25)
        await R.hold(0.8)
        if PREVIEW: await R.still('split')
        await R.move(*(await R.center('.ditem', 0)), secs=0.8)
        await pg.locator('.ditem').nth(0).click(force=True); await R.hold(0.4)
        await R.caption('Provenance', 'Click any extracted value and <b>its source region lights up</b> on the page it was read from.')
        await R.click('.ent[data-e="6"]', secs=1.0, dx=-60, settle=2.2)
        if PREVIEW: await R.still('prov')
        await R.click('.ent[data-e="9"]', secs=0.6, dx=-60, settle=1.6)
        ent_list = await pg.evaluate("(()=>{let e=document.querySelector('.ent[data-e=\"12\"]');let s=e.parentElement;while(s&&s.scrollHeight<=s.clientHeight+2)s=s.parentElement;if(!s)return null;s.id=s.id||'ov-entlist';return [s.id, e.offsetTop-s.offsetTop-40]})()")
        await R.caption('Confidence, measured twice', 'The payslip classified at 0.98, but the leave balance read at <b>0.61</b>. It is flagged for a human to confirm, not silently accepted.')
        await R.scroll(260, secs=1.0)
        if ent_list:
            await R.scroll(ent_list[1], secs=1.2, el='#' + ent_list[0])
        await R.click('.ent[data-e="12"]', secs=0.8, dx=-60, settle=3.0)
        if PREVIEW: await R.still('lowconf')
        R.end()

        # ── 06 decision ──
        R.begin('06-decision')
        await R.scroll(0, secs=0.8)
        await R.click('.ctab[data-ct="dec"]', secs=0.9, settle=0.5)
        await R.caption('AI recommendation · not a decision', 'Approve with conditions. Every line of the serviceability calculation is shown, and the uncommitted income reconciles to it.')
        await R.move(VW * 0.50, VH * 0.45, secs=1.0)
        await R.hold(3.4)
        if PREVIEW: await R.still('rec')
        await R.caption('Policy & conflicts', 'All rules evaluated against the pinned policy pack, near-misses included. The undisclosed loan is <b>not averaged away</b>.')
        y_conf = await pg.evaluate("(()=>{const h=[...document.querySelectorAll('#cp-dec *')].find(e=>e.children.length===0&&/CONFLICT REGISTER/i.test(e.textContent));return h?h.getBoundingClientRect().top+scrollY-120:600})()")
        await R.scroll(y_conf * 0.55, secs=1.6)
        await R.hold(2.2)
        await R.scroll(y_conf, secs=1.4)
        await R.hold(1.2)
        y_cp = await pg.evaluate("(()=>{const h=[...document.querySelectorAll('#cp-dec *')].find(e=>e.children.length===0&&/CONDITIONS PRECEDENT/i.test(e.textContent));return h?h.getBoundingClientRect().top+scrollY-160:900})()")
        await R.caption('Condition precedent', 'Instead, it becomes a condition: <b>pay the undisclosed $15,000 facility out directly</b> from the loan proceeds.')
        await R.scroll(max(y_conf, y_cp), secs=1.4)
        await R.hold(3.4)
        if PREVIEW: await R.still('cond')
        await R.scroll(0, secs=1.4)
        await R.caption('Assessor decision', 'Priya decides. Her decision is <b>recorded against her identity</b>, separately from the AI’s recommendation.')
        await R.click('[data-dec="Approved with conditions"]', secs=1.2, settle=0.6)
        await R.move(*(await R.center('[data-dec="Approved with conditions"]', dx=-30, dy=120)), secs=0.8)
        await R.hold(3.4)
        if PREVIEW: await R.still('decided')
        R.caption_off(); await R.hold(0.5)
        R.end()

        # ── 07 end card ──
        R.begin('07-end')
        await pg.evaluate('h=>__ov.card(h)', END)
        R.card_target = 1
        await R.move(VW + 40, VH * 0.9, secs=0.5)
        await R.hold(4.7)
        if PREVIEW: await R.still('a')
        R.end()
        await b.close()

asyncio.run(main())

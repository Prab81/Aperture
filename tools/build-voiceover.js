/**
 * Builds a two-voice narration track from docs/DEMO_SCRIPT.md and muxes it onto
 * the silent demo recording.
 *
 * Voices are the Windows OneCore en-GB set — Susan for Mara, George for Theo.
 * They are a long way short of a studio read; this produces a usable reference
 * track so the video is watchable end-to-end, not a final asset. Replace the
 * narration with a human read or a neural TTS service when there is one.
 *
 *   node tools/build-voiceover.js
 *   node tools/build-voiceover.js --rate -10 --gap 0.4
 */
const { execFileSync, spawnSync } = require('child_process');
const fs = require('fs');
const path = require('path');

const arg = (n, d) => { const i = process.argv.indexOf('--' + n); return i > -1 && process.argv[i + 1] ? process.argv[i + 1] : d; };
const ENGINE = arg('engine', 'edge');   // edge = Azure neural (en-AU); local = OneCore, offline
const RATE = arg('rate', '-4%');        // slight slow-down reads better for a pitch
const GAP  = +arg('gap', 0.75);         // pause between paragraphs; a solo read needs air
const ROOT = path.resolve(__dirname, '..');
const VO   = path.join(ROOT, 'build', 'vo-' + (process.argv.includes('--script') ? 'duo' : 'solo'));
// One canonical plan path. Keying it off the VO directory meant the recorder
// silently read a stale plan from a previous run — the video came back the
// wrong length and nothing failed loudly.
const PLAN = path.join(ROOT, 'build', 'timing.json');
// Node cannot resolve the 'py' launcher, and 3.14 lacks the wheels, so pin 3.10.
const PYTHON = process.env.APERTURE_PY || 'C:/Users/prabu/AppData/Local/Programs/Python/Python310/python.exe';
const SRC  = path.join(ROOT, 'packs', 'Aperture-Demo.mp4');
const OUT  = path.join(ROOT, 'packs', 'Aperture-Demo-Narrated.mp4');

// Australian neural voices. For an AU lending pitch the accent is not a
// nicety — a British or American read quietly signals the product was not
// built for this market.
const SOLO_VOICE = arg('voice', 'en-AU-NatashaNeural');
const VOICE = ENGINE === 'edge'
  ? { SOLO: SOLO_VOICE, MARA: 'en-AU-NatashaNeural', THEO: 'en-AU-WilliamMultilingualNeural' }
  : { SOLO: 'Microsoft Susan', MARA: 'Microsoft Susan', THEO: 'Microsoft George' };
const EXT = ENGINE === 'edge' ? '.mp3' : '.wav';
console.log(`Engine: ${ENGINE} — ${VOICE.MARA} / ${VOICE.THEO}`);

// ── 1. parse the script ───────────────────────────────────────────────
const SCRIPT = arg('script', 'DEMO_SCRIPT_SOLO.md');
const md = fs.readFileSync(path.join(ROOT, 'docs', SCRIPT), 'utf8');
const lines = [];
let section = 0;
for (const raw of md.split(/\r?\n/)) {
  const ts = raw.match(/^\*\*\[(\d+):(\d+)\]\*\*/);
  if (ts) { section = +ts[1] * 60 + +ts[2]; continue; }
  // Two-host scripts label every turn; the solo script is plain paragraphs.
  const sp = raw.match(/^\*\*(MARA|THEO):\*\*\s*(.+)$/);
  const body = sp ? sp[2] : (/^[A-Za-z"“]/.test(raw.trim()) && !raw.startsWith('**') && !raw.startsWith('#') && !raw.startsWith('---') ? raw.trim() : null);
  if (!body) continue;
  const who = sp ? sp[1] : 'SOLO';
  const text = body
    .replace(/\*\*(.+?)\*\*/g, '$1')     // strip emphasis
    .replace(/[""]/g, '"').replace(/['']/g, "'")
    .replace(/—/g, ', ')                  // em dashes read badly as a pause
    .replace(/\s+/g, ' ').trim();
  if (text) lines.push({ section, who, text });
}
console.log(`Parsed ${lines.length} turns across ${new Set(lines.map(l => l.section)).size} sections.`);

// ── 2. synthesise ─────────────────────────────────────────────────────
fs.mkdirSync(VO, { recursive: true });
const dur = f => {
  const r = spawnSync('ffprobe', ['-v', 'error', '-show_entries', 'format=duration', '-of', 'csv=p=0', f]);
  return parseFloat(r.stdout.toString().trim()) || 0;
};
lines.forEach((l, i) => {
  l.file = path.join(VO, ENGINE + '-' + String(i).padStart(3, '0') + EXT);
  if (!fs.existsSync(l.file)) {
    execFileSync(PYTHON, [path.join(ROOT, 'tools', 'tts.py'),
      '--text', l.text, '--voice', VOICE[l.who], '--out', l.file,
      '--engine=' + ENGINE, '--rate=' + String(RATE)], { stdio: ['ignore','ignore','pipe'] });
  }
  l.dur = dur(l.file);
  if (i % 10 === 0) process.stdout.write(`\r  synthesised ${i + 1}/${lines.length}   `);
});
console.log(`\r  synthesised ${lines.length}/${lines.length}          `);

// ── 3. lay out at a natural pace and emit a timing plan ─────────────
// The visuals are generated, so they bend to the narration rather than the
// narration being compressed to fit them. Compressing speech to 1.45x to hit a
// timestamp the script's author estimated by eye is the wrong way round.
const SECTIONS = [...new Set(lines.map(l => l.section))].sort((a, b) => a - b);
const plan = [];
let cur = 0;
SECTIONS.forEach(sec => {
  const turns = lines.filter(l => l.section === sec);
  const start = cur;
  turns.forEach(l => { l.start = cur; l.tempo = 1; cur += l.dur + GAP; });
  cur += 1.2;                                   // breath between sections
  plan.push({ from: sec, to: +start.toFixed(2) });
  console.log(`  ${String(Math.floor(sec/60)).padStart(2)}:${String(sec%60).padStart(2,'0')}` +
    ` → ${String(Math.floor(start/60)).padStart(2)}:${String(Math.floor(start%60)).padStart(2,'0')}` +
    `  (${(cur-start).toFixed(0)}s of narration)`);
});
const total = Math.ceil(cur + 3);
fs.mkdirSync(path.dirname(PLAN), { recursive: true });
fs.writeFileSync(PLAN, JSON.stringify({ total, sections: plan, script: SCRIPT }, null, 2));
console.log(`Narration runs ${(total/60).toFixed(1)} min. Timing plan written.`);

if (process.argv.includes('--plan')) {
  console.log('Plan only — re-render the video, then run again to mux.');
  process.exit(0);
}
const video = dur(SRC);
if (Math.abs(video - total) > 8) {
  console.error(`
Video is ${(video/60).toFixed(1)} min but the narration needs ${(total/60).toFixed(1)} min.`);
  console.error('Run:  node tools/build-voiceover.js --plan  then  node tools/record-demo.js  then this again.');
  process.exit(1);
}

// ── 4. one track, silence-padded ──────────────────────────────────────
const filters = lines.map((l, i) => {
  return `[${i}:a]adelay=${Math.round(l.start * 1000)}|${Math.round(l.start * 1000)}[a${i}]`;
});
const mix = lines.map((_, i) => `[a${i}]`).join('');
const args = ['-y'];
lines.forEach(l => args.push('-i', l.file));
args.push(
  '-filter_complex',
  `${filters.join(';')};${mix}amix=inputs=${lines.length}:dropout_transition=0:normalize=0[m];` +
  `[m]apad,atrim=0:${video},loudnorm=I=-18:TP=-2:LRA=11,aresample=48000[out]`,
  '-map', '[out]', '-c:a', 'pcm_s16le', path.join(VO, '_' + ENGINE + '.wav'));
console.log('Mixing narration track...');
const mixRes = spawnSync('ffmpeg', args, { encoding: 'buffer' });
if (!fs.existsSync(path.join(VO, '_' + ENGINE + '.wav'))) {
  console.error('mix failed:\n' + mixRes.stderr.toString().slice(-1500)); process.exit(1);
}

// ── 5. mux ────────────────────────────────────────────────────────────
console.log('Muxing onto the video...');
const mux = spawnSync('ffmpeg', ['-y', '-i', SRC, '-i', path.join(VO, '_' + ENGINE + '.wav'),
  '-map', '0:v', '-map', '1:a', '-c:v', 'copy', '-c:a', 'aac', '-b:a', '128k',
  '-shortest', '-movflags', '+faststart', OUT], { encoding: 'buffer' });
if (!fs.existsSync(OUT)) { console.error('mux failed:\n' + mux.stderr.toString().slice(-1500)); process.exit(1); }
console.log(`Wrote ${path.relative(ROOT, OUT)} — ${(fs.statSync(OUT).size / 1048576).toFixed(1)} MB`);

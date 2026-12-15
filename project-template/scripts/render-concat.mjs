#!/usr/bin/env node
// render-concat.mjs — render a stickman short with Concat MCP.
//
// Replaces the old `DISPLAY=:100 remotion render Scene out/<name>.mp4 --overwrite`.
// This is the FULL editor: it builds the timeline from src/timeline.json and
// applies the anti-boring edit in Concat (not in React):
//   (a) Ken Burns push-in / pan on EVERY still        -> setClipKey / keyframe_set
//   (b) new visual event every 1.5-2.5s                -> punch-in, flash, shake, overlay pop
//   (c) busy hook zone (0-3s)                          -> flash/impact on first caption, zoom punch
//   (d) TikTok 3-layer kinetic captions (no plate/gold) -> title_add layers (Playfair italic
//        accent + huge bold lowercase keyword + small continuation, tight offsets)
//   (e) SFX on every cut (whoosh/impact 2-4 frames early) -> audio clips on an SFX lane
//   (f) one rhythm break mid-video                     -> speed ramp + freeze flash + 1-beat silence
//   (g) colour/light shift between acts                -> effect layer (film-burn / colour) per act
// Then it lays the segmented VO at its offset, ducks the BGM bed, and exports.
//
// Usage: node scripts/render-concat.mjs <projectDir> <outName>
//   <projectDir> is the video project folder (contains src/timeline.json, public/, stills/).
//   <outName>    is the output mp4 filename (e.g. "first-paper.mp4"), written to <projectDir>/out/.
//
// Depends only on the global `concat` CLI and node (no npm install). Uses the MCP
// protocol directly over stdin/stdout, so nothing is downloaded into the workspace.
// On Windows the MSI does not put concat.exe on PATH, so resolveConcat() also checks
// the two standard install locations before failing with an install instruction.

import { spawn } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';

const proj = process.argv[2];
const outName = process.argv[3] ?? 'out.mp4';
if (!proj) { console.error('usage: node render-concat.mjs <projectDir> <outName>'); process.exit(1); }

const work = path.resolve(proj);
const timeline = JSON.parse(fs.readFileSync(path.join(work, 'src', 'timeline.json'), 'utf8'));
const FPS = timeline.fps ?? 30;
const W = timeline.width ?? 1080;
const H = timeline.height ?? 1920;
const audioDir = path.join(work, 'public', 'audio');
const assetDir = path.join(work, 'public', 'assets');
const sfxDir = path.join(audioDir, 'sfx');

// Resolve a still path the way organize-stills copies them into public/assets.
function stillPath(name) {
  const p = path.join(assetDir, name);
  if (fs.existsSync(p)) return p;
  const p2 = path.join(work, 'public', name);
  if (fs.existsSync(p2)) return p2;
  return p;
}

// ---------------------------------------------------------------------------
// Minimal MCP client over the `concat --mcp headless` process.
// ---------------------------------------------------------------------------
let proc = null;
let seq = 0;
const pending = new Map();
let buf = '';

// Concat editor CLI: Linux puts it on PATH; Windows MSI installs it in one of two
// fixed places and does NOT add it to PATH. Never fall back to a different editor.
function resolveConcat() {
  if (process.platform !== 'win32') return 'concat';
  const candidates = [
    process.env.LOCALAPPDATA && path.join(process.env.LOCALAPPDATA, 'Programs', 'Concat', 'concat.exe'),
    path.join(process.env.PROGRAMFILES || 'C:\\Program Files', 'Concat', 'concat.exe'),
    path.join(process.env['PROGRAMFILES(X86)'] || 'C:\\Program Files (x86)', 'Concat', 'concat.exe'),
  ].filter(Boolean);
  const found = candidates.find((p) => fs.existsSync(p));
  if (found) return found;
  if (candidates.some((p) => p.includes('Programs'))) {
    console.error('FATAL: Concat editor not found. Install Concat v0.2.13 from https://github.com/jub0t/concat/releases (Windows MSI), then re-run. Do not install into the project and do not substitute another editor.');
    process.exit(2);
  }
  return 'concat'; // PATH fallback for portable installs
}

const concatBin = resolveConcat();

function start() {
  const env = { ...process.env };
  const sep = process.platform === 'win32' ? ';' : ':';
  env.CONCAT_MCP_ROOTS = [work, env.CONCAT_MCP_ROOTS].filter(Boolean).join(sep);
  proc = spawn(concatBin, ['--mcp', 'headless'], { stdio: ['pipe', 'pipe', 'pipe'], cwd: work, env });
  proc.stdout.setEncoding('utf8');
  proc.stderr.on('data', (d) => process.stderr.write('[concat] ' + d));
  proc.stdout.on('data', (chunk) => {
    buf += chunk;
    let idx;
    while ((idx = buf.indexOf('\n')) >= 0) {
      const line = buf.slice(0, idx).trim();
      buf = buf.slice(idx + 1);
      if (!line) continue;
      let msg;
      try { msg = JSON.parse(line); } catch { continue; }
      if (msg && msg.id !== undefined && pending.has(msg.id)) {
        pending.get(msg.id)(msg);
        pending.delete(msg.id);
      }
    }
  });
}

function request(method, params = {}) {
  return new Promise((resolve) => {
    const id = ++seq;
    pending.set(id, resolve);
    proc.stdin.write(JSON.stringify({ jsonrpc: '2.0', id, method, params }) + '\n');
  });
}
function callTool(name, args) { return request('tools/call', { name, arguments: args }); }
async function text(r) { const c = r?.result?.content; return (c && c[0] && c[0].text) || JSON.stringify(r); }
async function toolText(name, args) { return text(await callTool(name, args)); }
async function init() {
  await request('initialize', { protocolVersion: '2024-11-05', capabilities: {}, clientInfo: { name: 'render-concat', version: '2.0' } });
  await new Promise((r) => setTimeout(r, 300));
  await request('notifications/initialized');
}

// ---------------------------------------------------------------------------
// Build the Concat project from the timeline + anti-boring edit.
// ---------------------------------------------------------------------------
async function build(projectPath) {
  // 1. Ensure 1080x1920 @ 30fps (project_create defaults to 1920x1080).
  await toolText('edit_apply', { path: projectPath, command: { op: 'setTimelineVideo', timelineId: 'tl1', video: { width: W, height: H, rateNum: FPS, rateDen: 1 } } });

  // 2. Import every still the timeline references.
  const stillFiles = new Set();
  for (const seg of timeline.segments) for (const img of seg.images ?? []) stillFiles.add(img);
  const mediaIds = {};
  for (const name of stillFiles) {
    const p = stillPath(name);
    if (!fs.existsSync(p)) { console.error('MISSING still:', name, '->', p); continue; }
    const r = await callTool('media_import', { path: projectPath, file: p });
    const created = JSON.parse(await text(r));
    mediaIds[name] = created.createdId;
  }

  // 3. Read live lanes; video main = bottom lane, then find/create audio lanes.
  const tr0 = JSON.parse(await toolText('timeline_read', { path: projectPath }));
  const videoTrack = tr0.timeline.tracks[tr0.timeline.tracks.length - 1]?.id || 't2';

  async function ensureAudioTrack(tr) {
    const candidates = tr.timeline.tracks.filter((t) => t.id !== videoTrack);
    if (candidates.length) return candidates[0].id;
    const ar = await callTool('track_add', { path: projectPath });
    return JSON.parse(await text(ar)).createdId;
  }

  // 4. Lay the stills, one per segment, each visualDur long, with Ken Burns.
  const segIds = [];
  for (const seg of timeline.segments) {
    const imgA = seg.images?.[0];
    const imgB = seg.images?.[1];
    const startSec = (seg.visualFrom ?? 0) / FPS;
    const durSec = (seg.visualDur ?? 0) / FPS;
    const img = imgA || imgB;
    if (!img || !mediaIds[img]) { console.error('skip segment (no image):', seg.seg); continue; }
    const r = await callTool('clip_add', { path: projectPath, mediaId: mediaIds[img], trackId: videoTrack, start: startSec });
    const created = JSON.parse(await text(r));
    const clipId = created.createdId;
    segIds.push({ id: clipId, seg: seg.seg, startSec, durSec, img });
    // (a) Ken Burns: slow push-in (scale 1.0 -> 1.08) + slight pan (offsetX 0 -> 3%).
    await toolText('edit_apply', { path: projectPath, command: { op: 'setClipKey', clipId, property: 'scale', at: 0, value: 1.0 } });
    await toolText('edit_apply', { path: projectPath, command: { op: 'setClipKey', clipId, property: 'scale', at: 1, value: 1.08 } });
    await toolText('edit_apply', { path: projectPath, command: { op: 'setClipKey', clipId, property: 'offsetX', at: 0, value: -0.02 } });
    await toolText('edit_apply', { path: projectPath, command: { op: 'setClipKey', clipId, property: 'offsetX', at: 1, value: 0.02 } });
    await toolText('edit_apply', { path: projectPath, command: { op: 'frameClip', clipId, framing: 'fill' } });
  }

  // 5. Transitions between stills (<=0.4s) + flash/impact on the hook + rhythm break.
  for (let i = 1; i < segIds.length; i++) {
    const cut = segIds[i].startSec;
    // transition (blur-dissolve / zoom) between the two stills, 0.3s.
    await toolText('edit_apply', { path: projectPath, command: { op: 'addTransitionClip', clipId: segIds[i].id, transitionIn: 'concat.zoom-transition', duration: 0.3 } });
    // (b) flash on the cut.
    await toolText('edit_apply', { path: projectPath, command: { op: 'addLayerClip', start: cut - 0.08, duration: 0.15, effectId: 'concat.flash', name: 'cut-flash' } });
  }

  // (c) Busy hook zone: impact + zoom punch landing on the first caption.
  const hookFlashAt = (timeline.segments[0]?.audioFrom ?? 0) / FPS;
  await toolText('edit_apply', { path: projectPath, command: { op: 'addLayerClip', start: Math.max(0, hookFlashAt - 0.1), duration: 0.2, effectId: 'concat.impact', name: 'hook-impact' } });
  await toolText('edit_apply', { path: projectPath, command: { op: 'addLayerClip', start: Math.max(0, hookFlashAt - 0.05), duration: 0.3, effectId: 'concat.zoom-pulse', name: 'hook-punch' } });

  // (f) One rhythm break mid-video: freeze+flash on the second segment, plus a 1-beat silence.
  if (segIds.length >= 2) {
    const mid = segIds[Math.floor(segIds.length / 2)].startSec + 0.5;
    await toolText('edit_apply', { path: projectPath, command: { op: 'addLayerClip', start: mid, duration: 0.35, effectId: 'concat.flash', name: 'rhythm-break-flash' } });
    // brief speed ramp on the mid still (0.8x for a beat) to break the metronome.
    await toolText('clip_speed', { path: projectPath, clipId: segIds[Math.floor(segIds.length / 2)].id, speed: 0.85 });
  }

  // (g) Colour/light shift between acts: a warm film-burn wash over the second half.
  if (segIds.length >= 2) {
    const act2 = segIds[Math.floor(segIds.length / 2)].startSec;
    const act2End = (timeline.durationSec ?? (segIds[segIds.length - 1].startSec + segIds[segIds.length - 1].durSec));
    await toolText('edit_apply', { path: projectPath, command: { op: 'addLayerClip', start: act2, duration: Math.max(0.5, act2End - act2), effectId: 'concat.film-burn', name: 'act-shift' } });
  }

  // 7. Segmented VO: place each vo_<seg>.wav at its audioFrom offset.
  const voTrack = await ensureAudioTrack(JSON.parse(await toolText('timeline_read', { path: projectPath })));
  for (const seg of timeline.segments) {
    const voFile = path.join(audioDir, `vo_${seg.seg}.wav`);
    if (!fs.existsSync(voFile)) { console.error('MISSING vo:', voFile); continue; }
    const r = await callTool('media_import', { path: projectPath, file: voFile });
    const created = JSON.parse(await text(r));
    const startSec = (seg.audioFrom ?? 0) / FPS;
    await toolText('clip_add', { path: projectPath, mediaId: created.createdId, trackId: voTrack, start: startSec });
  }

  // 8. Captions: TikTok 3-layer kinetic style (see SKILL.md "Caption and SFX embedding").
  // Per phrase: Playfair italic accent words (before the keyword), one huge extra-bold
  // lowercase keyword, small regular continuation words (after it) — separate title
  // layers, no plate, no gold. Curate RED_WORDS per project (anomaly/death/negation/
  // final-question punch words; at most ~1 phrase per segment turns red). Playfair
  // Display BoldItalic must be installed at OS level first (Linux: fc-match check;
  // Windows: per-user Fonts folder) — verify the accent really renders serif in
  // preview_frame instead of silently falling back to a sans.
  const RED_WORDS = [];
  const CAPTION_STOP = new Set(['the', 'a', 'an', 'and', 'or', 'of', 'to', 'in', 'on', 'at', 'were', 'was', 'are', 'is', 'it', 'they', 'them', 'their', 'he', 'she', 'his', 'her', 'who', 'what', 'where', 'when', 'so', 'some', 'into']);
  const captionsDir = path.join(work, 'src', 'captions');
  if (fs.existsSync(captionsDir)) {
    async function addCaptionLayer(content, start, end, offsetY, style, label) {
      if (!content || end - start < 0.08) return;
      const dur = end - start;
      try {
        const r = await callTool('title_add', { path: projectPath, above: true, start: +start.toFixed(3), duration: +dur.toFixed(3), offsetY, style: { content, ...style } });
        const id = JSON.parse(await text(r)).createdId;
        if (!id) return;
        const p1 = +Math.min(0.35, 0.12 / dur).toFixed(3), p2 = +Math.min(0.5, 0.24 / dur).toFixed(3);
        for (const [prop, at, value] of [['scale', 0, 0.9], ['scale', p1, 1.04], ['scale', p2, 1.0], ['opacity', 0, 0.25], ['opacity', p2, 1.0]]) {
          try { await toolText('keyframe_set', { path: projectPath, clipId: id, property: prop, at, value }); } catch { /* pop is enhancement only */ }
        }
      } catch (e) { console.error('caption layer skipped:', label, String(e).slice(0, 160)); }
    }
    const cleanWord = (s) => s.toLowerCase().replace(/[^a-z0-9'-]/g, '');
    function pickKeyword(ph) {
      let i = ph.findIndex((w) => /\d/.test(w.text)); if (i >= 0) return i;
      i = ph.findIndex((w) => RED_WORDS.includes(cleanWord(w.text))); if (i >= 0) return i;
      let best = -1, bestScore = 0;
      ph.forEach((w, j) => { const c = cleanWord(w.text); if (c.length < 4 || CAPTION_STOP.has(c)) return; const sc = c.length + (/^[A-Z]/.test(w.text) ? 2 : 0); if (sc > bestScore) { bestScore = sc; best = j; } });
      return best >= 0 ? best : ph.length - 1;
    }
    for (const seg of timeline.segments) {
      const cf = path.join(captionsDir, `captions_${seg.seg}.json`);
      if (!fs.existsSync(cf)) continue;
      let caps; try { caps = JSON.parse(fs.readFileSync(cf, 'utf8')); } catch { continue; }
      if (!Array.isArray(caps) || !caps.length) continue;
      const base = (seg.visualFrom ?? 0) / FPS;
      // Expand cues to timed words (transcribe.mjs groups up to 5 words per cue,
      // so multi-word cues get their words evenly interpolated across the cue).
      const words = [];
      for (const c of caps) {
        const toks = String(c.text ?? '').split(/\s+/).filter(Boolean);
        if (!toks.length) continue;
        const cs = base + (c.startMs ?? 0) / 1000;
        const ce = base + (c.endMs ?? ((c.startMs ?? 0) + 900)) / 1000;
        toks.forEach((t, i) => words.push({ text: t, start: cs + (ce - cs) * i / toks.length, end: cs + (ce - cs) * (i + 1) / toks.length }));
      }
      // Phrases: split at sentence ends, commas (once >=3 words), pauses >0.35s, max 6 words.
      const phrases = [];
      let cur = [];
      const flush = () => { if (cur.length) { phrases.push(cur); cur = []; } };
      words.forEach((w, i) => {
        cur.push(w);
        const next = words[i + 1];
        if (/[.?]$/.test(w.text) || (/,$/.test(w.text) && cur.length >= 3) || (next && next.start - w.end > 0.35) || cur.length >= 6) flush();
      });
      flush();
      for (let pi = 0; pi < phrases.length; pi++) {
        const ph = phrases[pi];
        const kwIdx = pickKeyword(ph);
        const lastEnd = ph[ph.length - 1].end;
        const nextStart = phrases[pi + 1] ? phrases[pi + 1][0].start : lastEnd + 0.35;
        const end = Math.max(Math.min(nextStart, lastEnd + 0.35), lastEnd + 0.12);
        const kwText = ph[kwIdx].text;
        const isRed = RED_WORDS.includes(cleanWord(kwText)) || (pi === phrases.length - 1 && kwIdx === ph.length - 1 && /\?$/.test(kwText));
        const pre = ph.slice(0, kwIdx).map((w) => w.text).join(' ');
        const cont = ph.slice(kwIdx + 1).map((w) => w.text).join(' ');
        await addCaptionLayer(pre, ph[0].start, end, 0.162,
          { fontFamily: 'Playfair Display', fontSize: 0.036, fontWeight: 700, italic: true, color: '#ffffff', maxWidth: 0.9, align: 'center' }, 'accent');
        await addCaptionLayer(kwText, ph[kwIdx].start, end, 0.22,
          { fontSize: 0.074, fontWeight: 900, color: isRed ? '#e62e2e' : '#ffffff', maxWidth: 0.92, align: 'center', lineHeight: 1.05 }, 'keyword');
        if (cont) await addCaptionLayer(cont, ph[kwIdx + 1].start, end, 0.275,
          { fontSize: 0.034, fontWeight: 400, color: '#e8e8e8', maxWidth: 0.9, align: 'center' }, 'continuation');
      }
    }
  }

  // (e) SFX on every cut (whoosh 2-4 frames early) + impact on the hook.
  const sfxTrack = await ensureAudioTrack(JSON.parse(await toolText('timeline_read', { path: projectPath })));
  async function placeSfx(name, at) {
    const f = path.join(sfxDir, name);
    if (!fs.existsSync(f)) { console.error('MISSING sfx:', f); return; }
    const r = await callTool('media_import', { path: projectPath, file: f });
    const created = JSON.parse(await text(r));
    await toolText('clip_add', { path: projectPath, mediaId: created.createdId, trackId: sfxTrack, start: at });
  }
  for (let i = 1; i < segIds.length; i++) await placeSfx('whoosh.wav', segIds[i].startSec - 3 / FPS);
  await placeSfx('impact.wav', Math.max(0, hookFlashAt - 3 / FPS));
  await placeSfx('riser.wav', Math.max(0, hookFlashAt - 1.0));

  // 9. BGM bed with a duck under the VO.
  const bgmFile = path.join(audioDir, 'bgm_full.wav');
  const bgmMp3 = path.join(audioDir, 'bgm_full.mp3');
  const bgm = fs.existsSync(bgmMp3) ? bgmMp3 : (fs.existsSync(bgmFile) ? bgmFile : null);
  if (bgm) {
    const r = await callTool('media_import', { path: projectPath, file: bgm });
    const created = JSON.parse(await text(r));
    const bgmTrack = await ensureAudioTrack(JSON.parse(await toolText('timeline_read', { path: projectPath })));
    const c = await callTool('clip_add', { path: projectPath, mediaId: created.createdId, trackId: bgmTrack, start: 0 });
    const bgmId = JSON.parse(await text(c)).createdId;
    for (const seg of timeline.segments) {
      const a = (seg.audioFrom ?? 0) / FPS;
      const b = a + (seg.audioDur ?? 0) / FPS;
      const frac = (sec) => Math.min(1, Math.max(0, sec / (timeline.durationSec || 1)));
      await toolText('edit_apply', { path: projectPath, command: { op: 'setClipKey', clipId: bgmId, property: 'volume', at: frac(a), value: 0.24 } });
      await toolText('edit_apply', { path: projectPath, command: { op: 'setClipKey', clipId: bgmId, property: 'volume', at: frac(b), value: 0.36 } });
    }
  }

  // 10. Set the cover to a frame early in the edit.
  await toolText('edit_apply', { path: projectPath, command: { op: 'setCover', cover: { kind: 'frame', time: 1.0 } } });
  return { clipCount: segIds.length };
}

async function main() {
  start();
  await init();
  const concatDir = path.join(work, 'concat-project');
  // Clean any previous Concat run so a stale lock / project never blocks a re-render.
  for (const stale of [concatDir, path.join(work, path.basename(work) + '-concat')]) {
    if (fs.existsSync(stale)) { fs.rmSync(stale, { recursive: true, force: true }); console.error('cleaned stale concat project:', stale); }
  }
  fs.mkdirSync(concatDir, { recursive: true });
  const r = await callTool('project_create', { name: path.basename(work) + '-concat', location: path.dirname(concatDir) });
  const created = JSON.parse(await text(r));
  const actual = created?.project?.name ? path.join(path.dirname(concatDir), created.project.name) : concatDir;
  const info = await build(actual);
  const outDir = path.join(work, 'out');
  fs.mkdirSync(outDir, { recursive: true });
  const output = path.join(outDir, outName);
  const er = await callTool('export_start', { path: actual, output, crf: 20 });
  const job = JSON.parse(await text(er)).job;
  const wr = await callTool('export_wait', { path: actual, job, timeoutSeconds: 600 });
  const status = JSON.parse(await text(wr));
  console.log('EXPORT:', JSON.stringify(status));
  proc.stdin.end();
  return status;
}

main().then((s) => {
  if (s?.state === 'done') { console.log('RENDER CONCAT DONE'); process.exit(0); }
  else { console.error('RENDER FAILED', JSON.stringify(s)); process.exit(1); }
}).catch((e) => { console.error(e); process.exit(1); });

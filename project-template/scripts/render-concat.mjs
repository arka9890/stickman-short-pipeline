#!/usr/bin/env node
// render-concat.mjs — render a stickman short with Concat MCP.
//
// Replaces the old `DISPLAY=:100 remotion render Scene out/<name>.mp4 --overwrite`.
// This is the FULL editor: it builds the timeline from src/timeline.json and
// applies the anti-boring edit in Concat (not in React):
//   (a) Ken Burns push-in / pan on EVERY still        -> setClipKey / keyframe_set
//   (b) new visual event every 1.5-2.5s                -> punch-in, flash, shake, overlay pop
//   (c) busy hook zone (0-3s)                          -> flash/impact on first caption, zoom punch
//   (d) kinetic captions, gold per-word highlight      -> title_add + title_style_words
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

  // 8. Captions: kinetic, gold per-word highlight on the last word of each cue.
  const captionsDir = path.join(work, 'src', 'captions');
  if (fs.existsSync(captionsDir)) {
    const cues = [];
    for (const seg of timeline.segments) {
      const cf = path.join(captionsDir, `captions_${seg.seg}.json`);
      if (!fs.existsSync(cf)) continue;
      let caps; try { caps = JSON.parse(fs.readFileSync(cf, 'utf8')); } catch { continue; }
      const base = (seg.visualFrom ?? 0) / FPS;
      for (const c of caps) {
        const start = base + (c.startMs ?? 0) / 1000;
        const end = base + (c.endMs ?? (c.startMs + 900)) / 1000;
        cues.push({ start, end, text: c.text ?? '', words: (c.text ?? '').split(/\s+/).filter(Boolean) });
      }
    }
    for (const cue of cues) {
      if (!cue.text) continue;
      const r = await callTool('title_add', { path: projectPath, text: cue.text, start: cue.start, duration: Math.max(0.5, cue.end - cue.start) });
      const created = JSON.parse(await text(r));
      const titleId = created.createdId;
      // (d) gold per-word highlight on the LAST word (the keyword) + scale it.
      const w = cue.words.length;
      if (w > 1) {
        await toolText('title_style_words', { path: projectPath, clipId: titleId, start: w - 1, end: w, patch: { color: '#ffd700', fontScale: 1.12, fontWeight: 700 } });
      } else {
        await toolText('title_style_words', { path: projectPath, clipId: titleId, start: 0, end: 1, patch: { color: '#ffd700', fontScale: 1.1, fontWeight: 700 } });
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

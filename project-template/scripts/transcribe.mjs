// transcribe.mjs — transcribe each VO segment with the OS `whisper` binary
// (openai-whisper, word timestamps), no @remotion/install-whisper-cpp import.
import path from 'node:path';
import fs from 'node:fs';
import { execFileSync } from 'node:child_process';

const work = process.cwd();
const audioDir = path.join(work, 'public', 'audio');
const outSrc = path.join(work, 'src', 'captions');
fs.mkdirSync(outSrc, { recursive: true });

const only = process.argv.find((a) => a.startsWith('--only='));
const forceAll = process.argv.includes('--force');
let segs = ['seg1', 'seg2', 'seg3', 'seg4', 'seg5', 'seg6'];
if (only) segs = only.slice('--only='.length).split(',');

for (const seg of segs) {
  const wav = path.join(audioDir, `vo_${seg}.wav`);
  const wav16 = path.join(audioDir, `vo_${seg}.16k.wav`);
  const outFile = path.join(outSrc, `captions_${seg}.json`);
  if (!forceAll && fs.existsSync(outFile)) {
    console.log('skip (exists):', seg);
    continue;
  }
  execFileSync('ffmpeg', ['-y', '-v', 'error', '-i', wav, '-ar', '16000', '-ac', '1', wav16]);
  // Run whisper with word_timestamps -> JSON in the current dir.
  execFileSync('whisper', [wav16, '--model', 'medium.en', '--language', 'en',
    '--word_timestamps', 'True', '--output_format', 'json', '--output_dir', audioDir], { stdio: 'inherit' });
  const jsonName = path.basename(wav16).replace(/\.wav$/, '.json');
  const raw = JSON.parse(fs.readFileSync(path.join(audioDir, jsonName), 'utf8'));
  // Build captions: group word timestamps into sentences of <= 5 words / 900ms.
  const captions = [];
  let cur = { text: '', startMs: 0, endMs: 0, words: 0 };
  for (const w of raw.segments.flatMap((s) => s.words ?? [])) {
    const text = (w.word ?? '').trim();
    if (!text) continue;
    const startMs = Math.round((w.start ?? 0) * 1000);
    const endMs = Math.round((w.end ?? 0) * 1000);
    if (cur.words === 0) { cur = { text, startMs, endMs, words: 1 }; continue; }
    cur.text += ' ' + text; cur.endMs = endMs; cur.words++;
    if (cur.words >= 5 || (endMs - cur.startMs) >= 900) {
      captions.push({ startMs: cur.startMs, endMs: cur.endMs, text: cur.text });
      cur = { text: '', startMs: 0, endMs: 0, words: 0 };
    }
  }
  if (cur.words) captions.push({ startMs: cur.startMs, endMs: cur.endMs, text: cur.text });
  fs.writeFileSync(outFile, JSON.stringify(captions, null, 2));
  console.log('transcribed', seg, captions.length, 'captions');
}
console.log('TRANSCRIBE DONE');

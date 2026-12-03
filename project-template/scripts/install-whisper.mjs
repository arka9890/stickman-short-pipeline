// install-whisper.mjs — no-op placeholder / verification, not an installer.
// The OS already has `whisper` (openai-whisper, word timestamps) and the medium.en
// model cached under ~/.cache/whisper/medium.en.pt — on Windows that is
// %USERPROFILE%\.cache\whisper\medium.en.pt. Verify with `which` (Linux) or `where` (Windows).
import { execFileSync } from 'node:child_process';
import path from 'node:path';
import os from 'node:os';

const probe = process.platform === 'win32' ? 'where' : 'which';
try {
  const found = execFileSync(probe, ['whisper'], {
    encoding: 'utf8',
    stdio: ['ignore', 'pipe', 'ignore'],
  }).trim();
  console.log('whisper OK (' + probe + '):', found.split(/\r?\n/)[0]);
} catch {
  console.error('FATAL: `whisper` is not on PATH. Install openai-whisper + the medium.en model once (outside the project), then re-run.');
  process.exit(2);
}
console.log('model:', path.join(os.homedir(), '.cache', 'whisper', 'medium.en.pt'));

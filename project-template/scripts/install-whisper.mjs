// install-whisper.mjs — no-op placeholder.
// The OS already has `whisper` (openai-whisper, word timestamps) and the
// medium.en model cached at ~/.cache/whisper/medium.en.pt. The pipeline no
// longer pulls @remotion/install-whisper-cpp. Verify with `which whisper`.
import { execFileSync } from 'node:child_process';
execFileSync('which', ['whisper'], { stdio: 'inherit' });
console.log('whisper OK (os binary). model:', process.env.HOME + '/.cache/whisper/medium.en.pt');

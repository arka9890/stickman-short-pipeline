# stickman-short-pipeline

Vertical (9:16) stickman history YouTube Shorts pipeline — 100% local tooling,
licensed/CC0 assets, no paid generation APIs. Built and battle-tested on
~50-second videos like *The First Paper (China, 105 AD)* and *Fall of Rome (476 AD)*.

## What it produces

One finished MP4: 30–60s, 1080×1920, **−14 LUFS** (two-pass loudnorm, measured
AFTER AAC encode), true peak ≤ −1.0 dBFS, seamless loop, plus upload-ready
metadata (3 YouTube titles, description with timestamps, tags, TikTok EN+ID
captions).

## Repo layout

```
skill/                 the agent skill (copy this folder into your agent's
  SKILL.md               skills directory, e.g. .claude/skills/ or .agents/skills/)
  references/            pipeline playbook + US topic bank
  scripts/               keyword research helpers
project-template/      copy this folder per video — Concat MCP render+edit setup + all
                       pipeline scripts (VO, timeline, captions, BGM, QC,
                       mastering)
install/
  install.ps1            Windows one-shot dependency installer
```

## Install (Windows)

```powershell
git clone https://github.com/<you>/stickman-short-pipeline.git
cd stickman-short-pipeline
powershell -ExecutionPolicy Bypass -File install\install.ps1
```

The installer checks and installs:

| Tool | Used for | Source |
|---|---|---|
| Node.js + npm | pipeline scripts | winget |
| Python 3.12 | Kokoro TTS, BGM/SFX synths | winget |
| kokoro-onnx, onnxruntime, numpy, soundfile | VO synthesis | pip |
| Kokoro-82M model + voices (~350 MB) | cached in `%USERPROFILE%\kokoro-models` | GitHub release |
| ffmpeg | trim/mix/master/loudness measure | winget |
| yt-dlp | competitor research (`ytsearch8:`) | winget |
| whisper.cpp + medium.en model | guaranteed-sync captions | GitHub release |
| uv (astral) | installs/updates gflow-cli tool | winget (astral-sh.uv) |
| gflow-cli (>= 0.92) | still image generation (12 stil per video, `gflow image t2i` 9:16) | uv (`uv tool install gflow-cli`) |
| concat v0.2.13 | Concat MCP render+edit engine (`concat --mcp headless`) | GitHub release MSI → `%LOCALAPPDATA%\Programs\Concat\concat.exe` or `C:\Program Files\Concat\concat.exe` |

**Windows specifics:** no Xvfb, VNC or `DISPLAY` is needed — gflow runs directly and
Concat headless draws on llvmpipe. Use `python` (not `python3`) and PowerShell command
forms (`Get-Command`, `New-Item`, `Copy-Item`) instead of `which`, `mkdir -p` and `cp`;
`render-concat.mjs` resolves the Windows concat.exe path automatically. The MSI is
unsigned, so SmartScreen asks *More info › Run anyway* (Smart App Control may refuse it).

**macOS/Linux:** same components, install with brew/apt instead (Concat at
`/usr/local/bin/concat`; gflow needs Xvfb on `:100` with `GFLOW_CLI_HEADLESS=1 DISPLAY=:100`).
The project scripts are plain Node/Python and work cross-platform.

## Per-video workflow

1. Copy `project-template` to your video folder — Linux `cp -r project-template my-video`,
   Windows `Copy-Item -Recurse project-template my-video` (plain files; no npm install).
2. Follow `skill/SKILL.md` — it is written FOR the agent and has mandatory
   user-approval gates:

- **Gate 1 (TITLE IDEAS):** 3-5 titles must include REAL US-audience research numbers
  (Wikipedia pageviews, `yt-dlp` competitor view counts, autocomplete data)
- **Gate 2 (IMAGES):** stills approved one-by-one; batch after 3 consecutive OKs
- **Gate 3 (BGM):** 3 era-themed sample beds attached for user to pick; final
  render only after explicit approval
- explicit approval required before ANY full render

4. Voila: `out/<video>.mp4` → attach to chat, post with the generated metadata.

## License

MIT. Third-party models keep their own licenses (Kokoro-82M/Apache-2.0,
whisper.cpp/MIT, Concat community — check each) — the pipeline only
orchestrates them locally.

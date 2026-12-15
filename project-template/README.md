# Video project (copy of project-template)

Start a new video:

```bash
cp -r <repo>/project-template <my-video>
cd <my-video>
node scripts/make-timeline.mjs   # builds src/timeline.json
```
Windows: `Copy-Item -Recurse <repo>\project-template <my-video>`, then `cd <my-video>`.
No Xvfb/DISPLAY on Windows; `render-concat.mjs` locates concat.exe automatically.

The render+edit engine is **Concat MCP**, driven by `scripts/render-concat.mjs`.
There is no `npm install` and no React/Remotion project — the whole edit is built
from `src/timeline.json` and exported directly. See `skill/SKILL.md` Phase 4.

## Pipeline order (matches skill/SKILL.md)

| Step | Command | Output |
|---|---|---|
| 1. Research (before script) | `node scripts\keyword_autocomplete.mjs "seed..."` + Wikipedia pageviews + `yt-dlp --dump-json --skip-download "ytsearch8:<topic> history shorts"` | idea numbers for Gate 1 |
| 2. Script | write `stills/vo.txt` (`SegN::text`, 6 segs × 5–8s) | Gate 1 hook pick |
| 3. VO | `python scripts\genvo_kokoro.py --voice am_michael` | `public/audio/vo_segN.wav` (−16 LUFS per seg via `normalize-vo.mjs`) |
| 4. Captions | `node scripts\transcribe.mjs --force` | `src/captions/captions_segN.json` |
| 5. Timeline | `node scripts\make-timeline.mjs` | `src/timeline.json` |
| 6. Still images | per Gate 2, one-by-one approval | `public/assets/` |
| 7. SFX / BGM | `node scripts\make-sfx.mjs`, `python scripts\bgm_final.py` (3 samples → Gate 3) | `public/audio/` |
| 8. Render + edit | `node scripts/render-concat.mjs <my-video> my-video.mp4` | video (Concat MCP, headless) |
| 8.5 Color grade | `cp out\my-video.mp4 out\my-video_pre-grade.mp4` then `bash scripts/grade-warna-teal.sh out/my-video_pre-grade.mp4 out/my-video.mp4` (Windows: same ffmpeg `-vf` chain via PowerShell/Git Bash) | teal-horror grade, shadow B−R +20..+30 |
| 9. Master + verify | `node scripts\master-final.mjs` then `ffmpeg -i out\my-video.mp4 -af ebur128=peak=true -f null NUL` | −14 LUFS ± 0.5, TP ≤ −1.0 |
| 10. QC | read still frames (hook, transitions, end card) | attach final |

The edit (Ken Burns, kinetic captions, SFX, transitions, rhythm break) is applied by
`scripts/render-concat.mjs` inside Concat — no `src/Root.tsx`/`src/Scene.tsx` adjustment is
needed. To change pacing, edit `src/timeline.json` and re-render.

# TODO — <project>

Legend: `- [ ]` not started / in progress · `- [x]` done AND verified on disk.
Rule: tick only after the artifact exists, and name it (path / count / measured number).
Never batch-tick at the end. Show this state to the user at every gate.

## Phase 0 — Setup
- [ ] `TODO.md` created (this file)
- [ ] Project folder + Concat MCP scaffold (`src/`, `public/`, `scripts/`, `out/`)

## Phase 1 — Theme from USER + research (never invent a theme)
- [ ] Theme asked and confirmed by user: "<theme>"
- [ ] Wikipedia pageviews pulled: <numbers + months>
- [ ] yt-dlp competition scan: <top titles + view_count>
- [ ] Autocomplete intent: <phrases that actually appeared>
- [ ] Gate 1: 3-5 title ideas sent -> user picked: "<title #n>"

## Phase 2 — Script + VO
- [ ] 3-5 hook options sent -> user picked: <option #>
- [ ] `stills/vo.txt` written (SegN::text, <=78 words) -> <path>
- [ ] VO synthesized (Kokoro) -> `public/audio/vo_seg1..N.wav` (<N> files)
- [ ] VO normalized to -16 LUFS -> <N> files
- [ ] VO total duration measured: <sec> (must be <= ~32.5 s)

## Phase 2.5 — Stills (gflow, headless, inside dbus)
- [ ] `stills/prompts.mjs` with the frozen anchor -> <path>
- [ ] Preflight: `gflow --version` OK + `dbus-run-session` present
- [ ] Gate 2: stills 1-3 approved one by one by the user
- [ ] Remaining stills generated via `GFLOW_CLI_HEADLESS=1 DISPLAY=:100 gflow image t2i ...` -> `stills/still_01..12.jpg` (all >200 KB)
- [ ] Every still referenced by the timeline exists on disk

## Phase 3 — Timeline + captions
- [ ] `scripts/make-timeline.mjs` run -> `src/timeline.json` (<=1200 frames @30fps)
- [ ] Whisper transcription -> `src/captions/captions_seg1..N.json` (<N> files)
- [ ] Captions repaired against script + TikTok 3-layer style built in render (Playfair italic accent / bold keyword / small continuation, tight offsets .162/.220/.275, no plate/gold) -> <output path>
- [ ] Anti-boring scrub: no 3 s window without a new visual event

## Phase 4 — Render + edit (Concat MCP, headless)
- [ ] Overlay / end-card / CTA fit checked with `concat preview_frame` -> <png paths>
- [ ] `node scripts/render-concat.mjs <projectDir> out/<name>.mp4` -> <path>
- [ ] Color grade teal-horror applied + calibrated (`bash scripts/grade-warna-teal.sh out/<name>_pre-grade.mp4 out/<name>.mp4`, shadow B-R +20..+30 measured) -> <path>

## Phase 5 — Master + verify
- [ ] `scripts/master-final.mjs` -> measured <LUFS> LUFS, TP <dBFS> (accept -14.0 ±0.5, TP <= -1.0)
- [ ] Contact sheet QC read -> `grid.jpg` (no blank / off-topic frame)
- [ ] BGM: 3 topic-fit samples sent -> user picked: <sample A/B/C>
- [ ] Full-length BGM built in the approved style -> <path> (<sec>)

## Phase 6 — Thumbnail + deliver
- [ ] 3 thumbnail artworks (dbus gflow, 9:16) -> user picked: <a/b/c>
- [ ] Headline fit + 2-3 wording variants -> user picked: <#>
- [ ] `thumbnails/<topic>_thumbnail.jpg` + final MP4 delivered
- [ ] Metadata: 3 YT titles, description, 8-10 tags, TikTok EN + ID

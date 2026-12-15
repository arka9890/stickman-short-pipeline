---
name: stickman-short-pipeline
description: >
  Full local pipeline for producing a vertical (9:16) stickman history Short:
  a live TODO.md checklist for every phase, theme-first research (ask the user
  what theme to search, then SEO keywords via Google/YouTube autocomplete, no API
  key needed), 3-5 title ideas at Gate 1, gflow stills + Concat MCP render+edit both run
  headless on native Windows (PowerShell) or Linux/proot (Xvfb; Concat needs no VNC), an
  anti-boring edit pass, script + VO with local
  TTS, two-pass loudness mastering
  (-14 LUFS), spot-check QC frames, and upload-ready metadata for YouTube
  Shorts and TikTok. Use when the user asks to make, revise, or finish a
  short history/educational video, or asks for SEO titles/descriptions for
  YouTube Shorts or TikTok.
example-prompt: >
  Bikin video short stickman sejarah tentang X, lalu bikinin judul dan
  deskripsi YouTube Shorts dan TikTok.
---

# Stickman Short Pipeline (local, licensed assets)

Intended outcome: one finished 9:16 MP4 (30–40 s, hard cap 40 s, -14 LUFS, true peak ≤ -1.0
dBFS) plus upload-ready metadata, built entirely locally with licensed/CC0
assets. Read `references/pipeline-playbook.md` for the full step-by-step
commands, pitfalls, and QC checklist before starting a production. Use
`scripts/keyword_autocomplete.mjs` for the SEO phase.

## Workspace structure & setup — reuse OS tools, NEVER install into the workspace
One project folder per video, created under the user's workspace root (e.g. `~/storage/` on
Linux, `C:\Users\<you>\storage\` on Windows).
Create it ONCE during Phase 0 and reuse it for the whole run. Do NOT run any package
installer (`npm install`, `npx <pkg>`, `pip install`, `apt install`) — every tool this
pipeline needs already exists on the OS, and the workspace must stay a pure data/asset
folder, not a re-installation target.

### Two platforms, two command forms — never mix them
This skill runs on **native Windows (PowerShell)** and on **Linux/proot (bash)**. Pick the
column for the actual OS. PowerShell 5.1 has no `&&` and no `VAR=value` command prefix;
bash has no `Get-Command`. Using the wrong form is a failed Phase 0.

| Purpose | Linux / proot (bash) | Windows (PowerShell) |
|---|---|---|
| Verify one tool | `which <tool>` | `Get-Command <tool> -ErrorAction SilentlyContinue` |
| Verify all tools | `which concat gflow ffmpeg ffprobe node python3 Xvfb yt-dlp` | `$tools='concat','gflow','ffmpeg','ffprobe','node','python','yt-dlp'; foreach($t in $tools){ Get-Command $t -EA SilentlyContinue }` |
| Create folders | `mkdir -p <ws>/<topic>/{src,src/captions,public/audio,public/assets,stills,scripts,thumbnails,out}` | `$dirs='src','src\captions','public\audio','public\assets','stills','scripts','thumbnails','out'; New-Item -ItemType Directory -Force -Path ($dirs \| ForEach-Object { Join-Path '<ws>\<topic>' $_ })` |
| Copy files | `cp <skill>/assets/TODO-template.md <ws>/<topic>/TODO.md` | `Copy-Item '<skill>\assets\TODO-template.md' '<ws>\<topic>\TODO.md'` |
| Copy scripts | `cp <skill>/scripts/*.mjs <skill>/scripts/*.py <ws>/<topic>/scripts/` | `Copy-Item '<skill>\scripts\*.mjs','<skill>\scripts\*.py' '<ws>\<topic>\scripts'` |
| Env for gflow | `GFLOW_CLI_HEADLESS=1 DISPLAY=:100 gflow ...` | `gflow ...` (plain; no Xvfb, no DISPLAY) |
| Python | `python3` | `python` |

### Tools that already exist on the OS (verify once, then reuse — never reinstall)
Verify ONCE (`which <tool> --version` on Linux, `Get-Command <tool> -EA SilentlyContinue`
on Windows), then call each tool DIRECTLY:
- `concat` — Concat editor CLI v0.2.13. Linux: `/usr/local/bin/concat`. Windows:
  `%LOCALAPPDATA%\Programs\Concat\concat.exe` (per-user MSI) or
  `C:\Program Files\Concat\concat.exe` (system MSI); put it on PATH or call the full path —
  `render-concat.mjs` resolves both Windows locations automatically. Call it DIRECTLY, NEVER
  `npx concat`: `npx` re-downloads packages into the workspace and is forbidden. It is the
  RENDER + EDIT engine: `concat --mcp headless` serves the MCP protocol that
  `scripts/render-concat.mjs` drives. No VNC is needed on either OS.
- `gflow` — Linux: `~/.local/bin/gflow` (0.108.0), headless with Xvfb on `:100`
  (`GFLOW_CLI_HEADLESS=1 DISPLAY=:100`). Windows: `%USERPROFILE%\.local\bin\gflow.exe`
  (wherever `uv tool install gflow-cli` placed it), called directly — no Xvfb, `DISPLAY`,
  or DBus setup.
- `ffmpeg` / `ffprobe` — Linux `/usr/bin/ffmpeg`, `/usr/bin/ffprobe`; Windows: the winget
  `Gyan.FFmpeg` build, on PATH.
- `node` / `npm` / `npx` — `node` runs the pipeline scripts. `npm`/`npx` are used only to RUN
  already-installed global CLIs, never to fetch or install packages into the project.
- Python — Linux `python3` (3.12.x); Windows `python` (3.12+). Runs TTS, BGM, and WAV writers.
- `Xvfb` — **Linux/proot ONLY**; must run on `:100` with `DISPLAY=:100`. On Windows there is
  no X server: skip it entirely, never set `DISPLAY` and never check for Xvfb.
- `yt-dlp` — research; on PATH on both OSes (Windows: under the Python `Scripts` folder).
If verification fails, STOP and tell the user which tool is missing — never silently install
it into the workspace and never fall back to a different generator without approval. The one
exception is the one-time global setup by `install/install.ps1` on Windows (outside the project).

### Project layout (create once, copy scripts from the repo's `project-template/`)
```
<workspace>/<topic>/
  TODO.md                        # FIRST file, copied from <skill>/assets/TODO-template.md
  src/timeline.json              # built by scripts/make-timeline.mjs
  src/captions/captions_segN.json
  public/audio/vo_segN.wav       # normalized VO per segment
  public/assets/                 # gflow stills land here (GFLOW_CLI_OUTPUT_DIR)
  stills/vo.txt                  # SegN::text script
  stills/prompts.mjs             # anchor + era + cast + per-shot prompts
  scripts/                       # COPIED from <repo>/project-template/scripts — plain source files
  thumbnails/                    # <topic>_thumbnail.jpg
  out/<topic>.mp4                # final deliverable
```

### Setup steps (Phase 0, in order)
1. Create the folder with the platform command from the table above.
2. Copy `<skill>/assets/TODO-template.md` to `<workspace>/<topic>/TODO.md`.
3. Copy the pipeline scripts — `<skill>/scripts/*` for research helpers, or the full
   `<repo>/project-template/scripts/*` (VO, timeline, captions, BGM, render) — they are plain
   Node/Python source files, so copying is enough.
4. Verify the OS tools with the platform command above. On Windows do NOT look for Xvfb and
   do NOT set `DISPLAY`; on Linux confirm Xvfb runs on `:100` (`ps aux | grep Xvfb`) and
   `DISPLAY=:100` is set.
5. Only then start Phase 1 (ask the theme). Never `npm install` or `npx` a package in the
   workspace; if a script needs a dependency that is not already on the OS, stop and tell the user.

## Hard rules

- Hard rule — FOLLOW THE PIPELINE (NO SKIPPING): every run must execute the steps in order (Phase 0 TODO → ask the user's theme → topic research → Gate 1 title ideas (3-5) → Gate 2 still approval → Gate 3 BGM pick → final render approval). Never freelance a substitute, shortcut, or skipped gate — not even "temporarily" (no placeholder BGM, no unapproved stills, no render without user approval). If a step fails or is unavailable, stop and tell the user what is needed; any deviation requires explicit user approval before work continues.
- Platform commands (mandatory): use the Windows/PowerShell forms from the Setup table when
  the OS is Windows (`Get-Command`, `New-Item`, `Copy-Item`, `python`, plain `gflow`, no
  `Xvfb`/`DISPLAY`/`&&`/`VAR=value` prefix); use the bash forms on Linux. Never mix them —
  a mixed Phase 0 is a failed Phase 0, not a stylistic choice.
- Phase 0 — TODO LIST (mandatory): the FIRST file created in every project folder is
  `TODO.md`, written before any research, script, or still. It lists every pipeline
  step as an unchecked box, in order. Maintain it live: tick `- [x]` the moment a step
  really finishes and write the concrete artifact beside it (exact file path, measured
  number, or deliverable name) — e.g.
  `- [x] Phase 2.5 stills 1-12 -> stills/still_01.jpg ... still_12.jpg (12 files, all >200 KB)`
  or `- [x] Phase 5 master -> out/<name>.mp4 (-14.2 LUFS, TP -1.3 dBFS)`.
  Rules: never tick a box you have not verified on disk; never batch-tick at the end;
  show the current checklist state (done / remaining) to the user at every gate and
  whenever you report progress, so the user can see what is finished and what is left.
  A step with no named artifact is not done — leave it unticked. Copy the ready-made
  template from `assets/TODO-template.md` in this skill folder into `<project>/TODO.md`.
- Hook-first: before writing stills/vo.txt, send the USER 3-5 hook options. Each option pairs an opening hook line and a closing line that calls back to that hook (loop). Wait for approval, then write full script + VO.
- Hook curiosity rule (mandatory): line 1 must state a concrete, verifiable anomaly and withhold its cause, so the viewer's next thought is one word: "why?". The last line restates that anomaly and never resolves it. Hooks that open with "In <year>, ...", "Did you know", "History is full of", or any general warm-up sentence are rejected before the user sees them — rewrite until line 1 carries the anomaly itself.
- Script economy: 40 s at Kokoro pacing allows ~72-78 spoken words once LEAD/TAIL and the 2.5 s+ end card are counted. If the synthesized VO measures longer than ~32.5 s total, cut words first; only then raise `--speed` (max 1.12) and re-measure.
- Editing style baseline (reference: current Salem video): hard cuts between scenes; 3-layer TikTok-style kinetic captions (Playfair italic accent + huge bold lowercase keyword + small continuation, no plate, tight layer spacing — full recipe in "Caption and SFX embedding" below); per-scene keyword overlay at the cut; teal-horror color grade applied after export, before mastering (see "Color grade — teal horror" below); BGM under VO ~-23 LUFS with ducking (0.4 speaking / 0.55 gap); SFX hits on cuts; end card anchored to scene end.
- Length: final timeline MUST be ≤ 40.0 s (≤ 1200 frames at 30 fps), measured
  from the rendered file, not estimated. Build the timeline with the cap
  enforced in `scripts/make-timeline.mjs`; if it overflows, cut script words —
  never compress the end card below 2.5 s.
- Retention pacing (YouTube Studio data 2026): 0–1s = visual+title hook menonjol agar swipe berkurang; 5–15s = anti-dead-air, sambung poin utama tanpa jeda narasi panjang. Target VO ~90 kata maks (asumsi 130 wpm) untuk 40s, gap LEAD 0.3–0.4s / TAIL 0.5–0.7s.
- Phase 1 — ASK THE THEME FIRST (mandatory): a run starts by asking the user what
  theme they want to search ("tema apa yang mau dicari?"). Never invent a theme,
  never open with a research dump, and never pick the topic for them. Only after the
  user answers do you research titles relevant to THAT theme.
- Gate 1 (TITLE IDEAS): once the theme is given and researched, present 3-5 concrete
  title ideas for that theme — each with the real hook line, the evidence numbers
  behind it (pageviews / competitor view_count / autocomplete phrase), and why it
  fits the channel — then wait for the user to pick one. Fewer than 3 or more than 5
  options is a failed gate; do not proceed on your own favourite.
- Gate 1 research add-on: verify US-audience demand with real data BEFORE sending
  the title ideas. Minimum evidence, with numbers in the idea list: (a) Wikipedia
  pageviews REST API (`wikimedia.org/api/rest_v1/metrics/pageviews/per-article/en.wikipedia/all-access/user/<Topic>/monthly/...`)
  for the topic and its main cast/facts over the last 2-3 months; (b) existing
  competition via `yt-dlp --dump-json --skip-download "ytsearch8:<topic> dark history shorts"`
  — record top titles and view_count; (c) autocomplete intent from
  `scripts/keyword_autocomplete.mjs`. If web search is unavailable, pageviews +
  yt-dlp still work offline of search APIs. No hunch picks.
- Default VO engine: Kokoro-82M ONNX (voices-v1.0.bin + kokoro-v1.0.onnx) for every pipeline; Piper is fallback only.
- Default image style anchor (FROZEN — copy verbatim as `anchor:` in every project's `stills/prompts.mjs`): CHARACTER: simple stickman figures — thin black stick limbs, round head dot. EVERY character has visible hair (short dark curly, era-appropriate; laurel wreath allowed) and a distinct expressive cartoon face (eyebrows + clear mouth shape: smile, worry, surprise, frown — no blank stares). CLOTHING: medium-detail period-appropriate clothing matched to the video's era/topic (e.g. Roman toga/tunic with a few soft draped folds, sandals, cloth belt for Pompeii), clean solid silhouette, no costume changes between shots. STYLE: warm moody candlelight illustration, colorful (not grayscale), chiaroscuro lighting with warm golden oil-lamp/candle glow against dark moody backgrounds, painterly shading, soft shadows. Proportions: stickman (~7 heads tall). Always append the NEGATIVES: no bald characters, no blank expressions, no photorealistic faces, no 3D CGI, no extra limbs, no fused/duplicate heads, no fingers or finger separations, no white gloves/hands (black hands only), no floaty heads, no background gap between head and neckline, no heavy fabric texture, no extra characters.
HAIR RULE (mandatory): every cast card MUST explicitly describe hairstyle + color (e.g. "short cropped dark hair and trimmed dark beard"). Omit hair only for genuinely bald characters. If a generated still looks bald but the cast card specifies hair, regenerate with an explicit "clearly visible [hairstyle] per cast card, no baldness" reminder. Never accept botak as a default.
DIVERSITY RULE (mandatory): every cast card must be visually distinct (hair + costume/silhouette). Give each character a different hair descriptor (style + color). If roles/costumes are similar, differentiate via helm/crest/cloak color/silhouette; never accept two cast cards whose only difference is pose. Regenerate if gflow collapses distinct characters into identical ones.
- Stills engine: gflow-cli, headless. Every still is generated with gflow-cli text-to-image
  (`gflow image t2i <prompt> --aspect 9:16`, driven by `scripts/generate-stills.mjs` via
  `GFLOW_CLI_OUTPUT_DIR`). Canonical invocation by platform:
  - Linux/proot (Xvfb on `:100`; no DBus needed — bare `gflow` there fails on
    `org.freedesktop.DBus.Error` / a11y activation):
    ```
    cd <projectDir> && GFLOW_CLI_HEADLESS=1 DISPLAY=:100 node scripts/generate-stills.mjs <projectDir> <still#>
    ```
  - Windows (no Xvfb, no `DISPLAY`, no env prefix; PowerShell 5.1 has no `&&`):
    ```
    cd <projectDir>
    node scripts\generate-stills.mjs <projectDir> <still#>
    ```
    If `gflow` is not on PATH, add `%USERPROFILE%\.local\bin` to `$env:Path` for the session.
  Never run gflow with `--browser-visibility headed` in proot (X server issues); headless is
  the proven path. Verify `gflow --version` before Gate 2, and on Linux also verify Xvfb on
  `:100` (`ps aux | grep Xvfb`); if missing, stop and tell the user — never silently fall back
  to another generator.
- Gate 2 (IMAGES): after generating each still, show it to the user one by one
  with a one-line note of what it should depict; regenerate any the user
  rejects before moving on. After three consecutive approvals, you may continue
  producing the remaining stills without per-image approval, applying the same
  A5 QA checklist yourself. Do not batch-approve all 12 at once before the
  third approval.
- Render engine: Concat MCP. The pipeline's editor is `scripts/render-concat.mjs`, which
  reads `src/timeline.json`, builds the Concat project (stills + Ken Burns + kinetic captions
  + SFX + VO + BGM duck + transitions + rhythm break), and exports the finished edit with
  `concat --mcp headless`. Run it as:
  `node scripts/render-concat.mjs <projectDir> out/<name>.mp4`
  On Windows the script resolves `concat.exe` from `%LOCALAPPDATA%\Programs\Concat\concat.exe`
  or `C:\Program Files\Concat\concat.exe` automatically; if neither exists, install Concat
  v0.2.13 once from https://github.com/jub0t/concat/releases (outside the project) — do not
  install into the workspace and do not substitute another editor.
  It does NOT need Xvfb or `DISPLAY` on either OS. Run it in the background,
  report the ETA, and confirm success. (The same `render-concat.mjs` replaces every
  `concat preview_frame` overlay/thumbnail check too — use `preview_frame` for frame checks.)
- Anti-boring edit (mandatory for every cut — the video must never feel like a slideshow):
  (a) motion on EVERY shot: slow push-in / pull-out / 3-6% pan (Ken Burns) so no frame
      is a frozen still, and no single still may sit static for more than ~2.5 s;
  (b) a new visual event at least every 1.5-2.5 s: cut, punch-in, whip, flash, shake,
      or overlay pop — never a dead stretch;
  (c) the hook zone (0-3 s) is the busiest edit: 2+ cuts, flash/impact landing on the
      first caption, zoom punch on the anomaly word;
  (d) 3-layer kinetic captions (Playfair italic accent + huge bold lowercase keyword +
      small continuation, tightly stacked, no plate, no gold); each layer fade+scale-pops
      in at its own word's timestamp and a keyword overlay pops at each cut;
  (e) an SFX on every cut (whoosh/impact 2-4 frames early) so the ear is never stalled;
  (f) one deliberate rhythm break mid-video (speed ramp, freeze+flash, or a 1-beat
      silence right before the reveal) so the pacing is not a metronome;
  (g) a colour/light shift between acts so the eye registers progression.
  Before rendering, scrub the timeline in 3 s windows: if any window has zero new
  visual events, add motion/overlay/SFX there instead of shipping it.
- Always get explicit user approval before launching a new full render.
- Never use paid generation APIs unless the user approves; prefer local tools.
- Deliver measured values (LUFS measured AFTER AAC encode), not intentions.
- Caption phrases follow speech timing (each layer appears at its first word, all layers
  clear together at phrase end — see Caption section; never pad a phrase to a fixed
  duration); SFX 2–4 frames before the visual event.
- Metadata keywords must come from real autocomplete data or say so.
- Hook retention: VO slot gaps (LEAD/TAIL) must be short — LEAD 0.3–0.4s, TAIL
  0.5–0.7s — so the viewer never stares at a static image during dead air.
- Seamless loop: the final frame must flow directly back to frame 0 (no long fade to
  black, no end-card dip beyond ~0.1s). Keep the end-card short and place the
  opening still on the first and last beat; when rendering, verify `ffprobe` duration
  lands on an integer frame count so the loop does not introduce a frame gap.
- Dramatic hook: every short opens with a fresh synthesized "grab" SFX (sub boom + low
  braam + metal ping + eerie tail) and a fast visual punch (zoom-in + flash/impact)
  landing on the first caption, followed by a rising tension swell into the first
  mid-hook cut (~2-3 s). Rebuild per topic; never reuse the previous video's hook
  package.
- Hook bombast - first 1-5 s must be "MORE WAH": frame 0 opens on a wide cinematic
  establishing still (scale, weather/light, silhouettes); frame ~2-3 s tight
  POV/character reaction. Pair with the fresh grab SFX (sub-boom + braam + metal
  ping + riser) and a rising tension swell. No flat/generic opening stills. Iterate
  regens until the user accepts the hook as striking. Optional red overlay title only if
  it serves the hook and passes the size check.
- Effects: use Concat MCP library filters/transitions for special video effects
  when needed; keep transitions <= 0.4s. Prefer these over custom ad hoc CSS.

- Editing preference: use Concat MCP library filters/transitions for special
  video effects when needed; keep transitions <= 0.4s.
- Overlay text (red title): include only when it has a clear hook purpose and
  user approval; no arbitrary overlay.
- Overlay type must never clip: size it from the string length (target usable
  width ~940 px of 1080) and verify with a `concat preview_frame` at every overlay
  frame before the full render. Same rule for end cards and CTA titles.
- Hook audio: every short opens with a fresh synthesized "grab" SFX (sub boom +
  low braam + metal ping + eerie tail) and a rising tension swell that lands on
  the first mid-hook cut (~2-3 s in). Build new ones per topic; never reuse the
  previous video's stinger.
- BGM generation note: MUST generate new topic-fit BGM per video; never copy old BGM without fit check.
- BGM approval gate (mandatory): generate 3 distinct sample BGM beds that each
  match the story's topic and mood (compose them locally, e.g. subtle synth/orchestral
  beds themed to the era — Roman horns for Rome, guzheng for China, etc.), convert
  each to MP3, attach all 3, and ask the user to pick one. Do NOT proceed to the
  final render until the user explicitly approves one. After approval: build the
  full-length BGM in that style (exact video duration, no long outro — end with a
  short ≤0.4 s decay for a clean loop), then render + master.

## BGM and VO balance (mandatory before and after render)
Run this every time the user says the music buries the voice. A duck value alone does not prove the balance, so measure it.
1. Read the target: the bed must sit 4-6 dB BELOW the voice while the voice speaks. The bed may be louder in the gaps; that is the point of the duck.
2. Set the bed level when building the full-length track: normalize to ~0.55 peak in the generator (`scripts/bgm_full.py`), because a bed normalized to 0.8 peak lands near -14 dBFS RMS and reaches the mix louder than the voice.
3. Set the duck in the composition to ~0.24 while speaking and ~0.36 in the gaps (`SPEAK` / `GAP` constants). Keep the duck points strictly monotonically increasing frames.
4. Measure the rendered file on two windows — one inside speech, one inside a gap:
```
ffmpeg -ss <speech start> -t <dur> -i out/<name>.mp4 -af "astats=metadata=1:reset=0,ametadata=print:key=lavfi.astats.Overall.RMS_level" -f null -
```
   Read `lavfi.astats.Overall.RMS_level` from the last line of each run.
5. Decide: the gap window must be quieter than the speech window. If the gap is as loud as or louder than the speech, the bed is still too hot — lower the bed peak and re-render. If the speech window reads louder than the voice alone, the voice is buried.
6. Pick the gap window from the timeline, not by guessing seconds: read `src/timeline.json` and pick a range that falls between two segments' `audioFrom`/`audioFrom+audioDur`, because a window that still overlaps a voice segment measures speech, not the bed.
7. Report the before/after numbers to the user so they can ask for more reduction without another blind pass.
- Measure the balance on the rendered file, not on the sources: the mix is what the user hears, and per-source RMS does not reveal a bed that overpowers the voice.
- Write the WAV with Python's `wave` module and probe it before rendering; a hand-assembled RIFF header is rejected by the Concat importer with `no 'data' tag found` and the render dies at the first frame.

## Caption and SFX embedding (mandatory before render)
### Caption style — TikTok 3-layer kinetic (user-approved default since 2026-12-15)
Provenance: analysed frame-by-frame from TikTok @alhusaynn's Suara Berkelas clip and
implemented/user-approved on the `sejarah-yang-hilang` project (Revision 3 + 3b). This
recipe REPLACES the old gold-highlight / black-plate / uppercase caption style everywhere
— do not reintroduce `#ffd700`, uppercase-by-default, or a background plate for captions,
keyword overlays, or the end card.
- Embed captions in the Concat edit via `scripts/render-concat.mjs`, reading the repaired
  per-word `src/captions/captions_segN.json` (merge whisper subwords first, see the aligner
  below; on-screen text always equals the script). Build the captions as **separate
  `title_add` layers per phrase** (`above: true`), NOT one `captions_add` lane restyled with
  `title_style_words`: per-word patching cannot switch font family, and the serif-italic
  accent below is the signature of this style.
- Phrase segmentation (curate per project in the render script, e.g. a `PHRASES` map of
  `[startWordIdx, keywordWordIdx, endWordIdxExclusive, keywordColor?]` per segment):
  semantic phrases of 2–6 words split at clause/sentence boundaries and pauses > ~0.35 s,
  with exactly ONE keyword word per phrase (the anomaly / number / name / punch verb).
  Never chunk blindly every N words.
- The three layers of a phrase, all lowercase exactly as spoken (keep `. , ?` punctuation):
  1. **Accent** — the words BEFORE the keyword: fontFamily `"Playfair Display"`, italic,
     fontWeight 700, fontSize 0.036 (cap height as a fraction of frame height), color
     `#ffffff`, maxWidth 0.9, align center. Starts at its first word's timestamp.
  2. **Keyword** — the one keyword word: Concat default family (Hanken Grotesk),
     fontWeight 900, fontSize 0.074, color `#ffffff`, maxWidth 0.92, align center,
     lineHeight 1.05. Starts at the keyword's timestamp. Use red `#e62e2e` ONLY for an
     anomaly / death / negation / final-question punch word (at most ~1 per segment);
     every other keyword stays white.
  3. **Continuation** — the words AFTER the keyword: fontWeight 400, fontSize 0.034,
     color `#e8e8e8`, maxWidth 0.9, align center. Starts at its first word's timestamp.
- **Tight stacking (mandatory):** at 1080×1920 the layer `offsetY` values (fraction of
  frame height from centre) are accent **0.162**, keyword **0.220**, continuation
  **0.275** — the accent baseline sits just above the keyword top and the continuation top
  just below the keyword baseline/descenders (centre diffs 0.058 / 0.055). The earlier
  0.135 / 0.220 / 0.298 spacing was user-rejected as too far apart; do not widen it.
  Keep the keyword at 0.220 unless the user asks to move the whole block.
- Animation per layer clip (each in its own try/catch): scale keyframes
  0.9 at 0 -> 1.04 at ~0.12 s/duration -> 1.0 at ~0.24 s/duration, plus opacity
  0.25 -> 1.0 over the same window (fade + pop-in over ~0.24 s, ease-out; no bounce,
  no typewriter, no karaoke highlight). All layers of a phrase end together at
  min(next phrase start, last word end + 0.35 s), at least last-word-end + 0.12 s.
- No background plate and NO stroke on caption layers: Concat `strokeWidth` is a
  frame-height fraction (0.04 produced a giant blob in testing — reverted); the default
  title drop shadow is the readability aid. If a bright still swallows white text, fix
  the still's grade/placement in preview, not the caption style.
- Keyword overlays at cuts and the end card follow the same look: lowercase, white,
  extra-bold (e.g. `129 men`, `who sailed\nthem there?`), size-checked with `preview_frame`
  like any overlay (see Overlay rule below).
- Font prerequisite (one-time OS setup, verify at Phase 0 next to the other tools):
  `fc-match "Playfair Display:italic:bold"` must resolve to Playfair Display, otherwise
  STOP and tell the user — never silently ship a sans accent. Install recipe (system
  fonts dir, never the workspace):
  ```
  curl -sL "https://github.com/google/fonts/raw/main/ofl/playfairdisplay/PlayfairDisplay-Italic%5Bwght%5D.ttf" -o /tmp/PlayfairDisplay-Italic-var.ttf
  python3 -m fontTools.varLib.instancer /tmp/PlayfairDisplay-Italic-var.ttf wght=700 -o ~/.local/share/fonts/PlayfairDisplay-BoldItalic.ttf
  fc-cache -f ~/.local/share/fonts
  ```
  On native Windows, install the same Bold Italic face into the per-user Fonts folder
  (`%LOCALAPPDATA%\Microsoft\Windows\Fonts`) and verify with
  `Get-Command` equivalent font checks in the Windows app if available; if Playfair is
  unavailable on Windows, STOP and tell the user rather than shipping a sans accent.
- QC before full render: `preview_frame` at a settled moment (~0.5 s after a keyword
  lands, with all three layers present) and confirm the tight stack reads correctly and
  nothing clips outside the frame; after render, the contact-sheet QC (Still verification
  below) must show the layered style on sampled frames.
- Place the hook SFX (sub-boom + braam + metal ping + riser) at frame 0 and a rising tension swell into the first mid-hook cut (~2–3s).
- Place whoosh/impact SFX 2–4 frames before every visual cut; place an end-card impact at the end-card start.
- BGM volume duck points must be strictly monotonically increasing frames: keep a gap between each segment's audioEnd+ENT and the next segment's audioStart−ENT so interpolate does not crash on overlapping input ranges.
- Schedule images with a `from` that is relative to the parent Sequence. An absolute `from` inside an already-offset parent double-offsets the image and leaves most of that segment black.
- Repair captions against the VO script, not token by token: whisper splits words ("Ptolemies" → "P"+"to"+"lem"+"ies", "500,000" → "500,"+"000", "forgery" → "for"+"gery") and invents lines that were never spoken. Run `scripts/fix-captions-vs-script.mjs`, which matches caption tokens against the words in `stills/vo.txt`, merges fragments into one word, restores the leading space on every token but the first, and drops tokens left over after the script words run out.
- The caption aligner uses fuzzy (Levenshtein) Needleman-Wunsch alignment, not exact matching: fast TTS makes whisper mishear whole words ("explained" → "explain", "worked" → "works") and silently drop the last words of a segment ("You decide." vanished on seg6). A script word with no good transcript match keeps its place and gets timestamps interpolated between the nearest matched neighbours, so the on-screen text always equals the script. A strict exact-match aligner leaves the wrong word on screen.
- Compare British and American spellings when aligning (harbour/harbor), otherwise a correct caption looks broken and gets "repaired" into the wrong word.
- Re-read the caption JSON after aligning and before rendering; words that render glued together or spelled wrong are not caught by the caption count.

## Color grade — teal horror (mandatory, after export, before mastering)
Provenance: analysed frame-by-frame from the "You Can't Leave" horror trailer
(TikTok @film_peace_x 7695516602267192589) and implemented/user-approved on the
`sejarah-yang-hilang` project (Revision 4, 2026-12-15). The trailer's grade is
dark teal near-monochrome (shadows hue 190–203°, ~75% of pixels very dark on the
active picture area) with warm colour only as tiny practical lights (~2% of
pixels: lamps, wood, skin). Adapt those targets to illustrated stills — do NOT
copy the trailer's darkness literally.
- Pipeline position: **after** the Concat export, **before** `master-final.mjs`.
  First preserve the raw export: `cp out/<name>.mp4 out/<name>_pre-grade.mp4`
  (PowerShell: `Copy-Item out\<name>.mp4 out\<name>_pre-grade.mp4`).
  Then grade: `bash scripts/grade-warna-teal.sh out/<name>_pre-grade.mp4 out/<name>.mp4`
  (the script stream-copies audio untouched, so mastering is unaffected except it
  still re-measures loudness; it grades via a temp file, so SRC and DST may match).
  Never grade an already-graded file twice — always re-grade from the `_pre-grade` backup.
- The approved filter chain (in `scripts/grade-warna-teal.sh`, do not improvise a
  different grade without preview calibration):
  `eq=contrast=1.08:brightness=-0.030:saturation=0.78:gamma=0.99`, per-channel curves
  that suppress red and lift blue/green in the shadows
  (r `0/0 0.30/0.26 0.55/0.52 0.80/0.79 1/0.98`, g `0/0.008 0.30/0.28 0.55/0.55 0.80/0.80 1/0.99`,
  b `0/0.018 0.30/0.305 0.55/0.58 0.80/0.82 1/1.0`), then
  `colorbalance=rs=-0.10:gs=0.04:bs=0.08:rm=-0.02:gm=0.01:bm=0.03:rh=0.05:bh=-0.04`
  (teal shadows/midtones, a touch of warm retained in the highlights).
- Calibration targets on sampled frames (hook / mid / reveal / end card): shadow
  RGB ≈ (1,18,28) i.e. B−R ≈ +20…+30 (trailer ≈ +22; a first attempt at +46 read as a
  blue blob and was rejected), absolute chroma ≈ 0.15, dark-pixel share up ~15 points
  vs the raw export (illustrations stay readable — 75% dark is the live-action
  trailer's number, not ours), sun/lantern highlights stay warm, white/red caption
  text stays readable on the graded background (the grade applies to the whole
  frame, captions included).
- Verify before the full grade render: extract before/after frames at ≥4
  representative timestamps into one labelled contact sheet and read it; adjust the
  blue shadow curve / `bs` down if shadows go navy-blob, or saturation up if the
  stills go muddy. After mastering, the `grid.jpg` QC below must show a cohesive
  teal grade with warm accents — a frame that lost its subject to darkness fails QC.
  Record the measured before/after numbers in the project TODO artifact line.
- On native Windows run the same ffmpeg `-vf` chain from PowerShell (single-quoted
  filter string) or via Git Bash with the script; never install ffmpeg into the project.

## Still verification (mandatory before and after render)
- Before rendering, list every still the timeline references and confirm each file exists on disk with a non-trivial size; a still that was generated but never copied into the public assets folder renders as a missing image.
- After rendering, sample frames across the whole timeline into one contact sheet (`ffmpeg -i out/<name>.mp4 -vf "fps=1/4,scale=270:-1,tile=4x3" -frames:v 1 grid.jpg`) and read that image to confirm every segment shows its artwork; an unexpectedly small output file for a still-heavy render is a fast signal that images are missing.
- If a sampled frame is blank or missing artwork, regenerate only that segment's still, copy it into the public assets folder, and re-render; do not rebuild the parts that already verified clean.
- gflow sometimes renders a shot as a multi-panel comic strip instead of a single scene (seen on the final museum shot of the Voynich cut). Reject it and regenerate with explicit wording: "SINGLE continuous cinematic wide shot, one single scene, NOT a comic strip, NO panels, NO borders, NO frames, NO split layout".
- Check the contact sheet for off-topic frames too: a still can look fine but depict the wrong moment (e.g. a lab bench instead of the dating instrument) and still pass a pure blank-frame check.

## Thumbnail (mandatory deliverable alongside the video)
- Shorts thumbnails are vertical: generate with Linux
  `GFLOW_CLI_HEADLESS=1 DISPLAY=:100 gflow image t2i "<prompt>" --aspect 9:16`, or Windows
  `gflow image t2i "<prompt>" --aspect 9:16` (plain, no Xvfb/DISPLAY). Never 16:9, never bare
  `gflow` without VNC in proot; finish at 1080×1920.
- Produce 3 distinct angle variants (e.g. wide blast, lone witness, graphic top-down), attach all 3, and let the user pick the artwork before adding text.
- Write the headline with ffmpeg `drawtext` (Arial Black, thick black border, drop shadow) — the image model cannot render clean type. Render 2–3 wording variants on the chosen artwork and let the user pick the wording.
- Fit the headline to the frame before rendering: measure the real font width (PIL `ImageFont.getbbox`) and shrink the size until the longest line fits inside ~900 px of the 1080 px width, with `scripts/add-thumb-text-fit.mjs`. A fixed font size pushes long words off both sides of the frame.
- After rendering the thumbnail, read the image and confirm every headline line sits inside the frame; a line clipped at the edge is not acceptable even when the file was produced without an error.
- If gflow times out or fails on a thumbnail variant, keep going with the artwork that succeeded and offer 2 artworks x 2 wordings instead of blocking the deliverable.
- Keep the upper third of the artwork dark and empty so the headline has room, and check the rendered thumbnail visually before delivering.
- Deliver as `<project>/thumbnails/<topic>_thumbnail.jpg` next to the final MP4.
- gflow writes thumbnails into `<out>/images/<date>/<uuid>_1.jpg`, not as `thumb_a.jpg`.
- `gflow image t2i --aspect 9:16` returns 768×1376 (verified, gflow 0.106.0), not
  1080×1920: upscale to 1080×1920 when finishing the thumbnail, and let the Concat
  `frameClip` framing fill scale stills to frame size (do not assume native 1080×1920 stills). Rename or copy them to `thumb_a/b/c.jpg` before adding text, otherwise the text script has no input file.
- Writing a WAV by hand (RIFF header assembled from `numpy` byte strings) produces a file the Concat importer rejects with `no 'data' tag found` and the render dies at frame 1. Always write audio with Python's `wave` module, and probe the result (`ffprobe -show_entries format=duration`) before rendering.

## Machine defaults
- Default VO: Kokoro-82M ONNX (kokoro-v1.0.onnx + voices-v1.0.bin, voice am_michael).
- Default stills: gflow-cli (`gflow image t2i`, 9:16) via `scripts/generate-stills.mjs`;
  Linux `GFLOW_CLI_HEADLESS=1 DISPLAY=:100` with Xvfb, Windows plain `gflow` with no env
  prefix; 12 stills = 6 segments x 2 scenes.
- Default render+edit: `node scripts/render-concat.mjs <projectDir> out/<name>.mp4` (Concat MCP, headless, no VNC), ~1 min for a 40 s 9:16 project.
- Default BGM: generate a new topic-fit bed (never reuse old). BGM approval gate:
  3 sample beds themed to the story topic/mood must be attached for the user to
  pick; final render only after explicit approval. Full-length version: exact video
  duration, no long outro (≤0.4 s end decay for clean loop).
- Hook policy: curiosity prompt + fast transitions (<=0.4s), no arbitrary red overlay.
- Hook SFX: new startle stinger at frame 0 + riser into the first mid-hook cut.
- Overlay sizing: auto-shrink by string length; check with `concat preview_frame` first.
- Editing: prefer Concat MCP transitions/effects library; motion on every shot, a visual event every 1.5-2.5 s, no frozen still >2.5 s, one rhythm break mid-video.

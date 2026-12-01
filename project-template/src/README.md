# src/ — Concat MCP timeline

The video's edit is built from `src/timeline.json` (written by `scripts/make-timeline.mjs`)
and rendered by `scripts/render-concat.mjs` via the Concat MCP server. There is **no**
React / Remotion composition anymore — the old `Root.tsx` / `Scene.tsx` are gone.

To change pacing or segment layout, edit `src/timeline.json` and re-render:
`node scripts/render-concat.mjs . out/video.mp4`

Captions live in `src/captions/captions_segN.json` (written by `scripts/transcribe.mjs`).

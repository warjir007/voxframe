# Performance optimization — 2027-01-01 (base 83ebd20)

Measured on the production build (`vite build`), initial JS = scripts +
modulepreloads referenced by `dist/index.html`.

| Metric | Before | After |
| --- | --- | --- |
| Initial JS raw | ~1,752 KB | ~1,657 KB |
| Initial JS gzip | ~567 KB | ~536 KB |
| Idle full-tree React renders | ~10/sec unconditional | 0 (only on expression change) |
| Hashed asset cache | none (revalidate) | `max-age=31536000, immutable` |
| HTML cache | default | `no-cache` (fresh deploys) |

## Changes

- **10 Hz full-tree render removed**: the telemetry block called
  `setAvatarExpression` with a functional update every 100 ms; returning
  `prev` still renders App+AppShell. Now guarded by the last pushed value
  in `liveUiCacheRef`. Live-call subtitle/expression setters got the same
  equality guards.
- **Prompt templates out of initial bundle**: `buildExternalAiAvatarPrompt`
  (~71 KB of template strings) split from `profile/io.ts` into
  `profile/prompt.ts`, imported only by the lazy profile modal.
- **Action-only modules dynamic-imported**: `autoSkeletonRig` (skeleton
  detect) and `segmentedExport` (WAV/segmented export, TTS cache encode).
- **Icons split per chunk**: removed the lucide `manualChunks` rule that
  forced ~85 lazy-panel-only icons into the initial preload; removed dead
  genai/motion chunk rules (genai is server-only, motion unused).
- **Build target es2022 + no modulepreload polyfill.**
- **Server static caching**: hashed `/assets/*` immutable for a year,
  HTML `no-cache`, other public files one day.

## Remaining (phase 2, needs device profiling)

- Preset portrait images: 600 KB PNG preload + 4× ~680 KB JPGs;
  WebP recompression would save ~2.7 MB network (binary change, needs a
  real git push route).
- Editor/live/chat handler hooks (~137 KB) statically composed in App;
  lazy handler bundle on first setup interaction.
- Optional renderer subsystems (headSphere3D/headFaceMesh3D/hairWind/
  neckContinuity, ~88 KB) need async preload with fallback frame.
- AppShell section split with narrow props so state changes stop
  re-rendering the whole shell; anchor-drag commit throttling.
- TalkingHead3D chunk: lazy HairGroom/GLTFLoader/OrbitControls inside
  the 3D panel; named three imports experiment.

## Render-loop batch (same day)

- TalkingHead3D anchor-mesh mode no longer uploads the unused face
  texture every speaking frame (dirty-rect GPU upload eliminated;
  full re-upload forced when switching fit mode back).
- Hidden tab without PiP/captureStream consumer no longer renders
  720x720 frames into an invisible canvas (battery/thermals); PiP and
  capture tracks still receive background frames, audio unaffected.
- Teeth sprite canvases dropped `willReadFrequently` (never read back;
  was forcing CPU rasterization).

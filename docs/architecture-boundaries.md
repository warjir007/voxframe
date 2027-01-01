# Architecture boundaries （高内聚低耦合）

Domain direction (imports may only point down):

```
app  ──►  editor ──► player ──► core
  │         │          ▲          ▲
  └─────────┴──────────┴──────────┘
        avatar3d ──► player/core
```

- `src/core/` — shared contracts and pure helpers both sides depend on:
  `types/` (eye/landmarks/session/oral/body, barrel at `core/types.ts`),
  `math.ts` (single clamp/clamp01/lerp/smoothstep source; ternary NaN
  semantics preserved), anchors, phoneme tables, params registry.
  Core imports nothing from editor/player/app/avatar3d.
- `src/player/` — runtime rendering/speech. Never imports editor.
  Public surface for editor/avatar3d is `player/api/*` where it exists.
- `src/editor/` — calibration/authoring UI and MediaPipe fitting.
  May import player (preview reuses the real renderer) and core.
- `src/avatar3d/` — 3D body/head; imports player renderer + core only.
- `src/app/` — composition root: state/logic hook chain feeding the
  typed `AppContext` seam into `AppShell`. Shell-local repeated state
  shapes live in `app/hooks/useShellLocalState.ts`.
- `src/components/` + `src/lib/` — deprecated compatibility barrels
  (~222 files, re-export only, zero internal importers except
  ErrorBoundary). They cannot be deleted through the snapshot push
  route; remove with a real git checkout. Do not add new code there.

## Guard

`src/architecture.boundary.test.ts` ratchets cross-domain import
counts: core→* and player→editor are 0; the remaining editor→app (2)
and player→app (1) edges are the AppContext seam and may only shrink.
Lower ceilings when removing an edge; never raise them.

## Known remaining coupling (honest)

- `AppContext` is still a cumulative intersection chained through
  ~25 state/logic hooks; modules take `After<Module>` supersets rather
  than narrow store interfaces. Narrowing is incremental, per hook.
- Largest files remain orchestration-heavy: `mouthWarpKernel.ts`
  (~4.2k, single warp kernel), `mediapipeHeadFit.ts` (~4.0k after
  extracting mouth anchors + mask morphology + geometry),
  `mouthStage.ts`, `headSphere3D.ts`, `eyeStage.ts`,
  `useStageRenderLoop.ts`, `AppShell.tsx` (~2.2k JSX shell).
  Splitting these safely needs runtime/visual regression passes.
- Math.max-form clamp copies remain in a few modules
  (headMotion, layeredArm, personLayering, mediapipeGeom as clampMp):
  their NaN propagation differs from core/math, so they were not
  silently unified.
- Editor duplicates retained: Hand/Oral modal vs panel surfaces,
  MouthRegion vs 口齿舌头 overlap, two save formats.

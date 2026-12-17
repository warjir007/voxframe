# Architecture (modularization refactor, behaviour-preserving)

Principles: SOLID, high cohesion / low coupling. Giant files were split by
single responsibility; original module paths remain as barrels / composition
roots re-exporting the same public API, so no call-site changes were needed.
Shared mutable caches that used to be module-level `let` bindings are now an
explicit `R` state object per subsystem (dependency is visible, no circular
imports for state). Pure helpers (math, codecs) have no state and no DOM.

## Module map
- `src/lib/lipSyncRenderer.ts` (composition root: renderLipSyncFrame only)
  - `renderer/types.ts` type contracts · `renderer/state.ts` shared caches (R)
  - `renderer/math.ts` pure curve/sampling · `renderer/eye.ts` eye/brow/iris sprites
  - `renderer/mouth.ts` mouth geometry/teeth/tongue/temporal predictor
  - `renderer/warp.ts` head/body/throat warps · `renderer/portrait.ts` portrait prep (public API)
  - `renderer/vfx.ts` VFX + debug overlays
- `src/lib/phonemeVisemes.ts` barrel -> `phoneme/{types,mandarin,english,timeline,core}.ts`
- `src/lib/ocularExpression.ts` barrel -> `ocular/{types,emotion,geometry,blink,core}.ts`
- `src/lib/bodyRigEngine.ts` barrel -> `bodyrig/{types,fingers,ik,mesh,core,state}.ts`
- `src/lib/anchorStorage.ts` barrel -> `anchors/{types,eyeConfig,mouthConfig,storage,core,state}.ts`
- `src/lib/avatarProfile.ts` barrel -> `profile/{types,io,core}.ts`
- `src/App.tsx` composition root; extracted `src/app/{options,audioCodec,closedEyeAlign,defaults,lazyPanels}.ts(x)`

## Deliberately not split in this pass (honest scope)
- `App` component body (~20k lines incl. JSX) and `renderLipSyncFrame`
  (~7.2k lines): single orchestration functions with hundreds of interdependent
  locals; splitting them safely needs hook/section extraction with runtime
  regression testing, not just static checks.
- Large studio components (AnchorOverlay, AnchorEditorPanel, OralDebugStudio,
  HandAnchorStudioModal): already separate lazy-loaded components; internal
  split is a follow-up.

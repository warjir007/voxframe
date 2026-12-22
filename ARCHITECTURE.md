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

## Anchor editor (per-region split)
- `src/components/AnchorEditorPanel.tsx` thin shell: header, organ tabs,
  derived state, composition only.
- `src/components/anchor-editor/` one module per body part （不同部位）:
  `MouthRegion` 嘴巴 · `EyesRegion` 眼睛 · `BrowsRegion` 眉毛 ·
  `FaceContourRegion` 脸部轮廓 · `HairRegion` 头发 · `ChinRegion` 下巴/喉咙 ·
  `GlassesRegion` 眼镜 · `BodyRegion` 身体 · `HeadTurnRegion` 转头调试.
  Shared chrome: `AnchorChips` （锚点选择） · `AnchorNudgePad` (D-pad) ·
  `AnchorFadeStrip` (fade controls).
- `anchor-editor/types.ts` single props contract (`AnchorEditorPanelProps` +
  read-only `AnchorEditorDerived`); `anchor-editor/shared.tsx` labels, point
  resolvers, swatches, drag-scroll. Regions import only types/shared, never
  each other; all state stays lifted in App.
- `anchor-editor/overlayPaths.ts` pure SVG path builders extracted from
  AnchorOverlay (its drag/render body remains one component: handlers and
  per-region SVG groups share hundreds of locals).

## Cohesion split (2026-12-18)
- `src/App.tsx` (10.7k): composition root; top-level helpers/constants/components/hooks extracted to `src/app/{helpers,components,hooks}/`.
- `src/lib/lipSyncRenderer.ts` (174): thin orchestration; frame stages in `src/lib/renderer/{frameSetup,expressivePose,bodyPose,headPose,contour,eyeStage,browStage,mouthGeometry,mouthStage,photoBlink,bodyComposite,backdrop,finishOverlays}.ts` behind explicit typed contexts.
- `src/components/AnchorOverlay.tsx` (372): shell; drag/hit-test/geometry in `anchor-editor/overlay/{types,geometry,applyEdits,useOverlayDrag,dragHandlers,useDragPointerMove,useAnchorKeyboard}.ts(x)`, per-region SVG in `overlay/{Body,Eyes,Mouth,Contour,Anchors,Hud,Glasses}Overlay.tsx` (presentational, `Pick<OverlayContext,…>` slices).
- `server/landmarks.ts`: pure landmark payload sanitization extracted from `server.ts`.

## Player / Editor / Core split (2026-12-18)
- `src/core/` — shared contracts both sides depend on: `types.ts`,
  `anchors/` + `anchorStorage.ts` (anchor config format), `presets.ts`,
  `oralPresets.ts`, `dentalConfig.ts`, `portraitStorage.ts`,
  `landmarkRefiner.ts`, `options.ts`, `audioCodec.ts`, helpers.
  Core imports neither player nor editor.
- `src/player/` — 数字人播放器/渲染器 only: `lib/{renderer,phoneme,ocular,
  bodyrig}` + lip-sync/audio/subtitle/gesture engines, stage components,
  `components/PlayerStage.tsx`. Public API: `src/player/index.ts` and
  per-module subpaths `src/player/api/*` (preserve code-splitting).
  Player imports core only, never editor.
- `src/editor/` — 数字人编辑器 (all configuration): `components/`
  (anchor-editor, hand/oral/motion studios, StickyPreview, modals),
  `panels/` (Cast/Voice/Performance/Export, eye customization, …),
  `hooks/`, `ui/`, `lib/` (anchorTransforms, defaults, avatarProfile +
  profile import/export, segmentedExport). Editor imports core, and the
  player only through `player/api/*` for preview.
- `src/App.tsx` remains the composition root wiring player + editor +
  shared config state; editor panels/studios stay lazy-loaded.
- Player-only entry: `player.html` + `src/player-entry.tsx`
  (`/player.html?preset=human-studio`) builds a bundle with no editor code;
  verified by inspecting the chunks player.html loads.
- Dependency rules (checked by import scan): core <- player,
  core <- editor, editor -> player/api only, player -/-> editor.

## Head 3D proxy (2026-12-19)
- `src/player/lib/renderer/headProxy.ts` — pure ellipsoid proxy shared by the
  renderer: per-pixel depth (`headProxyDepth01`), projected silhouette scale
  under yaw/pitch (`computeHeadProxyForeshorten`), portrait-aware safe pose
  limits (`computeHeadSafeLimits`), and continuous soft saturation.
- `headPose.ts` builds the proxy from the head ellipse and clamps pose to the
  safe range before any warp: frontal portraits ~±28° yaw, 3/4 portraits get
  extra room only in the already-visible direction (total yaw capped ~44°),
  and can always turn back towards frontal. Pitch ±16°, roll ±9°. The source
  photo stays the neutral pose (0 is always in range).
- `headPoseTransform.ts` accepts the proxy silhouette scale so yaw/pitch
  foreshortening comes from a head with depth instead of flat-card linear
  shrink (still applied consistently to the overlay affine, so eyes/brows/
  mouth remain skin-locked).
- `warp.ts` uses proxy depth for the silhouette parallax weight: the outline
  at the rim carries ~40% of its previous slide while face interior keeps the
  exact affine.
- Still pending from `docs/NATURALNESS_PLAN.md`: layered masks/occlusion
  (stage 1) and full anatomical mouth/tongue constraints (stage 3).
- Head sphere polish (2026-12-19): fragment shader applies a crisp smoothstep
  to the mask alpha (removes the feathered-mask halo while the head rotates,
  keeping anti-aliased edges), and the sphere/capsule proxy supports an
  optional jaw depth relief (`HeadSphereConfig.jawStrength`, default 0): a
  depth-only bulge on the lower-front surface so pitch/yaw foreshortening of
  the jaw reads as a real mandible. Rest-pose silhouette is unchanged, so the
  2D head mask stays an exact match.
- 2D neck articulation (head motion with the 3D head layer OFF):
  `renderer/headArticulation2D.ts` (pure maths + canvas post-pass) and
  `renderer/headArticulationStage.ts` (frame stage, step 6b in
  `lipSyncRenderer.ts`). The ocular system already generates the head
  choreography (idle wander, speech nods, expressive tilt) as
  `headYaw/headPitch/headTiltRad`, and the eyes counter-rotate against it (VOR),
  but with `headSphere.enabled` false that drive was discarded and the grounded
  body transform has no rotation, so the head could not move or tilt. The stage
  now takes the same drive (`resolveRawHeadDrive`, shared with the 3D path),
  maps it with the legacy `headPoseTransform` calibration (yaw -> slide, pitch
  -> slide with `VERTICAL_GAIN`, roll -> true tilt about the neck, all soft
  limited), smooths it, and bends the finished subject composite: rows above the
  jaw move rigidly, rows down the neck follow a smootherstep-decaying fraction,
  rows below the shoulders do not move. Because it works on the composite, eyes,
  mouth and brows move with the head. It uses the same cervical pivot as the 3D
  path (`computeArticulationPivot`, parity-tested, honours `headSphere.pivotX/Y`).
  It stays out of the way when the 3D head layer is active, in the anchor
  editor, for rotated (macro close-up) body transforms, and below ~0.2px.
  `RenderFrameParams.headArticulation2DGain` (default 1, 0 disables) is the only
  switch; it is not persisted in profiles yet. This is a slide + tilt, not a
  perspective turn: that remains the job of the 3D head layer.

## Speech skin dynamics (2026-12-19)
- `src/player/lib/renderer/mouthSkin.ts` — pure perioral micro-crease sampler
  (nasolabial fold, commissure fan, malar cheek lines). Skin-only, opt-in,
  additive shade deltas; returns 0 when disabled.
- `src/player/lib/renderer/mouthStage.ts` — speech activity gate drives extra
  lip-corner lift and malar/nasolabial/buccal coupling (soft-tissue damped,
  config-gated), plus the optional micro-crease shading. Crease drives follow
  the same damped cheek channels so folds settle with the cheeks.
- `src/player/lib/renderer/mouthTongue.ts` — tongue width now follows signed
  lip spread while speaking (wide spread vowels broaden, pucker narrows),
  gated by openness.
- Config: `MouthExpressiveConfig.speechSkin` (`enabled`, `cornerCoupling`,
  `cheekCoupling`, `microWrinkles`, `wrinkleIntensity`); coupling defaults on,
  micro-wrinkles default off. UI card:
  `src/editor/components/oral-studio/panels/SpeechSkinCard.tsx`.
  Older profiles without `speechSkin` are clamped to defaults on load, and
  the avatar/lip-sync shape prompts + export include the block.

## Brow / glabella / blink conflict fix (2026-12-19)
- `browStage.ts`: the glabella + procerus warp now renders **before** the two
  brow warps. Both passes warp from the original source; previously the
  glabella pass ran last and overwrote already-warped inner-brow skin with a
  second, incompatible mapping — the classic frown tear.
- Left/right brow warps are partitioned at the midline between the inner brow
  anchors (`browSplitX`) and each fades smoothly to zero there, so the two
  brow passes (and the glabella pass) no longer stack overlapping pixel warps
  in the centre. The split is part of `BrowSpriteCacheEntry.qSplitX`.
- Glabella warp width is capped to the actual inner-brow gap (previously it
  could exceed the gap and cover the inner brows), and the duplicate
  fixed-coordinate glabella "11" overlay is skipped while the anatomical
  warp's own shading is active (the overlay used original coordinates, so it
  drifted across the compressed skin).
- The brow warp's lower reach is hard-capped above the eyelid overlay for
  every render mode (`overlayGuardY` ≈ 0.52 eye-radius above the eye top).
  `renderEyeStage` draws its periocular cover / eyeball afterward from its own
  skin model; letting the brow warp reach into the upper-lid zone was what
  produced brow↔blink seams.

## Anchor editor beginner mode (2026-12-19)
- `src/editor/components/AnchorEditorPanel.tsx` defaults to a persisted
  **新手模式** (`voxframe-anchor-ui-mode` in localStorage). The **专业模式**
  tab renders the original full workbench unchanged (chips, nudge pad, fade
  strip, all organ controls), so no advanced capability is removed.
- New `src/editor/components/anchor-editor/AnchorBeginnerPanel.tsx`: a 3-step
  guided flow (choose body part → pick a dot → nudge), a plain-language
  "常用位置" picker per organ (primary landmarks / common body joints), a big
  48px direction pad with a simple step selector, and one-tap common actions
  per organ built from the existing handlers (auto mouth perspective,
  lip alignment, eye placement/blink preview, brow presets, face/hair resets,
  throat toggle, glasses toggles, body IK/hand studio). Destructive resets use
  a two-tap confirm and the global reset is undoable.
- Organ tabs are a wrapped 3/5-column grid instead of a hidden horizontal
  scroll strip; on desktop the secondary header actions (sample voice, loop,
  import JSON, reset) move to professional mode, leaving undo/redo/save/done
  always visible.
- Simple mode hides the dense chips / fade strip / raw organ controls and
  explains in plain language that more parameters live behind "专业模式".

## Rig parameter layer (2026-12-20, GNM-inspired decoupling)

`src/player/lib/rig/parameterLayer.ts` (`RigParameterStore`, exposed via
`player/api/rigParameterLayer`) is the single compositor between producers
and the renderer, modelled on GNM's disentangled identity/expression/pose
spaces. Each channel has one owner; producers submit typed intents, never
write render params directly:

| Channel | Owner | Blend rule |
|---|---|---|
| identity/calibration | editor anchors/landmarks/config | static per character; render loop reads only |
| expression | intent slot in RigParameterStore | priority manual > explicit (AI tool/chat/TTS/profile) > schedule > text-classify > acoustic; timed holds (explicit/text 3s); silence-neutral cannot erase a held expression; expiry restores only expression |
| speech viseme (mouth/tongue) | phoneme timeline / mic / oral-debug | speech > oral-debug > rest pose; expression lower-face blended in renderer via speechBlend, so speech never resets expression |
| eyes/blink/gaze | ocular system | blink multiplies openness; photo-blink replaces synthetic closure (no double blink) |
| brows | ocular system (final writer) | expression base + manual slider + gesture browLift + prosody, clamped sum |
| head pose | gesture/ocular sway + head-turn debug | debug additive over sway; anchor-edit freeze gates gesture/body/external/animation/heartbeat together |
| gesture/body | gesture engine / rig animation / external drive | manual intent selects, schedule drives; never writes face channels |

Legacy producers that still write `avatarExpressionRef` directly (UI presets,
chat, TTS init, profile load, emotion panels) are adopted by the render loop
as typed intents (`adoptExternalExpression`: manual when auto-expression is
off, explicit when on). Behavioural tests:
`src/player/lib/rig/parameterLayer.test.ts` (`npx tsx <file>`).
Remaining coupling: emotion intensity target is still a shared ref modulated
by voice prosody in the render loop; ocular internals still sum brow/gaze
inputs (by design, single final writer); renderer stages still blend
expression mouth shape internally via speechBlend.

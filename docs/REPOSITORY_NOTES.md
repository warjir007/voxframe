# VoxFrame Repository Notes

> Prepared from a remote inspection of the `main` branch. These notes describe the code observed during that review; they are not a substitute for running the application or its test suite.

## What the project does

VoxFrame is an AI-assisted digital-human/avatar creation and animation studio. It combines character/face analysis, editable facial landmarks, speech-driven facial animation, body movement, real-time avatar conversation, and rendered video export.

## Architecture at a glance

The repository is organized around three frontend layers and a backend:

- **Editor** (`src/editor/`): authoring and editing UI, including anchor/landmark editing.
- **Core** (`src/core/`): shared domain and application logic.
- **Player** (`src/player/`): character animation and rendering engine.
- **Server** (`server/`): API routes, Gemini integration, live sessions, speech services, and export orchestration.
- **Composition root**: `src/App.tsx` wires much of the application together.

The architecture document describes dependency boundaries: Core should not depend on Player or Editor; Player may depend on Core but not Editor; Editor can access Player through its public API. Keep these boundaries in mind when adding features.

## Main capabilities and implementation

### Face analysis and landmark refinement

- `server/analyzeFaceRoutes.ts` provides face/character analysis using Gemini and structured landmark output.
- The analysis prompts and coordinate conventions support human faces as well as stylized characters and animal-like faces.
- Landmark coordinates are normalized to a 0–1000 space.
- Mouth and eye refinement are handled separately by `server/refineFaceRoutes.ts`, with specialized prompts and schemas.
- The UI for manual landmark adjustment is under `src/editor/components/anchor-editor/`.

### Animation and rendering

- The player is a custom TypeScript rendering/animation system, rather than a thin wrapper around a hosted video-generation service.
- Facial rendering code lives under `src/player/lib/renderer/`. It includes mouth deformation/warping and rendering of oral features, eyes, eyelids, brows, and composited character layers.
- `src/player/lib/renderer/mouthStage.ts` is a particularly large and complex module; changes there deserve focused regression testing.
- Body rigging is under `src/player/lib/bodyrig/`, including `core.ts`.
- Frame setup and rendering coordination include `src/player/lib/renderer/frameSetup.ts`.

### Speech-driven lip sync

- Phoneme/viseme processing lives under `src/player/lib/phoneme/`.
- The inspected implementation includes language-specific English and Mandarin handling (`english.ts` and `mandarin.ts`).
- Viseme parameters cover more than mouth opening: they include lip spread/rounding/press, tongue placement and motion, and labiodental articulation.
- Audio feature extraction and phoneme timing feed the player’s facial animation schedule.
- Precomputed speech prepares rounded vowels up to 80 ms ahead, stopping at silence, strong contacts and fully custom poses. This does not buffer microphone input.
- In 'lips' mode, the rest mouth width anchors the dental arches. Jaw travel and the teeth-gap track set the bite; tongue reach and drawing order share that clearance. Check a smile-to-pucker transition and English "thin" at two portrait sizes when tuning this.
- Oral Studio -> Speech Skin Dynamics -> Speaker profile (lips) adjusts jaw travel, lip elasticity, compression, tooth reveal, tongue lift, corner bias and articulation. The existing reset also resets these values. Disable Speech Skin or edit edge anchors to turn them off.

### AI chat and real-time sessions

- `server/avatarChatRoutes.ts` handles avatar chat requests, including persona/style/language context and optional camera-frame context. The inspected route enables web search by default unless disabled in the request.
- `server/liveCall.ts` manages browser WebSocket communication with Gemini Live, including audio/video input and conversational turn handling.
- Related live expression/context logic is in `server/liveExpression.ts` and `server/context.ts`.

### Video/audio export

- Export orchestration is in `server/syncExportRoutes.ts`.
- The inspected pipeline includes audio preparation, segmentation, finalization, and synchronization checks.
- The export path uses FFmpeg; the inspected configuration targets 25 FPS video and 16 kHz mono audio.

## Useful server entry points

The following endpoints/modules were present in the inspected code:

| Area | Route or module |
| --- | --- |
| Face analysis | `/api/analyze-face` — `server/analyzeFaceRoutes.ts` |
| Mouth refinement | `/api/refine-mouth` — `server/refineFaceRoutes.ts` |
| Eye refinement | `/api/refine-eyes` — `server/refineFaceRoutes.ts` |
| Text-to-speech | `/api/tts` — `server/ttsRoutes.ts` |
| Subtitle transcription | `/api/transcribe-subtitles` |
| Avatar chat | `/api/avatar-chat` — `server/avatarChatRoutes.ts` |
| Live conversation | `/api/live-call` — `server/liveCall.ts` |
| Export audio preparation | `/api/sync-export/prepare-audio` |
| Export segmentation | `/api/sync-export/segment` |
| Export finalization | `/api/sync-export/finalize` |
| Export sync validation | `/api/sync-export/check-sync` |

Confirm route registration and request/response schemas in the route files before relying on this table for integrations; it is an orientation map, not API documentation.

## Technology and external services

The inspected package/server code indicates a TypeScript application with a Node.js/Express backend, Google Gemini APIs, WebSockets, FFmpeg, and Firebase. Check `package.json` and the relevant server modules for the exact versions, configuration, and environment variables before making deployment changes.

## Suggested code-navigation map

| Task | Start here |
| --- | --- |
| Understand application wiring and shared state | `src/App.tsx` |
| Understand architectural boundaries | `ARCHITECTURE.md` |
| Change face-analysis prompts/schema | `server/analyzeFaceRoutes.ts` |
| Change landmark editing UI | `src/editor/components/anchor-editor/` |
| Change English/Mandarin phoneme mapping | `src/player/lib/phoneme/` |
| Change face/mouth rendering | `src/player/lib/renderer/` |
| Change body movement/rigging | `src/player/lib/bodyrig/` |
| Change TTS behavior | `server/ttsRoutes.ts` |
| Change live avatar conversation | `server/liveCall.ts` |
| Change export/synchronization | `server/syncExportRoutes.ts` |

## Engineering observations

1. **Treat `src/App.tsx` as a composition root.** It is very large and coordinates many application concerns. Prefer extracting cohesive features into existing layer boundaries rather than adding more unrelated logic there.
2. **Protect the Core/Player/Editor dependency rules.** They are important to keeping the rendering engine reusable and the editor decoupled.
3. **Test rendering changes with representative character styles.** The analysis/refinement code explicitly supports multiple face styles and non-human/stylized subjects; a human-only test set would miss regressions.
4. **Test speech animation by language and articulation.** English and Mandarin have separate phoneme logic, and the animation model includes tongue/lip behavior as well as jaw opening.
5. **Treat export synchronization as an end-to-end concern.** Validate audio preparation, segment boundaries, final muxing, and sync checks together when modifying export code.
6. **Keep credentials and model configuration server-side.** Follow the existing environment/configuration patterns when changing Gemini, Firebase, or speech integrations.

## Scope and verification

These notes were created from a remote GitHub source review of the `main` branch. No local clone was created, and no dependency installation, build, automated tests, live API calls, or rendered export was executed as part of this review. Re-check the current source before making implementation decisions, since the branch may have changed after this document was written.

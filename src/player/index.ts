// VoxFrame player/renderer public API.
// Editor and host apps must import the player only through this entry
// (or the per-module subpaths under ./api/*, which preserve code-splitting).
// The player never imports editor code; both depend on ../core.
export { renderLipSyncFrame, preparePortraitBuffer, computeSquareCoverCrop } from './api/lipSyncRenderer';
export type { RenderFrameParams, PreparedPortrait } from './api/lipSyncRenderer';
export { buildAudioTimeline, sampleTimelineAtInto } from './api/audioFeatures';
export { applyPhonemesToAudioTimeline, buildSpeechVisemeSchedule } from './api/phonemeVisemes';

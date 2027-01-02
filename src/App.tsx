// Composition root. State ownership: src/app/state/* (editor vs player vs
// performance vs body/stage vs audio-live refs). Behaviour: src/app/logic/*,
// src/player/hooks/* (render loop, live call, portrait/audio),
// src/editor/hooks/* (portrait/anchor/profile/panel handlers). Layout:
// src/app/AppShell.tsx. Modules communicate through the typed AppContext
// (src/app/appContext.ts), merged here in original statement order:
// state declarations first, then logic/effects in original relative order.
import { useEditorPortraitState } from './app/state/useEditorPortraitState';
import { usePlayerConfigState } from './app/state/usePlayerConfigState';
import { usePerformanceLiveState } from './app/state/usePerformanceLiveState';
import { useBodyStageState } from './app/state/useBodyStageState';
import { useAudioLiveRefs } from './app/state/useAudioLiveRefs';
import { useEditorAuxState } from './app/state/useEditorAuxState';
import { useEditorPreviewLogic } from './app/logic/useEditorPreviewLogic';
import { useVoiceProviderLogic } from './app/logic/useVoiceProviderLogic';
import { useStageBackdropLogic } from './app/logic/useStageBackdropLogic';
import { useBodyStageLogic } from './app/logic/useBodyStageLogic';
import { useUndoPlaybackLogic } from './app/logic/useUndoPlaybackLogic';
import { useRefSyncLogic } from './app/logic/useRefSyncLogic';
import { usePortraitBufferAudioLogic } from './player/hooks/usePortraitBufferAudioLogic';
import { useStageRenderLoop } from './player/hooks/useStageRenderLoop';
import { useLiveCallLogic } from './player/hooks/useLiveCallLogic';
import { usePortraitAnchorHandlers } from './editor/hooks/usePortraitAnchorHandlers';
import { useProfileShapeHandlers } from './editor/hooks/useProfileShapeHandlers';
import { useProfileAutosaveLogic } from './app/logic/useProfileAutosaveLogic';
import { useEmotionSpeechHandlers } from './app/logic/useEmotionSpeechHandlers';
import { useChatExportHandlers } from './app/logic/useChatExportHandlers';
import { useRecordingStageHandlers } from './app/logic/useRecordingStageHandlers';
import { useAnchorEditingHandlers } from './editor/hooks/useAnchorEditingHandlers';
import { usePanelPointerHandlers } from './editor/hooks/usePanelPointerHandlers';
import { AppShell } from './app/AppShell';
import type { AppContext } from './app/appContext';

export default function App() {
  const ctx = {} as AppContext;
  Object.assign(ctx, useEditorPortraitState(ctx));
  Object.assign(ctx, usePlayerConfigState(ctx));
  Object.assign(ctx, usePerformanceLiveState(ctx));
  Object.assign(ctx, useBodyStageState(ctx));
  Object.assign(ctx, useAudioLiveRefs(ctx));
  Object.assign(ctx, useEditorAuxState(ctx));
  Object.assign(ctx, useEditorPreviewLogic(ctx));
  Object.assign(ctx, useVoiceProviderLogic(ctx));
  Object.assign(ctx, useStageBackdropLogic(ctx));
  Object.assign(ctx, useBodyStageLogic(ctx));
  Object.assign(ctx, useUndoPlaybackLogic(ctx));
  Object.assign(ctx, useRefSyncLogic(ctx));
  Object.assign(ctx, usePortraitBufferAudioLogic(ctx));
  Object.assign(ctx, useStageRenderLoop(ctx));
  Object.assign(ctx, useLiveCallLogic(ctx));
  Object.assign(ctx, usePortraitAnchorHandlers(ctx));
  Object.assign(ctx, useProfileShapeHandlers(ctx));
  Object.assign(ctx, useProfileAutosaveLogic(ctx));
  Object.assign(ctx, useEmotionSpeechHandlers(ctx));
  Object.assign(ctx, useChatExportHandlers(ctx));
  Object.assign(ctx, useRecordingStageHandlers(ctx));
  Object.assign(ctx, useAnchorEditingHandlers(ctx));
  Object.assign(ctx, usePanelPointerHandlers(ctx));
  return <AppShell ctx={ctx} />;
}

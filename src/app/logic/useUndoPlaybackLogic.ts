// useUndoPlaybackLogic: anchor undo snapshots and playback-speed handler
// Split from App.tsx (behaviour-preserving modularization). Statements moved
// verbatim in original relative order; former App locals arrive via the typed
// AppContext (ctx). Forward references to later logic modules read ctx.* at
// call time, matching the original closure over later declarations.

import { cloneLandmarks } from '../../core/anchorStorage';
import { type AnchorUndoSnapshot } from '../state/useAudioLiveRefs';
import { cloneBodyRig } from '../../editor/lib/defaults';
import {
  clonePhonemeLibraryStore,
  getSharedPhonemeSnapshot,
} from '../../editor/hooks/useSharedPhonemeLibrary';
import { useCallback } from 'react';
import type { AfterBodyStageLogic } from './useBodyStageLogic';

export function useUndoPlaybackLogic(appCtx: AfterBodyStageLogic) {
  const { setSpeechPlaybackSpeed, speechPlaybackSpeedRef, audioCtxRef, activeBufferSourceRef, playbackTimelineRef, landmarksRef, bodyRigRef, mouthExpressiveConfigRef, setCanUndoAnchor, setCanRedoAnchor, undoAnchorStackRef, redoAnchorStackRef } = appCtx;

  const handleSelectPlaybackSpeed = useCallback((nextSpeed: 0.25 | 0.5 | 1.0) => {
    setSpeechPlaybackSpeed(nextSpeed);
    speechPlaybackSpeedRef.current = nextSpeed;
    const src = activeBufferSourceRef.current;
    const pb = playbackTimelineRef.current;
    const ctx = audioCtxRef.current;
    if (src && pb && ctx) {
      const ctxLatency =
        (ctx as AudioContext & { outputLatency?: number }).outputLatency ||
        ctx.baseLatency ||
        0.015;
      const speakerLatency = Math.min(0.12, Math.max(0, ctxLatency));
      const curPos =
        Math.max(
          0,
          (ctx.currentTime - pb.anchorAudioTime - speakerLatency) *
            (pb.playbackSpeed ?? 1) +
            (pb.anchorTimelineTime ?? 0)
        );
      pb.anchorAudioTime = ctx.currentTime - speakerLatency;
      pb.anchorTimelineTime = curPos;
      pb.playbackSpeed = nextSpeed;
      try {
        src.playbackRate.setValueAtTime(nextSpeed, ctx.currentTime);
      } catch {
        src.playbackRate.value = nextSpeed;
      }
    }
  }, []);

  const pushUndoSnapshot = useCallback(
    (explicitSnapshot?: AnchorUndoSnapshot) => {
      const phSnap = getSharedPhonemeSnapshot();
      const snap: AnchorUndoSnapshot = explicitSnapshot ?? {
        landmarks: cloneLandmarks(landmarksRef.current),
        bodyRig: cloneBodyRig(bodyRigRef.current),
        phonemeStore: clonePhonemeLibraryStore(phSnap.store),
        phonemeSelectedId: phSnap.selectedId,
        mouthExpressiveConfig: mouthExpressiveConfigRef.current
          ? {
              ...mouthExpressiveConfigRef.current,
              ...(mouthExpressiveConfigRef.current.visemeTuning
                ? { visemeTuning: { ...mouthExpressiveConfigRef.current.visemeTuning } }
                : {}),
            }
          : undefined,
      };
      undoAnchorStackRef.current.push(snap);
      if (undoAnchorStackRef.current.length > 50) {
        undoAnchorStackRef.current.shift();
      }
      redoAnchorStackRef.current = [];
      setCanUndoAnchor(true);
      setCanRedoAnchor(false);
    },
    []
  );
  return { handleSelectPlaybackSpeed, pushUndoSnapshot };
}

export type AfterUndoPlaybackLogic = AfterBodyStageLogic & ReturnType<typeof useUndoPlaybackLogic>;

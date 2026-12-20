// useBodyStageLogic: head-turn debug, hair anchors and multi-insert handlers
// Split from App.tsx (behaviour-preserving modularization). Statements moved
// verbatim in original relative order; former App locals arrive via the typed
// AppContext (ctx). Forward references to later logic modules read ctx.* at
// call time, matching the original closure over later declarations.

import { insertHairExtraAnchor, removeHairExtraAnchor, resetHairAnchors, cloneLandmarks, insertMultipleAnchorsBetweenPoints } from '../../core/anchorStorage';
import { useEffect, useCallback } from 'react';
import type { AfterStageBackdropLogic } from './useStageBackdropLogic';

export function useBodyStageLogic(appCtx: AfterStageBackdropLogic) {
  const { setLandmarks, selectedAnchorKey, setSelectedAnchorKey, setShowDetailedLipAnchors, setShowFineEyeContour, setShowFineBrowContour, setFreezeAnchorSway, secondaryAnchorKey, setSecondaryAnchorKey, setPickingSecondaryMode, multiInsertCount, isLive, heartbeatEnabled, heartbeatBpm, gesturesEnabled, liveBpmTextRef, activeGestureLabelRef, headTurnDebug, setHeadTurnDebug, headTurnDebugRef, compatibleSecondaryKeys, freezeAnchorSwayRef, landmarksRef, standbyOcularVersionRef } = appCtx;

  useEffect(() => {
    if (liveBpmTextRef.current) {
      liveBpmTextRef.current.textContent = heartbeatEnabled ? `${heartbeatBpm} BPM` : 'Paused';
    }
    if (activeGestureLabelRef.current) {
      activeGestureLabelRef.current.textContent = gesturesEnabled
        ? isLive
          ? 'Conversational · Natural Sway'
          : 'Sentence-synced'
        : 'Static';
    }
  }, [isLive, heartbeatEnabled, heartbeatBpm, gesturesEnabled]);

  headTurnDebugRef.current = headTurnDebug;

  const handleUpdateHeadTurnDebug = useCallback((patch: Partial<typeof headTurnDebug>) => {
    if (patch.autoSweep || patch.enabled) {
      freezeAnchorSwayRef.current = false;
      setFreezeAnchorSway(false);
    }
    setHeadTurnDebug((prev) => ({ ...prev, ...patch }));
    standbyOcularVersionRef.current += 1;
  }, []);

  // Build the head-turn debug payload for the static standby / anchor-edit render path.
  // The live animation loop has its own inline builder; without this, dragging the
  // yaw/pitch sliders while editing anchors produced no visible head motion because
  // the standby render never received headTurnDebug.
  const buildStandbyHeadTurnDebug = useCallback((freezeSway: boolean, tSec: number) => {
    const htd = headTurnDebugRef.current;
    if (freezeSway || (!htd.enabled && !htd.autoSweep)) return null;
    if (!htd.autoSweep) {
      return {
        yaw: htd.yaw,
        pitch: htd.pitch,
        rollRad: (htd.rollDeg * Math.PI) / 180,
      };
    }
    const w = tSec * 0.95;
    return {
      yaw: Math.sin(w) * 0.70 + Math.sin(2 * w + 0.5) * 0.10,
      pitch: Math.sin(w * 0.5 + 1.0) * 0.28 + Math.sin(w * 1.5 + 0.3) * 0.05,
      rollRad: ((Math.sin(w + 0.7) * 3.0 + Math.sin(2 * w) * 0.9) * Math.PI) / 180,
    };
  }, []);

  const handleAddHairAnchor = useCallback(() => {
    setLandmarks((prev) => {
      const next = insertHairExtraAnchor(prev);
      landmarksRef.current = next;
      standbyOcularVersionRef.current += 1;
      return next;
    });
  }, []);

  const handleRemoveHairAnchor = useCallback(() => {
    setLandmarks((prev) => {
      const next = removeHairExtraAnchor(prev, selectedAnchorKey);
      landmarksRef.current = next;
      standbyOcularVersionRef.current += 1;
      return next;
    });
  }, [selectedAnchorKey]);

  const handleResetHairAnchors = useCallback(() => {
    setLandmarks((prev) => {
      const next = resetHairAnchors(prev);
      landmarksRef.current = next;
      standbyOcularVersionRef.current += 1;
      return next;
    });
  }, []);

  const handleUpdateHairSway = useCallback((v: number) => {
    setLandmarks((prev) => {
      const next = cloneLandmarks(prev);
      next.hairSwayIntensity = Math.max(0, Math.min(1.5, v));
      landmarksRef.current = next;
      standbyOcularVersionRef.current += 1;
      return next;
    });
  }, []);

  useEffect(() => {
    if (!selectedAnchorKey) {
      setSecondaryAnchorKey(null);
      setPickingSecondaryMode(false);
      return;
    }
    if (secondaryAnchorKey && !compatibleSecondaryKeys.has(secondaryAnchorKey)) {
      setSecondaryAnchorKey(null);
    }
  }, [selectedAnchorKey, secondaryAnchorKey, compatibleSecondaryKeys]);

  const handleInsertMultipleBetweenPoints = useCallback(() => {
    if (!selectedAnchorKey || !secondaryAnchorKey) return;
    const { next, insertedKeys } = insertMultipleAnchorsBetweenPoints(
      landmarksRef.current,
      selectedAnchorKey,
      secondaryAnchorKey,
      multiInsertCount
    );
    if (insertedKeys.length === 0) return;
    if (insertedKeys.some((k) => k.startsWith('upperLipExtra:') || k.startsWith('lowerLipExtra:'))) {
      setShowDetailedLipAnchors(true);
    } else if (insertedKeys.some((k) => k.includes('LidExtra:'))) {
      setShowFineEyeContour(true);
    } else if (insertedKeys.some((k) => k.includes('BrowExtra:'))) {
      setShowFineBrowContour(true);
    }
    landmarksRef.current = next;
    standbyOcularVersionRef.current += 1;
    setLandmarks(next);
    setPickingSecondaryMode(false);
    setSecondaryAnchorKey(null);
    setSelectedAnchorKey(insertedKeys[0]);
  }, [selectedAnchorKey, secondaryAnchorKey, multiInsertCount]);
  return { handleUpdateHeadTurnDebug, buildStandbyHeadTurnDebug, handleAddHairAnchor, handleRemoveHairAnchor, handleResetHairAnchors, handleUpdateHairSway, handleInsertMultipleBetweenPoints };
}

export type AfterBodyStageLogic = AfterStageBackdropLogic & ReturnType<typeof useBodyStageLogic>;

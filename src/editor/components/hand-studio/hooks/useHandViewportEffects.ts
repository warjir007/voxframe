/** Latest-value ref, square-stage sizing, focus and portrait drawing effects. */
import React, { useEffect, useCallback, useRef } from 'react';
import { getEnabledFingersMap } from '../../../../player/api/bodyRigEngine';
import { computeSquareCoverCrop } from '../../../../player/api/lipSyncRenderer';
import { applyImageCorsPolicy } from '../../../../core/helpers/portraitImage';
import type { BodyRigState, Point2D } from '../../../../core/types';
import { CANVAS_SIZE, FINGER_META } from '../constants';
import { clampCoord, clampRange, resolvePalmCenter, resolveArmHandKeypoints } from '../helpers';
import type { HandSide, HandStudioViewModel } from '../types';

export function useHandViewportEffects(input: Pick<
    HandStudioViewModel,
    'isOpen' |
    'initialSide' |
    'bodyRig' |
    'sourceCanvas' |
    'portraitSrc' |
    'onChangeBodyRig' |
    'side' |
    'setSide' |
    'setSelectedPoint' |
    'rigidHandMove' |
    'wristSoloMove' |
    'chainFollow' |
    'setZoom' |
    'setPan' |
    'setSquareSizePx' |
    'setPlacingStep' |
    'setPlacingWristPt' |
    'setActionNotice' |
    'initialSnapshotRef' |
    'nativeImgRef' |
    'previewCanvasRef' |
    'stageContainerRef' |
    'armKey' |
    'arm' |
    'handKeypoints' |
    'palmCenter'
  >) {
  const {
    isOpen,
    initialSide,
    bodyRig,
    sourceCanvas,
    portraitSrc,
    onChangeBodyRig,
    side,
    setSide,
    setSelectedPoint,
    rigidHandMove,
    wristSoloMove,
    chainFollow,
    setZoom,
    setPan,
    setSquareSizePx,
    setPlacingStep,
    setPlacingWristPt,
    setActionNotice,
    initialSnapshotRef,
    nativeImgRef,
    previewCanvasRef,
    stageContainerRef,
    armKey,
    arm,
    handKeypoints,
    palmCenter,
  } = input;
  const latestRef = useRef({
    bodyRig,
    side,
    armKey,
    arm,
    handKeypoints,
    palmCenter,
    rigidHandMove,
    wristSoloMove,
    chainFollow,
    onChangeBodyRig,
  });
  latestRef.current = {
    bodyRig,
    side,
    armKey,
    arm,
    handKeypoints,
    palmCenter,
    rigidHandMove,
    wristSoloMove,
    chainFollow,
    onChangeBodyRig,
  };

  // Enforce exact 1:1 square container pixels regardless of modal viewport aspect ratio
  useEffect(() => {
    if (!isOpen) return;
    const el = stageContainerRef.current;
    if (!el) return;
    const updateSize = () => {
      const rect = el.getBoundingClientRect();
      const s = Math.max(180, Math.floor(Math.min(rect.width - 24, rect.height - 24)));
      setSquareSizePx(s);
    };
    updateSize();
    const ro = new ResizeObserver(updateSize);
    ro.observe(el);
    return () => ro.disconnect();
  }, [isOpen]);

  // Focus viewport on a specific hand side (including slight forearm approach so wrist stays clear of frame edge)
  const focusOnHand = useCallback((targetRig: BodyRigState, targetSide: HandSide) => {
    const tArm = targetRig.anchors[targetSide === 'left' ? 'leftArm' : 'rightArm'];
    const tHk = resolveArmHandKeypoints(tArm, targetSide === 'left');
    const tPalm = resolvePalmCenter(tArm);
    const foreApproach: Point2D = {
      x: clampCoord(tArm.wrist.x + (tArm.elbow.x - tArm.wrist.x) * 0.28),
      y: clampCoord(tArm.wrist.y + (tArm.elbow.y - tArm.wrist.y) * 0.28),
    };
    const tEnabled = getEnabledFingersMap(tArm);
    const pts: Point2D[] = [tArm.wrist, foreApproach, tPalm];
    for (const fMeta of FINGER_META) {
      if (tEnabled[fMeta.id]) {
        pts.push(tHk[fMeta.keys[3]]);
      }
    }
    let minX = 1000;
    let maxX = 0;
    let minY = 1000;
    let maxY = 0;
    for (const p of pts) {
      if (p.x < minX) minX = p.x;
      if (p.x > maxX) maxX = p.x;
      if (p.y < minY) minY = p.y;
      if (p.y > maxY) maxY = p.y;
    }
    const cx = (minX + maxX) * 0.5;
    const cy = (minY + maxY) * 0.5;
    const span = Math.max(95, maxX - minX, maxY - minY);
    const targetZoom = clampRange(Math.round((440 / span) * 10) / 10, 2.0, 5.0);
    setZoom(targetZoom);
    const pctPerPx = targetZoom / 10;
    setPan({
      x: clampRange((500 - cx) * pctPerPx, -480, 480),
      y: clampRange((500 - cy) * pctPerPx, -480, 480),
    });
  }, []);

  useEffect(() => {
    if (!isOpen) return;
    initialSnapshotRef.current = JSON.parse(JSON.stringify(bodyRig)) as BodyRigState;
    setSide(initialSide);
    setSelectedPoint('palmCenter');
    setPlacingStep('idle');
    setPlacingWristPt(null);
    setActionNotice(null);
    focusOnHand(bodyRig, initialSide);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isOpen, initialSide]);

  // Draw sourceCanvas immediately, then upgrade to crisp native-resolution portraitSrc when loaded
  useEffect(() => {
    if (!isOpen) return;
    let cancelled = false;
    nativeImgRef.current = null;
    const canvas = previewCanvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    if (sourceCanvas) {
      ctx.clearRect(0, 0, CANVAS_SIZE, CANVAS_SIZE);
      ctx.drawImage(sourceCanvas, 0, 0, CANVAS_SIZE, CANVAS_SIZE);
    }

    if (portraitSrc) {
      const img = new Image();
      applyImageCorsPolicy(img, portraitSrc);
      img.onload = () => {
        if (cancelled || img.naturalWidth <= 0 || img.naturalHeight <= 0) return;
        nativeImgRef.current = img;
        const c = previewCanvasRef.current;
        const cctx = c?.getContext('2d');
        if (!cctx) return;
        cctx.clearRect(0, 0, CANVAS_SIZE, CANVAS_SIZE);
        cctx.imageSmoothingEnabled = true;
        cctx.imageSmoothingQuality = 'high';
        const { sx, sy, sw, sh } = computeSquareCoverCrop(
          img.naturalWidth,
          img.naturalHeight
        );
        cctx.drawImage(img, sx, sy, sw, sh, 0, 0, CANVAS_SIZE, CANVAS_SIZE);
      };
      img.src = portraitSrc;
    }

    return () => {
      cancelled = true;
    };
  }, [isOpen, sourceCanvas, portraitSrc]);

  return { latestRef, focusOnHand };
}

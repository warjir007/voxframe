import {
  cloneLandmarks,
  getEyeIrisScale,
  getEyeNormalizedRadius,
  formatLipAnchorKeyString,
  resolveContourPointByKey,
} from '../../../../core/anchorStorage';
import {
  type EyeGroupTarget,
  getEyeRotationCenter,
  getMouthRotationCenter,
  type LandmarkKey,
} from '../../../lib/anchorTransforms';
import {
  deriveDefaultArmpitPoint,
  deriveDefaultUpperArmEdgePoint,
  solveTwoBoneArmIK,
} from '../../../../player/api/bodyRigEngine';
import { EYE_GEOMETRY_RATIOS } from '../../../../player/api/ocularExpression';
import {
  type BodyRigState,
  type HandKeypoints21,
  type Point2D,
} from '../../../../core/types';
import type {
  BodyDragHandle,
  EyeMaskHandleKind,
  OverlayContext,
} from './types';

/** Pointer-down handlers that begin every overlay drag (eye/mouth/face
 *  groups, resize/rotate/pupil/mask handles, single anchors, body joints)
 *  plus nearest-anchor capture for touch. Recreated each render so they
 *  close over current props, exactly as when they lived in AnchorOverlay. */
export type DragHandlerDeps = Pick<
  OverlayContext,
  | 'landmarks'
  | 'editTarget'
  | 'bodyRig'
  | 'placingEyeStep'
  | 'onPlaceEyeClick'
  | 'selectedAnchorKey'
  | 'onSelectAnchorKey'
  | 'selectedBodyAnchorId'
  | 'onSelectBodyAnchor'
  | 'selectionLocked'
  | 'pickingSecondaryMode'
  | 'onPickSecondaryAnchorKey'
  | 'suppressDrag'
  | 'svgRef'
  | 'setDraggingKey'
  | 'setDraggingMouthGroup'
  | 'setDraggingFaceGroup'
  | 'setDraggingEyeGroup'
  | 'setResizingEye'
  | 'setEyeResizeHud'
  | 'setResizingIris'
  | 'setIrisResizeHud'
  | 'setRotatingMouth'
  | 'setRotatingEye'
  | 'setRotationHud'
  | 'setDraggingBodyHandle'
  | 'setDraggingPupil'
  | 'setDraggingMaskHandle'
  | 'activeDragRef'
  | 'latestPropsRef'
  | 'full'
  | 'clampPoint'
  | 'captureSvgPointer'
>;

export function createDragHandlers(deps: DragHandlerDeps) {
  const {
    landmarks,
    editTarget,
    bodyRig,
    placingEyeStep,
    onPlaceEyeClick,
    selectedAnchorKey,
    onSelectAnchorKey,
    selectedBodyAnchorId,
    onSelectBodyAnchor,
    selectionLocked,
    pickingSecondaryMode,
    onPickSecondaryAnchorKey,
    suppressDrag,
    svgRef,
    setDraggingKey,
    setDraggingMouthGroup,
    setDraggingFaceGroup,
    setDraggingEyeGroup,
    setResizingEye,
    setEyeResizeHud,
    setResizingIris,
    setIrisResizeHud,
    setRotatingMouth,
    setRotatingEye,
    setRotationHud,
    setDraggingBodyHandle,
    setDraggingPupil,
    setDraggingMaskHandle,
    activeDragRef,
    latestPropsRef,
    full,
    clampPoint,
    captureSvgPointer,
  } = deps;
  const startEyeGroupDrag = (target: EyeGroupTarget, e: React.PointerEvent) => {
    if (placingEyeStep !== 'idle' || activeDragRef.current) return;
    if (selectionLocked && selectedAnchorKey && !pickingSecondaryMode) {
      e.preventDefault();
      e.stopPropagation();
      startLockedFaceKeyDrag(selectedAnchorKey, e);
      return;
    }
    if (target === 'left') onSelectAnchorKey?.('leftEye');
    else if (target === 'right') onSelectAnchorKey?.('rightEye');
    else onSelectAnchorKey?.(null);
    e.preventDefault();
    e.stopPropagation();
    const pt = clampPoint(e.clientX, e.clientY);
    if (!pt) return;
    captureSvgPointer(e.pointerId);
    activeDragRef.current = {
      kind: 'eye',
      target,
      pointerId: e.pointerId,
      startPt: pt,
      snapshot: cloneLandmarks(landmarks),
    };
    setDraggingEyeGroup(target);
  };

  const startEyeResizeDrag = (side: 'left' | 'right', e: React.PointerEvent) => {
    if (placingEyeStep !== 'idle') return;
    e.preventDefault();
    e.stopPropagation();
    captureSvgPointer(e.pointerId);
    const center = side === 'left' ? { ...full.leftEye } : { ...full.rightEye };
    const curR = getEyeNormalizedRadius(landmarks, side);
    activeDragRef.current = {
      kind: 'resizeEye',
      side,
      pointerId: e.pointerId,
      center,
      snapshot: cloneLandmarks(landmarks),
    };
    setResizingEye(side);
    setEyeResizeHud({
      cx: center.x,
      cy: center.y,
      r: curR * 1000,
      pct: Math.round(curR * 1000) / 10,
    });
  };

  const startIrisResizeDrag = (side: 'left' | 'right', e: React.PointerEvent) => {
    if (placingEyeStep !== 'idle') return;
    e.preventDefault();
    e.stopPropagation();
    captureSvgPointer(e.pointerId);
    const center = side === 'left' ? { ...full.leftEye } : { ...full.rightEye };
    const orbitR = getEyeNormalizedRadius(landmarks, side) * 1000;
    const curScale = getEyeIrisScale(landmarks, side);
    const curIrisR = Math.max(
      1.5,
      Math.min(orbitR * 0.92, orbitR * EYE_GEOMETRY_RATIOS.irisRatio * curScale)
    );
    activeDragRef.current = {
      kind: 'resizeIris',
      side,
      pointerId: e.pointerId,
      center,
      orbitR,
      snapshot: cloneLandmarks(landmarks),
    };
    setResizingIris(side);
    setIrisResizeHud({
      cx: center.x,
      cy: center.y,
      irisR: curIrisR,
      pct: Math.round(curScale * 100),
    });
  };

  const startPupilDrag = (side: 'left' | 'right', e: React.PointerEvent) => {
    if (placingEyeStep !== 'idle') return;
    e.preventDefault();
    e.stopPropagation();
    captureSvgPointer(e.pointerId);
    const center = side === 'left' ? { ...full.leftEye } : { ...full.rightEye };
    const orbitR = getEyeNormalizedRadius(landmarks, side) * 1000;
    const curScale = getEyeIrisScale(landmarks, side);
    const curIrisR = Math.max(
      1.5,
      Math.min(orbitR * 0.92, orbitR * EYE_GEOMETRY_RATIOS.irisRatio * curScale)
    );
    const maxOffset = Math.max(2, orbitR - curIrisR);
    activeDragRef.current = {
      kind: 'dragPupil',
      side,
      pointerId: e.pointerId,
      center,
      maxOffset,
      snapshot: cloneLandmarks(landmarks),
    };
    setDraggingPupil(side);
  };

  const startMaskHandleDrag = (
    side: 'left' | 'right',
    handle: EyeMaskHandleKind,
    e: React.PointerEvent
  ) => {
    if (placingEyeStep !== 'idle') return;
    e.preventDefault();
    e.stopPropagation();
    captureSvgPointer(e.pointerId);
    const center = side === 'left' ? { ...full.leftEye } : { ...full.rightEye };
    const orbitR = getEyeNormalizedRadius(landmarks, side) * 1000;
    activeDragRef.current = {
      kind: 'dragMask',
      side,
      handle,
      pointerId: e.pointerId,
      center,
      orbitR,
      snapshot: cloneLandmarks(landmarks),
    };
    setDraggingMaskHandle({ side, handle });
  };

  const resolveBodyHandleAndPoint = (
    rig: BodyRigState,
    id: string
  ): { handle: BodyDragHandle; pt: Point2D } | null => {
    const { neck, chestCenter, pelvis, leftArm, rightArm, leftLeg, rightLeg } = rig.anchors;
    const isIkPreview =
      latestPropsRef.current.bodyDragMode === 'ik' ||
      latestPropsRef.current.bodyDragMode === 'preview';
    const resolvePoseArm = (side: 'left' | 'right') => {
      const arm = side === 'left' ? leftArm : rightArm;
      const target = side === 'left' ? rig.ikTargets?.leftWrist : rig.ikTargets?.rightWrist;
      if (!isIkPreview || !target) return null;
      return solveTwoBoneArmIK(arm, target, 0, arm.poseClass, arm.fingerCurls, 0, arm.zLayer);
    };
    if (id === 'neck') return { handle: { kind: 'torso', key: 'neck' }, pt: neck };
    if (id === 'chest') return { handle: { kind: 'torso', key: 'chestCenter' }, pt: chestCenter };
    if (id === 'pelvis') return { handle: { kind: 'torso', key: 'pelvis' }, pt: pelvis };
    if (id === 'ik-left') {
      return {
        handle: { kind: 'ik', side: 'left' },
        pt: resolvePoseArm('left')?.wrist ?? rig.ikTargets?.leftWrist ?? leftArm.wrist,
      };
    }
    if (id === 'ik-right') {
      return {
        handle: { kind: 'ik', side: 'right' },
        pt: resolvePoseArm('right')?.wrist ?? rig.ikTargets?.rightWrist ?? rightArm.wrist,
      };
    }
    if (id === 'l-shoulder-top') {
      return {
        handle: { kind: 'arm', side: 'leftArm', joint: 'upperArmEdge' },
        pt:
          leftArm.upperArmEdge ??
          deriveDefaultUpperArmEdgePoint(leftArm, neck, chestCenter, rightArm.shoulder),
      };
    }
    if (id === 'r-shoulder-top') {
      return {
        handle: { kind: 'arm', side: 'rightArm', joint: 'upperArmEdge' },
        pt:
          rightArm.upperArmEdge ??
          deriveDefaultUpperArmEdgePoint(rightArm, neck, chestCenter, leftArm.shoulder),
      };
    }
    if (id === 'l-armpit') {
      return {
        handle: { kind: 'arm', side: 'leftArm', joint: 'armpit' },
        pt: leftArm.armpit ?? deriveDefaultArmpitPoint(leftArm, chestCenter, rightArm.shoulder),
      };
    }
    if (id === 'r-armpit') {
      return {
        handle: { kind: 'arm', side: 'rightArm', joint: 'armpit' },
        pt: rightArm.armpit ?? deriveDefaultArmpitPoint(rightArm, chestCenter, leftArm.shoulder),
      };
    }
    if (id === 'l-shoulder') return { handle: { kind: 'arm', side: 'leftArm', joint: 'shoulder' }, pt: resolvePoseArm('left')?.shoulder ?? leftArm.shoulder };
    if (id === 'r-shoulder') return { handle: { kind: 'arm', side: 'rightArm', joint: 'shoulder' }, pt: resolvePoseArm('right')?.shoulder ?? rightArm.shoulder };
    if (id === 'l-elbow') return { handle: { kind: 'arm', side: 'leftArm', joint: 'elbow' }, pt: resolvePoseArm('left')?.elbow ?? leftArm.elbow };
    if (id === 'r-elbow') return { handle: { kind: 'arm', side: 'rightArm', joint: 'elbow' }, pt: resolvePoseArm('right')?.elbow ?? rightArm.elbow };
    if (id === 'l-wrist') return { handle: { kind: 'arm', side: 'leftArm', joint: 'wrist' }, pt: resolvePoseArm('left')?.wrist ?? leftArm.wrist };
    if (id === 'r-wrist') return { handle: { kind: 'arm', side: 'rightArm', joint: 'wrist' }, pt: resolvePoseArm('right')?.wrist ?? rightArm.wrist };
    if (id === 'l-palm') return { handle: { kind: 'arm', side: 'leftArm', joint: 'palmCenter' }, pt: resolvePoseArm('left')?.palmCenter ?? leftArm.palmCenter ?? leftArm.wrist };
    if (id === 'r-palm') return { handle: { kind: 'arm', side: 'rightArm', joint: 'palmCenter' }, pt: resolvePoseArm('right')?.palmCenter ?? rightArm.palmCenter ?? rightArm.wrist };
    if (id === 'l-hip' && leftLeg) return { handle: { kind: 'leg', side: 'leftLeg', joint: 'hip' }, pt: leftLeg.hip };
    if (id === 'l-knee' && leftLeg) return { handle: { kind: 'leg', side: 'leftLeg', joint: 'knee' }, pt: leftLeg.knee };
    if (id === 'l-ankle' && leftLeg) return { handle: { kind: 'leg', side: 'leftLeg', joint: 'ankle' }, pt: leftLeg.ankle };
    if (id === 'l-foot' && leftLeg) return { handle: { kind: 'leg', side: 'leftLeg', joint: 'footCenter' }, pt: leftLeg.footCenter ?? leftLeg.ankle };
    if (id === 'r-hip' && rightLeg) return { handle: { kind: 'leg', side: 'rightLeg', joint: 'hip' }, pt: rightLeg.hip };
    if (id === 'r-knee' && rightLeg) return { handle: { kind: 'leg', side: 'rightLeg', joint: 'knee' }, pt: rightLeg.knee };
    if (id === 'r-ankle' && rightLeg) return { handle: { kind: 'leg', side: 'rightLeg', joint: 'ankle' }, pt: rightLeg.ankle };
    if (id === 'r-foot' && rightLeg) return { handle: { kind: 'leg', side: 'rightLeg', joint: 'footCenter' }, pt: rightLeg.footCenter ?? rightLeg.ankle };
    if (id.startsWith('leftArm-') || id.startsWith('rightArm-')) {
      const side = id.startsWith('leftArm-') ? 'leftArm' : 'rightArm';
      const kpKey = id.slice(side.length + 1) as Exclude<keyof HandKeypoints21, 'wrist'>;
      const hk = resolvePoseArm(side === 'leftArm' ? 'left' : 'right')?.handKeypoints ?? rig.anchors[side].handKeypoints;
      if (hk && hk[kpKey]) {
        return { handle: { kind: 'handKeypoint', side, kpKey }, pt: hk[kpKey] };
      }
    }
    return null;
  };

  const startLockedFaceKeyDrag = (keyStr: string, e: React.PointerEvent): boolean => {
    const pt = clampPoint(e.clientX, e.clientY);
    if (!pt) return false;
    const origPt = resolveContourPointByKey(landmarks, keyStr);
    if (!origPt) return false;

    if (keyStr.startsWith('upperLipExtra:') || keyStr.startsWith('lowerLipExtra:')) {
      const isUpper = keyStr.startsWith('upperLipExtra:');
      const index = Number(keyStr.slice(isUpper ? 'upperLipExtra:'.length : 'lowerLipExtra:'.length));
      if (!Number.isInteger(index) || index < 0) return false;
      captureSvgPointer(e.pointerId);
      activeDragRef.current = {
        kind: 'lipExtra',
        side: isUpper ? 'upper' : 'lower',
        index,
        pointerId: e.pointerId,
        startPt: pt,
        origPt,
      };
      setDraggingKey(keyStr);
      return true;
    }

    const extraFields = [
      'leftUpperLidExtra',
      'leftLowerLidExtra',
      'leftHiddenLidExtra',
      'rightUpperLidExtra',
      'rightLowerLidExtra',
      'rightHiddenLidExtra',
      'leftBrowExtra',
      'rightBrowExtra',
      'hairExtra',
      'faceExtra',
      'upperInnerLipExtra',
      'lowerInnerLipExtra',
      'nasolabialLeft',
      'nasolabialRight',
    ] as const;
    for (const f of extraFields) {
      if (keyStr.startsWith(`${f}:`)) {
        const index = Number(keyStr.slice(f.length + 1));
        if (!Number.isInteger(index) || index < 0) return false;
        captureSvgPointer(e.pointerId);
        activeDragRef.current = {
          kind: 'contourExtra',
          field: f,
          index,
          pointerId: e.pointerId,
          startPt: pt,
          origPt,
        };
        setDraggingKey(keyStr);
        return true;
      }
    }

    captureSvgPointer(e.pointerId);
    activeDragRef.current = {
      kind: 'key',
      key: keyStr as LandmarkKey,
      pointerId: e.pointerId,
      startPt: pt,
      origPt,
    };
    setDraggingKey(keyStr);
    return true;
  };

  const handleSvgBackdropPointerDown = (e: React.PointerEvent<SVGSVGElement>) => {
    if (suppressDrag || e.button === 1 || activeDragRef.current) return;
    if (editTarget === 'body') return;
    if (placingEyeStep !== 'left' && placingEyeStep !== 'right') {
      if (selectionLocked && selectedAnchorKey && !pickingSecondaryMode) {
        e.preventDefault();
        e.stopPropagation();
        startLockedFaceKeyDrag(selectedAnchorKey, e);
      }
      return;
    }
    e.preventDefault();
    e.stopPropagation();
    const pt = clampPoint(e.clientX, e.clientY);
    if (!pt) return;
    onPlaceEyeClick?.(placingEyeStep, pt);
  };

  const handlePointerDown = (key: LandmarkKey, e: React.PointerEvent) => {
    if (activeDragRef.current) return;
    e.preventDefault();
    e.stopPropagation();
    if (pickingSecondaryMode && onPickSecondaryAnchorKey) {
      onPickSecondaryAnchorKey(key);
      return;
    }
    if (selectionLocked && selectedAnchorKey && selectedAnchorKey !== key) {
      startLockedFaceKeyDrag(selectedAnchorKey, e);
      return;
    }
    onSelectAnchorKey?.(key);
    const pt = clampPoint(e.clientX, e.clientY);
    const origPt = resolveContourPointByKey(landmarks, key) ?? ((full as Record<string, unknown>)[key] as Point2D);
    if (!pt || !origPt) return;
    captureSvgPointer(e.pointerId);
    activeDragRef.current = {
      kind: 'key',
      key,
      pointerId: e.pointerId,
      startPt: pt,
      origPt,
    };
    setDraggingKey(key);
  };

  const handleExtraLipPointerDown = (
    side: 'upper' | 'lower',
    index: number,
    e: React.PointerEvent
  ) => {
    if (activeDragRef.current) return;
    const keyStr = formatLipAnchorKeyString({ kind: 'extra', side, index });
    e.preventDefault();
    e.stopPropagation();
    if (pickingSecondaryMode && onPickSecondaryAnchorKey) {
      onPickSecondaryAnchorKey(keyStr);
      return;
    }
    if (selectionLocked && selectedAnchorKey && selectedAnchorKey !== keyStr) {
      startLockedFaceKeyDrag(selectedAnchorKey, e);
      return;
    }
    onSelectAnchorKey?.(keyStr);
    const pt = clampPoint(e.clientX, e.clientY);
    const origPt = resolveContourPointByKey(landmarks, keyStr);
    if (!pt || !origPt) return;
    captureSvgPointer(e.pointerId);
    activeDragRef.current = {
      kind: 'lipExtra',
      side,
      index,
      pointerId: e.pointerId,
      startPt: pt,
      origPt,
    };
    setDraggingKey(keyStr);
  };

  const handleContourExtraPointerDown = (
    field:
      | 'leftUpperLidExtra'
      | 'leftLowerLidExtra'
      | 'leftHiddenLidExtra'
      | 'rightUpperLidExtra'
      | 'rightLowerLidExtra'
      | 'rightHiddenLidExtra'
      | 'leftBrowExtra'
      | 'rightBrowExtra'
      | 'hairExtra'
      | 'faceExtra'
      | 'upperInnerLipExtra'
      | 'lowerInnerLipExtra'
      | 'nasolabialLeft'
      | 'nasolabialRight',
    index: number,
    e: React.PointerEvent
  ) => {
    if (activeDragRef.current) return;
    const keyStr = `${field}:${index}`;
    e.preventDefault();
    e.stopPropagation();
    if (pickingSecondaryMode && onPickSecondaryAnchorKey) {
      onPickSecondaryAnchorKey(keyStr);
      return;
    }
    if (selectionLocked && selectedAnchorKey && selectedAnchorKey !== keyStr) {
      startLockedFaceKeyDrag(selectedAnchorKey, e);
      return;
    }
    onSelectAnchorKey?.(keyStr);
    const pt = clampPoint(e.clientX, e.clientY);
    const origPt = resolveContourPointByKey(landmarks, keyStr);
    if (!pt || !origPt) return;
    captureSvgPointer(e.pointerId);
    activeDragRef.current = {
      kind: 'contourExtra',
      field,
      index,
      pointerId: e.pointerId,
      startPt: pt,
      origPt,
    };
    setDraggingKey(keyStr);
  };

  const handleMouthGroupPointerDown = (e: React.PointerEvent) => {
    if (activeDragRef.current) return;
    if (selectionLocked && selectedAnchorKey) {
      e.preventDefault();
      e.stopPropagation();
      startLockedFaceKeyDrag(selectedAnchorKey, e);
      return;
    }
    onSelectAnchorKey?.(null);
    e.preventDefault();
    e.stopPropagation();
    const pt = clampPoint(e.clientX, e.clientY);
    if (!pt) return;
    captureSvgPointer(e.pointerId);
    activeDragRef.current = {
      kind: 'mouth',
      pointerId: e.pointerId,
      startPt: pt,
      snapshot: cloneLandmarks(landmarks),
    };
    setDraggingMouthGroup(true);
  };

  const handleFaceGroupPointerDown = (e: React.PointerEvent) => {
    if (activeDragRef.current) return;
    if (selectionLocked && selectedAnchorKey) {
      e.preventDefault();
      e.stopPropagation();
      startLockedFaceKeyDrag(selectedAnchorKey, e);
      return;
    }
    onSelectAnchorKey?.(null);
    e.preventDefault();
    e.stopPropagation();
    const pt = clampPoint(e.clientX, e.clientY);
    if (!pt) return;
    captureSvgPointer(e.pointerId);
    activeDragRef.current = {
      kind: 'face',
      pointerId: e.pointerId,
      startPt: pt,
      snapshot: cloneLandmarks(landmarks),
    };
    setDraggingFaceGroup(true);
  };

  const startMouthRotateDrag = (e: React.PointerEvent) => {
    if (activeDragRef.current) return;
    e.preventDefault();
    e.stopPropagation();
    const pt = clampPoint(e.clientX, e.clientY);
    if (!pt) return;
    const snapshot = cloneLandmarks(landmarks);
    const pivot = getMouthRotationCenter(snapshot);
    captureSvgPointer(e.pointerId);
    activeDragRef.current = {
      kind: 'rotateMouth',
      pointerId: e.pointerId,
      pivot,
      lastAngle: Math.atan2(pt.y - pivot.y, pt.x - pivot.x),
      accumulatedDelta: 0,
      snapshot,
    };
    setRotatingMouth(true);
    setRotationHud({ pivot, handlePt: pt, deg: 0, color: '#34d399' });
  };

  const startEyeRotateDrag = (target: EyeGroupTarget, e: React.PointerEvent) => {
    if (activeDragRef.current) return;
    e.preventDefault();
    e.stopPropagation();
    const pt = clampPoint(e.clientX, e.clientY);
    if (!pt) return;
    const snapshot = cloneLandmarks(landmarks);
    const pivot = getEyeRotationCenter(snapshot, target);
    captureSvgPointer(e.pointerId);
    activeDragRef.current = {
      kind: 'rotateEye',
      target,
      pointerId: e.pointerId,
      pivot,
      lastAngle: Math.atan2(pt.y - pivot.y, pt.x - pivot.x),
      accumulatedDelta: 0,
      snapshot,
    };
    setRotatingEye(target);
    setRotationHud({
      pivot,
      handlePt: pt,
      deg: 0,
      color: target === 'both' ? '#38bdf8' : '#22d3ee',
    });
  };

  const handleBodyPointerDown = (
    handle: BodyDragHandle,
    e: React.PointerEvent,
    selectId?: string,
    ptOverride?: Point2D
  ) => {
    if (activeDragRef.current) return;
    e.preventDefault();
    e.stopPropagation();
    const pt = clampPoint(e.clientX, e.clientY);
    if (!pt) return;
    const curRig = latestPropsRef.current.bodyRig;

    // When selectionLocked is active and a body anchor is selected, NEVER switch selection;
    // instead drag ONLY the locked selected body anchor by relative delta.
    if (
      selectionLocked &&
      selectedBodyAnchorId &&
      selectId !== selectedBodyAnchorId &&
      curRig
    ) {
      const locked = resolveBodyHandleAndPoint(curRig, selectedBodyAnchorId);
      if (locked) {
        captureSvgPointer(e.pointerId);
        activeDragRef.current = {
          kind: 'body',
          handle: locked.handle,
          pointerId: e.pointerId,
          startPt: pt,
          origPt: { ...locked.pt },
        };
        setDraggingBodyHandle(locked.handle);
        return;
      }
    }

    if (selectId !== undefined) {
      onSelectBodyAnchor?.(selectId);
    }
    const origPt =
      ptOverride ??
      (curRig && selectId ? resolveBodyHandleAndPoint(curRig, selectId)?.pt : undefined) ??
      pt;
    captureSvgPointer(e.pointerId);
    activeDragRef.current = {
      kind: 'body',
      handle,
      pointerId: e.pointerId,
      startPt: pt,
      origPt: { ...origPt },
    };
    setDraggingBodyHandle(handle);
  };

  // Touch-first hit resolution: enlarged hit circles overlap in dense areas
  // (eyes/lips), where DOM order would grab the wrong anchor. In the capture
  // phase, if the tap landed on an anchor (or empty backdrop) we dispatch to
  // the geometrically nearest anchor within a 52px-equivalent radius instead.
  // Other handles (rotate/resize/group/insert paths) are never stolen from.
  const handleNearestAnchorPointerDownCapture = (
    e: React.PointerEvent<SVGSVGElement>
  ) => {
    if (suppressDrag || (e.pointerType === 'mouse' && e.button !== 0) || activeDragRef.current) return;
    if (placingEyeStep !== 'idle' || selectionLocked) return;
    const svg = svgRef.current;
    if (!svg) return;
    const target = e.target as Element | null;
    const hitAnchorEl = target?.closest?.('[data-vf-anchor]') ?? null;
    if (!hitAnchorEl && target !== svg) return;
    const rect = svg.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return;
    const reachPx = e.pointerType === 'mouse' ? 22 : 18;
    let bestEl: Element | null = null;
    let bestDist = reachPx;
    svg.querySelectorAll('[data-vf-anchor]').forEach((el) => {
      const d = (el as HTMLElement).dataset;
      if (d.vfDisabled === '1') return;
      const ax = Number(d.vfX);
      const ay = Number(d.vfY);
      if (!Number.isFinite(ax) || !Number.isFinite(ay)) return;
      const sx = rect.left + (ax / 1000) * rect.width;
      const sy = rect.top + (ay / 1000) * rect.height;
      const dist = Math.hypot(e.clientX - sx, e.clientY - sy);
      if (dist < bestDist) {
        bestDist = dist;
        bestEl = el;
      }
    });
    if (!bestEl || bestEl === hitAnchorEl) return; // normal handler is correct
    const d = (bestEl as HTMLElement).dataset;
    if (d.vfKind === 'key' && d.vfKey) {
      handlePointerDown(d.vfKey as LandmarkKey, e);
    } else if (d.vfKind === 'lipExtra' && d.vfSide && d.vfIndex !== undefined) {
      handleExtraLipPointerDown(d.vfSide as 'upper' | 'lower', Number(d.vfIndex), e);
    } else if (d.vfKind === 'contourExtra' && d.vfField && d.vfIndex !== undefined) {
      handleContourExtraPointerDown(
        d.vfField as Parameters<typeof handleContourExtraPointerDown>[0],
        Number(d.vfIndex),
        e
      );
    } else if (d.vfKind === 'body' && d.vfKey && bodyRig) {
      const resolved = resolveBodyHandleAndPoint(bodyRig, d.vfKey);
      if (resolved) handleBodyPointerDown(resolved.handle, e, d.vfKey);
    }
  };

  return {
    startEyeGroupDrag,
    startEyeResizeDrag,
    startIrisResizeDrag,
    startPupilDrag,
    startMaskHandleDrag,
    resolveBodyHandleAndPoint,
    startLockedFaceKeyDrag,
    handleSvgBackdropPointerDown,
    handlePointerDown,
    handleExtraLipPointerDown,
    handleContourExtraPointerDown,
    handleMouthGroupPointerDown,
    handleFaceGroupPointerDown,
    startMouthRotateDrag,
    startEyeRotateDrag,
    handleBodyPointerDown,
    handleNearestAnchorPointerDownCapture,
  };
}

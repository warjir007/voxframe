/** Mirror/reset/revert/side-switch/finger-count actions (plain factory). */
import { buildDefaultBodyRigFromFace, FINGER_GROUP_ORDER, getDefaultEnabledFingersForCount, getFingerJointAnglesForPose } from '../../../../player/api/bodyRigEngine';
import type { BodyRigState, FingerGroup, HandJointAnglesDeg, HandKeypoints21, Point2D } from '../../../../core/types';
import { FINGER_META } from '../constants';
import { clampCoord, clampRange, resolvePalmCenter, resolveArmHandKeypoints, getAllKeypointIds } from '../helpers';
import type { HandSide, HandStudioViewModel } from '../types';

export function createHandLifecycleActions(input: Pick<
    HandStudioViewModel,
    'bodyRig' |
    'landmarks' |
    'onChangeBodyRig' |
    'setSide' |
    'selectedPoint' |
    'setSelectedPoint' |
    'fingerFilter' |
    'setFingerFilter' |
    'jointAngleFilter' |
    'setJointAngleFilter' |
    'setPlacingStep' |
    'placingFinger' |
    'setPlacingFinger' |
    'setPlacingWristPt' |
    'setActionNotice' |
    'isPlacingFinger' |
    'initialSnapshotRef' |
    'armKey' |
    'handVisKey' |
    'isLeft' |
    'curls' |
    'fingerJointAngles' |
    'handRadius' |
    'forearmWidth' |
    'sleeveLengthRatio' |
    'enabledFingersMap' |
    'focusOnHand' |
    'updateArm'
  >) {
  const {
    bodyRig,
    landmarks,
    onChangeBodyRig,
    setSide,
    selectedPoint,
    setSelectedPoint,
    fingerFilter,
    setFingerFilter,
    jointAngleFilter,
    setJointAngleFilter,
    setPlacingStep,
    placingFinger,
    setPlacingFinger,
    setPlacingWristPt,
    setActionNotice,
    isPlacingFinger,
    initialSnapshotRef,
    armKey,
    handVisKey,
    isLeft,
    curls,
    fingerJointAngles,
    handRadius,
    forearmWidth,
    sleeveLengthRatio,
    enabledFingersMap,
    focusOnHand,
    updateArm,
  } = input;
  const handleMirrorToOppositeHand = () => {
    const targetSide: HandSide = isLeft ? 'right' : 'left';
    const targetArmKey: 'leftArm' | 'rightArm' = targetSide === 'left' ? 'leftArm' : 'rightArm';
    const targetHandVisKey: 'leftHand' | 'rightHand' =
      targetSide === 'left' ? 'leftHand' : 'rightHand';
    const mirrorX = (x: number) => clampCoord(bodyRig.anchors.chestCenter.x * 2 - x);

    const srcArm = bodyRig.anchors[armKey];
    const srcHk = resolveArmHandKeypoints(srcArm, isLeft);
    const srcPalm = resolvePalmCenter(srcArm);
    const dstCurArm = bodyRig.anchors[targetArmKey];

    const mirroredWrist: Point2D = { x: mirrorX(srcArm.wrist.x), y: srcArm.wrist.y };
    const mirroredPalm: Point2D = { x: mirrorX(srcPalm.x), y: srcPalm.y };
    const mirroredHk: HandKeypoints21 = {
      wrist: mirroredWrist,
      thumbMcp: { x: mirrorX(srcHk.thumbMcp.x), y: srcHk.thumbMcp.y },
      thumbPip: { x: mirrorX(srcHk.thumbPip.x), y: srcHk.thumbPip.y },
      thumbDip: { x: mirrorX(srcHk.thumbDip.x), y: srcHk.thumbDip.y },
      thumbTip: { x: mirrorX(srcHk.thumbTip.x), y: srcHk.thumbTip.y },
      indexMcp: { x: mirrorX(srcHk.indexMcp.x), y: srcHk.indexMcp.y },
      indexPip: { x: mirrorX(srcHk.indexPip.x), y: srcHk.indexPip.y },
      indexDip: { x: mirrorX(srcHk.indexDip.x), y: srcHk.indexDip.y },
      indexTip: { x: mirrorX(srcHk.indexTip.x), y: srcHk.indexTip.y },
      middleMcp: { x: mirrorX(srcHk.middleMcp.x), y: srcHk.middleMcp.y },
      middlePip: { x: mirrorX(srcHk.middlePip.x), y: srcHk.middlePip.y },
      middleDip: { x: mirrorX(srcHk.middleDip.x), y: srcHk.middleDip.y },
      middleTip: { x: mirrorX(srcHk.middleTip.x), y: srcHk.middleTip.y },
      ringMcp: { x: mirrorX(srcHk.ringMcp.x), y: srcHk.ringMcp.y },
      ringPip: { x: mirrorX(srcHk.ringPip.x), y: srcHk.ringPip.y },
      ringDip: { x: mirrorX(srcHk.ringDip.x), y: srcHk.ringDip.y },
      ringTip: { x: mirrorX(srcHk.ringTip.x), y: srcHk.ringTip.y },
      pinkyMcp: { x: mirrorX(srcHk.pinkyMcp.x), y: srcHk.pinkyMcp.y },
      pinkyPip: { x: mirrorX(srcHk.pinkyPip.x), y: srcHk.pinkyPip.y },
      pinkyDip: { x: mirrorX(srcHk.pinkyDip.x), y: srcHk.pinkyDip.y },
      pinkyTip: { x: mirrorX(srcHk.pinkyTip.x), y: srcHk.pinkyTip.y },
    };

    onChangeBodyRig({
      ...bodyRig,
      source: 'manual',
      detected: true,
      hasVisibleArms: true,
      ikTargets: undefined,
      partVisibility: {
        ...bodyRig.partVisibility,
        [targetHandVisKey]: bodyRig.partVisibility[handVisKey],
      },
      anchors: {
        ...bodyRig.anchors,
        [targetArmKey]: {
          ...dstCurArm,
          wrist: mirroredWrist,
          palmCenter: mirroredPalm,
          handRadius,
          forearmWidth,
          sleeveLengthRatio,
          fingerCount: srcArm.fingerCount,
          enabledFingers: srcArm.enabledFingers ? { ...srcArm.enabledFingers } : undefined,
          poseClass: srcArm.poseClass,
          fingerCurls: { ...curls },
          fingerJointAngles: JSON.parse(JSON.stringify(fingerJointAngles)) as HandJointAnglesDeg,
          handKeypoints: mirroredHk,
          visible: srcArm.visible,
        },
      },
    });
    setActionNotice(`已沿躯干中轴镜像复制到${targetSide === 'left' ? '左手' : '右手'}`);
  };

  const handleResetCurrentHand = () => {
    const fbRig = buildDefaultBodyRigFromFace(landmarks);
    const fbArm = fbRig.anchors[armKey];
    updateArm((prevArm) => ({
      ...prevArm,
      wrist: { ...fbArm.wrist },
      palmCenter: fbArm.palmCenter ? { ...fbArm.palmCenter } : undefined,
      handRadius: fbArm.handRadius,
      forearmWidth: fbArm.forearmWidth,
      poseClass: fbArm.poseClass,
      fingerCurls: fbArm.fingerCurls ? { ...fbArm.fingerCurls } : undefined,
      fingerJointAngles: getFingerJointAnglesForPose('neutral'),
      handKeypoints: fbArm.handKeypoints
        ? (JSON.parse(JSON.stringify(fbArm.handKeypoints)) as HandKeypoints21)
        : undefined,
    }));
    setActionNotice(`已重置${isLeft ? '左手' : '右手'}锚点至默认人体比例`);
  };

  const handleRevertModalChanges = () => {
    if (!initialSnapshotRef.current) return;
    onChangeBodyRig(JSON.parse(JSON.stringify(initialSnapshotRef.current)) as BodyRigState);
    setActionNotice('已撤销本次打开后的所有手部修改');
  };

  const handleSwitchSide = (nextSide: HandSide) => {
    setSide(nextSide);
    setPlacingStep('idle');
    setPlacingWristPt(null);
    setActionNotice(null);
    focusOnHand(bodyRig, nextSide);
  };

  const handleSetFingerCount = (count: number) => {
    const safeCount = clampRange(Math.round(count), 0, 5);
    const nextEnabled = getDefaultEnabledFingersForCount(safeCount);
    updateArm((prevArm) => ({
      ...prevArm,
      fingerCount: safeCount,
      enabledFingers: nextEnabled,
    }));
    if (fingerFilter !== 'all' && !nextEnabled[fingerFilter]) {
      setFingerFilter('all');
    }
    if (jointAngleFilter !== 'all' && !nextEnabled[jointAngleFilter]) {
      setJointAngleFilter('all');
    }
    if (!nextEnabled[placingFinger]) {
      const firstActive = FINGER_GROUP_ORDER.find((f) => nextEnabled[f]) ?? 'thumb';
      setPlacingFinger(firstActive);
      if (isPlacingFinger) {
        setPlacingStep('idle');
        setPlacingWristPt(null);
      }
    }
    setActionNotice(
      safeCount === 0
        ? `已设为无分指手爪（0 指），仅保留手腕与掌心整体动作`
        : `已设定${isLeft ? '左手' : '右手'}为 ${safeCount} 根手指（可下方单独开关任意指位）`
    );
  };

  const handleToggleDigit = (digit: FingerGroup) => {
    const nextEnabled: Record<FingerGroup, boolean> = {
      ...enabledFingersMap,
      [digit]: !enabledFingersMap[digit],
    };
    const nextCount = FINGER_GROUP_ORDER.filter((d) => nextEnabled[d]).length;
    updateArm((prevArm) => ({
      ...prevArm,
      fingerCount: nextCount,
      enabledFingers: nextEnabled,
    }));
    if (!nextEnabled[digit]) {
      if (fingerFilter === digit) setFingerFilter('all');
      if (jointAngleFilter === digit) setJointAngleFilter('all');
      if (placingFinger === digit) {
        const firstActive = FINGER_GROUP_ORDER.find((f) => nextEnabled[f]) ?? 'thumb';
        setPlacingFinger(firstActive);
        if (isPlacingFinger) {
          setPlacingStep('idle');
          setPlacingWristPt(null);
        }
      }
      if (selectedPoint !== 'wrist' && selectedPoint !== 'palmCenter') {
        const meta = FINGER_META.find((m) => m.id === digit);
        if (meta && meta.keys.includes(selectedPoint)) {
          setSelectedPoint('palmCenter');
        }
      }
    }
    const label = FINGER_META.find((m) => m.id === digit)?.zhLabel ?? digit;
    setActionNotice(
      nextEnabled[digit]
        ? `已启用${label}（当前共 ${nextCount} 指）`
        : `已关闭${label}骨骼绑定（当前共 ${nextCount} 指）`
    );
  };

  const keypointRows = getAllKeypointIds(fingerFilter, enabledFingersMap);
  return { handleMirrorToOppositeHand, handleResetCurrentHand, handleRevertModalChanges, handleSwitchSide, handleSetFingerCount, handleToggleDigit, keypointRows };
}

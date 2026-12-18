/** Derived arm/keypoint/curl state for the selected hand. */
import React, { useMemo } from 'react';
import { applyHandJointAnglesToKeypoints, detectThumbSideSign, getEnabledFingersMap, getFingerCurlsForPose, getFingerJointAnglesForPose, hasActiveHandJointAngles } from '../../../../player/api/bodyRigEngine';
import type { HandJointAnglesDeg } from '../../../../core/types';
import { FINGER_META } from '../constants';
import { clampRange, resolvePalmCenter, resolveArmHandKeypoints } from '../helpers';
import type { HandStudioViewModel } from '../types';

export function useHandDerivedState(input: Pick<HandStudioViewModel, 'bodyRig' | 'side'>) {
  const { bodyRig, side } = input;
  const armKey: 'leftArm' | 'rightArm' = side === 'left' ? 'leftArm' : 'rightArm';
  const handVisKey: 'leftHand' | 'rightHand' = side === 'left' ? 'leftHand' : 'rightHand';
  const arm = bodyRig.anchors[armKey];
  const isLeft = side === 'left';
  const isViewerLeft = arm.wrist.x <= bodyRig.anchors.chestCenter.x;
  const handKeypoints = useMemo(() => resolveArmHandKeypoints(arm, isLeft), [arm, isLeft]);
  const palmCenter = useMemo(() => resolvePalmCenter(arm), [arm]);
  const curls = useMemo(
    () => arm.fingerCurls ?? getFingerCurlsForPose(arm.poseClass),
    [arm.fingerCurls, arm.poseClass]
  );
  const fingerJointAngles = useMemo<HandJointAnglesDeg>(
    () => arm.fingerJointAngles ?? getFingerJointAnglesForPose(arm.poseClass),
    [arm.fingerJointAngles, arm.poseClass]
  );
  const hasPoseOffset = useMemo(
    () => hasActiveHandJointAngles(fingerJointAngles),
    [fingerJointAngles]
  );
  const thumbSideSign = useMemo(
    () => detectThumbSideSign(arm.wrist, handKeypoints, isViewerLeft, palmCenter),
    [arm.wrist, handKeypoints, isViewerLeft, palmCenter]
  );
  const posedHandKeypoints = useMemo(
    () =>
      hasPoseOffset
        ? applyHandJointAnglesToKeypoints(
            handKeypoints,
            arm.wrist,
            0,
            fingerJointAngles,
            thumbSideSign
          )
        : handKeypoints,
    [hasPoseOffset, handKeypoints, arm.wrist, fingerJointAngles, thumbSideSign]
  );
  const handRadius = clampRange(arm.handRadius ?? 30, 14, 135);
  const forearmWidth = clampRange(arm.forearmWidth ?? 30, 14, 85);
  const sleeveLengthRatio = clampRange(arm.sleeveLengthRatio ?? 0.55, 0, 1);
  const enabledFingersMap = useMemo(() => getEnabledFingersMap(arm), [arm]);
  const enabledFingerMeta = useMemo(
    () => FINGER_META.filter((f) => enabledFingersMap[f.id]),
    [enabledFingersMap]
  );
  const activeFingerCount = enabledFingerMeta.length;

  const leftViewerHint =
    bodyRig.anchors.leftArm.wrist.x <= bodyRig.anchors.chestCenter.x ? '画面左' : '画面右';
  const rightViewerHint =
    bodyRig.anchors.rightArm.wrist.x <= bodyRig.anchors.chestCenter.x ? '画面左' : '画面右';

  return { armKey, handVisKey, arm, isLeft, isViewerLeft, handKeypoints, palmCenter, curls, fingerJointAngles, hasPoseOffset, thumbSideSign, posedHandKeypoints, handRadius, forearmWidth, sleeveLengthRatio, enabledFingersMap, enabledFingerMeta, activeFingerCount, leftViewerHint, rightViewerHint };
}

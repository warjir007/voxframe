/** Two-point finger placement actions (plain factory, see capsule geometry note). */
import React from 'react';
import { derivePoseHandKeypoints21, getFingerCurlsForPose, getFingerJointAnglesForPose } from '../../../../player/api/bodyRigEngine';
import type { FingerGroup, Point2D } from '../../../../core/types';
import { FINGER_META } from '../constants';
import { clampCoord, clampRange, resolveArmHandKeypoints } from '../helpers';
import type { HandStudioViewModel } from '../types';

export function createFingerPlacementActions(input: Pick<
    HandStudioViewModel,
    'setSelectedPoint' |
    'setFingerFilter' |
    'setZoom' |
    'placingStep' |
    'setPlacingStep' |
    'placingFinger' |
    'setPlacingFinger' |
    'placingWristPt' |
    'setPlacingWristPt' |
    'setActionNotice' |
    'activePlacingFingerId' |
    'isPlacingFinger' |
    'arm' |
    'isLeft' |
    'isViewerLeft' |
    'palmCenter' |
    'updateArm' |
    'clientToCanvasPt'
  >) {
  const {
    setSelectedPoint,
    setFingerFilter,
    setZoom,
    placingStep,
    setPlacingStep,
    placingFinger,
    setPlacingFinger,
    placingWristPt,
    setPlacingWristPt,
    setActionNotice,
    activePlacingFingerId,
    isPlacingFinger,
    arm,
    isLeft,
    isViewerLeft,
    palmCenter,
    updateArm,
    clientToCanvasPt,
  } = input;
  const handleStartPlaceFinger = (targetFinger: FingerGroup) => {
    if (isPlacingFinger && activePlacingFingerId === targetFinger) {
      setPlacingStep('idle');
      setPlacingWristPt(null);
      setActionNotice(null);
      return;
    }
    const fMeta = FINGER_META.find((f) => f.id === targetFinger) || FINGER_META[4];
    setPlacingFinger(targetFinger);
    setPlacingWristPt(null);
    setPlacingStep('fingerMcp');
    setFingerFilter(targetFinger);
    setZoom((z) => Math.max(z, 2.8));
    setActionNotice(`1/2 请点击${fMeta.zhLabel}根部关节 (${fMeta.label} MCP · Esc 取消)`);
  };

  const handleStageClickForPlace = (e: React.PointerEvent<SVGSVGElement>) => {
    if (placingStep === 'idle') return;
    e.preventDefault();
    e.stopPropagation();
    const pt = clientToCanvasPt(e.clientX, e.clientY);
    if (!pt) return;

    if (placingStep === 'wrist') {
      setPlacingWristPt(pt);
      setPlacingStep('tip');
      setActionNotice('1/2 已设定手腕位置，请继续点击中指指尖（或手掌最前端）');
      return;
    }

    if (placingStep === 'tip' && placingWristPt) {
      const wristPt = placingWristPt;
      const tipPt = pt;
      const span = Math.max(20, Math.hypot(tipPt.x - wristPt.x, tipPt.y - wristPt.y));
      const nextRadius = clampRange(Math.round(span * 0.44), 14, 135);
      const nextPalm: Point2D = {
        x: clampCoord(wristPt.x + (tipPt.x - wristPt.x) * 0.42),
        y: clampCoord(wristPt.y + (tipPt.y - wristPt.y) * 0.42),
      };
      const neutralCurls = getFingerCurlsForPose('neutral');
      const neutralAngles = getFingerJointAnglesForPose('neutral');
      const nextHk = derivePoseHandKeypoints21(
        wristPt,
        arm.elbow,
        isViewerLeft,
        'neutral',
        neutralCurls,
        nextRadius,
        nextPalm
      );
      updateArm((prevArm) => ({
        ...prevArm,
        visible: true,
        confidence: 0.95,
        wrist: wristPt,
        palmCenter: nextPalm,
        handRadius: nextRadius,
        poseClass: 'neutral',
        fingerCurls: neutralCurls,
        fingerJointAngles: neutralAngles,
        handKeypoints: nextHk,
      }));
      setPlacingStep('idle');
      setPlacingWristPt(null);
      setSelectedPoint('palmCenter');
      setActionNotice('已完成两点快速定手，可继续微调各指节或点击 AI 局部精识别');
      return;
    }

    if (placingStep === 'fingerMcp' || placingStep === 'pinkyMcp') {
      const activeF = placingStep === 'pinkyMcp' ? 'pinky' : placingFinger;
      const fMeta = FINGER_META.find((f) => f.id === activeF) || FINGER_META[4];
      setPlacingWristPt(pt);
      setPlacingStep(placingStep === 'pinkyMcp' ? 'pinkyTip' : 'fingerTip');
      setActionNotice(`1/2 已设定${fMeta.zhLabel}根部 (MCP)，请继续点击${fMeta.zhLabel}指尖 (Tip)`);
      return;
    }

    if ((placingStep === 'fingerTip' || placingStep === 'pinkyTip') && placingWristPt) {
      const activeF = placingStep === 'pinkyTip' ? 'pinky' : placingFinger;
      const fMeta = FINGER_META.find((f) => f.id === activeF) || FINGER_META[4];
      const mcpPt = placingWristPt;
      const tipPt = pt;
      const pDx = tipPt.x - mcpPt.x;
      const pDy = tipPt.y - mcpPt.y;
      const pLen = Math.max(4, Math.hypot(pDx, pDy));
      const pUx = pDx / pLen;
      const pUy = pDy / pLen;

      // Finger phalanx proportional segmentation
      let pipRatio = 0.42;
      let dipRatio = 0.74;
      if (activeF === 'thumb') {
        pipRatio = 0.38;
        dipRatio = 0.68;
      }

      // Normal perpendicular vector relative to palm center
      const toPalmX = palmCenter.x - mcpPt.x;
      const toPalmY = palmCenter.y - mcpPt.y;
      let perpX = -pUy;
      let perpY = pUx;
      const dotPalm = perpX * toPalmX + perpY * toPalmY;

      // Natural ergonomic knuckle curvature:
      // Thumb curves naturally towards palm center
      // Pinky curves subtly outward toward ulnar border
      // Index, Middle, Ring maintain natural finger posture
      let bow = Math.min(3, pLen * 0.04);
      if (activeF === 'thumb') {
        if (dotPalm < 0) {
          perpX = -perpX;
          perpY = -perpY;
        }
        bow = Math.min(4.5, pLen * 0.06);
      } else if (activeF === 'pinky') {
        if (dotPalm > 0) {
          perpX = -perpX;
          perpY = -perpY;
        }
        bow = Math.min(3.5, pLen * 0.05);
      } else {
        bow = Math.min(2.5, pLen * 0.03);
        if (dotPalm < 0) {
          perpX = -perpX;
          perpY = -perpY;
        }
      }

      const pipPt: Point2D = {
        x: clampCoord(mcpPt.x + pDx * pipRatio + perpX * bow),
        y: clampCoord(mcpPt.y + pDy * pipRatio + perpY * bow),
      };
      const dipPt: Point2D = {
        x: clampCoord(mcpPt.x + pDx * dipRatio + perpX * bow * 0.65),
        y: clampCoord(mcpPt.y + pDy * dipRatio + perpY * bow * 0.65),
      };

      const [mcpKey, pipKey, dipKey, tipKey] = fMeta.keys;

      updateArm((prevArm) => {
        const curHk = resolveArmHandKeypoints(prevArm, isLeft);
        return {
          ...prevArm,
          visible: true,
          handKeypoints: {
            ...curHk,
            [mcpKey]: mcpPt,
            [pipKey]: pipPt,
            [dipKey]: dipPt,
            [tipKey]: tipPt,
          },
        };
      });
      setPlacingStep('idle');
      setPlacingWristPt(null);
      setFingerFilter(activeF);
      setSelectedPoint(tipKey);
      setActionNotice(`已完成两点快速定${fMeta.zhLabel}，可直接拖动各关节精修`);
    }
  };

  return { handleStartPlaceFinger, handleStageClickForPlace };
}

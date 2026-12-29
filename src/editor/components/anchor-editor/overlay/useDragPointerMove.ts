import { useEffect } from 'react';
import {
  applySymmetricPupilPosition,
  clampEyeCustomConfig,
  clampEyeIrisScale,
  clampEyeNormalizedRadius,
  cloneLandmarks,
  getEyeCustomConfig,
  getGlassesConfig,
  clampGlassesConfig,
} from '../../../../core/anchorStorage';
import {
  normalizeAngleDelta,
  rotateEyeAnchors,
  rotateMouthAnchors,
  setIrisScaleAnchors,
  syncEyeCircleSubAnchors,
  translateEyeAnchors,
  translateFaceAnchors,
  translateMouthAnchors,
} from '../../../lib/anchorTransforms';
import {
  derivePoseHandKeypoints21,
  derivePreviewWristTargetFromDrag,
} from '../../../../player/api/bodyRigEngine';
import { previewTargetFromNodeDrag } from '../../../../player/lib/bodyrig/forearmRig';
import { EYE_GEOMETRY_RATIOS } from '../../../../player/api/ocularExpression';
import {
  type ArmSkeletonState,
  type LegSkeletonState,
  type Point2D,
} from '../../../../core/types';
import type {
  ActiveDrag,
  OverlayContext,
} from './types';

/** Window-level drag tracking: pointermove (rAF-coalesced) applies the
 *  active drag to landmarks/body rig; pointerup/cancel/blur clears it.
 *  Registered once; reads latest props through refs. */
export type DragPointerMoveDeps = Pick<
  OverlayContext,
  | 'syncJawWithMouth'
  | 'syncBrowWithEyes'
  | 'onChange'
  | 'bodyRig'
  | 'bodyDragMode'
  | 'onBodyRigChange'
  | 'pupilSymmetry'
  | 'glassesSymmetric'
  | 'onDragStateChange'
  | 'clearDragStateRef'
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
  | 'setDraggingGlassesHandle'
  | 'setGlassesHud'
  | 'activeDragRef'
  | 'latestPropsRef'
  | 'invScale'
  | 'clampPoint'
  | 'releaseSvgPointer'
  | 'applySingleLandmarkEdit'
  | 'applyExtraLipAnchorEdit'
  | 'applyContourExtraEdit'
>;

export function useDragPointerMove(deps: DragPointerMoveDeps) {
  const {
    syncJawWithMouth,
    syncBrowWithEyes,
    onChange,
    bodyRig,
    onBodyRigChange,
    pupilSymmetry,
    glassesSymmetric,
    onDragStateChange,
    clearDragStateRef,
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
    setDraggingGlassesHandle,
    setGlassesHud,
    activeDragRef,
    latestPropsRef,
    invScale,
    clampPoint,
    releaseSvgPointer,
    applySingleLandmarkEdit,
    applyExtraLipAnchorEdit,
    applyContourExtraEdit,
  } = deps;
  useEffect(() => {
    let dragMoveRafId = 0;
    let pendingMove: { clientX: number; clientY: number; shiftKey: boolean; pointerId: number } | null = null;
    let lastEmitDragObj: ActiveDrag | null = null;
    let lastEmitSignature: string | null = null;

    const processPointerMove = (clientX: number, clientY: number, shiftKey: boolean, pointerId: number) => {
      const drag = activeDragRef.current;
      if (!drag || pointerId !== drag.pointerId) return;
      if (lastEmitDragObj !== drag) {
        lastEmitDragObj = drag;
        lastEmitSignature = null;
      }
      const pt = clampPoint(clientX, clientY);
      if (!pt) return;

      const {
        syncJawWithMouth: includeJaw,
        syncBrowWithEyes: includeBrows,
        onChange: emitLandmarks,
        bodyRig: curBodyRig,
        bodyDragMode: curBodyDragMode,
        onBodyRigChange: emitBodyRig,
        pupilSymmetry: curPupilSymmetry,
      } = latestPropsRef.current;

      if (drag.kind === 'body') {
        if (!curBodyRig || !emitBodyRig) return;
        const handle = drag.handle;
        const movedPt: Point2D = {
          x: Math.max(0, Math.min(1000, Math.round(drag.origPt.x + (pt.x - drag.startPt.x)))),
          y: Math.max(0, Math.min(1000, Math.round(drag.origPt.y + (pt.y - drag.startPt.y)))),
        };
        const sig = `body:${movedPt.x},${movedPt.y}`;
        if (sig === lastEmitSignature) return;
        lastEmitSignature = sig;

        // Preview / IK mode: dragging elbow/wrist/hand poses the arm via natural
        // two-bone kinematics without mutating rest anchors; shoulder/armpit/upperArmEdge
        // still calibrate rest anchors directly.
        const isArmPoseDrag =
          (curBodyDragMode === 'preview' || curBodyDragMode === 'ik') &&
          (handle.kind === 'ik' ||
            (handle.kind === 'arm' &&
              (handle.joint === 'elbow' ||
                handle.joint === 'wrist' ||
                handle.joint === 'palmCenter')));
        if (isArmPoseDrag) {
          const sideKey =
            handle.kind === 'ik'
              ? handle.side === 'left'
                ? 'leftArm'
                : 'rightArm'
              : handle.side;
          const side = sideKey === 'leftArm' ? 'left' : 'right';
          const curArm = curBodyRig.anchors[sideKey];
          const node =
            handle.kind === 'ik'
              ? 'wrist'
              : handle.joint === 'elbow'
                ? 'elbow'
                : handle.joint === 'palmCenter'
                  ? 'hand'
                  : 'wrist';
          const isForearmV2 =
            curBodyRig.bindingMode === 'layered-rigid' &&
            curBodyRig.armLayers?.version === 2 &&
            (curBodyRig.armLayers?.side ?? 'right') === side;
          const curTargetWrist =
            side === 'left'
              ? curBodyRig.ikTargets?.leftWrist
              : curBodyRig.ikTargets?.rightWrist;
          const target =
            isForearmV2 && curBodyDragMode === 'preview'
              ? previewTargetFromNodeDrag(
                  side,
                  curArm.elbow,
                  curArm.wrist,
                  node,
                  movedPt,
                  curBodyRig.armLayers?.safeRange
                ).wrist
              : derivePreviewWristTargetFromDrag(curArm, curTargetWrist, node, movedPt);
          emitBodyRig({
            ...curBodyRig,
            detected: true,
            hasVisibleArms: true,
            anchors: {
              ...curBodyRig.anchors,
              [sideKey]: {
                ...curArm,
                visible: true,
                confidence: Math.max(0.75, curArm.confidence),
              },
            },
            ikTargets: {
              ...(curBodyRig.ikTargets ?? {}),
              ...(side === 'left' ? { leftWrist: target } : { rightWrist: target }),
            },
          });
          return;
        }

        if (handle.kind === 'torso') {
          emitBodyRig({
            ...curBodyRig,
            source: 'manual',
            anchors: {
              ...curBodyRig.anchors,
              [handle.key]: movedPt,
            },
          });
          return;
        }

        if (handle.kind === 'leg') {
          const curLeg = curBodyRig.anchors[handle.side];
          if (!curLeg) return;
          const nextLeg: LegSkeletonState = {
            ...curLeg,
            visible: true,
            confidence: Math.max(0.75, curLeg.confidence),
            [handle.joint]: movedPt,
          };
          emitBodyRig({
            ...curBodyRig,
            source: 'manual',
            detected: true,
            anchors: {
              ...curBodyRig.anchors,
              [handle.side]: nextLeg,
            },
          });
          return;
        }

        if (handle.kind === 'handKeypoint') {
          const sideKey = handle.side;
          const curArm = curBodyRig.anchors[sideKey];
          const baseHk =
            curArm.handKeypoints ??
            derivePoseHandKeypoints21(
              curArm.wrist,
              curArm.elbow,
              sideKey === 'leftArm',
              curArm.poseClass,
              curArm.fingerCurls,
              curArm.handRadius ?? 30
            );
          emitBodyRig({
            ...curBodyRig,
            source: 'manual',
            detected: true,
            hasVisibleArms: true,
            anchors: {
              ...curBodyRig.anchors,
              [sideKey]: {
                ...curArm,
                visible: true,
                handKeypoints: {
                  ...baseHk,
                  [handle.kpKey]: movedPt,
                },
              },
            },
          });
          return;
        }

        if (handle.kind !== 'arm') return;

        // Move ONLY the selected arm joint; never shift palmCenter/handKeypoints or other siblings
        const sideKey = handle.side;
        const curArm = curBodyRig.anchors[sideKey];
        const nextArm: ArmSkeletonState = {
          ...curArm,
          visible: true,
          confidence: Math.max(0.75, curArm.confidence),
          [handle.joint]: movedPt,
        };

        emitBodyRig({
          ...curBodyRig,
          source: 'manual',
          detected: true,
          hasVisibleArms: true,
          anchors: {
            ...curBodyRig.anchors,
            [sideKey]: nextArm,
          },
        });
        return;
      }

      if (drag.kind === 'dragGlasses') {
        const dx = pt.x - drag.startPt.x;
        const dy = pt.y - drag.startPt.y;
        const next = cloneLandmarks(drag.snapshot);
        const curGlasses = getGlassesConfig(next);
        const updatedGlasses = { ...curGlasses, enabled: true };
        const snapGlasses = drag.snapshot.glassesConfig ?? curGlasses;
        if (latestPropsRef.current.glassesSymmetric) {
          updatedGlasses.left = {
            ...curGlasses.left,
            cx: Math.max(20, Math.min(980, Math.round(snapGlasses.left.cx + dx))),
            cy: Math.max(20, Math.min(980, Math.round(snapGlasses.left.cy + dy))),
          };
          updatedGlasses.right = {
            ...curGlasses.right,
            cx: Math.max(20, Math.min(980, Math.round(snapGlasses.right.cx + dx))),
            cy: Math.max(20, Math.min(980, Math.round(snapGlasses.right.cy + dy))),
          };
        } else if (drag.side === 'left') {
          updatedGlasses.left = {
            ...curGlasses.left,
            cx: Math.max(20, Math.min(980, Math.round(snapGlasses.left.cx + dx))),
            cy: Math.max(20, Math.min(980, Math.round(snapGlasses.left.cy + dy))),
          };
        } else if (drag.side === 'right') {
          updatedGlasses.right = {
            ...curGlasses.right,
            cx: Math.max(20, Math.min(980, Math.round(snapGlasses.right.cx + dx))),
            cy: Math.max(20, Math.min(980, Math.round(snapGlasses.right.cy + dy))),
          };
        }
        next.glassesConfig = clampGlassesConfig(updatedGlasses, next);
        setGlassesHud({
          x: pt.x,
          y: pt.y - 25 * invScale,
          title: drag.side === 'left' ? 'L Center (左镜片中心)' : 'R Center (右镜片中心)',
          detail: `X: ${Math.round(drag.side === 'left' ? updatedGlasses.left.cx : updatedGlasses.right.cx)} | Y: ${Math.round(drag.side === 'left' ? updatedGlasses.left.cy : updatedGlasses.right.cy)}`,
        });
        emitLandmarks(next);
        return;
      }

      if (drag.kind === 'resizeGlassesWidth') {
        const snapLens = drag.side === 'left' ? drag.snapshot.glassesConfig?.left : drag.snapshot.glassesConfig?.right;
        const tiltDeg = snapLens?.tiltDeg ?? 0;
        const rad = (tiltDeg * Math.PI) / 180;
        const cosR = Math.cos(-rad);
        const sinR = Math.sin(-rad);
        const dx = pt.x - drag.center.x;
        const dy = pt.y - drag.center.y;
        const lx = dx * cosR - dy * sinR;
        const newRx = Math.max(15, Math.min(240, Math.round(Math.abs(lx))));
        const next = cloneLandmarks(drag.snapshot);
        const curGlasses = getGlassesConfig(next);
        const updatedGlasses = { ...curGlasses, enabled: true };
        if (latestPropsRef.current.glassesSymmetric) {
          updatedGlasses.left = { ...curGlasses.left, rx: newRx };
          updatedGlasses.right = { ...curGlasses.right, rx: newRx };
        } else if (drag.side === 'left') {
          updatedGlasses.left = { ...curGlasses.left, rx: newRx };
        } else {
          updatedGlasses.right = { ...curGlasses.right, rx: newRx };
        }
        next.glassesConfig = clampGlassesConfig(updatedGlasses, next);
        setGlassesHud({
          x: pt.x,
          y: pt.y - 25 * invScale,
          title: 'Lens Width Radius / 镜框半宽 (rx)',
          detail: `rx: ${newRx}px (全宽: ${newRx * 2}px) ${latestPropsRef.current.glassesSymmetric ? '[双镜对称]' : '[单侧]'}`,
        });
        emitLandmarks(next);
        return;
      }

      if (drag.kind === 'resizeGlassesHeight') {
        const snapLens = drag.side === 'left' ? drag.snapshot.glassesConfig?.left : drag.snapshot.glassesConfig?.right;
        const tiltDeg = snapLens?.tiltDeg ?? 0;
        const rad = (tiltDeg * Math.PI) / 180;
        const cosR = Math.cos(-rad);
        const sinR = Math.sin(-rad);
        const dx = pt.x - drag.center.x;
        const dy = pt.y - drag.center.y;
        const ly = dx * sinR + dy * cosR;
        const newRy = Math.max(12, Math.min(200, Math.round(Math.abs(ly))));
        const next = cloneLandmarks(drag.snapshot);
        const curGlasses = getGlassesConfig(next);
        const updatedGlasses = { ...curGlasses, enabled: true };
        if (latestPropsRef.current.glassesSymmetric) {
          updatedGlasses.left = { ...curGlasses.left, ry: newRy };
          updatedGlasses.right = { ...curGlasses.right, ry: newRy };
        } else if (drag.side === 'left') {
          updatedGlasses.left = { ...curGlasses.left, ry: newRy };
        } else {
          updatedGlasses.right = { ...curGlasses.right, ry: newRy };
        }
        next.glassesConfig = clampGlassesConfig(updatedGlasses, next);
        setGlassesHud({
          x: pt.x,
          y: pt.y - 25 * invScale,
          title: 'Lens Height Radius / 镜框半高 (ry)',
          detail: `ry: ${newRy}px (全高: ${newRy * 2}px) ${latestPropsRef.current.glassesSymmetric ? '[双镜对称]' : '[单侧]'}`,
        });
        emitLandmarks(next);
        return;
      }

      if (drag.kind === 'resizeGlassesRim') {
        const snapLens = drag.side === 'left' ? drag.snapshot.glassesConfig?.left : drag.snapshot.glassesConfig?.right;
        const tiltDeg = snapLens?.tiltDeg ?? 0;
        const rad = (tiltDeg * Math.PI) / 180;
        const cosR = Math.cos(-rad);
        const sinR = Math.sin(-rad);
        const dx = pt.x - drag.center.x;
        const dy = pt.y - drag.center.y;
        const ly = dx * sinR + dy * cosR;
        const rawOffset = Math.abs(ly) - drag.lensRy;
        const newRim = Math.max(4, Math.min(48, Math.round(rawOffset)));
        const next = cloneLandmarks(drag.snapshot);
        const curGlasses = getGlassesConfig(next);
        const updatedGlasses = { ...curGlasses, enabled: true, rimThickness: newRim };
        next.glassesConfig = clampGlassesConfig(updatedGlasses, next);
        setGlassesHud({
          x: pt.x,
          y: pt.y - 25 * invScale,
          title: 'Protection Margin / 保护外扩半径 (rimThickness)',
          detail: `厚度: +${newRim}px (形变冻结保护区)`,
        });
        emitLandmarks(next);
        return;
      }

      if (drag.kind === 'mouth') {
        emitLandmarks(
          translateMouthAnchors(
            drag.snapshot,
            pt.x - drag.startPt.x,
            pt.y - drag.startPt.y,
            includeJaw
          )
        );
        return;
      }

      if (drag.kind === 'face') {
        emitLandmarks(
          translateFaceAnchors(
            drag.snapshot,
            pt.x - drag.startPt.x,
            pt.y - drag.startPt.y
          )
        );
        return;
      }

      if (drag.kind === 'eye') {
        emitLandmarks(
          translateEyeAnchors(
            drag.snapshot,
            pt.x - drag.startPt.x,
            pt.y - drag.startPt.y,
            drag.target,
            includeBrows
          )
        );
        return;
      }

      if (drag.kind === 'resizeEye') {
        const distPx = Math.hypot(pt.x - drag.center.x, pt.y - drag.center.y);
        const nextRadiusNorm = clampEyeNormalizedRadius(distPx / 1000);
        const next = cloneLandmarks(drag.snapshot);
        syncEyeCircleSubAnchors(next, drag.side, drag.center, nextRadiusNorm);
        setEyeResizeHud({
          cx: drag.center.x,
          cy: drag.center.y,
          r: nextRadiusNorm * 1000,
          pct: Math.round(nextRadiusNorm * 1000) / 10,
        });
        emitLandmarks(next);
        return;
      }

      if (drag.kind === 'resizeIris') {
        const distPx = Math.hypot(pt.x - drag.center.x, pt.y - drag.center.y);
        const baseIrisPx = Math.max(2, drag.orbitR * EYE_GEOMETRY_RATIOS.irisRatio);
        const nextScale = clampEyeIrisScale(distPx / baseIrisPx);
        const nextIrisPx = Math.max(
          1.5,
          Math.min(drag.orbitR * 0.92, baseIrisPx * nextScale)
        );
        const next = setIrisScaleAnchors(drag.snapshot, nextScale, drag.side);
        setIrisResizeHud({
          cx: drag.center.x,
          cy: drag.center.y,
          irisR: nextIrisPx,
          pct: Math.round(nextScale * 100),
        });
        emitLandmarks(next);
        return;
      }

      if (drag.kind === 'dragPupil') {
        const dx = pt.x - drag.center.x;
        const dy = pt.y - drag.center.y;
        const maxOff = Math.max(2, drag.maxOffset);
        let nx = Math.max(-1, Math.min(1, dx / maxOff));
        let ny = Math.max(-1, Math.min(1, -dy / maxOff));
        const mag = Math.hypot(nx, ny);
        if (mag > 1) {
          nx /= mag;
          ny /= mag;
        }
        if (Math.hypot(dx, dy) < 2.2) {
          nx = 0;
          ny = 0;
        }
        const next = applySymmetricPupilPosition(
          drag.snapshot,
          drag.side,
          Math.round(nx * 100) / 100,
          Math.round(ny * 100) / 100,
          curPupilSymmetry
        );
        emitLandmarks(next);
        return;
      }

      if (drag.kind === 'dragMask') {
        const next = cloneLandmarks(drag.snapshot);
        const curCfg = getEyeCustomConfig(next, drag.side);
        const m = { ...curCfg.mask };
        const sign = drag.side === 'left' ? -1 : 1;
        const tiltRad = (m.tiltDeg * Math.PI) / 180;
        const rotBack = sign * tiltRad;
        const cosR = Math.cos(rotBack);
        const sinR = Math.sin(rotBack);
        const dx = pt.x - drag.center.x;
        const dy = pt.y - drag.center.y;
        const lx = dx * cosR - dy * sinR;
        const ly = dx * sinR + dy * cosR;
        const rPx = Math.max(8, drag.orbitR);
        const halfW = Math.max(4, rPx * m.widthScale);

        if (drag.handle === 'inner') {
          m.widthScale = Math.max(0.55, Math.min(1.25, (-sign * lx) / rPx));
          m.innerLift = Math.max(-0.45, Math.min(0.45, -ly / rPx));
        } else if (drag.handle === 'outer') {
          m.widthScale = Math.max(0.55, Math.min(1.25, (sign * lx) / rPx));
          m.outerLift = Math.max(-0.45, Math.min(0.45, -ly / rPx));
        } else if (drag.handle === 'upperPeak') {
          const cl = curCfg.eyelidClosure;
          const openDenom = Math.max(0.18, 1 - cl * 0.78);
          m.heightScale = Math.max(0.18, Math.min(1.15, -ly / (rPx * openDenom)));
          m.upperPeakX = Math.max(-0.45, Math.min(0.45, (sign * lx) / halfW));
        } else if (drag.handle === 'lowerTrough') {
          const cl = curCfg.eyelidClosure;
          const openDenom = Math.max(0.22, 1 - cl * 0.22);
          m.heightScale = Math.max(0.18, Math.min(1.15, ly / (rPx * openDenom)));
          m.lowerPeakX = Math.max(-0.45, Math.min(0.45, (sign * lx) / halfW));
        } else if (drag.handle === 'perspectiveOcclusion') {
          const occ = curCfg.perspectiveOcclusion ?? {
            enabled: true,
            side: 'inner',
            inset: 0.35,
            angleDeg: 0,
            curvature: 0.15,
          };
          const isNasal = (occ.side ?? 'inner') !== 'outer';
          const distFromEdge = isNasal
            ? (lx - (-sign * halfW)) * sign
            : (sign * halfW - lx) * sign;
          const nextInset = Math.max(0.05, Math.min(0.85, distFromEdge / (2 * halfW)));
          const nextAngle = Math.max(-45, Math.min(45, Math.round((ly / halfW) * 45)));
          const updatedCfg = clampEyeCustomConfig({
            ...curCfg,
            perspectiveOcclusion: {
              ...occ,
              enabled: true,
              inset: nextInset,
              angleDeg: nextAngle,
            },
          });
          if (drag.side === 'left') next.leftEyeConfig = updatedCfg;
          else next.rightEyeConfig = updatedCfg;
          emitLandmarks(next);
          return;
        }

        const updatedCfg = clampEyeCustomConfig({
          ...curCfg,
          maskPreset: 'custom',
          mask: m,
        });
        if (drag.side === 'left') next.leftEyeConfig = updatedCfg;
        else next.rightEyeConfig = updatedCfg;
        emitLandmarks(next);
        return;
      }

      if (drag.kind === 'rotateMouth') {
        const curAngle = Math.atan2(pt.y - drag.pivot.y, pt.x - drag.pivot.x);
        const step = normalizeAngleDelta(curAngle - drag.lastAngle);
        drag.accumulatedDelta += step;
        drag.lastAngle = curAngle;
        const effectiveAngle = shiftKey
          ? Math.round((drag.accumulatedDelta * 180) / Math.PI / 5) * 5 * (Math.PI / 180)
          : drag.accumulatedDelta;
        setRotationHud({
          pivot: drag.pivot,
          handlePt: pt,
          deg: Math.round((effectiveAngle * 180) / Math.PI),
          color: '#34d399',
        });
        emitLandmarks(
          rotateMouthAnchors(drag.snapshot, effectiveAngle, includeJaw, drag.pivot)
        );
        return;
      }

      if (drag.kind === 'rotateEye') {
        const curAngle = Math.atan2(pt.y - drag.pivot.y, pt.x - drag.pivot.x);
        const step = normalizeAngleDelta(curAngle - drag.lastAngle);
        drag.accumulatedDelta += step;
        drag.lastAngle = curAngle;
        const effectiveAngle = shiftKey
          ? Math.round((drag.accumulatedDelta * 180) / Math.PI / 5) * 5 * (Math.PI / 180)
          : drag.accumulatedDelta;
        setRotationHud({
          pivot: drag.pivot,
          handlePt: pt,
          deg: Math.round((effectiveAngle * 180) / Math.PI),
          color: drag.target === 'both' ? '#38bdf8' : '#22d3ee',
        });
        emitLandmarks(
          rotateEyeAnchors(drag.snapshot, effectiveAngle, drag.target, includeBrows, drag.pivot)
        );
        return;
      }

      if (drag.kind === 'lipExtra') {
        const movedPt: Point2D = {
          x: Math.max(10, Math.min(990, Math.round((drag.origPt.x + (pt.x - drag.startPt.x)) * 10) / 10)),
          y: Math.max(10, Math.min(990, Math.round((drag.origPt.y + (pt.y - drag.startPt.y)) * 10) / 10)),
        };
        const sig = `lipExtra:${movedPt.x},${movedPt.y}`;
        if (sig === lastEmitSignature) return;
        lastEmitSignature = sig;
        applyExtraLipAnchorEdit(drag.side, drag.index, movedPt);
        return;
      }

      if (drag.kind === 'contourExtra') {
        const movedPt: Point2D = {
          x: Math.max(10, Math.min(990, Math.round((drag.origPt.x + (pt.x - drag.startPt.x)) * 10) / 10)),
          y: Math.max(10, Math.min(990, Math.round((drag.origPt.y + (pt.y - drag.startPt.y)) * 10) / 10)),
        };
        const sig = `contourExtra:${movedPt.x},${movedPt.y}`;
        if (sig === lastEmitSignature) return;
        lastEmitSignature = sig;
        applyContourExtraEdit(drag.field, drag.index, movedPt);
        return;
      }

      if (drag.kind === 'key') {
        const movedPt: Point2D = {
          x: Math.max(10, Math.min(990, Math.round((drag.origPt.x + (pt.x - drag.startPt.x)) * 10) / 10)),
          y: Math.max(10, Math.min(990, Math.round((drag.origPt.y + (pt.y - drag.startPt.y)) * 10) / 10)),
        };
        const sig = `key:${movedPt.x},${movedPt.y}`;
        if (sig === lastEmitSignature) return;
        lastEmitSignature = sig;
        applySingleLandmarkEdit(drag.key, movedPt);
      }
    };

    const flushPendingMove = () => {
      dragMoveRafId = 0;
      const move = pendingMove;
      pendingMove = null;
      if (move) {
        processPointerMove(move.clientX, move.clientY, move.shiftKey, move.pointerId);
      }
    };

    const clearDragState = () => {
      if (dragMoveRafId) {
        window.cancelAnimationFrame(dragMoveRafId);
        dragMoveRafId = 0;
      }
      const active = activeDragRef.current;
      if (!active) {
        pendingMove = null;
        return;
      }
      if (pendingMove && pendingMove.pointerId === active.pointerId) {
        const finalMove = pendingMove;
        pendingMove = null;
        processPointerMove(finalMove.clientX, finalMove.clientY, finalMove.shiftKey, finalMove.pointerId);
      } else {
        pendingMove = null;
      }
      lastEmitDragObj = null;
      lastEmitSignature = null;
      releaseSvgPointer(active.pointerId);
      activeDragRef.current = null;
      setDraggingKey(null);
      setDraggingMouthGroup(false);
      setDraggingFaceGroup(false);
      setDraggingEyeGroup(null);
      setResizingEye(null);
      setEyeResizeHud(null);
      setResizingIris(null);
      setIrisResizeHud(null);
      setRotatingMouth(false);
      setRotatingEye(null);
      setRotationHud(null);
      setDraggingBodyHandle(null);
      setDraggingPupil(null);
      setDraggingMaskHandle(null);
      setDraggingGlassesHandle(null);
      setGlassesHud(null);
      latestPropsRef.current.onDragStateChange?.(false);
    };
    clearDragStateRef.current = clearDragState;

    const onWindowPointerMove = (e: PointerEvent) => {
      const drag = activeDragRef.current;
      if (!drag || e.pointerId !== drag.pointerId) return;
      pendingMove = {
        clientX: e.clientX,
        clientY: e.clientY,
        shiftKey: e.shiftKey,
        pointerId: e.pointerId,
      };
      if (!dragMoveRafId) {
        dragMoveRafId = window.requestAnimationFrame(flushPendingMove);
      }
    };

    const onWindowPointerEnd = (e: PointerEvent) => {
      const drag = activeDragRef.current;
      if (!drag || e.pointerId !== drag.pointerId) return;
      clearDragState();
    };

    window.addEventListener('pointermove', onWindowPointerMove);
    window.addEventListener('pointerup', onWindowPointerEnd);
    window.addEventListener('pointercancel', onWindowPointerEnd);
    window.addEventListener('blur', clearDragState);
    return () => {
      if (dragMoveRafId) {
        window.cancelAnimationFrame(dragMoveRafId);
        dragMoveRafId = 0;
      }
      pendingMove = null;
      clearDragStateRef.current = null;
      window.removeEventListener('pointermove', onWindowPointerMove);
      window.removeEventListener('pointerup', onWindowPointerEnd);
      window.removeEventListener('pointercancel', onWindowPointerEnd);
      window.removeEventListener('blur', clearDragState);
    };
  }, []);
}

/** Arm mutation, keypoint lookup and point-move logic. */
import React, { useCallback } from 'react';
import type { ArmSkeletonState, BodyRigState, HandKeypoints21, Point2D } from '../../../../core/types';
import { FINGER_META } from '../constants';
import { clampCoord, resolvePalmCenter, resolveArmHandKeypoints } from '../helpers';
import type { HandPointId, HandStudioViewModel } from '../types';

export function useHandPointEditing(input: Pick<HandStudioViewModel, 'side' | 'arm' | 'handKeypoints' | 'palmCenter' | 'latestRef'>) {
  const { side, arm, handKeypoints, palmCenter, latestRef } = input;
  const updateArm = useCallback(
    (mutator: (prevArm: ArmSkeletonState, rig: BodyRigState) => ArmSkeletonState) => {
      const { bodyRig: curRig, armKey: curArmKey, side: curSide, onChangeBodyRig: emit } =
        latestRef.current;
      const nextArm = mutator(curRig.anchors[curArmKey], curRig);
      // Clear stale IK target on the edited side so stage immediately reflects rest hand calibration
      let nextIkTargets = curRig.ikTargets ? { ...curRig.ikTargets } : undefined;
      if (nextIkTargets) {
        if (curSide === 'left') delete nextIkTargets.leftWrist;
        else delete nextIkTargets.rightWrist;
        if (!nextIkTargets.leftWrist && !nextIkTargets.rightWrist) {
          nextIkTargets = undefined;
        }
      }
      emit({
        ...curRig,
        source: 'manual',
        detected: true,
        hasVisibleArms: true,
        ikTargets: nextIkTargets,
        anchors: {
          ...curRig.anchors,
          [curArmKey]: nextArm,
        },
      });
    },
    []
  );

  const getPointValue = useCallback(
    (id: HandPointId, srcArm = arm, srcHk = handKeypoints, srcPalm = palmCenter): Point2D => {
      if (id === 'wrist') return srcArm.wrist;
      if (id === 'palmCenter') return srcPalm;
      return srcHk[id];
    },
    [arm, handKeypoints, palmCenter]
  );

  const moveHandPoint = useCallback(
    (id: HandPointId, nextPt: Point2D, opts?: { deltaOnly?: boolean }) => {
      const clamped: Point2D = { x: clampCoord(nextPt.x), y: clampCoord(nextPt.y) };
      updateArm((prevArm) => {
        const curIsLeft = latestRef.current.side === 'left';
        const prevHk = resolveArmHandKeypoints(prevArm, curIsLeft);
        const prevPalm = resolvePalmCenter(prevArm);
        const prevPt =
          id === 'wrist' ? prevArm.wrist : id === 'palmCenter' ? prevPalm : prevHk[id];
        const dx = clamped.x - prevPt.x;
        const dy = clamped.y - prevPt.y;

        if (id === 'wrist' || id === 'palmCenter') {
          const allowRigidShift =
            id === 'wrist'
              ? !latestRef.current.wristSoloMove && latestRef.current.rigidHandMove && !opts?.deltaOnly
              : latestRef.current.rigidHandMove && !opts?.deltaOnly;
          if (allowRigidShift) {
            const shiftedHk: HandKeypoints21 = { ...prevHk };
            (Object.keys(shiftedHk) as Array<keyof HandKeypoints21>).forEach((k) => {
              shiftedHk[k] = {
                x: clampCoord(shiftedHk[k].x + dx),
                y: clampCoord(shiftedHk[k].y + dy),
              };
            });
            const nextWrist =
              id === 'wrist'
                ? clamped
                : { x: clampCoord(prevArm.wrist.x + dx), y: clampCoord(prevArm.wrist.y + dy) };
            const nextPalm =
              id === 'palmCenter'
                ? clamped
                : { x: clampCoord(prevPalm.x + dx), y: clampCoord(prevPalm.y + dy) };
            shiftedHk.wrist = { ...nextWrist };
            return {
              ...prevArm,
              wrist: nextWrist,
              palmCenter: nextPalm,
              handKeypoints: shiftedHk,
            };
          }
          if (id === 'wrist') {
            return {
              ...prevArm,
              wrist: clamped,
              handKeypoints: {
                ...prevHk,
                wrist: clamped,
              },
            };
          }
          return {
            ...prevArm,
            palmCenter: clamped,
          };
        }

        const nextHk: HandKeypoints21 = { ...prevHk, [id]: clamped };
        if (latestRef.current.chainFollow && !opts?.deltaOnly) {
          for (const fMeta of FINGER_META) {
            const idx = fMeta.keys.indexOf(id);
            if (idx >= 0 && idx < fMeta.keys.length - 1) {
              const parentPt = idx === 0 ? prevArm.wrist : prevHk[fMeta.keys[idx - 1]];
              const vOldX = prevPt.x - parentPt.x;
              const vOldY = prevPt.y - parentPt.y;
              const vNewX = clamped.x - parentPt.x;
              const vNewY = clamped.y - parentPt.y;
              const oldLen = Math.hypot(vOldX, vOldY);
              const newLen = Math.hypot(vNewX, vNewY);
              const dAngle =
                oldLen > 2 && newLen > 2
                  ? Math.atan2(vNewY, vNewX) - Math.atan2(vOldY, vOldX)
                  : 0;
              const cosA = Math.cos(dAngle);
              const sinA = Math.sin(dAngle);
              const hasRot = Math.abs(dAngle) > 0.001;

              for (let j = idx + 1; j < fMeta.keys.length; j++) {
                const childKey = fMeta.keys[j];
                const oldChild = prevHk[childKey];
                if (hasRot) {
                  const relX = oldChild.x - prevPt.x;
                  const relY = oldChild.y - prevPt.y;
                  const rotX = relX * cosA - relY * sinA;
                  const rotY = relX * sinA + relY * cosA;
                  nextHk[childKey] = {
                    x: clampCoord(clamped.x + rotX),
                    y: clampCoord(clamped.y + rotY),
                  };
                } else {
                  nextHk[childKey] = {
                    x: clampCoord(oldChild.x + dx),
                    y: clampCoord(oldChild.y + dy),
                  };
                }
              }
              break;
            }
          }
        }
        return {
          ...prevArm,
          handKeypoints: nextHk,
        };
      });
    },
    [updateArm]
  );

  return { updateArm, getPointValue, moveHandPoint };
}

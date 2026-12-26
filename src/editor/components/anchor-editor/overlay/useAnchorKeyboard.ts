import { useEffect } from 'react';
import { resolveContourPointByKey } from '../../../../core/anchorStorage';
import { type LandmarkKey } from '../../../lib/anchorTransforms';
import { derivePoseHandKeypoints21 } from '../../../../player/api/bodyRigEngine';
import { type Point2D } from '../../../../core/types';
import type { OverlayContext } from './types';

/** Keyboard fine-tuning for the selected anchor (arrows nudge, Esc clears).
 *  See the effect body for the exact guards. */
export type AnchorKeyboardDeps = Pick<
  OverlayContext,
  | 'landmarks'
  | 'editTarget'
  | 'bodyRig'
  | 'onBodyRigChange'
  | 'placingEyeStep'
  | 'selectedAnchorKey'
  | 'onSelectAnchorKey'
  | 'selectedBodyAnchorId'
  | 'onSelectBodyAnchor'
  | 'selectionLocked'
  | 'pickingSecondaryMode'
  | 'suppressDrag'
  | 'latestPropsRef'
  | 'applySingleLandmarkEdit'
  | 'applyExtraLipAnchorEdit'
  | 'applyContourExtraEdit'
  | 'resolveBodyHandleAndPoint'
>;

export function useAnchorKeyboard(deps: AnchorKeyboardDeps) {
  const {
    landmarks,
    editTarget,
    bodyRig,
    onBodyRigChange,
    placingEyeStep,
    selectedAnchorKey,
    onSelectAnchorKey,
    selectedBodyAnchorId,
    onSelectBodyAnchor,
    selectionLocked,
    pickingSecondaryMode,
    suppressDrag,
    latestPropsRef,
    applySingleLandmarkEdit,
    applyExtraLipAnchorEdit,
    applyContourExtraEdit,
    resolveBodyHandleAndPoint,
  } = deps;
  // Keyboard fine-tuning for the selected anchor: arrows nudge 1 unit,
  // Shift+arrows 10 units; Esc clears the selection. Ignored while typing,
  // while a studio modal is open (it owns the keyboard), or when drag is
  // suppressed (pan/zoom tools) / selection is locked / picking point B.
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement | null;
      if (
        t &&
        (t.tagName === 'INPUT' ||
          t.tagName === 'TEXTAREA' ||
          t.tagName === 'SELECT' ||
          t.isContentEditable)
      ) {
        return;
      }
      if (document.querySelector('[data-studio-modal]')) return;
      const {
        selectedAnchorKey: selKey,
        selectedBodyAnchorId: selBodyId,
        selectionLocked: locked,
        pickingSecondaryMode: picking,
        landmarks: curLm,
        bodyRig: curRig,
        onBodyRigChange: emitBodyRig,
      } = latestPropsRef.current;
      if (e.key === 'Escape') {
        if (locked || picking) return;
        if (editTarget === 'body' && selBodyId) {
          e.preventDefault();
          onSelectBodyAnchor?.(null);
        } else if (editTarget !== 'body' && selKey) {
          e.preventDefault();
          onSelectAnchorKey?.(null);
        }
        return;
      }
      if (suppressDrag || placingEyeStep !== 'idle') return;
      const step = e.shiftKey ? 10 : 1;
      let dx = 0;
      let dy = 0;
      if (e.key === 'ArrowLeft') dx = -step;
      else if (e.key === 'ArrowRight') dx = step;
      else if (e.key === 'ArrowUp') dy = -step;
      else if (e.key === 'ArrowDown') dy = step;
      else return;

      if (editTarget === 'body') {
        if (!selBodyId || !curRig || !emitBodyRig) return;
        const resolved = resolveBodyHandleAndPoint(curRig, selBodyId);
        if (!resolved) return;
        e.preventDefault();
        const movedPt: Point2D = {
          x: Math.max(0, Math.min(1000, Math.round(resolved.pt.x + dx))),
          y: Math.max(0, Math.min(1000, Math.round(resolved.pt.y + dy))),
        };
        const handle = resolved.handle;
        if (handle.kind === 'ik') {
          const sideKey = handle.side === 'left' ? 'leftArm' : 'rightArm';
          emitBodyRig({
            ...curRig,
            detected: true,
            hasVisibleArms: true,
            anchors: {
              ...curRig.anchors,
              [sideKey]: {
                ...curRig.anchors[sideKey],
                visible: true,
                confidence: Math.max(0.75, curRig.anchors[sideKey].confidence),
              },
            },
            ikTargets: {
              ...(curRig.ikTargets ?? {}),
              ...(handle.side === 'left'
                ? { leftWrist: movedPt }
                : { rightWrist: movedPt }),
            },
          });
        } else if (handle.kind === 'torso') {
          emitBodyRig({
            ...curRig,
            source: 'manual',
            anchors: { ...curRig.anchors, [handle.key]: movedPt },
          });
        } else if (handle.kind === 'leg') {
          const curLeg = curRig.anchors[handle.side];
          if (!curLeg) return;
          emitBodyRig({
            ...curRig,
            source: 'manual',
            detected: true,
            anchors: {
              ...curRig.anchors,
              [handle.side]: {
                ...curLeg,
                visible: true,
                confidence: Math.max(0.75, curLeg.confidence),
                [handle.joint]: movedPt,
              },
            },
          });
        } else if (handle.kind === 'handKeypoint') {
          const curArm = curRig.anchors[handle.side];
          const baseHk =
            curArm.handKeypoints ??
            derivePoseHandKeypoints21(
              curArm.wrist,
              curArm.elbow,
              handle.side === 'leftArm',
              curArm.poseClass,
              curArm.fingerCurls,
              curArm.handRadius ?? 30
            );
          emitBodyRig({
            ...curRig,
            source: 'manual',
            detected: true,
            hasVisibleArms: true,
            anchors: {
              ...curRig.anchors,
              [handle.side]: {
                ...curArm,
                visible: true,
                handKeypoints: { ...baseHk, [handle.kpKey]: movedPt },
              },
            },
          });
        } else {
          const curArm = curRig.anchors[handle.side];
          emitBodyRig({
            ...curRig,
            source: 'manual',
            detected: true,
            hasVisibleArms: true,
            anchors: {
              ...curRig.anchors,
              [handle.side]: {
                ...curArm,
                visible: true,
                confidence: Math.max(0.75, curArm.confidence),
                [handle.joint]: movedPt,
              },
            },
          });
        }
        return;
      }

      if (!selKey) return;
      const origPt = resolveContourPointByKey(curLm, selKey);
      if (!origPt) return;
      e.preventDefault();
      const movedPt: Point2D = {
        x: Math.max(0, Math.min(1000, Math.round(origPt.x + dx))),
        y: Math.max(0, Math.min(1000, Math.round(origPt.y + dy))),
      };
      if (selKey.startsWith('upperLipExtra:') || selKey.startsWith('lowerLipExtra:')) {
        const isUpper = selKey.startsWith('upperLipExtra:');
        const index = Number(
          selKey.slice(isUpper ? 'upperLipExtra:'.length : 'lowerLipExtra:'.length)
        );
        if (Number.isInteger(index) && index >= 0) {
          applyExtraLipAnchorEdit(isUpper ? 'upper' : 'lower', index, movedPt);
        }
        return;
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
      ] as const;
      for (const f of extraFields) {
        if (selKey.startsWith(`${f}:`)) {
          const index = Number(selKey.slice(f.length + 1));
          if (Number.isInteger(index) && index >= 0) {
            applyContourExtraEdit(f, index, movedPt);
          }
          return;
        }
      }
      applySingleLandmarkEdit(selKey as LandmarkKey, movedPt);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
    // apply*/resolve* helpers read latest props via refs; stable enough.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [editTarget, suppressDrag, placingEyeStep, onSelectAnchorKey, onSelectBodyAnchor]);
}

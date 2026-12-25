// Refine detected hand/arm anchors on the aligned square portrait canvas.
// Split from App.tsx (behaviour-preserving modularization); moved verbatim.
import { getFingerCurlsForPose } from '../../player/api/bodyRigEngine';
import { computeSquareCoverCrop } from '../../player/api/lipSyncRenderer';
import { type BodyRigState, type HandPoseClass } from '../../core/types';

export const refineVisibleHandsOnSquareCanvas = async (
    squareCanvas: HTMLCanvasElement,
    rig: BodyRigState,
    speciesLabel?: string,
    highResImg?: HTMLImageElement | null
  ): Promise<BodyRigState> => {
    if (!rig.hasVisibleArms) return rig;

    const validPoseSet = new Set<HandPoseClass>([
      'neutral',
      'open-palm',
      'fist',
      'pointing',
      'counting',
      'palm-up',
      'waving',
      'chin-touch',
      'pinch',
      'victory',
      'thumbs-up',
      'ok',
      'rock',
      'gun',
      'spread',
    ]);

    const nativeCoverCrop =
      highResImg && highResImg.naturalWidth > 0 && highResImg.naturalHeight > 0
        ? computeSquareCoverCrop(highResImg.naturalWidth, highResImg.naturalHeight)
        : null;
    const useNativeHighRes =
      nativeCoverCrop !== null &&
      highResImg != null &&
      nativeCoverCrop.sw > squareCanvas.width;

    const refineSide = async (
      sideKey: 'leftArm' | 'rightArm'
    ): Promise<BodyRigState['anchors']['leftArm']> => {
      const arm = rig.anchors[sideKey];
      if (!arm.visible && arm.confidence < 0.35) return arm;
      try {
        const palm = arm.palmCenter ?? arm.wrist;
        const handR = Math.max(16, Math.min(135, arm.handRadius ?? 30));
        const foreApproach = {
          x: arm.wrist.x + (arm.elbow.x - arm.wrist.x) * 0.48,
          y: arm.wrist.y + (arm.elbow.y - arm.wrist.y) * 0.48,
        };
        const boxPts: Array<{ x: number; y: number }> = [
          arm.wrist,
          palm,
          foreApproach,
          ...(arm.handKeypoints
            ? [
                arm.handKeypoints.thumbMcp,
                arm.handKeypoints.thumbTip,
                arm.handKeypoints.indexMcp,
                arm.handKeypoints.indexTip,
                arm.handKeypoints.middleTip,
                arm.handKeypoints.ringTip,
                arm.handKeypoints.pinkyMcp,
                arm.handKeypoints.pinkyTip,
              ]
            : []),
        ];
        let bMinX = 1000;
        let bMaxX = 0;
        let bMinY = 1000;
        let bMaxY = 0;
        for (const bp of boxPts) {
          if (bp.x < bMinX) bMinX = bp.x;
          if (bp.x > bMaxX) bMaxX = bp.x;
          if (bp.y < bMinY) bMinY = bp.y;
          if (bp.y > bMaxY) bMaxY = bp.y;
        }
        const cx = (bMinX + bMaxX) * 0.5;
        const cy = (bMinY + bMaxY) * 0.5;
        const unionSpan = Math.max(bMaxX - bMinX, bMaxY - bMinY);
        const cropSpan = Math.max(
          250,
          Math.min(760, Math.max(unionSpan * 1.95, handR * 7.0))
        );
        const cropLeft = Math.max(0, Math.min(1000 - cropSpan, cx - cropSpan * 0.5));
        const cropTop = Math.max(0, Math.min(1000 - cropSpan, cy - cropSpan * 0.5));

        const elbowHint = {
          x: Math.round(((arm.elbow.x - cropLeft) / cropSpan) * 1000),
          y: Math.round(((arm.elbow.y - cropTop) / cropSpan) * 1000),
        };
        const truncHints: string[] = [];
        if (cropLeft <= 1) truncHints.push('left edge (crop left border IS photo left border)');
        else if (bMinX < 65) truncHints.push('left edge');
        if (cropLeft + cropSpan >= 999) {
          truncHints.push('right edge (crop right border IS photo right border)');
        } else if (bMaxX > 935) {
          truncHints.push('right edge');
        }
        if (cropTop <= 1) truncHints.push('top edge (crop top border IS photo top border)');
        else if (bMinY < 65) truncHints.push('top edge');
        if (cropTop + cropSpan >= 999) {
          truncHints.push('bottom edge (crop bottom border IS photo bottom border)');
        } else if (bMaxY > 935) {
          truncHints.push('bottom edge');
        }

        const ZOOM_SIZE = 768;
        const zoomCanvas = document.createElement('canvas');
        zoomCanvas.width = ZOOM_SIZE;
        zoomCanvas.height = ZOOM_SIZE;
        const zctx = zoomCanvas.getContext('2d');
        if (!zctx) return arm;
        zctx.imageSmoothingEnabled = true;
        zctx.imageSmoothingQuality = 'high';
        if (useNativeHighRes && nativeCoverCrop && highResImg) {
          zctx.drawImage(
            highResImg,
            nativeCoverCrop.sx + (cropLeft / 1000) * nativeCoverCrop.sw,
            nativeCoverCrop.sy + (cropTop / 1000) * nativeCoverCrop.sh,
            (cropSpan / 1000) * nativeCoverCrop.sw,
            (cropSpan / 1000) * nativeCoverCrop.sh,
            0,
            0,
            ZOOM_SIZE,
            ZOOM_SIZE
          );
        } else {
          zctx.drawImage(
            squareCanvas,
            (cropLeft / 1000) * squareCanvas.width,
            (cropTop / 1000) * squareCanvas.height,
            (cropSpan / 1000) * squareCanvas.width,
            (cropSpan / 1000) * squareCanvas.height,
            0,
            0,
            ZOOM_SIZE,
            ZOOM_SIZE
          );
        }

        const isViewerLeft = arm.wrist.x <= rig.anchors.chestCenter.x;
        const res = await fetch('/api/refine-hand-zoom', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            imageBase64: zoomCanvas.toDataURL('image/jpeg', 0.96),
            mimeType: 'image/jpeg',
            sideLabel: sideKey === 'leftArm' ? 'left' : 'right',
            viewerSideLabel: isViewerLeft
              ? 'viewer LEFT side of the image'
              : 'viewer RIGHT side of the image',
            speciesOrLabel: speciesLabel,
            elbowHint,
            fingerCountHint: arm.fingerCount,
            enabledFingersHint: arm.enabledFingers,
            edgeTruncatedHint: truncHints.length > 0 ? truncHints.join(', ') : undefined,
          }),
        });
        if (!res.ok) return arm;
        const data = (await res.json()) as {
          wrist?: { x: number; y: number };
          sleeveCuffCenter?: { x: number; y: number };
          palmCenter?: { x: number; y: number };
          handRadius?: number;
          poseClass?: HandPoseClass;
          fingerCount?: number;
          enabledFingers?: Partial<Record<'thumb' | 'index' | 'middle' | 'ring' | 'pinky', boolean>>;
          confidence?: number;
          handKeypoints?: BodyRigState['anchors']['leftArm']['handKeypoints'];
        };
        const mapBack = (
          pt: { x: number; y: number } | undefined,
          fb: { x: number; y: number }
        ) =>
          pt && Number.isFinite(pt.x) && Number.isFinite(pt.y)
            ? {
                x: Math.max(0, Math.min(1000, Math.round(cropLeft + (pt.x / 1000) * cropSpan))),
                y: Math.max(0, Math.min(1000, Math.round(cropTop + (pt.y / 1000) * cropSpan))),
              }
            : fb;

        const hkWrist = data.handKeypoints?.wrist ? mapBack(data.handKeypoints.wrist, arm.wrist) : null;
        const mainWrist = mapBack(data.wrist, hkWrist ?? arm.wrist);
        const mappedCuff = data.sleeveCuffCenter
          ? mapBack(data.sleeveCuffCenter, mainWrist)
          : null;
        let nextWrist =
          hkWrist && Math.hypot(mainWrist.x - hkWrist.x, mainWrist.y - hkWrist.y) <= 18
            ? {
                x: Math.round((mainWrist.x + hkWrist.x) * 0.5),
                y: Math.round((mainWrist.y + hkWrist.y) * 0.5),
              }
            : mainWrist;
        const nextPalm = mapBack(data.palmCenter, palm);
        // Prevent wrist from snapping back onto a wide sleeve cuff when the hand center is clearly separated
        if (mappedCuff) {
          const cuffToWrist = Math.hypot(nextWrist.x - mappedCuff.x, nextWrist.y - mappedCuff.y);
          const cuffToPalm = Math.hypot(nextPalm.x - mappedCuff.x, nextPalm.y - mappedCuff.y);
          if (cuffToWrist < 6 && cuffToPalm >= 18) {
            const dx = nextPalm.x - mappedCuff.x;
            const dy = nextPalm.y - mappedCuff.y;
            const distCP = Math.max(1, cuffToPalm);
            const push = Math.min(cuffToPalm * 0.28, 12);
            nextWrist = {
              x: Math.max(0, Math.min(1000, Math.round(mappedCuff.x + (dx / distCP) * push))),
              y: Math.max(0, Math.min(1000, Math.round(mappedCuff.y + (dy / distCP) * push))),
            };
          }
        }
        const nextRadius =
          typeof data.handRadius === 'number' && Number.isFinite(data.handRadius)
            ? Math.max(14, Math.min(135, Math.round((data.handRadius / 1000) * cropSpan)))
            : Math.max(14, Math.min(135, arm.handRadius ?? 30));
        const nextFingerCount =
          typeof data.fingerCount === 'number' && Number.isFinite(data.fingerCount)
            ? Math.max(0, Math.min(5, Math.round(data.fingerCount)))
            : arm.fingerCount;
        const nextEnabledFingers =
          data.enabledFingers && typeof data.enabledFingers === 'object'
            ? { ...(arm.enabledFingers ?? {}), ...data.enabledFingers }
            : arm.enabledFingers;
        const nextPose: HandPoseClass =
          data.poseClass && validPoseSet.has(data.poseClass) ? data.poseClass : arm.poseClass;
        const nextCurls = getFingerCurlsForPose(nextPose);
        const rawHk = data.handKeypoints;
        const fbHk = arm.handKeypoints;
        let nextHk =
          rawHk && fbHk
            ? {
                wrist: nextWrist,
                thumbMcp: mapBack(rawHk.thumbMcp, fbHk.thumbMcp),
                thumbPip: mapBack(rawHk.thumbPip, fbHk.thumbPip),
                thumbDip: mapBack(rawHk.thumbDip, fbHk.thumbDip),
                thumbTip: mapBack(rawHk.thumbTip, fbHk.thumbTip),
                indexMcp: mapBack(rawHk.indexMcp, fbHk.indexMcp),
                indexPip: mapBack(rawHk.indexPip, fbHk.indexPip),
                indexDip: mapBack(rawHk.indexDip, fbHk.indexDip),
                indexTip: mapBack(rawHk.indexTip, fbHk.indexTip),
                middleMcp: mapBack(rawHk.middleMcp, fbHk.middleMcp),
                middlePip: mapBack(rawHk.middlePip, fbHk.middlePip),
                middleDip: mapBack(rawHk.middleDip, fbHk.middleDip),
                middleTip: mapBack(rawHk.middleTip, fbHk.middleTip),
                ringMcp: mapBack(rawHk.ringMcp, fbHk.ringMcp),
                ringPip: mapBack(rawHk.ringPip, fbHk.ringPip),
                ringDip: mapBack(rawHk.ringDip, fbHk.ringDip),
                ringTip: mapBack(rawHk.ringTip, fbHk.ringTip),
                pinkyMcp: mapBack(rawHk.pinkyMcp, fbHk.pinkyMcp),
                pinkyPip: mapBack(rawHk.pinkyPip, fbHk.pinkyPip),
                pinkyDip: mapBack(rawHk.pinkyDip, fbHk.pinkyDip),
                pinkyTip: mapBack(rawHk.pinkyTip, fbHk.pinkyTip),
              }
            : fbHk;

        // Collapsed-pinky guard: if AI stacked pinky directly onto ring, offset along ulnar knuckle arch
        if (nextHk) {
          const ringTipDist = Math.hypot(
            nextHk.pinkyTip.x - nextHk.ringTip.x,
            nextHk.pinkyTip.y - nextHk.ringTip.y
          );
          const ringMcpDist = Math.hypot(
            nextHk.pinkyMcp.x - nextHk.ringMcp.x,
            nextHk.pinkyMcp.y - nextHk.ringMcp.y
          );
          const ulnarDx = nextHk.ringMcp.x - nextHk.middleMcp.x;
          const ulnarDy = nextHk.ringMcp.y - nextHk.middleMcp.y;
          const ulnarLen = Math.hypot(ulnarDx, ulnarDy);
          if (
            ringTipDist < Math.max(4, nextRadius * 0.14) &&
            ringMcpDist < Math.max(4, nextRadius * 0.16) &&
            ulnarLen >= 2
          ) {
            const ux = ulnarDx / ulnarLen;
            const uy = ulnarDy / ulnarLen;
            const step = Math.max(4, Math.min(ulnarLen * 0.85, nextRadius * 0.34));
            const clamp01000 = (val: number) => Math.max(0, Math.min(1000, Math.round(val)));
            nextHk = {
              ...nextHk,
              pinkyMcp: {
                x: clamp01000(nextHk.ringMcp.x + ux * step),
                y: clamp01000(nextHk.ringMcp.y + uy * step),
              },
              pinkyPip: {
                x: clamp01000(nextHk.ringPip.x + ux * step * 0.95),
                y: clamp01000(nextHk.ringPip.y + uy * step * 0.95),
              },
              pinkyDip: {
                x: clamp01000(nextHk.ringDip.x + ux * step * 0.9),
                y: clamp01000(nextHk.ringDip.y + uy * step * 0.9),
              },
              pinkyTip: {
                x: clamp01000(nextHk.ringDip.x + ux * step * 0.92),
                y: clamp01000(nextHk.ringDip.y + uy * step * 0.92),
              },
            };
          }
        }

        return {
          ...arm,
          visible: true,
          confidence:
            typeof data.confidence === 'number' && Number.isFinite(data.confidence)
              ? Math.max(arm.confidence, Math.min(1, data.confidence))
              : arm.confidence,
          wrist: nextWrist,
          palmCenter: nextPalm,
          handRadius: nextRadius,
          poseClass: nextPose,
          fingerCount: nextFingerCount,
          enabledFingers: nextEnabledFingers,
          fingerCurls: nextCurls,
          handKeypoints: nextHk,
        };
      } catch {
        return arm;
      }
    };

    const [nextLeft, nextRight] = await Promise.all([
      refineSide('leftArm'),
      refineSide('rightArm'),
    ]);
    return {
      ...rig,
      anchors: {
        ...rig.anchors,
        leftArm: nextLeft,
        rightArm: nextRight,
      },
    };
  };

/** AI zoom-refine action for the selected hand (plain factory). */
import { derivePoseHandKeypoints21, FINGER_GROUP_ORDER, getDefaultEnabledFingersForCount, getFingerCurlsForPose, getFingerJointAnglesForPose } from '../../../../player/api/bodyRigEngine';
import { computeSquareCoverCrop } from '../../../../player/api/lipSyncRenderer';
import type { FingerGroup, HandKeypoints21, HandPoseClass, Point2D } from '../../../../core/types';
import { CANVAS_SIZE, VALID_POSES } from '../constants';
import { clampCoord, clampRange } from '../helpers';
import type { HandStudioViewModel } from '../types';

export function createAiHandRefineAction(input: Pick<
    HandStudioViewModel,
    'sourceCanvas' |
    'speciesOrLabel' |
    'setIsAiRefining' |
    'setActionNotice' |
    'nativeImgRef' |
    'previewCanvasRef' |
    'arm' |
    'isLeft' |
    'isViewerLeft' |
    'handKeypoints' |
    'palmCenter' |
    'handRadius' |
    'enabledFingersMap' |
    'enabledFingerMeta' |
    'activeFingerCount' |
    'updateArm'
  >) {
  const {
    sourceCanvas,
    speciesOrLabel,
    setIsAiRefining,
    setActionNotice,
    nativeImgRef,
    previewCanvasRef,
    arm,
    isLeft,
    isViewerLeft,
    handKeypoints,
    palmCenter,
    handRadius,
    enabledFingersMap,
    enabledFingerMeta,
    activeFingerCount,
    updateArm,
  } = input;
  const handleAiZoomRefineHand = async () => {
    const nativeImg =
      nativeImgRef.current &&
      nativeImgRef.current.naturalWidth > 0 &&
      nativeImgRef.current.naturalHeight > 0
        ? nativeImgRef.current
        : null;
    const src = sourceCanvas || previewCanvasRef.current;
    if (!nativeImg && !src) return;
    setIsAiRefining(true);
    setActionNotice(null);
    try {
      // Build generous union ROI framing forearm wrist approach, palm, and all 5 fingers (including pinky & edge crops)
      const foreApproach = {
        x: arm.wrist.x + (arm.elbow.x - arm.wrist.x) * 0.48,
        y: arm.wrist.y + (arm.elbow.y - arm.wrist.y) * 0.48,
      };
      const boxPts: Point2D[] = [arm.wrist, palmCenter, foreApproach];
      if (enabledFingerMeta.length > 0) {
        for (const fMeta of enabledFingerMeta) {
          boxPts.push(handKeypoints[fMeta.keys[0]], handKeypoints[fMeta.keys[3]]);
        }
      } else {
        boxPts.push(handKeypoints.thumbTip, handKeypoints.indexTip, handKeypoints.pinkyTip);
      }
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
      const cropSpan = clampRange(Math.max(250, unionSpan * 1.95, handRadius * 7.0), 250, 760);
      const cropLeft = clampRange(cx - cropSpan * 0.5, 0, CANVAS_SIZE - cropSpan);
      const cropTop = clampRange(cy - cropSpan * 0.5, 0, CANVAS_SIZE - cropSpan);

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
      if (!zctx) throw new Error('Canvas 2D unavailable.');
      zctx.imageSmoothingEnabled = true;
      zctx.imageSmoothingQuality = 'high';
      if (nativeImg) {
        const cover = computeSquareCoverCrop(nativeImg.naturalWidth, nativeImg.naturalHeight);
        zctx.drawImage(
          nativeImg,
          cover.sx + (cropLeft / CANVAS_SIZE) * cover.sw,
          cover.sy + (cropTop / CANVAS_SIZE) * cover.sh,
          (cropSpan / CANVAS_SIZE) * cover.sw,
          (cropSpan / CANVAS_SIZE) * cover.sh,
          0,
          0,
          ZOOM_SIZE,
          ZOOM_SIZE
        );
      } else if (src) {
        const sx = (cropLeft / CANVAS_SIZE) * src.width;
        const sy = (cropTop / CANVAS_SIZE) * src.height;
        const sw = (cropSpan / CANVAS_SIZE) * src.width;
        const sh = (cropSpan / CANVAS_SIZE) * src.height;
        zctx.drawImage(src, sx, sy, sw, sh, 0, 0, ZOOM_SIZE, ZOOM_SIZE);
      }

      const zoomDataUrl = zoomCanvas.toDataURL('image/jpeg', 0.96);
      const res = await fetch('/api/refine-hand-zoom', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          imageBase64: zoomDataUrl,
          mimeType: 'image/jpeg',
          sideLabel: isLeft ? 'left' : 'right',
          viewerSideLabel: isViewerLeft
            ? 'viewer LEFT side of the image'
            : 'viewer RIGHT side of the image',
          speciesOrLabel: speciesOrLabel || 'character',
          elbowHint,
          edgeTruncatedHint: truncHints.length > 0 ? truncHints.join(', ') : undefined,
          fingerCountHint: arm.fingerCount !== undefined ? activeFingerCount : undefined,
          enabledFingersHint: arm.enabledFingers ? enabledFingersMap : undefined,
        }),
      });
      const data = (await res.json()) as {
        error?: string;
        wrist?: Point2D;
        palmCenter?: Point2D;
        handRadius?: number;
        poseClass?: HandPoseClass;
        pinkyVisible?: boolean;
        edgeTruncated?: boolean;
        fingerCount?: number;
        enabledFingers?: Partial<Record<FingerGroup, boolean>>;
        handKeypoints?: HandKeypoints21;
      };
      if (!res.ok) {
        throw new Error(data.error || 'Zoomed hand detection failed.');
      }

      const mapBack = (pt: Point2D | undefined, fb: Point2D): Point2D => {
        if (!pt || !Number.isFinite(pt.x) || !Number.isFinite(pt.y)) return fb;
        return {
          x: clampCoord(cropLeft + (pt.x / 1000) * cropSpan),
          y: clampCoord(cropTop + (pt.y / 1000) * cropSpan),
        };
      };

      const hkWrist = data.handKeypoints?.wrist ? mapBack(data.handKeypoints.wrist, arm.wrist) : null;
      const mainWrist = mapBack(data.wrist, hkWrist ?? arm.wrist);
      const nextWrist =
        hkWrist && Math.hypot(mainWrist.x - hkWrist.x, mainWrist.y - hkWrist.y) <= 18
          ? {
              x: clampCoord((mainWrist.x + hkWrist.x) * 0.5),
              y: clampCoord((mainWrist.y + hkWrist.y) * 0.5),
            }
          : mainWrist;
      const nextPalm = mapBack(data.palmCenter, palmCenter);
      const nextRadius =
        typeof data.handRadius === 'number' && Number.isFinite(data.handRadius)
          ? clampRange(Math.round((data.handRadius / 1000) * cropSpan), 14, 135)
          : handRadius;
      const nextPose =
        data.poseClass && VALID_POSES.has(data.poseClass) ? data.poseClass : arm.poseClass;
      const nextCurls = getFingerCurlsForPose(nextPose);
      const fbHk = derivePoseHandKeypoints21(
        nextWrist,
        arm.elbow,
        isViewerLeft,
        nextPose,
        nextCurls,
        nextRadius,
        nextPalm
      );
      const rawHk = data.handKeypoints;
      let nextHk: HandKeypoints21 = rawHk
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

      // Collapsed-pinky guard: separate pinky cleanly along ulnar arch if AI stacked it onto ring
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
        nextHk = {
          ...nextHk,
          pinkyMcp: {
            x: clampCoord(nextHk.ringMcp.x + ux * step),
            y: clampCoord(nextHk.ringMcp.y + uy * step),
          },
          pinkyPip: {
            x: clampCoord(nextHk.ringPip.x + ux * step * 0.95),
            y: clampCoord(nextHk.ringPip.y + uy * step * 0.95),
          },
          pinkyDip: {
            x: clampCoord(nextHk.ringDip.x + ux * step * 0.9),
            y: clampCoord(nextHk.ringDip.y + uy * step * 0.9),
          },
          pinkyTip: {
            x: clampCoord(nextHk.ringDip.x + ux * step * 0.92),
            y: clampCoord(nextHk.ringDip.y + uy * step * 0.92),
          },
        };
      }

      const hasUserCustomDigits = arm.fingerCount !== undefined || arm.enabledFingers !== undefined;
      const aiEnabledMap: Partial<Record<FingerGroup, boolean>> | undefined = data.enabledFingers
        ? {
            thumb: Boolean(data.enabledFingers.thumb),
            index: Boolean(data.enabledFingers.index),
            middle: Boolean(data.enabledFingers.middle),
            ring: Boolean(data.enabledFingers.ring),
            pinky: Boolean(data.enabledFingers.pinky),
          }
        : typeof data.fingerCount === 'number' && Number.isFinite(data.fingerCount)
          ? getDefaultEnabledFingersForCount(data.fingerCount)
          : undefined;
      const aiDigitCount = aiEnabledMap
        ? FINGER_GROUP_ORDER.filter((d) => aiEnabledMap[d] !== false).length
        : undefined;

      updateArm((prevArm) => ({
        ...prevArm,
        visible: true,
        confidence: 0.94,
        wrist: nextWrist,
        palmCenter: nextPalm,
        handRadius: nextRadius,
        fingerCount:
          prevArm.fingerCount !== undefined
            ? prevArm.fingerCount
            : aiDigitCount !== undefined && aiDigitCount < 5
              ? aiDigitCount
              : prevArm.fingerCount,
        enabledFingers:
          prevArm.enabledFingers !== undefined
            ? prevArm.enabledFingers
            : aiDigitCount !== undefined && aiDigitCount < 5
              ? aiEnabledMap
              : prevArm.enabledFingers,
        poseClass: nextPose,
        fingerCurls: nextCurls,
        fingerJointAngles: getFingerJointAnglesForPose('neutral'),
        handKeypoints: nextHk,
      }));
      const extraHints: string[] = [];
      if (!hasUserCustomDigits && aiDigitCount !== undefined && aiDigitCount < 5) {
        extraHints.push(`检测到 ${aiDigitCount} 根可见手指/爪`);
      }
      if (data.edgeTruncated) extraHints.push('已贴边处理截断区域');
      if (data.pinkyVisible === false && (hasUserCustomDigits ? enabledFingersMap.pinky : (aiDigitCount ?? 5) >= 5)) {
        extraHints.push('小指较弱或遮挡，可使用「两点定指」快速标定');
      }
      setActionNotice(
        extraHints.length > 0
          ? `已完成放大区域识别（${extraHints.join('；')}）`
          : '已完成放大区域手部精准识别'
      );
    } catch (err: unknown) {
      setActionNotice(
        err instanceof Error ? err.message : '放大精识别失败，可使用「两点定手」手动框定'
      );
    } finally {
      setIsAiRefining(false);
    }
  };

  return { handleAiZoomRefineHand };
}

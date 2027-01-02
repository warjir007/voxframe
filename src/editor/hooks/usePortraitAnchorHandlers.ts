// usePortraitAnchorHandlers: portrait upload/analysis, preset and anchor save/apply handlers
// Split from App.tsx (behaviour-preserving modularization). Statements moved
// verbatim in original relative order; former App locals arrive via the typed
// AppContext (ctx). Forward references to later logic modules read ctx.* at
// call time, matching the original closure over later declarations.

import { estimateMouthPerspectiveFromLandmarks, cloneLandmarks, createCompactThumbnail, upsertAnchorConfig, getMouthPerspectiveConfig, persistDefaultAnchorId } from '../../core/anchorStorage';
import { createDefaultDentalConfig, adaptDentalConfigForMouthStyle } from '../../core/dentalConfig';
import { loadHighResPortraitImage } from '../../core/helpers/portraitImage';
import { CANVAS_SIZE } from '../../core/options';
import { compressPortraitForStorage, upsertSavedPortrait, removeSavedPortrait } from '../../core/portraitStorage';
import { AVATAR_PRESETS } from '../../core/presets';
import { type FaceAnalysisResult, type HandPoseClass, type ExternalMotionDriveFrame, type FaceLandmarks, type MouthStyle, type SavedPortrait, type SubjectType, type DentalArchConfig, type MouthExpressiveConfig, type MouthPerspectiveConfig, type EmotionOcularConfigMap, type AvatarExpression, type AvatarVfxMode, type DefaultLanguage, type VoiceOption, type BodyMotionMode, type BodyRigState, type RigAnimationClip, type BackdropMode } from '../../core/types';
import { type VoiceTimbreSettings } from '../../core/voiceTimbre';
import { normalizeDetectedBodyRig, buildDefaultBodyRigFromFace, getFingerCurlsForPose, getFingerJointAnglesForPose, derivePoseHandKeypoints21, exportDrivableBodyRigJson, buildCharacterDefaultAnimations } from '../../player/api/bodyRigEngine';
import { preparePortraitBuffer, computeSquareCoverCrop } from '../../player/api/lipSyncRenderer';
import { type SubtitleStyle } from '../../player/api/subtitleEngine';
import { fitClosedEyeAlignment, warpClosedEyeCanvas } from '../closedEyeAlign';
import { DEFAULT_MANUAL_LANDMARKS } from '../lib/defaults';
import { renderFittedCompletePortrait, type FitPortraitOptions } from '../../core/helpers/fullPortraitFitter';
import { flushSharedPhonemeStore } from './useSharedPhonemeLibrary';
import { getCharacterOverridesSnapshot } from '../../core/params/tuningStore';
import { useEffect } from 'react';
import type { AfterLiveCallLogic } from '../../player/hooks/useLiveCallLogic';

export function usePortraitAnchorHandlers(appCtx: AfterLiveCallLogic) {
  const { selectedPresetId, setSelectedPresetId, setClosedEyeName, setClosedEyeAlignNote, closedEyeCanvasRef, closedEyeRawRef, closedEyeLandmarksRef, closedEyeAlignSeqRef, closedEyeAlignNoteRef, portraitSrc, setPortraitSrc, rawUploadedPortraitSrc, setRawUploadedPortraitSrc, isFittedPortraitApplied, setIsFittedPortraitApplied, portraitFitScale, setPortraitFitScale, portraitFitFillMode, setPortraitFitFillMode, portraitFitVerticalAlign, setPortraitFitVerticalAlign, portraitFitNotice, setPortraitFitNotice, analysis, setAnalysis, landmarks, setLandmarks, setIsAnalyzingFace, setAnalyzeError, setAutoDetectMouth, autoDetectMouthRef, setEditingAnchors, sensitivity, setSensitivity, sensitivityInput, setSensitivityInput, verticalSensitivity, setVerticalSensitivity, verticalSensitivityInput, setVerticalSensitivityInput, horizontalSensitivity, setHorizontalSensitivity, horizontalSensitivityInput, setHorizontalSensitivityInput, teethBalance, teethGap, smoothing, mouthResponse, mouthDamping, visualLeadFrames, setVisualLeadFrames, visualLeadInput, setVisualLeadInput, avatarScale, setAvatarScale, avatarScaleInput, setAvatarScaleInput, avatarOffsetY, backdropMode, isolateSubjectCutout, defaultLanguage, ttsVoice, setTtsVoice, ttsStyle, browserPitch, browserRate, speechPlaybackSpeed, voiceTimbre, avatarExpression, avatarEmotionIntensity, autoExpression, eyebrowRaise, browLidCoupling, dentalConfig, setDentalConfig, mouthExpressiveConfig, emotionOcularMap, emotionTransitionMs, subtitlesEnabled, subtitleStyle, savedAnchors, setSavedAnchors, setDefaultAnchorId, setActiveAnchorConfigId, activeAnchorConfig, anchorConfigName, setAnchorConfigName, setAnchorSaveNotice, savedPortraits, setSavedPortraits, activeSavedPortraitId, setActiveSavedPortraitId, portraitSaveName, setPortraitSaveName, setPortraitSaveNotice, setIsSavingPortrait, heartbeatEnabled, heartbeatBpm, gesturesEnabled, gestureIntensity, bodyMotionEnabled, bodyMotionMode, bodyMotionIntensity, vfxMode, customStageBgUrl, bodyRig, setBodyRig, setIsDetectingBodyRig, setBodyRigNotice, setManualGestureOverride, setExternalDriveFrame, externalDriveJson, setExternalDriveError, characterAnimations, setCharacterAnimations, activeAnimationId, setActiveAnimationId, characterAnimationsRef, activeAnimationIdRef, bufferRef, landmarksRef, mouthStyleRef, standbyOcularVersionRef, dentalConfigRef, oralDebugVersionRef } = appCtx;

  // Two-stage coarse-to-fine landmark detection on an aligned 1:1 square portrait canvas
  const analyzeSquarePortraitCanvas = async (
    squareCanvas: HTMLCanvasElement,
    highResImg?: HTMLImageElement | null
  ) => {
    setIsAnalyzingFace(true);
    setAnalyzeError(null);
    try {
      const dataUrl = squareCanvas.toDataURL('image/jpeg', 0.92);
      const res = await fetch('/api/analyze-face', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ imageBase64: dataUrl, mimeType: 'image/jpeg' }),
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || 'Could not detect facial landmarks.');
      }

      const stage1 = data as FaceAnalysisResult & {
        mouthBox?: { ymin: number; xmin: number; ymax: number; xmax: number };
      };
      if (stage1.mouthStyle === 'muzzle') {
        if (/cat|kitten|feline|tabby|neko|猫/i.test(stage1.speciesOrLabel || '')) {
          stage1.mouthStyle = 'cat';
        } else if (/rabbit|bunny|hare|hamster|兔|仓鼠/i.test(stage1.speciesOrLabel || '')) {
          stage1.mouthStyle = 'bunny';
        }
      }
      let finalLandmarks = stage1.landmarks;

      // Stage 2: Zoom onto the lower face & mouth region (512x512) for sub-pixel lip/chin precision
      try {
        const l = stage1.landmarks;
        const cx = stage1.mouthBox
          ? (stage1.mouthBox.xmin + stage1.mouthBox.xmax) * 0.5
          : (l.mouthLeft.x + l.mouthRight.x) * 0.5;
        const cy = stage1.mouthBox
          ? (stage1.mouthBox.ymin + stage1.mouthBox.ymax) * 0.5
          : (l.upperLip.y + l.lowerLip.y) * 0.5;
        const mouthW = Math.max(40, Math.abs(l.mouthRight.x - l.mouthLeft.x));
        const eyeDist = Math.hypot(
          l.rightEye.x - l.leftEye.x,
          l.rightEye.y - l.leftEye.y
        );
        const cropSpan = Math.min(
          620,
          Math.max(240, mouthW * 3.1, eyeDist * 1.9)
        );
        const cropLeft = Math.max(
          0,
          Math.min(1000 - cropSpan, cx - cropSpan * 0.5)
        );
        const cropTop = Math.max(
          0,
          Math.min(1000 - cropSpan, cy - cropSpan * 0.4)
        );

        const zoomCanvas = document.createElement('canvas');
        zoomCanvas.width = 512;
        zoomCanvas.height = 512;
        const zctx = zoomCanvas.getContext('2d');
        if (zctx) {
          const sx = (cropLeft / 1000) * squareCanvas.width;
          const sy = (cropTop / 1000) * squareCanvas.height;
          const sw = (cropSpan / 1000) * squareCanvas.width;
          const sh = (cropSpan / 1000) * squareCanvas.height;
          zctx.drawImage(squareCanvas, sx, sy, sw, sh, 0, 0, 512, 512);

          const zoomDataUrl = zoomCanvas.toDataURL('image/jpeg', 0.94);
          const stage1PerspEst = estimateMouthPerspectiveFromLandmarks(stage1.landmarks);
          const stage1Persp =
            stage1.landmarks.mouthPerspective ??
            (Math.abs(stage1PerspEst.yawDeg) >= 12
              ? {
                  enabled: true,
                  yawDeg: stage1PerspEst.yawDeg,
                  pitchDeg: stage1PerspEst.pitchDeg,
                }
              : null);
          const refineRes = await fetch('/api/refine-mouth', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              imageBase64: zoomDataUrl,
              mimeType: 'image/jpeg',
              mouthStyle: stage1.mouthStyle,
              speciesOrLabel: stage1.speciesOrLabel,
              mouthPerspective: stage1Persp,
            }),
          });

          if (refineRes.ok) {
            const refined = (await refineRes.json()) as {
              mouthLeft?: { x: number; y: number };
              mouthRight?: { x: number; y: number };
              innerCornerLeft?: { x: number; y: number };
              innerCornerRight?: { x: number; y: number };
              upperLip?: { x: number; y: number };
              lowerLip?: { x: number; y: number };
              upperLipLeft?: { x: number; y: number };
              upperLipRight?: { x: number; y: number };
              lowerLipLeft?: { x: number; y: number };
              lowerLipRight?: { x: number; y: number };
              upperInnerLip?: { x: number; y: number };
              lowerInnerLip?: { x: number; y: number };
              mouthOpenCenter?: { x: number; y: number };
              chinBottom?: { x: number; y: number };
            };
            const mapBack = (
              pt: { x: number; y: number } | undefined,
              fallback: { x: number; y: number }
            ) => {
              if (
                !pt ||
                !Number.isFinite(pt.x) ||
                !Number.isFinite(pt.y)
              ) {
                return fallback;
              }
              return {
                x: Math.max(
                  10,
                  Math.min(990, Math.round(cropLeft + (pt.x / 1000) * cropSpan))
                ),
                y: Math.max(
                  10,
                  Math.min(990, Math.round(cropTop + (pt.y / 1000) * cropSpan))
                ),
              };
            };
            const mapOptional = (pt: { x: number; y: number } | undefined) => {
              if (!pt || !Number.isFinite(pt.x) || !Number.isFinite(pt.y)) {
                return undefined;
              }
              return {
                x: Math.max(
                  10,
                  Math.min(990, Math.round(cropLeft + (pt.x / 1000) * cropSpan))
                ),
                y: Math.max(
                  10,
                  Math.min(990, Math.round(cropTop + (pt.y / 1000) * cropSpan))
                ),
              };
            };

            const mouthLeft = mapBack(refined.mouthLeft, l.mouthLeft);
            const mouthRight = mapBack(refined.mouthRight, l.mouthRight);
            if (mouthLeft.x > mouthRight.x) {
              const tx = mouthLeft.x;
              mouthLeft.x = mouthRight.x;
              mouthRight.x = tx;
            }
            const upperLip = mapBack(refined.upperLip, l.upperLip);
            const lowerLip = mapBack(refined.lowerLip, l.lowerLip);
            if (upperLip.y > lowerLip.y) {
              const ty = upperLip.y;
              upperLip.y = lowerLip.y;
              lowerLip.y = ty;
            }
            const chinBottom = mapBack(refined.chinBottom, l.chinBottom);
            if (chinBottom.y <= lowerLip.y + 8) {
              chinBottom.y = Math.min(980, lowerLip.y + 32);
            }

            const nextRefined = cloneLandmarks(l);
            nextRefined.mouthLeft = mouthLeft;
            nextRefined.mouthRight = mouthRight;
            nextRefined.upperLip = upperLip;
            nextRefined.lowerLip = lowerLip;
            nextRefined.chinBottom = chinBottom;
            const uLl = mapOptional(refined.upperLipLeft);
            const uLr = mapOptional(refined.upperLipRight);
            const lLl = mapOptional(refined.lowerLipLeft);
            const lLr = mapOptional(refined.lowerLipRight);
            const iCl = mapOptional(refined.innerCornerLeft);
            const iCr = mapOptional(refined.innerCornerRight);
            const uIl = mapOptional(refined.upperInnerLip);
            const lIl = mapOptional(refined.lowerInnerLip);
            const mOc = mapOptional(refined.mouthOpenCenter);
            if (uLl) nextRefined.upperLipLeft = uLl;
            else delete nextRefined.upperLipLeft;
            if (uLr) nextRefined.upperLipRight = uLr;
            else delete nextRefined.upperLipRight;
            if (lLl) nextRefined.lowerLipLeft = lLl;
            else delete nextRefined.lowerLipLeft;
            if (lLr) nextRefined.lowerLipRight = lLr;
            else delete nextRefined.lowerLipRight;
            if (iCl) nextRefined.innerCornerLeft = iCl;
            if (iCr) nextRefined.innerCornerRight = iCr;
            if (uIl) nextRefined.upperInnerLip = uIl;
            if (lIl) nextRefined.lowerInnerLip = lIl;
            if (mOc) nextRefined.mouthOpenCenter = mOc;

            finalLandmarks = nextRefined;
          }
        }
      } catch {
        // Keep Stage 1 landmarks if zoomed refinement fails
      }

      const finalResult: FaceAnalysisResult = {
        ...stage1,
        landmarks: finalLandmarks,
      };
      const nextDental = createDefaultDentalConfig(finalResult.mouthStyle);
      dentalConfigRef.current = nextDental;
      mouthStyleRef.current = finalResult.mouthStyle;
      oralDebugVersionRef.current += 1;
      standbyOcularVersionRef.current += 1;
      setAnalysis(finalResult);
      setDentalConfig(nextDental);
      setLandmarks(finalLandmarks);
      if (finalResult.suggestedVoice) {
        setTtsVoice(finalResult.suggestedVoice);
      }

      // Stage 3: Hybrid one-click skeleton detection, 21-keypoint hand refinement, and arm boundary mask binding
      try {
        const { detectAndBindSkeletonAuto } = await import('../lib/autoSkeletonRig');
        const autoRig = await detectAndBindSkeletonAuto({
          squareCanvas,
          landmarks: finalLandmarks,
          speciesOrLabel: stage1.speciesOrLabel,
          highResImg,
        });
        setBodyRig(autoRig.rig);
        if (autoRig.armRegionMaskDataUrl) {
          const withMask: FaceLandmarks = {
            ...finalLandmarks,
            armRegionMaskDataUrl: autoRig.armRegionMaskDataUrl,
            armRegionMaskEnabled: true,
          };
          landmarksRef.current = withMask;
          setLandmarks(withMask);
        }
        setBodyRigNotice(autoRig.summaryText);
      } catch {
        setBodyRig(buildDefaultBodyRigFromFace(finalLandmarks));
      }
    } catch (err: unknown) {
      setAnalyzeError(
        err instanceof Error
          ? err.message
          : 'Auto-detection failed. Enable Edit Face Anchors to align mouth markers manually.'
      );
    } finally {
      setIsAnalyzingFace(false);
    }
  };

  const handleDetectBodyRig = async () => {
    const prepared = bufferRef.current;
    if (!prepared) return;
    setIsDetectingBodyRig(true);
    setBodyRigNotice('正在准备一键自动骨骼识别与绑定…');
    try {
      const highResImg = await loadHighResPortraitImage(portraitSrc);
      const currentLm = landmarksRef.current;
      const { detectAndBindSkeletonAuto } = await import('../lib/autoSkeletonRig');
      const result = await detectAndBindSkeletonAuto({
        squareCanvas: prepared.buffer,
        landmarks: currentLm,
        speciesOrLabel: analysis.speciesOrLabel,
        highResImg,
        onProgress: (msg) => setBodyRigNotice(msg),
      });
      setBodyRig(result.rig);
      if (result.armRegionMaskDataUrl) {
        const nextLm: FaceLandmarks = {
          ...landmarksRef.current,
          armRegionMaskDataUrl: result.armRegionMaskDataUrl,
          armRegionMaskEnabled: true,
        };
        landmarksRef.current = nextLm;
        setLandmarks(nextLm);
      }
      setBodyRigNotice(result.summaryText);
    } catch (err: unknown) {
      setBodyRigNotice(
        err instanceof Error ? err.message : '自动骨骼识别与绑定失败，请重试。'
      );
    } finally {
      setIsDetectingBodyRig(false);
    }
  };

  const applyPresetHandPoseToRig = (pose: HandPoseClass) => {
    const nextCurls = getFingerCurlsForPose(pose);
    const nextJointAngles = getFingerJointAnglesForPose(pose);
    const leftArm = bodyRig.anchors.leftArm;
    const rightArm = bodyRig.anchors.rightArm;
    const leftViewerLeft = leftArm.wrist.x <= bodyRig.anchors.chestCenter.x;
    const rightViewerLeft = rightArm.wrist.x <= bodyRig.anchors.chestCenter.x;

    // Preserve calibrated rest bind-pose handKeypoints; lazily initialize neutral rest pose if absent
    const restLeftHk =
      leftArm.handKeypoints ??
      derivePoseHandKeypoints21(
        leftArm.wrist,
        leftArm.elbow,
        leftViewerLeft,
        'neutral',
        undefined,
        leftArm.handRadius ?? 30,
        leftArm.palmCenter
      );
    const restRightHk =
      rightArm.handKeypoints ??
      derivePoseHandKeypoints21(
        rightArm.wrist,
        rightArm.elbow,
        rightViewerLeft,
        'neutral',
        undefined,
        rightArm.handRadius ?? 30,
        rightArm.palmCenter
      );

    setBodyRig({
      ...bodyRig,
      source: 'manual',
      detected: true,
      hasVisibleArms: true,
      anchors: {
        ...bodyRig.anchors,
        leftArm: {
          ...leftArm,
          visible: true,
          poseClass: pose,
          fingerCurls: nextCurls,
          fingerJointAngles: nextJointAngles,
          handKeypoints: restLeftHk,
        },
        rightArm: {
          ...rightArm,
          visible: true,
          poseClass: pose,
          fingerCurls: nextCurls,
          fingerJointAngles: nextJointAngles,
          handKeypoints: restRightHk,
        },
      },
    });
    setBodyRigNotice(`已在舞台应用手部预设：${pose}`);
  };

  const handleExportBodyRigJson = () => {
    const json = exportDrivableBodyRigJson(bodyRig);
    const blob = new Blob([json], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${(analysis.speciesOrLabel || 'avatar').replace(/[^a-zA-Z0-9_-]+/g, '_')}-2d-rig.json`;
    a.click();
    window.setTimeout(() => URL.revokeObjectURL(url), 1000);
    setBodyRigNotice('Exported 2D Rig JSON');
  };

  const handleApplyExternalDriveJson = () => {
    try {
      const parsed = JSON.parse(externalDriveJson) as ExternalMotionDriveFrame;
      setExternalDriveFrame(parsed);
      setExternalDriveError(null);
      if (parsed.intent) {
        setManualGestureOverride(parsed.intent);
      }
    } catch (err: unknown) {
      setExternalDriveError(
        err instanceof Error ? err.message : 'Invalid JSON drive frame.'
      );
    }
  };

  // Photo-blink: second photo with eyes fully closed; blink crossfades eye
  // regions to it. The closed photo is auto-aligned onto the open portrait:
  // detect its landmarks with the same endpoint as the main photo, fit a
  // similarity transform (eyes weighted), and warp once at upload. Any
  // failure falls back to the previous same-framing behaviour.
  const applyClosedEyeAlignment = (target: FaceLandmarks): boolean => {
    const raw = closedEyeRawRef.current;
    const src = closedEyeLandmarksRef.current;
    if (!raw || !src) return false;
    const t = fitClosedEyeAlignment(src, target);
    if (!t) return false;
    closedEyeCanvasRef.current = warpClosedEyeCanvas(raw, t);
    const note = `已自动对齐到睁眼图（缩放 ${t.scale.toFixed(2)}，旋转 ${(t.rotationRad * 180 / Math.PI).toFixed(1)}°，眼位残差 ${t.eyeResidual.toFixed(0)}）`;
    if (closedEyeAlignNoteRef.current !== note) {
      closedEyeAlignNoteRef.current = note;
      setClosedEyeAlignNote(note);
    }
    return true;
  };

  // Re-align if the main portrait's landmarks move (new main photo, anchor
  // edits, re-detection) so the blink patch never goes stale.
  useEffect(() => {
    if (closedEyeRawRef.current && closedEyeLandmarksRef.current) {
      applyClosedEyeAlignment(landmarks);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [landmarks]);

  const handleClosedEyeUpload = (file: File) => {
    if (!file.type.startsWith('image/')) return;
    const seq = ++closedEyeAlignSeqRef.current;
    const reader = new FileReader();
    reader.onload = () => {
      const img = new Image();
      img.onload = async () => {
        const raw = preparePortraitBuffer(img, CANVAS_SIZE).buffer;
        closedEyeRawRef.current = raw;
        closedEyeLandmarksRef.current = null;
        closedEyeCanvasRef.current = raw;
        setClosedEyeName(file.name);
        closedEyeAlignNoteRef.current = '正在检测闭眼图关键点并自动对齐…';
        setClosedEyeAlignNote(closedEyeAlignNoteRef.current);
        try {
          const res = await fetch('/api/analyze-face', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ imageBase64: raw.toDataURL('image/jpeg', 0.92), mimeType: 'image/jpeg' }),
          });
          const data = await res.json();
          if (!res.ok || !data?.landmarks) throw new Error(data?.error || 'landmark detection failed');
          if (seq !== closedEyeAlignSeqRef.current) return; // superseded by a newer upload
          closedEyeLandmarksRef.current = data.landmarks as FaceLandmarks;
          if (!applyClosedEyeAlignment(landmarksRef.current)) {
            closedEyeAlignNoteRef.current = '自动对齐未通过校验，已按同构图使用（两张照片尽量同角度同构图）';
            setClosedEyeAlignNote(closedEyeAlignNoteRef.current);
          }
        } catch {
          if (seq !== closedEyeAlignSeqRef.current) return;
          closedEyeAlignNoteRef.current = '自动对齐失败，已按同构图使用（两张照片尽量同角度同构图）';
          setClosedEyeAlignNote(closedEyeAlignNoteRef.current);
        }
      };
      img.src = reader.result as string;
    };
    reader.readAsDataURL(file);
  };

  const handlePhotoUpload = (file: File) => {
    if (!file.type.startsWith('image/')) {
      setAnalyzeError('Please upload a JPG, PNG, or WebP portrait image.');
      return;
    }

    const reader = new FileReader();
    reader.onload = async () => {
      const dataUrl = reader.result as string;
      const img = new Image();
      img.onload = async () => {
        // Produce the exact same 1:1 square cover-crop that preparePortraitBuffer renders
        const analyzeSize = 1024;
        const squareCanvas = document.createElement('canvas');
        squareCanvas.width = analyzeSize;
        squareCanvas.height = analyzeSize;
        const sctx = squareCanvas.getContext('2d');
        const { sx, sy, sw, sh } = computeSquareCoverCrop(
          img.naturalWidth,
          img.naturalHeight
        );
        if (sctx) {
          sctx.drawImage(img, sx, sy, sw, sh, 0, 0, analyzeSize, analyzeSize);
        }

        const cleanBaseName = file.name.replace(/\.[^.]+$/, '').trim();
        const wasCustom = selectedPresetId === 'custom';
        setSelectedPresetId('custom');
        setActiveSavedPortraitId(null);
        setActiveAnchorConfigId(null);
        setPortraitSaveName(cleanBaseName);
        setRawUploadedPortraitSrc(dataUrl);
        setIsFittedPortraitApplied(false);
        setPortraitSrc(dataUrl);
        setAnalyzeError(null);

        const isNonSquare = Math.abs(img.naturalWidth - img.naturalHeight) > 10;
        if (isNonSquare) {
          setPortraitFitNotice('检测到素材比例非 1:1，点击下方「一键完整显示整个人物」可消除裁剪并按比例居中缩放');
        }

        if (autoDetectMouthRef.current) {
          await analyzeSquarePortraitCanvas(squareCanvas, img);
        } else {
          const manualLandmarks = wasCustom
            ? landmarksRef.current
            : {
                leftEye: { ...DEFAULT_MANUAL_LANDMARKS.leftEye },
                rightEye: { ...DEFAULT_MANUAL_LANDMARKS.rightEye },
                mouthLeft: { ...DEFAULT_MANUAL_LANDMARKS.mouthLeft },
                upperLip: { ...DEFAULT_MANUAL_LANDMARKS.upperLip },
                mouthRight: { ...DEFAULT_MANUAL_LANDMARKS.mouthRight },
                lowerLip: { ...DEFAULT_MANUAL_LANDMARKS.lowerLip },
                chinBottom: { ...DEFAULT_MANUAL_LANDMARKS.chinBottom },
              };
          setLandmarks(manualLandmarks);
          setAnalysis((prev) => ({
            detected: false,
            subjectType: prev.subjectType,
            speciesOrLabel: cleanBaseName || 'Custom Portrait (Manual Anchors)',
            mouthStyle: prev.mouthStyle,
            suggestedVoice: prev.suggestedVoice,
            confidence: 1,
            landmarks: manualLandmarks,
          }));
          setEditingAnchors(true);
        }
      };
      img.src = dataUrl;
    };
    reader.readAsDataURL(file);
  };

  // Upload a replacement photo that overwrites the current portrait while
  // preserving 100% of current configurations (landmarks, masks, 3D head mesh,
  // mouth/dental/phoneme settings, ocular/expression maps, voice, body rig, stage).
  const handleReplaceCurrentPhoto = (file: File) => {
    if (!file.type.startsWith('image/')) {
      setAnalyzeError('Please upload a JPG, PNG, or WebP portrait image.');
      return;
    }

    const reader = new FileReader();
    reader.onload = async () => {
      const dataUrl = reader.result as string;
      const img = new Image();
      img.onload = async () => {
        const preservedLandmarks = cloneLandmarks(landmarksRef.current);
        const preservedAnalysis: FaceAnalysisResult = {
          ...analysis,
          landmarks: preservedLandmarks,
        };
        const cleanBaseName = file.name.replace(/\.[^.]+$/, '').trim();

        setSelectedPresetId('custom');
        if (activeAnchorConfig && activeAnchorConfig.presetId !== 'custom') {
          setActiveAnchorConfigId(null);
        }
        if (!portraitSaveName.trim()) {
          setPortraitSaveName(analysis.speciesOrLabel || cleanBaseName || '');
        }
        setRawUploadedPortraitSrc(dataUrl);
        setIsFittedPortraitApplied(false);
        setPortraitSrc(dataUrl);
        setAnalyzeError(null);

        // Re-apply cloned landmarks so all anchor contours, 3D head/neck mesh,
        // hair/neck/chin/iris masks, eye/brow/mouth configs stay bound to the new photo.
        landmarksRef.current = preservedLandmarks;
        setLandmarks(preservedLandmarks);
        setAnalysis(preservedAnalysis);
        standbyOcularVersionRef.current += 1;
        oralDebugVersionRef.current += 1;

        // If overwriting an already-saved custom portrait or active custom profile,
        // sync the stored image & thumbnail without altering any saved parameters.
        if (activeSavedPortraitId) {
          const existingPortrait = savedPortraits.find(
            (p) => p.id === activeSavedPortraitId
          );
          if (existingPortrait) {
            try {
              const { imageDataUrl, thumbnailDataUrl } =
                await compressPortraitForStorage(dataUrl, 1024);
              const nextPortraits = await upsertSavedPortrait(savedPortraits, {
                id: existingPortrait.id,
                name: existingPortrait.name,
                imageDataUrl,
                thumbnailDataUrl,
                analysis: preservedAnalysis,
              });
              setSavedPortraits(nextPortraits);

              if (
                activeAnchorConfig &&
                activeAnchorConfig.presetId === 'custom'
              ) {
                const updatedAnchors = upsertAnchorConfig(savedAnchors, {
                  ...activeAnchorConfig,
                  id: activeAnchorConfig.id,
                  landmarks: preservedLandmarks,
                  thumbnailDataUrl: thumbnailDataUrl ?? activeAnchorConfig.thumbnailDataUrl,
                });
                setSavedAnchors(updatedAnchors);
              }
            } catch {
              // Ignore storage quota errors during background thumbnail sync
            }
          }
        } else if (
          activeAnchorConfig &&
          activeAnchorConfig.presetId === 'custom'
        ) {
          try {
            const sqCanvas = document.createElement('canvas');
            sqCanvas.width = 96;
            sqCanvas.height = 96;
            const sqCtx = sqCanvas.getContext('2d');
            if (sqCtx) {
              const { sx, sy, sw, sh } = computeSquareCoverCrop(
                img.naturalWidth,
                img.naturalHeight
              );
              sqCtx.drawImage(img, sx, sy, sw, sh, 0, 0, 96, 96);
              const thumb = sqCanvas.toDataURL('image/jpeg', 0.72);
              const updatedAnchors = upsertAnchorConfig(savedAnchors, {
                ...activeAnchorConfig,
                id: activeAnchorConfig.id,
                landmarks: preservedLandmarks,
                thumbnailDataUrl: thumb,
              });
              setSavedAnchors(updatedAnchors);
            }
          } catch {
            // Ignore thumbnail creation errors
          }
        }

        const isNonSquare = Math.abs(img.naturalWidth - img.naturalHeight) > 10;
        const notice = isNonSquare
          ? '已覆盖当前照片并保留应用全部配置（素材比例非 1:1，可点击下方「一键完整显示整个人物」消除裁剪）'
          : '已覆盖当前照片，当前照片的全部锚点、口型、音素与舞台配置均已应用到新照片';
        setPortraitFitNotice(notice);
        window.setTimeout(() => {
          setPortraitFitNotice((curr) => (curr === notice ? null : curr));
        }, 4500);
      };
      img.src = dataUrl;
    };
    reader.readAsDataURL(file);
  };

  const handleFitCompletePersonPortrait = async (
    overrideOptions?: Partial<FitPortraitOptions>
  ) => {
    const srcToUse = rawUploadedPortraitSrc || portraitSrc;
    if (!srcToUse) return;

    setIsAnalyzingFace(true);
    setAnalyzeError(null);
    try {
      const img = await loadHighResPortraitImage(srcToUse);
      if (!img) {
        throw new Error('无法读取人像素材进行完整人物适配');
      }

      const targetScale = overrideOptions?.scaleRatio ?? portraitFitScale;
      const targetFill = overrideOptions?.fillMode ?? portraitFitFillMode;
      const targetAlign = overrideOptions?.verticalAlign ?? portraitFitVerticalAlign;
      const targetOffsetY = overrideOptions?.verticalOffsetY ?? 0;

      const fitted = renderFittedCompletePortrait(img, {
        targetSize: 1024,
        scaleRatio: targetScale,
        fillMode: targetFill,
        verticalAlign: targetAlign,
        verticalOffsetY: targetOffsetY,
        mimeType: srcToUse.startsWith('data:image/png') ? 'image/png' : 'image/jpeg',
        quality: 0.94,
      });

      // Crucial: Use the processed image everywhere!
      if (!rawUploadedPortraitSrc) {
        setRawUploadedPortraitSrc(srcToUse);
      }
      setPortraitSrc(fitted.dataUrl);
      setIsFittedPortraitApplied(true);

      // Re-analyze landmarks on the newly fitted 1:1 square canvas so mouth, eyes,
      // and facial anchors align with the complete scaled subject
      if (autoDetectMouthRef.current) {
        await analyzeSquarePortraitCanvas(fitted.canvas, img);
      }

      const notice = `已完整呈现整个人物（缩放 ${Math.round(targetScale * 100)}%），后续所有口型与舞台动作均使用此处理后的图片`;
      setPortraitFitNotice(notice);
      window.setTimeout(() => {
        setPortraitFitNotice((curr) => (curr === notice ? null : curr));
      }, 4000);
    } catch (err) {
      setAnalyzeError(err instanceof Error ? err.message : '完整人像适配失败');
    } finally {
      setIsAnalyzingFace(false);
    }
  };

  const handleRestoreOriginalPortrait = async () => {
    if (!rawUploadedPortraitSrc) return;
    setIsAnalyzingFace(true);
    setAnalyzeError(null);
    try {
      setPortraitSrc(rawUploadedPortraitSrc);
      setIsFittedPortraitApplied(false);
      const img = await loadHighResPortraitImage(rawUploadedPortraitSrc);
      if (img && autoDetectMouthRef.current) {
        const analyzeSize = 1024;
        const squareCanvas = document.createElement('canvas');
        squareCanvas.width = analyzeSize;
        squareCanvas.height = analyzeSize;
        const sctx = squareCanvas.getContext('2d');
        const { sx, sy, sw, sh } = computeSquareCoverCrop(
          img.naturalWidth,
          img.naturalHeight
        );
        if (sctx) {
          sctx.drawImage(img, sx, sy, sw, sh, 0, 0, analyzeSize, analyzeSize);
          await analyzeSquarePortraitCanvas(squareCanvas, img);
        }
      }
      setPortraitFitNotice('已恢复为原始裁剪模式');
      window.setTimeout(() => setPortraitFitNotice(null), 2500);
    } catch (err) {
      setAnalyzeError(err instanceof Error ? err.message : '恢复原图失败');
    } finally {
      setIsAnalyzingFace(false);
    }
  };

  const handleChangeMouthStyle = (nextStyle: MouthStyle) => {
    mouthStyleRef.current = nextStyle;
    const nextDental = adaptDentalConfigForMouthStyle(
      dentalConfigRef.current,
      nextStyle
    );
    dentalConfigRef.current = nextDental;
    oralDebugVersionRef.current += 1;
    standbyOcularVersionRef.current += 1;
    setAnalysis((prev) => ({
      ...prev,
      mouthStyle: nextStyle,
    }));
    setDentalConfig(nextDental);
  };

  const handleToggleAutoDetectMouth = () => {
    setAutoDetectMouth((prev) => {
      const next = !prev;
      try {
        localStorage.setItem('voxframe-auto-detect-mouth', String(next));
      } catch {
        // Ignore storage errors
      }
      return next;
    });
  };

  const handleSelectPreset = (presetId: string) => {
    const preset = AVATAR_PRESETS.find((p) => p.id === presetId);
    if (!preset) return;
    setSelectedPresetId(preset.id);
    setActiveSavedPortraitId(null);
    setActiveAnchorConfigId(null);
    setPortraitSaveName('');
    setPortraitSrc(preset.imageUrl);
    setAnalysis(preset.analysis);
    setLandmarks(preset.analysis.landmarks);
    setDentalConfig(createDefaultDentalConfig(preset.analysis.mouthStyle));
    setBodyRig(buildDefaultBodyRigFromFace(preset.analysis.landmarks));
    setBodyRigNotice(null);
    const defAnims = buildCharacterDefaultAnimations(
      preset.analysis.subjectType,
      preset.analysis.speciesOrLabel,
      preset.analysis.mouthStyle
    );
    setCharacterAnimations(defAnims);
    characterAnimationsRef.current = defAnims;
    setActiveAnimationId(null);
    activeAnimationIdRef.current = null;
    setTtsVoice(preset.analysis.suggestedVoice);
    setAnalyzeError(null);
  };

  const handleSaveUploadedPortrait = async () => {
    if (!portraitSrc || selectedPresetId !== 'custom') return;
    setIsSavingPortrait(true);
    try {
      const { imageDataUrl, thumbnailDataUrl } = await compressPortraitForStorage(
        portraitSrc,
        1024
      );
      const targetName =
        portraitSaveName.trim() ||
        analysis.speciesOrLabel ||
        'Uploaded Portrait';
      const updated = await upsertSavedPortrait(savedPortraits, {
        id: activeSavedPortraitId ?? undefined,
        name: targetName,
        imageDataUrl,
        thumbnailDataUrl,
        analysis: {
          ...analysis,
          landmarks: landmarksRef.current,
        },
      });
      setSavedPortraits(updated);
      const savedEntry = updated.find((p) => p.name === targetName) ?? updated[0];
      if (savedEntry) {
        setActiveSavedPortraitId(savedEntry.id);
      }
      setPortraitSaveNotice(`Saved "${targetName}"`);
      window.setTimeout(() => {
        setPortraitSaveNotice((curr) =>
          curr === `Saved "${targetName}"` ? null : curr
        );
      }, 2200);
    } finally {
      setIsSavingPortrait(false);
    }
  };

  const handleApplySavedPortrait = (item: SavedPortrait) => {
    setSelectedPresetId('custom');
    setActiveSavedPortraitId(item.id);
    setActiveAnchorConfigId(null);
    setPortraitSaveName(item.name);
    setPortraitSrc(item.imageDataUrl);
    setAnalysis(item.analysis);
    setLandmarks(item.analysis.landmarks);
    if (item.analysis.suggestedVoice) {
      setTtsVoice(item.analysis.suggestedVoice);
    }
    setAnalyzeError(null);
  };

  const handleDeleteSavedPortrait = async (id: string) => {
    const updated = await removeSavedPortrait(savedPortraits, id);
    setSavedPortraits(updated);
    if (activeSavedPortraitId === id) {
      setActiveSavedPortraitId(null);
    }
  };

  const handleDownloadCurrentPic = () => {
    if (!portraitSrc) return;
    const isPng = portraitSrc.startsWith('data:image/png');
    const ext = isPng ? 'png' : 'jpg';
    const base = (portraitSaveName.trim() || analysis.speciesOrLabel || 'voxframe-portrait')
      .replace(/[^a-zA-Z0-9\u4e00-\u9fff_-]+/g, '_')
      .slice(0, 48);
    const a = document.createElement('a');
    a.href = portraitSrc;
    a.download = `${base || 'portrait'}.${ext}`;
    a.click();
  };

  const handleSaveAnchorConfig = (
    customName?: string,
    tuningOverrides?: {
      subjectType?: SubjectType;
      speciesOrLabel?: string;
      mouthStyle?: MouthStyle;
      landmarks?: FaceLandmarks;
      sensitivity?: number;
      verticalSensitivity?: number;
      horizontalSensitivity?: number;
      smoothing?: number;
      mouthResponse?: number;
      mouthDamping?: number;
      teethBalance?: number;
      teethGap?: number;
      dentalConfig?: DentalArchConfig;
      mouthExpressiveConfig?: MouthExpressiveConfig;
      mouthPerspective?: MouthPerspectiveConfig;
      visualLeadFrames?: number;
      eyebrowRaise?: number;
      browLidCoupling?: number;
      emotionOcularMap?: EmotionOcularConfigMap;
      emotionTransitionMs?: number;
      autoExpression?: boolean;
      avatarExpression?: AvatarExpression;
      avatarEmotionIntensity?: number;
      vfxMode?: AvatarVfxMode;
      defaultLanguage?: DefaultLanguage;
      ttsVoice?: VoiceOption;
      ttsStyle?: string;
      browserPitch?: number;
      browserRate?: number;
      voiceTimbre?: VoiceTimbreSettings;
      heartbeatEnabled?: boolean;
      heartbeatBpm?: number;
      gesturesEnabled?: boolean;
      gestureIntensity?: number;
      bodyMotionEnabled?: boolean;
      bodyMotionMode?: BodyMotionMode;
      bodyMotionIntensity?: number;
      subtitlesEnabled?: boolean;
      subtitleStyle?: SubtitleStyle;
      bodyRig?: BodyRigState;
      animations?: RigAnimationClip[];
      activeAnimationId?: string | null;
      avatarScale?: number;
      avatarOffsetY?: number;
      backdropMode?: BackdropMode;
      customStageBgUrl?: string | null;
      isolateSubjectCutout?: boolean;
      savedPortraitId?: string;
      saveToCurrentProfile?: boolean;
      /** Debounced autosave: quiet notice, never rewrites text inputs. */
      autosave?: boolean;
      paramTuning?: Record<string, number>;
      speechPlaybackSpeed?: number;
    }
  ) => {
    flushSharedPhonemeStore();
    const baseLabel =
      (selectedPresetId === 'custom'
        ? portraitSaveName.trim() ||
          savedPortraits.find((p) => p.id === activeSavedPortraitId)?.name ||
          analysis.speciesOrLabel
        : AVATAR_PRESETS.find((p) => p.id === selectedPresetId)?.name.split(' ')[0]) ||
      tuningOverrides?.speciesOrLabel ||
      analysis.speciesOrLabel ||
      'Portrait';
    const currentPortraitId =
      selectedPresetId === 'custom'
        ? (tuningOverrides?.savedPortraitId ?? activeSavedPortraitId ?? undefined)
        : undefined;
    const isDirectCurrentSave = Boolean(tuningOverrides?.saveToCurrentProfile && !customName);
    const matchedProfile =
      activeAnchorConfig &&
      activeAnchorConfig.presetId === selectedPresetId &&
      (selectedPresetId !== 'custom' ||
        !activeAnchorConfig.savedPortraitId ||
        activeAnchorConfig.savedPortraitId === currentPortraitId)
        ? activeAnchorConfig
        : isDirectCurrentSave
          ? savedAnchors.find(
              (c) =>
                c.presetId === selectedPresetId &&
                (selectedPresetId !== 'custom' ||
                  (currentPortraitId ? c.savedPortraitId === currentPortraitId : !c.savedPortraitId))
            )
          : undefined;
    const trimmedInputName = isDirectCurrentSave ? '' : (customName ?? anchorConfigName).trim();
    const targetName =
      trimmedInputName ||
      (matchedProfile ? matchedProfile.name : `${baseLabel} Avatar`);
    const targetId =
      matchedProfile &&
      (!trimmedInputName ||
        trimmedInputName.toLowerCase() === matchedProfile.name.toLowerCase())
        ? matchedProfile.id
        : undefined;

    const isAutosave = Boolean(tuningOverrides?.autosave);
    const parsedSens = Number(sensitivityInput);
    const effectiveSensitivity =
      tuningOverrides?.sensitivity ??
      (isAutosave
        ? sensitivity
        : sensitivityInput.trim() !== '' && Number.isFinite(parsedSens)
          ? Math.round(Math.max(0, Math.min(3.0, parsedSens)) * 100) / 100
          : sensitivity);

    const parsedVertSens = Number(verticalSensitivityInput);
    const effectiveVerticalSensitivity =
      tuningOverrides?.verticalSensitivity ??
      (isAutosave
        ? verticalSensitivity
        : verticalSensitivityInput.trim() !== '' && Number.isFinite(parsedVertSens)
        ? Math.round(Math.max(0, Math.min(2.5, parsedVertSens)) * 100) / 100
        : verticalSensitivity);

    const parsedHorizSens = Number(horizontalSensitivityInput);
    const effectiveHorizontalSensitivity =
      tuningOverrides?.horizontalSensitivity ??
      (isAutosave
        ? horizontalSensitivity
        : horizontalSensitivityInput.trim() !== '' && Number.isFinite(parsedHorizSens)
        ? Math.round(Math.max(0, Math.min(2.5, parsedHorizSens)) * 100) / 100
        : horizontalSensitivity);

    const parsedLead = Number(visualLeadInput);
    const effectiveVisualLead =
      tuningOverrides?.visualLeadFrames ??
      (isAutosave
        ? visualLeadFrames
        : visualLeadInput.trim() !== '' && Number.isFinite(parsedLead)
        ? Math.round(Math.max(-10, Math.min(15, parsedLead)) * 100) / 100
        : visualLeadFrames);

    const parsedScale = Number(avatarScaleInput);
    const effectiveAvatarScale =
      tuningOverrides?.avatarScale ??
      (isAutosave
        ? avatarScale
        : avatarScaleInput.trim() !== '' && Number.isFinite(parsedScale)
        ? Math.round(Math.max(0.35, Math.min(1.3, parsedScale)) * 100) / 100
        : avatarScale);

    if (!isAutosave) {
      setSensitivity(effectiveSensitivity);
      setSensitivityInput(effectiveSensitivity.toFixed(2));
      setVerticalSensitivity(effectiveVerticalSensitivity);
      setVerticalSensitivityInput(effectiveVerticalSensitivity.toFixed(2));
      setHorizontalSensitivity(effectiveHorizontalSensitivity);
      setHorizontalSensitivityInput(effectiveHorizontalSensitivity.toFixed(2));
      setVisualLeadFrames(effectiveVisualLead);
      setVisualLeadInput(effectiveVisualLead.toFixed(2));
      setAvatarScale(effectiveAvatarScale);
      setAvatarScaleInput(effectiveAvatarScale.toFixed(2));
    }

    const thumb = bufferRef.current
      ? createCompactThumbnail(bufferRef.current.buffer)
      : undefined;

    const effectiveLandmarks = tuningOverrides?.landmarks ?? landmarks;
    const effectiveSubjectType = tuningOverrides?.subjectType ?? analysis.subjectType;
    const effectiveSpeciesOrLabel = tuningOverrides?.speciesOrLabel ?? analysis.speciesOrLabel;
    const effectiveMouthStyle = tuningOverrides?.mouthStyle ?? analysis.mouthStyle;

    const updated = upsertAnchorConfig(savedAnchors, {
      ...(targetId ? { id: targetId } : {}),
      name: targetName,
      presetId: selectedPresetId,
      savedPortraitId: currentPortraitId,
      subjectType: effectiveSubjectType,
      speciesOrLabel: effectiveSpeciesOrLabel,
      mouthStyle: effectiveMouthStyle,
      landmarks: effectiveLandmarks,
      sensitivity: effectiveSensitivity,
      verticalSensitivity: effectiveVerticalSensitivity,
      horizontalSensitivity: effectiveHorizontalSensitivity,
      smoothing: tuningOverrides?.smoothing ?? smoothing,
      mouthResponse: tuningOverrides?.mouthResponse ?? mouthResponse,
      mouthDamping: tuningOverrides?.mouthDamping ?? mouthDamping,
      teethBalance: tuningOverrides?.teethBalance ?? teethBalance,
      teethGap: tuningOverrides?.teethGap ?? teethGap,
      dentalConfig: tuningOverrides?.dentalConfig ?? dentalConfig,
      mouthExpressiveConfig: tuningOverrides?.mouthExpressiveConfig ?? mouthExpressiveConfig,
      mouthPerspective:
        tuningOverrides?.mouthPerspective ?? getMouthPerspectiveConfig(effectiveLandmarks),
      visualLeadFrames: effectiveVisualLead,
      eyebrowRaise: tuningOverrides?.eyebrowRaise ?? eyebrowRaise,
      browLidCoupling: tuningOverrides?.browLidCoupling ?? browLidCoupling,
      emotionOcularMap: tuningOverrides?.emotionOcularMap ?? emotionOcularMap,
      emotionTransitionMs: tuningOverrides?.emotionTransitionMs ?? emotionTransitionMs,
      autoExpression: tuningOverrides?.autoExpression ?? autoExpression,
      avatarExpression: tuningOverrides?.avatarExpression ?? avatarExpression,
      avatarEmotionIntensity: tuningOverrides?.avatarEmotionIntensity ?? avatarEmotionIntensity,
      vfxMode: tuningOverrides?.vfxMode ?? vfxMode,
      defaultLanguage: tuningOverrides?.defaultLanguage ?? defaultLanguage,
      ttsVoice: tuningOverrides?.ttsVoice ?? ttsVoice,
      ttsStyle: tuningOverrides?.ttsStyle ?? ttsStyle,
      browserPitch: tuningOverrides?.browserPitch ?? browserPitch,
      browserRate: tuningOverrides?.browserRate ?? browserRate,
      voiceTimbre: tuningOverrides?.voiceTimbre ?? voiceTimbre,
      heartbeatEnabled: tuningOverrides?.heartbeatEnabled ?? heartbeatEnabled,
      heartbeatBpm: tuningOverrides?.heartbeatBpm ?? heartbeatBpm,
      gesturesEnabled: tuningOverrides?.gesturesEnabled ?? gesturesEnabled,
      gestureIntensity: tuningOverrides?.gestureIntensity ?? gestureIntensity,
      bodyMotionEnabled: tuningOverrides?.bodyMotionEnabled ?? bodyMotionEnabled,
      bodyMotionMode: tuningOverrides?.bodyMotionMode ?? bodyMotionMode,
      bodyMotionIntensity: tuningOverrides?.bodyMotionIntensity ?? bodyMotionIntensity,
      subtitlesEnabled: tuningOverrides?.subtitlesEnabled ?? subtitlesEnabled,
      subtitleStyle: tuningOverrides?.subtitleStyle ?? subtitleStyle,
      bodyRig: tuningOverrides?.bodyRig ?? bodyRig,
      animations: tuningOverrides?.animations ?? characterAnimations,
      activeAnimationId: tuningOverrides?.activeAnimationId ?? activeAnimationId,
      avatarScale: effectiveAvatarScale,
      avatarOffsetY: tuningOverrides?.avatarOffsetY ?? avatarOffsetY,
      backdropMode: tuningOverrides?.backdropMode ?? backdropMode,
      customStageBgUrl:
        tuningOverrides?.customStageBgUrl !== undefined
          ? tuningOverrides.customStageBgUrl
          : customStageBgUrl,
      isolateSubjectCutout:
        tuningOverrides?.isolateSubjectCutout !== undefined
          ? tuningOverrides.isolateSubjectCutout
          : isolateSubjectCutout,
      paramTuning: tuningOverrides?.paramTuning ?? getCharacterOverridesSnapshot(),
      speechPlaybackSpeed: tuningOverrides?.speechPlaybackSpeed ?? speechPlaybackSpeed,
      thumbnailDataUrl: thumb,
    });
    setSavedAnchors(updated);
    if (updated.length > 0) {
      const savedItem = updated[0];
      setActiveAnchorConfigId(savedItem.id);
      setDefaultAnchorId(savedItem.id);
      persistDefaultAnchorId(savedItem.id);
    }
    if (selectedPresetId === 'custom' && currentPortraitId) {
      const matchedPortrait = savedPortraits.find((p) => p.id === currentPortraitId);
      if (matchedPortrait) {
        void upsertSavedPortrait(savedPortraits, {
          id: matchedPortrait.id,
          name: matchedPortrait.name,
          imageDataUrl: matchedPortrait.imageDataUrl,
          thumbnailDataUrl: matchedPortrait.thumbnailDataUrl,
          analysis: {
            ...matchedPortrait.analysis,
            subjectType: effectiveSubjectType,
            speciesOrLabel: effectiveSpeciesOrLabel,
            mouthStyle: effectiveMouthStyle,
            landmarks: effectiveLandmarks,
          },
        })
          .then((nextPortraits) => {
            setSavedPortraits(nextPortraits);
          })
          .catch(() => {});
      }
    }
    if (!anchorConfigName.trim()) {
      setAnchorConfigName('');
    }
    const noticeMsg = isAutosave
      ? `已自动保存到「${targetName}」`
      : `已保存至「${targetName}」`;
    setAnchorSaveNotice(noticeMsg);
    window.setTimeout(() => {
      setAnchorSaveNotice((curr) => (curr === noticeMsg ? null : curr));
    }, 2400);
  };

  return { analyzeSquarePortraitCanvas, handleDetectBodyRig, applyPresetHandPoseToRig, handleExportBodyRigJson, handleApplyExternalDriveJson, applyClosedEyeAlignment, handleClosedEyeUpload, handlePhotoUpload, handleReplaceCurrentPhoto, handleFitCompletePersonPortrait, handleRestoreOriginalPortrait, handleChangeMouthStyle, handleToggleAutoDetectMouth, handleSelectPreset, handleSaveUploadedPortrait, handleApplySavedPortrait, handleDeleteSavedPortrait, handleDownloadCurrentPic, handleSaveAnchorConfig };
}

export type AfterPortraitAnchorHandlers = AfterLiveCallLogic & ReturnType<typeof usePortraitAnchorHandlers>;

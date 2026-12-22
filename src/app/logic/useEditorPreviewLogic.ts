// useEditorPreviewLogic: anchor preview deform loop and workbench preload
// Split from App.tsx (behaviour-preserving modularization). Statements moved
// verbatim in original relative order; former App locals arrive via the typed
// AppContext (ctx). Forward references to later logic modules read ctx.* at
// call time, matching the original closure over later declarations.

import { CANVAS_SIZE } from '../../core/options';
import { sampleNaturalSpeechPreviewPoseInto } from '../../core/oralPresets';
import { preloadAnchorWorkbench } from '../../editor/lazyPanels';
import { renderLipSyncFrame } from '../../player/api/lipSyncRenderer';
import { useEffect } from 'react';
import type { AfterEditorAuxState } from '../state/useEditorAuxState';

export function useEditorPreviewLogic(appCtx: AfterEditorAuxState & { buildStandbyHeadTurnDebug: (freezeSway: boolean, tSec: number) => { yaw: number; pitch: number; rollRad: number } | null }) {
  const { stageMode, canvasRenderSeqRef, autoDetectMouth, autoDetectMouthRef, editingAnchors, faceRigWireRef, previewSpeakingDeform, previewSpeakingDeformRef, showAnchorMeshOverlay, showAnchorMeshOverlayRef, customBgImgRef, evaluatedAnimationRef, canvasRef, bufferRef, isLiveRef, editingAnchorsRef, freezeAnchorSwayRef, landmarksRef, mouthStyleRef, teethBalanceRef, teethGapRef, mouthResponseRef, mouthDampingRef, vfxModeRef, bodyRigRef, bodySegCacheRef, showBodySkeletonRef, externalDriveFrameRef, avatarExpressionRef, avatarEmotionIntensityRef, eyebrowRaiseRef, browLidCouplingRef, dentalConfigRef, mouthExpressiveConfigRef, avatarScaleRef, avatarOffsetYRef, backdropModeRef, isolateSubjectCutoutRef, previewSpeakingDeformScratchRef, cachedCanvasCtxRef, liveOcularSmootherRef } = appCtx;

  useEffect(() => {
    autoDetectMouthRef.current = autoDetectMouth;
  }, [autoDetectMouth]);

  // Warm anchor-workbench chunks during idle time in Setup mode so first open is instant;
  // they stay out of the initial bundle and never download in Clean Stage mode.
  useEffect(() => {
    if (stageMode !== 'setup') return;
    const ric = (window as any).requestIdleCallback as
      | ((cb: () => void, opts?: { timeout: number }) => number)
      | undefined;
    if (ric) {
      const id = ric(() => preloadAnchorWorkbench(), { timeout: 4000 });
      return () => (window as any).cancelIdleCallback?.(id);
    }
    const t = window.setTimeout(preloadAnchorWorkbench, 2500);
    return () => window.clearTimeout(t);
  }, [stageMode]);

  previewSpeakingDeformRef.current = previewSpeakingDeform;

  showAnchorMeshOverlayRef.current = showAnchorMeshOverlay;

  // Preview speaking deform animation loop when editing anchors and previewSpeakingDeform is enabled
  useEffect(() => {
    if (!editingAnchors || !previewSpeakingDeform || isLiveRef.current) return;
    let rafId = 0;
    const loop = () => {
      if (!editingAnchorsRef.current || !previewSpeakingDeformRef.current || isLiveRef.current) return;
      if (document.hidden) {
        rafId = requestAnimationFrame(loop);
        return;
      }
      const prepared = bufferRef.current;
      if (prepared) {
        const canvas = canvasRef.current;
        const ctx = cachedCanvasCtxRef.current?.canvas === canvas ? cachedCanvasCtxRef.current.ctx : canvas?.getContext('2d') ?? null;
        if (canvas && ctx) {
          const t = Date.now() * 0.001;
          const pose = sampleNaturalSpeechPreviewPoseInto(
            t,
            previewSpeakingDeformScratchRef.current
          );
          renderLipSyncFrame({
            ctx,
            sourceCanvas: prepared.buffer,
            sourcePixels: prepared.pixels,
            width: CANVAS_SIZE,
            height: CANVAS_SIZE,
            landmarks: landmarksRef.current,
            mouthStyle: mouthStyleRef.current,
            openness: pose.openness,
            spread: pose.spread,
            roundness: pose.roundness,
            tongueLift: pose.tongueLift,
            tongueCurl: pose.tongueCurl,
            tongueBlade: pose.tongueBlade,
            tongueProtrusion: pose.tongueProtrusion,
            lipPress: pose.lipPress,
            labiodental: pose.labiodental,
            timeSec: t,
            isLive: true,
            eyelidColorLeft: prepared.eyelidColorLeft,
            eyelidColorRight: prepared.eyelidColorRight,
            skinLuminance: prepared.skinLuminance,
            armRig: prepared.armRig,
            teethBalance: teethBalanceRef.current,
            teethGap: teethGapRef.current,
            dentalConfig: dentalConfigRef.current,
            mouthExpressiveConfig: mouthExpressiveConfigRef.current,
            mouthResponse: mouthResponseRef.current,
            mouthDamping: mouthDampingRef.current,
            expression: avatarExpressionRef.current,
            ocular: liveOcularSmootherRef.current.getCurrentState() ?? undefined,
            eyebrowRaise: eyebrowRaiseRef.current,
            browLidCoupling: browLidCouplingRef.current,
            avatarScale: avatarScaleRef.current,
            avatarOffsetY: avatarOffsetYRef.current,
            backdropMode: backdropModeRef.current,
            vfxMode: vfxModeRef.current,
            bodyRig: bodyRigRef.current,
            bodySegCache: bodySegCacheRef.current,
            externalMotionDrive: freezeAnchorSwayRef.current ? null : externalDriveFrameRef.current,
            evaluatedAnimation: freezeAnchorSwayRef.current ? null : evaluatedAnimationRef.current,
            showBodySkeletonOverlay: showBodySkeletonRef.current,
            mouseTargetPx: null,
            editingAnchors: true,
            previewSpeakingDeform: true,
            previewEyeCustomization: false,
            previewMaxEyelidClosure: false,
            emotionIntensity: avatarEmotionIntensityRef.current,
            customBgImage: customBgImgRef.current,
            isolateSubjectCutout: isolateSubjectCutoutRef.current,
            showMeshDeformOverlay: showAnchorMeshOverlayRef.current,
            faceRigWire: showAnchorMeshOverlayRef.current ? faceRigWireRef.current : null,
            headTurnDebug: appCtx.buildStandbyHeadTurnDebug(
              freezeAnchorSwayRef.current,
              t
            ),
          });
          canvasRenderSeqRef.current += 1;
        }
      }
      rafId = requestAnimationFrame(loop);
    };
    rafId = requestAnimationFrame(loop);
    return () => {
      cancelAnimationFrame(rafId);
    };
  }, [editingAnchors, previewSpeakingDeform]);
  return {  };
}

export type AfterEditorPreviewLogic = AfterEditorAuxState & ReturnType<typeof useEditorPreviewLogic>;

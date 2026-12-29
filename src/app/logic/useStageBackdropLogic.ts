// useStageBackdropLogic: custom backdrop and modal transparency effects
// Split from App.tsx (behaviour-preserving modularization). Statements moved
// verbatim in original relative order; former App locals arrive via the typed
// AppContext (ctx). Forward references to later logic modules read ctx.* at
// call time, matching the original closure over later declarations.

import { useEffect } from 'react';
import { applyImageCorsPolicy } from '../../core/helpers/portraitImage';
import type { AfterVoiceProviderLogic } from './useVoiceProviderLogic';

export function useStageBackdropLogic(appCtx: AfterVoiceProviderLogic) {
  const { setCustomBgVersion, customStageBgUrl, customBgImgRef, modalBorderTransparency } = appCtx;

  useEffect(() => {
    let cancelled = false;
    if (customStageBgUrl) {
      const img = new Image();
      applyImageCorsPolicy(img, customStageBgUrl);
      img.onload = () => {
        if (cancelled) return;
        customBgImgRef.current = img;
        setCustomBgVersion((v) => v + 1);
      };
      img.onerror = () => {
        if (cancelled) return;
        customBgImgRef.current = null;
        setCustomBgVersion((v) => v + 1);
      };
      img.src = customStageBgUrl;
    } else {
      customBgImgRef.current = null;
      setCustomBgVersion((v) => v + 1);
    }
    return () => {
      cancelled = true;
    };
  }, [customStageBgUrl]);

  useEffect(() => {
    const timer = window.setTimeout(() => {
      try {
        localStorage.setItem('voxframe-modal-border-transparency', String(modalBorderTransparency));
      } catch {}
    }, 200);
    return () => window.clearTimeout(timer);
  }, [modalBorderTransparency]);
  return {  };
}

export type AfterStageBackdropLogic = AfterVoiceProviderLogic & ReturnType<typeof useStageBackdropLogic>;

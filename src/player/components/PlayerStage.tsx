import { useEffect, useRef, useState } from 'react';
import type { AvatarPreset } from '../../core/types';
import { applyImageCorsPolicy } from '../../core/helpers/portraitImage';
import { preparePortraitBuffer, renderLipSyncFrame } from '../api/lipSyncRenderer';

/**
 * Minimal standalone player stage: config in (preset = image + landmarks
 * produced by the editor), rendered avatar out. No editor imports.
 * `opennessRef` lets a host drive lip sync from its own audio pipeline;
 * without it the stage idles with a gentle breathing motion.
 */
export function PlayerStage({
  preset,
  size = 720,
  opennessRef,
}: {
  preset: AvatarPreset;
  size?: number;
  opennessRef?: { current: number };
}) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const [loadFailed, setLoadFailed] = useState(false);

  useEffect(() => {
    let raf = 0;
    let cancelled = false;
    setLoadFailed(false);
    const img = new Image();
    const usedCors = applyImageCorsPolicy(img, preset.imageUrl);
    let retried = false;
    img.onerror = () => {
      if (cancelled) return;
      if (usedCors && !retried) {
        retried = true;
        img.removeAttribute('crossorigin');
        img.src = preset.imageUrl;
        return;
      }
      setLoadFailed(true);
    };
    img.onload = () => {
      if (cancelled || img.naturalWidth <= 0 || img.naturalHeight <= 0) return;
      setLoadFailed(false);
      const prepared = preparePortraitBuffer(img, size);
      const start = performance.now();
      let cachedCanvas: HTMLCanvasElement | null = null;
      let cachedCtx: CanvasRenderingContext2D | null = null;
      const loop = (now: number) => {
        if (cancelled) return;
        if (!document.hidden) {
          const canvas = canvasRef.current;
          if (canvas && cachedCanvas !== canvas) {
            cachedCanvas = canvas;
            cachedCtx = canvas.getContext('2d');
          }
          if (cachedCtx) {
            const t = (now - start) / 1000;
            renderLipSyncFrame({
              ctx: cachedCtx,
              sourceCanvas: prepared.buffer,
              width: size,
              height: size,
              landmarks: preset.analysis.landmarks,
              mouthStyle: preset.analysis.mouthStyle,
              openness: opennessRef ? opennessRef.current : 0.04 + 0.03 * Math.sin(t * 1.6),
              spread: 0.08,
              timeSec: t,
              isLive: true,
              eyelidColorLeft: '#e8b48f',
              eyelidColorRight: '#e8b48f',
            });
          }
        }
        raf = requestAnimationFrame(loop);
      };
      raf = requestAnimationFrame(loop);
    };
    img.src = preset.imageUrl;
    return () => {
      cancelled = true;
      cancelAnimationFrame(raf);
    };
  }, [preset, size, opennessRef]);

  return (
    <div style={{ position: 'relative', width: '100%' }}>
      <canvas ref={canvasRef} width={size} height={size} style={{ width: '100%', height: 'auto', display: 'block' }} />
      {loadFailed && (
        <div style={{ position: 'absolute', inset: 0, display: 'grid', placeItems: 'center', color: '#cbd5e1', fontSize: 13 }}>
          形象资源加载失败，请刷新重试
        </div>
      )}
    </div>
  );
}

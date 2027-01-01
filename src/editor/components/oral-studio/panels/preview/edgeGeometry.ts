/** 真人预览唇缘锚点几何工具（纯函数，与画布渲染解耦，可单测）。 */
import type { VisemeEdgeAnchorKey, VisemeExtraEdgeAnchor } from '../../../../../core/types';

export type SelectedEdgeTarget =
  | { kind: 'canon'; key: VisemeEdgeAnchorKey }
  | { kind: 'extra'; id: string };

export const ZOOM_PRESETS = [
  { label: '半脸', value: 0.72 },
  { label: '唇颌', value: 1.15 },
  { label: '齿舌', value: 1.65 },
] as const;

export const EDGE_COLOR_BY_KEY: Record<VisemeEdgeAnchorKey, string> = {
  ml: '#f59e0b',
  ulL: '#2dd4bf',
  ul: '#14b8a6',
  ulR: '#2dd4bf',
  mr: '#f59e0b',
  llR: '#f472b6',
  ll: '#ec4899',
  llL: '#f472b6',
};

export function clamp(v: number, lo: number, hi: number): number {
  return v < lo ? lo : v > hi ? hi : v;
}

export function round3(v: number): number {
  return Math.round(v * 1000) / 1000;
}

export function sampleCurvePoint(
  xs: Float32Array,
  ys: Float32Array,
  u01: number
): [number, number] {
  const maxIdx = Math.max(0, xs.length - 1);
  if (maxIdx === 0) return [xs[0] ?? 500, ys[0] ?? 500];
  const f = clamp(u01, 0, 1) * maxIdx;
  const i0 = Math.floor(f);
  const i1 = Math.min(maxIdx, i0 + 1);
  const frac = f - i0;
  return [
    xs[i0] * (1 - frac) + xs[i1] * frac,
    ys[i0] * (1 - frac) + ys[i1] * frac,
  ];
}

export function extraPointToU01(
  pt: VisemeExtraEdgeAnchor,
  piv01: number,
  effSpanL: number,
  effSpanR: number,
  mouthWidthSrcPx: number
): number {
  const safePiv = clamp(piv01 || 0.5, 0.08, 0.92);
  const omPiv = 1 - safePiv;
  const nom =
    pt.t <= 0.5
      ? (pt.t / 0.5) * safePiv
      : safePiv + ((pt.t - 0.5) / 0.5) * omPiv;
  const uPx = pt.du * Math.max(12, mouthWidthSrcPx);
  const shift =
    uPx >= 0
      ? (uPx / Math.max(4, effSpanR)) * omPiv
      : (uPx / Math.max(4, effSpanL)) * safePiv;
  return clamp(nom + shift, 0.025, 0.975);
}

export function buildCurvePath(
  xs: Float32Array,
  ys: Float32Array,
  sx: number,
  sy: number,
  cropW: number,
  cropH: number,
  srcW: number,
  srcH: number,
  canvasW: number,
  canvasH: number
): string {
  const n = xs.length;
  if (n === 0) return '';
  const scaleX = srcW / 1000;
  const scaleY = srcH / 1000;
  const invCropW = canvasW / Math.max(1, cropW);
  const invCropH = canvasH / Math.max(1, cropH);
  let d = '';
  for (let i = 0; i < n; i++) {
    const px = (xs[i] * scaleX - sx) * invCropW;
    const py = (ys[i] * scaleY - sy) * invCropH;
    d += (i === 0 ? 'M ' : ' L ') + px.toFixed(1) + ' ' + py.toFixed(1);
  }
  return d;
}

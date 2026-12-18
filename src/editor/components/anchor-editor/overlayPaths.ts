import type { EyeMaskBezier } from '../../../core/anchorStorage';
import type { Point2D } from '../../../core/types';

/** Pure SVG path builders for the anchor overlay (eye mask, smooth splines).
 *  Extracted from AnchorOverlay; no state, no DOM. */
export function eyeMaskBezierToSvgPath(b: EyeMaskBezier): string {
  if (b.hasOcclusion && b.occTop && b.occBot && b.occCtrl) {
    const isNasal = (b.occSide ?? 'inner') !== 'outer';
    if (isNasal) {
      return `M ${b.occTop.x.toFixed(1)} ${b.occTop.y.toFixed(1)} C ${b.u1c1.x.toFixed(1)} ${b.u1c1.y.toFixed(1)}, ${b.u1c2.x.toFixed(1)} ${b.u1c2.y.toFixed(1)}, ${b.upperPeak.x.toFixed(1)} ${b.upperPeak.y.toFixed(1)} C ${b.u2c1.x.toFixed(1)} ${b.u2c1.y.toFixed(1)}, ${b.u2c2.x.toFixed(1)} ${b.u2c2.y.toFixed(1)}, ${b.outer.x.toFixed(1)} ${b.outer.y.toFixed(1)} C ${b.l1c1.x.toFixed(1)} ${b.l1c1.y.toFixed(1)}, ${b.l1c2.x.toFixed(1)} ${b.l1c2.y.toFixed(1)}, ${b.lowerTrough.x.toFixed(1)} ${b.lowerTrough.y.toFixed(1)} C ${b.l2c1.x.toFixed(1)} ${b.l2c1.y.toFixed(1)}, ${b.l2c2.x.toFixed(1)} ${b.l2c2.y.toFixed(1)}, ${b.occBot.x.toFixed(1)} ${b.occBot.y.toFixed(1)} Q ${b.occCtrl.x.toFixed(1)} ${b.occCtrl.y.toFixed(1)}, ${b.occTop.x.toFixed(1)} ${b.occTop.y.toFixed(1)} Z`;
    } else {
      return `M ${b.inner.x.toFixed(1)} ${b.inner.y.toFixed(1)} C ${b.u1c1.x.toFixed(1)} ${b.u1c1.y.toFixed(1)}, ${b.u1c2.x.toFixed(1)} ${b.u1c2.y.toFixed(1)}, ${b.upperPeak.x.toFixed(1)} ${b.upperPeak.y.toFixed(1)} C ${b.u2c1.x.toFixed(1)} ${b.u2c1.y.toFixed(1)}, ${b.u2c2.x.toFixed(1)} ${b.u2c2.y.toFixed(1)}, ${b.occTop.x.toFixed(1)} ${b.occTop.y.toFixed(1)} Q ${b.occCtrl.x.toFixed(1)} ${b.occCtrl.y.toFixed(1)}, ${b.occBot.x.toFixed(1)} ${b.occBot.y.toFixed(1)} C ${b.l1c1.x.toFixed(1)} ${b.l1c1.y.toFixed(1)}, ${b.l1c2.x.toFixed(1)} ${b.l1c2.y.toFixed(1)}, ${b.lowerTrough.x.toFixed(1)} ${b.lowerTrough.y.toFixed(1)} C ${b.l2c1.x.toFixed(1)} ${b.l2c1.y.toFixed(1)}, ${b.l2c2.x.toFixed(1)} ${b.l2c2.y.toFixed(1)}, ${b.inner.x.toFixed(1)} ${b.inner.y.toFixed(1)} Z`;
    }
  }
  return `M ${b.inner.x.toFixed(1)} ${b.inner.y.toFixed(1)} C ${b.u1c1.x.toFixed(1)} ${b.u1c1.y.toFixed(1)}, ${b.u1c2.x.toFixed(1)} ${b.u1c2.y.toFixed(1)}, ${b.upperPeak.x.toFixed(1)} ${b.upperPeak.y.toFixed(1)} C ${b.u2c1.x.toFixed(1)} ${b.u2c1.y.toFixed(1)}, ${b.u2c2.x.toFixed(1)} ${b.u2c2.y.toFixed(1)}, ${b.outer.x.toFixed(1)} ${b.outer.y.toFixed(1)} C ${b.l1c1.x.toFixed(1)} ${b.l1c1.y.toFixed(1)}, ${b.l1c2.x.toFixed(1)} ${b.l1c2.y.toFixed(1)}, ${b.lowerTrough.x.toFixed(1)} ${b.lowerTrough.y.toFixed(1)} C ${b.l2c1.x.toFixed(1)} ${b.l2c1.y.toFixed(1)}, ${b.l2c2.x.toFixed(1)} ${b.l2c2.y.toFixed(1)}, ${b.inner.x.toFixed(1)} ${b.inner.y.toFixed(1)} Z`;
}



/**
 * Generates a smooth closed Catmull-Rom -> Cubic Bezier SVG path through ordered points.
 */
export function buildSmoothClosedPath(pts: Point2D[]): string {
  const n = pts.length;
  if (n < 3) return '';
  let d = `M ${pts[0].x.toFixed(1)} ${pts[0].y.toFixed(1)}`;
  const tension = 0.22;
  for (let i = 0; i < n; i++) {
    const p0 = pts[(i - 1 + n) % n];
    const p1 = pts[i];
    const p2 = pts[(i + 1) % n];
    const p3 = pts[(i + 2) % n];

    const c1x = p1.x + (p2.x - p0.x) * tension;
    const c1y = p1.y + (p2.y - p0.y) * tension;
    const c2x = p2.x - (p3.x - p1.x) * tension;
    const c2y = p2.y - (p3.y - p1.y) * tension;

    d += ` C ${c1x.toFixed(1)} ${c1y.toFixed(1)}, ${c2x.toFixed(1)} ${c2y.toFixed(1)}, ${p2.x.toFixed(1)} ${p2.y.toFixed(1)}`;
  }
  return d + ' Z';
}

export function buildSmoothOpenPath(pts: Point2D[]): string {
  const n = pts.length;
  if (n < 2) return '';
  if (n === 2) {
    return `M ${pts[0].x.toFixed(1)} ${pts[0].y.toFixed(1)} L ${pts[1].x.toFixed(1)} ${pts[1].y.toFixed(1)}`;
  }
  let d = `M ${pts[0].x.toFixed(1)} ${pts[0].y.toFixed(1)}`;
  const tension = 0.24;
  for (let i = 0; i < n - 1; i++) {
    const p0 = pts[Math.max(0, i - 1)];
    const p1 = pts[i];
    const p2 = pts[i + 1];
    const p3 = pts[Math.min(n - 1, i + 2)];
    const c1x = p1.x + (p2.x - p0.x) * tension;
    const c1y = p1.y + (p2.y - p0.y) * tension;
    const c2x = p2.x - (p3.x - p1.x) * tension;
    const c2y = p2.y - (p3.y - p1.y) * tension;
    d += ` C ${c1x.toFixed(1)} ${c1y.toFixed(1)}, ${c2x.toFixed(1)} ${c2y.toFixed(1)}, ${p2.x.toFixed(1)} ${p2.y.toFixed(1)}`;
  }
  return d;
}

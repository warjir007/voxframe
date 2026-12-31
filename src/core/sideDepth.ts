/** Multi-view depth: a turned photo shows depth as horizontal shift, x' = s·(x·cosθ + z·sinθ) + t. */
import { showsImageLeft, type SideView } from './sideViews';

export interface ViewFit { s: number; ty: number; tx: number; cos: number; sin: number }

const median = (a: number[]) => [...a].sort((p, q) => p - q)[a.length >> 1];

/**
 * Fit one side photo to the front mesh (`front`: x,y,z triplets, z toward viewer).
 * Point coordinates become pixels of a photo 1 unit tall, `aspect` wide.
 */
export function fitView(front: ArrayLike<number>, view: SideView): ViewFit | null {
  const yaw = (Math.min(90, Math.abs(view.yawDeg)) * Math.PI) / 180;
  if (yaw < 0.35 || view.points.length < 936) return null;
  const aspect = view.aspect ?? 1;
  // Vertical positions survive a head turn: they give scale and offset.
  let my = 0, mv = 0;
  for (let i = 0; i < 468; i++) { my += front[i * 3 + 1] / 468; mv += view.points[i * 2 + 1] / 468; }
  let num = 0, den = 0;
  for (let i = 0; i < 468; i++) {
    num += (front[i * 3 + 1] - my) * (view.points[i * 2 + 1] - mv);
    den += (front[i * 3 + 1] - my) ** 2;
  }
  const s = num / den;
  if (!(s > 0)) return null;
  const cos = Math.cos(yaw);
  // The turn direction is the sign whose offsets agree best with MediaPipe's rough depth.
  let best: ViewFit | null = null, bestErr = Infinity;
  for (const sign of [1, -1]) {
    const sin = sign * Math.sin(yaw);
    const offsets: number[] = [];
    for (let i = 0; i < 468; i++) {
      offsets.push((view.points[i * 2] * aspect) / s - front[i * 3] * cos - front[i * 3 + 2] * sin);
    }
    const t = median(offsets);
    const err = median(offsets.map((o) => Math.abs(o - t)));
    if (err < bestErr) { bestErr = err; best = { s, ty: mv - s * my, tx: t, cos, sin }; }
  }
  return best;
}

/** Returns a copy of `front` with z corrected from the side photos (x, y untouched). */
export function refineDepth(front: ArrayLike<number>, views: SideView[] | undefined): number[] {
  const out = Array.from(front);
  const fits = (views ?? []).flatMap((view) => {
    const fit = fitView(front, view);
    return fit ? [{ view, fit, left: showsImageLeft(view.points) }] : [];
  });
  if (!fits.length) return out;
  const cx = (front[234 * 3] + front[454 * 3]) / 2;
  const half = Math.abs(front[454 * 3] - front[234 * 3]) / 2;
  const limit = Math.abs(front[152 * 3 + 1] - front[10 * 3 + 1]) * 0.12;
  for (let i = 0; i < 468; i++) {
    let sum = 0, weight = 0;
    for (const { view, fit, left } of fits) {
      // A near-profile photo hides the far half of the face: MediaPipe only guesses there.
      const farHalf = left ? front[i * 3] - cx > half * 0.25 : cx - front[i * 3] > half * 0.25;
      if (farHalf && Math.abs(view.yawDeg) > 55) continue;
      const u = (view.points[i * 2] * (view.aspect ?? 1)) / fit.s;
      const z = (u - fit.tx - front[i * 3] * fit.cos) / fit.sin;
      const w = fit.sin ** 2;
      sum += w * Math.max(-limit, Math.min(limit, z - front[i * 3 + 2]));
      weight += w;
    }
    if (weight) out[i * 3 + 2] += 0.75 * (sum / weight);
  }
  return out;
}

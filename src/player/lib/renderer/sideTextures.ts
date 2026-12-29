import { pickSideViews, type SideView } from '../../../core/sideViews';

interface Slot { url: string; tex: WebGLTexture; image: HTMLImageElement; ready: boolean; }
const cache = new WeakMap<WebGLRenderingContext, { left?: Slot; right?: Slot }>();

/** Binds the left / right side photos to units 6 and 7 once their images decode. */
export function bindSideTextures(gl: WebGLRenderingContext, program: WebGLProgram, views: SideView[] | undefined): void {
  const picked = pickSideViews(views);
  let slots = cache.get(gl);
  if (!slots) cache.set(gl, (slots = {}));
  (['left', 'right'] as const).forEach((side, i) => {
    const view = picked[side];
    let slot = slots[side];
    gl.activeTexture(gl.TEXTURE6 + i);
    if (view && slot?.url !== view.dataUrl) {
      if (slot) gl.deleteTexture(slot.tex);
      const image = new Image();
      const next: Slot = { url: view.dataUrl, tex: gl.createTexture()!, image, ready: false };
      image.src = view.dataUrl;
      slot = slots[side] = next;
    }
    if (slot && view && !slot.ready && slot.image.complete && slot.image.naturalWidth > 0) {
      gl.bindTexture(gl.TEXTURE_2D, slot.tex);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, slot.image);
      slot.ready = true;
    }
    const ready = Boolean(view && slot?.ready);
    if (ready) gl.bindTexture(gl.TEXTURE_2D, slot!.tex);
    gl.uniform1i(gl.getUniformLocation(program, side === 'left' ? 'uSideL' : 'uSideR'), 6 + i);
    gl.uniform1f(gl.getUniformLocation(program, side === 'left' ? 'uHasSideL' : 'uHasSideR'), ready ? 1 : 0);
  });
}

/**
 * Per-vertex (u, v, weight) into the side photo of that vertex's half; weight is
 * positive for the left photo and negative for the right. Zero near the eyes,
 * mouth and centre line so blinking and lip sync keep using the portrait.
 */
export function buildSideAttributes(
  verts: Float32Array,
  stride: number,
  total: number,
  midpoints: ReadonlyArray<readonly [number, number, number]>,
  views: SideView[] | undefined
): Float32Array {
  const picked = pickSideViews(views);
  const out = new Float32Array(total * 3);
  const X = (i: number) => verts[i * stride];
  const Y = (i: number) => verts[i * stride + 1];
  const cx = (X(234) + X(454)) / 2;
  const half = Math.max(1, Math.abs(X(454) - X(234)) / 2);
  const keep = [[33, 133], [362, 263], [61, 61], [291, 291]].map(([a, b]) => [(X(a) + X(b)) / 2, (Y(a) + Y(b)) / 2]);
  const smooth = (a: number, b: number, v: number) => {
    const t = Math.max(0, Math.min(1, (v - a) / (b - a)));
    return t * t * (3 - 2 * t);
  };
  for (let i = 0; i < 468; i++) {
    const view = X(i) < cx ? picked.left : picked.right;
    if (!view) continue;
    let w = smooth(0.45, 0.78, Math.abs(X(i) - cx) / half);
    for (const [kx, ky] of keep) w *= smooth(0.28, 0.5, Math.hypot(X(i) - kx, Y(i) - ky) / half);
    out.set([view.points[i * 2], view.points[i * 2 + 1], X(i) < cx ? w : -w], i * 3);
  }
  for (const [a, b, id] of midpoints) {
    const wa = out[a * 3 + 2];
    const wb = out[b * 3 + 2];
    if (wa * wb <= 0) continue; // unmatched halves keep the portrait
    for (let k = 0; k < 3; k++) out[id * 3 + k] = (out[a * 3 + k] + out[b * 3 + k]) / 2;
  }
  return out;
}

const gains = new Map<string, [number, number, number]>();

/** Matches the side photo's skin tone to the portrait (cheeks and forehead). */
export function sideColorGain(
  view: SideView,
  front: ArrayLike<number>,
  portrait: HTMLCanvasElement,
  width: number,
  height: number
): [number, number, number] {
  const cached = gains.get(view.dataUrl);
  if (cached) return cached;
  const image = new Image();
  image.src = view.dataUrl;
  if (!image.complete || !image.naturalWidth) return [1, 1, 1];
  const probe = document.createElement('canvas');
  probe.width = probe.height = 1;
  const ctx = probe.getContext('2d', { willReadFrequently: true })!;
  const mean = (src: CanvasImageSource, pts: [number, number][], r: number) => {
    const sum = [0, 0, 0];
    for (const [x, y] of pts) {
      ctx.clearRect(0, 0, 1, 1);
      ctx.drawImage(src, x - r, y - r, r * 2, r * 2, 0, 0, 1, 1);
      const d = ctx.getImageData(0, 0, 1, 1).data;
      for (let k = 0; k < 3; k++) sum[k] += d[k];
    }
    return sum;
  };
  const ids = [50, 280, 151];
  const a = mean(portrait, ids.map((i) => [(front[i * 3] / 1000) * width, (front[i * 3 + 1] / 1000) * height]), width * 0.02);
  const b = mean(image, ids.map((i) => [view.points[i * 2] * image.naturalWidth, view.points[i * 2 + 1] * image.naturalHeight]), image.naturalWidth * 0.02);
  const gain = a.map((v, k) => Math.max(0.8, Math.min(1.25, v / Math.max(1, b[k])))) as [number, number, number];
  if (a[0] + a[1] + a[2] > 0) gains.set(view.dataUrl, gain);
  return gain;
}

// Canvas check for the 2D neck articulation post-pass (headArticulation2D.ts).
//
// Draws a synthetic portrait (subject cutout and opaque-photo variants) through a
// grounded-style body transform (scale + horizontal shear), applies the head
// articulation, and asserts on pixels:
//   - rows below the neck band are byte-identical (torso untouched)
//   - the head moves to exactly where the transform says it should
//   - the neck stays continuous: no cracks, no jumps in its edges
//   - no ghost of the static head is left behind (cutout)
//   - no transparent wedges appear (opaque photo)
//   - tiny motion and rotated transforms are declined without touching the canvas
//
// Optional developer check (not part of the project dependencies):
//   npm i --no-save canvas && npx tsx scripts/headArticulation2DCheck.ts
// OUT_DIR=/some/dir also writes PNGs for eyeballing.
import { createRequire } from 'node:module';
import fs from 'node:fs';
import path from 'node:path';
import {
  applyHeadArticulation2D,
  matApply,
  matInvert,
  matMul,
  rigidAbout,
  type Mat,
} from '../src/player/lib/renderer/headArticulation2D';

const require = createRequire(import.meta.url);
const { createCanvas } = require(process.env.NODE_CANVAS ?? 'canvas');
const OUT_DIR = process.env.OUT_DIR;
let failures = 0;
const check = (name: string, ok: boolean, detail = '') => {
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${detail ? '  — ' + detail : ''}`);
  if (!ok) failures++;
};

// ------------------------------------------------------------ portrait

const LW = 400; // logical size
const LH = 520;
const EYES = [{ x: 168, y: 190 }, { x: 232, y: 190 }];
const PIVOT = { x: 200, y: 300 };
const BAND = { top: 310, bottom: 430 };

function drawPortrait(ctx: any, opaque: boolean) {
  if (opaque) {
    const g = ctx.createLinearGradient(0, 0, 0, LH);
    g.addColorStop(0, '#9fb4c8'); g.addColorStop(1, '#6d8097');
    ctx.fillStyle = g; ctx.fillRect(0, 0, LW, LH);
    ctx.fillStyle = '#7a8da1';
    for (let x = 0; x < LW; x += 40) ctx.fillRect(x, 0, 2, LH); // vertical lines: make bg motion visible
  }
  // shoulders / shirt
  ctx.fillStyle = '#2f5d8a';
  ctx.beginPath();
  ctx.moveTo(20, LH); ctx.lineTo(60, 400); ctx.lineTo(150, 372); ctx.lineTo(250, 372); ctx.lineTo(340, 400); ctx.lineTo(380, LH);
  ctx.closePath(); ctx.fill();
  // neck
  ctx.fillStyle = '#d9a98a';
  ctx.fillRect(168, 290, 64, 100);
  ctx.fillStyle = 'rgba(120,70,50,0.35)'; // shadow under the chin
  ctx.fillRect(168, 290, 64, 26);
  // collar
  ctx.fillStyle = '#f2f2f2';
  ctx.beginPath(); ctx.moveTo(150, 372); ctx.lineTo(200, 410); ctx.lineTo(250, 372); ctx.lineTo(236, 366); ctx.lineTo(200, 392); ctx.lineTo(164, 366); ctx.closePath(); ctx.fill();
  // head
  ctx.fillStyle = '#e6b99a';
  ctx.beginPath(); ctx.ellipse(200, 200, 72, 96, 0, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = '#3b2a22'; // hair
  ctx.beginPath(); ctx.ellipse(200, 150, 78, 70, 0, Math.PI, Math.PI * 2); ctx.fill();
  ctx.fillRect(122, 148, 12, 60); ctx.fillRect(266, 148, 12, 60);
  // features (pure markers: dark eyes, mouth)
  ctx.fillStyle = '#111';
  for (const e of EYES) { ctx.beginPath(); ctx.arc(e.x, e.y, 6, 0, Math.PI * 2); ctx.fill(); }
  ctx.strokeStyle = '#a3424f'; ctx.lineWidth = 5;
  ctx.beginPath(); ctx.moveTo(176, 250); ctx.quadraticCurveTo(200, 266, 224, 250); ctx.stroke();
}

// -------------------------------------------------------------- harness

const M: Mat = [1.1, 0, 0.03, 1.1, -14, -18]; // scale + shear, no rotation (grounded-like)
const DW = 480;
const DH = 600;

function render(opaque: boolean, params: { tx: number; ty: number; rot: number } | null, ctm: Mat = M) {
  const canvas = createCanvas(DW, DH);
  const ctx = canvas.getContext('2d');
  ctx.setTransform(...ctm);
  drawPortrait(ctx, opaque);
  const before = ctx.getImageData(0, 0, DW, DH);
  let applied = false;
  if (params) {
    applied = applyHeadArticulation2D({
      ctx, ctm, pivot: PIVOT, band: BAND, params, opaqueBackground: opaque,
      createCanvas: (w: number, h: number) => createCanvas(w, h),
    });
  }
  const after = ctx.getImageData(0, 0, DW, DH);
  return { canvas, before, after, applied };
}

function centroidOfDark(img: any, x0: number, y0: number, x1: number, y1: number) {
  let sx = 0, sy = 0, n = 0;
  for (let y = y0; y < y1; y++) for (let x = x0; x < x1; x++) {
    const i = (y * DW + x) * 4;
    if (img.data[i + 3] > 200 && img.data[i] < 40 && img.data[i + 1] < 40 && img.data[i + 2] < 40) { sx += x; sy += y; n++; }
  }
  return n ? { x: sx / n, y: sy / n, n } : null;
}

function savePng(name: string, canvasOrImg: any) {
  if (!OUT_DIR) return;
  fs.mkdirSync(OUT_DIR, { recursive: true });
  const c = createCanvas(DW, DH);
  const x = c.getContext('2d');
  x.fillStyle = '#5a5a5a'; x.fillRect(0, 0, DW, DH);
  if (canvasOrImg.data) x.putImageData(canvasOrImg, 0, 0); else x.drawImage(canvasOrImg, 0, 0);
  // putImageData ignores alpha compositing: redraw through a temp for transparent images
  fs.writeFileSync(path.join(OUT_DIR, name), c.toBuffer('image/png'));
}
function savePngComposited(name: string, img: any) {
  if (!OUT_DIR) return;
  const tmp = createCanvas(DW, DH); tmp.getContext('2d').putImageData(img, 0, 0);
  const c = createCanvas(DW, DH); const x = c.getContext('2d');
  x.fillStyle = '#5a5a5a'; x.fillRect(0, 0, DW, DH); x.drawImage(tmp, 0, 0);
  fs.mkdirSync(OUT_DIR, { recursive: true });
  fs.writeFileSync(path.join(OUT_DIR, name), c.toBuffer('image/png'));
}

const P = { tx: 11, ty: -7, rot: 0.06 };
const devOf = (x: number, y: number) => matApply(M, x, y);
const expectedDev = (x: number, y: number) => {
  const Minv = matInvert(M)!;
  const D = matMul(M, matMul(rigidAbout(P.tx, P.ty, P.rot, PIVOT.x, PIVOT.y), Minv));
  const d = devOf(x, y);
  return matApply(D, d.x, d.y);
};

// ------------------------------------------------ cutout (transparent bg)

{
  const r = render(false, P);
  check('applied for a visible head motion', r.applied);
  savePngComposited('cutout_before.png', r.before);
  savePngComposited('cutout_after.png', r.after);

  // 1. Torso rows are untouched (below the band bottom, in device space).
  const yBotDev = Math.ceil(devOf(0, BAND.bottom).y) + 4;
  let diff = 0;
  for (let y = yBotDev; y < DH; y++) for (let x = 0; x < DW; x++) {
    const i = (y * DW + x) * 4;
    for (let c = 0; c < 4; c++) if (r.before.data[i + c] !== r.after.data[i + c]) diff++;
  }
  check('rows below the neck band are byte-identical', diff === 0, `${diff} differing channels`);

  // 2. Eyes land where the transform says (rigid head, full weight above the band).
  for (const [k, e] of EYES.entries()) {
    const d0 = devOf(e.x, e.y);
    const exp = expectedDev(e.x, e.y);
    const c0 = centroidOfDark(r.before, Math.round(d0.x) - 14, Math.round(d0.y) - 14, Math.round(d0.x) + 14, Math.round(d0.y) + 14);
    const c1 = centroidOfDark(r.after, Math.round(exp.x) - 14, Math.round(exp.y) - 14, Math.round(exp.x) + 14, Math.round(exp.y) + 14);
    const err = c0 && c1 ? Math.hypot(c1.x - exp.x, c1.y - exp.y) : 99;
    check(`eye ${k} moved with the head`, !!c0 && !!c1 && err < 1.2, `expected (${exp.x.toFixed(1)},${exp.y.toFixed(1)}) got (${c1?.x.toFixed(1)},${c1?.y.toFixed(1)}) err ${err.toFixed(2)}px`);
  }

  // 3. Neck continuity through the band: centre column always opaque, and the neck's
  //    skin edge moves smoothly row to row. Only skin-coloured pixels are tracked (rows
  //    where only the neck exists), so the art's own neck-to-shirt boundary is not
  //    mistaken for a seam; the unmoved render gives the baseline for pixel quantisation.
  const isSkin = (img: any, x: number, y: number) => {
    const i = (y * DW + x) * 4;
    return img.data[i + 3] > 200 && img.data[i] > 150 && img.data[i] - img.data[i + 2] > 45;
  };
  const edgeProfile = (img: any) => {
    const edges: number[] = [];
    const yA = Math.ceil(devOf(0, 314).y);
    const yB = Math.floor(devOf(0, 366).y);
    for (let y = yA; y <= yB; y++) {
      const cxRow = Math.round(devOf(PIVOT.x, 0).x);
      let left = -1;
      for (let x = cxRow - 110; x < cxRow; x++) if (isSkin(img, x, y)) { left = x; break; }
      edges.push(left);
    }
    return edges;
  };
  const maxStep = (e: number[]) => {
    let m = 0;
    for (let i = 1; i < e.length; i++) if (e[i] >= 0 && e[i - 1] >= 0) m = Math.max(m, Math.abs(e[i] - e[i - 1]));
    return m;
  };
  const eBefore = edgeProfile(r.before);
  const eAfter = edgeProfile(r.after);
  check('neck skin is tracked in every probed row', eAfter.every((v) => v >= 0), `${eAfter.filter((v) => v < 0).length} rows without skin`);
  const jb = maxStep(eBefore);
  const ja = maxStep(eAfter);
  check('neck edges move smoothly (no seam jumps)', ja <= jb + 2, `max row-to-row edge step: unmoved ${jb}px, bent ${ja}px`);

  // Seam detector: a conflation seam is a see-through ROW with solid pixels above and below
  // it. Scan the interior of the neck (clear of its anti-aliased side edges) from just above
  // the band to its bottom. Calibration: with the head block ending exactly at the band top
  // (no overlap) this finds ~67 seam pixels with alpha as low as 115; with the overlap, none.
  {
    const Minv0 = matInvert(M)!;
    const yA = Math.floor(devOf(0, BAND.top - 12).y);
    const yB = Math.ceil(devOf(0, BAND.bottom).y);
    let seam = 0;
    let lowest = 255;
    const rows = new Set<number>();
    for (let y = yA; y <= yB; y++) {
      const yl = matApply(Minv0, 0, y).y;
      const cxRow = Math.round(matApply(M, PIVOT.x, yl).x);
      for (let x = cxRow - 14; x <= cxRow + 14; x++) {
        const a = r.after.data[(y * DW + x) * 4 + 3];
        if (a >= 250) continue;
        let up = false;
        let dn = false;
        for (let k = 1; k <= 4; k++) {
          if (r.after.data[((y - k) * DW + x) * 4 + 3] >= 250) up = true;
          if (r.after.data[((y + k) * DW + x) * 4 + 3] >= 250) dn = true;
        }
        if (up && dn) { seam++; lowest = Math.min(lowest, a); rows.add(y); }
      }
    }
    check('no see-through seam rows inside the neck', seam === 0, `${seam} seam px, lowest alpha ${lowest}${rows.size ? ', rows ' + [...rows].slice(0, 6).join(',') : ''}`);
  }

  let cracks = 0;
  const yTop = Math.floor(devOf(0, BAND.top).y);
  const yBot = Math.ceil(devOf(0, BAND.bottom).y);
  const cx = Math.round(devOf(PIVOT.x, 0).x);
  for (let y = yTop; y <= yBot; y++) if (r.after.data[(y * DW + cx) * 4 + 3] < 250) cracks++;
  check('neck has no cracks through the band', cracks === 0, `${cracks} transparent rows at the neck centre`);
}

// ------------------------------------------- ghost check (pure slide)

{
  const slide = { tx: 14, ty: 0, rot: 0 };
  const r = render(false, slide);
  // Original left silhouette of the head at the eye row (x ~ 128..134 logical) must be empty now.
  const y = Math.round(devOf(0, 200).y);
  const xs = Math.round(devOf(128, 200).x);
  let ghost = 0;
  for (let x = xs; x < xs + 8; x++) if (r.after.data[(y * DW + x) * 4 + 3] > 20) ghost++;
  const wasThere = r.before.data[(y * DW + xs + 4) * 4 + 3] > 200;
  check('no ghost of the static head is left behind', wasThere && ghost === 0, `${ghost} leftover px (head edge was ${wasThere ? 'present' : 'missing'})`);
}

// -------------------------------------------------- opaque photo variant

{
  const r = render(true, P);
  savePngComposited('opaque_before.png', r.before);
  savePngComposited('opaque_after.png', r.after);
  // The art only covers the transformed logical rect, so some canvas area was never opaque.
  // What matters is that rotating the head creates no NEW transparent pixels.
  let holes = 0;
  let neverCovered = 0;
  for (let i = 3; i < r.after.data.length; i += 4) {
    if (r.before.data[i] < 250) neverCovered++;
    else if (r.after.data[i] < 250) holes++;
  }
  check('opaque photo: rotating creates no new transparent wedges', holes === 0, `${holes} newly non-opaque px (${neverCovered} px were never covered by the art)`);
}

// ------------------------------------------------------- declines / no-ops

{
  const tiny = render(false, { tx: 0.05, ty: 0.05, rot: 0.0001 });
  let diff = 0;
  for (let i = 0; i < tiny.before.data.length; i++) if (tiny.before.data[i] !== tiny.after.data[i]) diff++;
  check('sub-visible motion is skipped and leaves the canvas untouched', !tiny.applied && diff === 0);

  const rotated: Mat = [1.1 * Math.cos(0.02), 1.1 * Math.sin(0.02), -1.1 * Math.sin(0.02), 1.1 * Math.cos(0.02), -14, -18];
  const rr = render(false, P, rotated);
  let d2 = 0;
  for (let i = 0; i < rr.before.data.length; i++) if (rr.before.data[i] !== rr.after.data[i]) d2++;
  check('rotated body transform is declined (rows would smear)', !rr.applied && d2 === 0);
}

console.log(failures === 0 ? '\nALL ARTICULATION CHECKS PASSED' : `\n${failures} CHECK(S) FAILED`);
process.exit(failures === 0 ? 0 : 1);

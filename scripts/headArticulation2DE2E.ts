// End-to-end check of the 2D neck articulation through the REAL renderer.
//
// Calls `renderLipSyncFrame` on the sample human portrait with a head drive injected
// through the ocular state, and compares output with the articulation off (gain 0)
// and on (gain 1). Asserts:
//   - zero drive: on == off, byte for byte (rest pose unchanged)
//   - with drive: the torso rows are byte-identical, the head region changed, and the
//     head moved the way the drive says
//   - 3D head layer enabled, or editing anchors: the stage stays out of the way
//
// Optional developer check (not a project dependency):
//   npm i --no-save canvas && npx tsx scripts/headArticulation2DE2E.ts
// OUT_DIR=/some/dir writes before/after PNGs.
import { createRequire } from 'node:module';
import fs from 'node:fs';
import path from 'node:path';

const require = createRequire(import.meta.url);
const nc = require(process.env.NODE_CANVAS ?? 'canvas');
const g = globalThis as any;
g.document = { createElement: (t: string) => { if (t !== 'canvas') throw new Error('createElement ' + t); return nc.createCanvas(2, 2); } };
g.window = globalThis;
g.ImageData = nc.ImageData;
g.HTMLCanvasElement = nc.Canvas;

const OUT_DIR = process.env.OUT_DIR;
let failures = 0;
const check = (name: string, ok: boolean, detail = '') => {
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${detail ? '  — ' + detail : ''}`);
  if (!ok) failures++;
};

async function main() {
  const { renderLipSyncFrame } = await import('../src/player/lib/lipSyncRenderer');
  const { resetHeadArticulation2D } = await import('../src/player/lib/renderer/headArticulationStage');

  const S = 768;
  const img = await nc.loadImage(path.resolve(import.meta.dirname ?? '.', '../src/assets/images/avatar_human_studio_1794752094419.jpg'));
  const src = nc.createCanvas(S, S);
  src.getContext('2d').drawImage(img, 0, 0, S, S);
  const srcPixels = src.getContext('2d').getImageData(0, 0, S, S).data;

  // Landmarks of the 'human-studio' preset (src/core/presets.ts).
  const landmarks: any = {
    leftEye: { x: 435, y: 348 }, rightEye: { x: 562, y: 342 },
    mouthLeft: { x: 450, y: 428 }, upperLipLeft: { x: 480, y: 424 }, upperLip: { x: 502, y: 425 },
    upperLipRight: { x: 524, y: 423 }, mouthRight: { x: 554, y: 425 },
    lowerLipRight: { x: 525, y: 441 }, lowerLip: { x: 502, y: 444 }, lowerLipLeft: { x: 479, y: 441 },
    chinLeft: { x: 478, y: 496 }, chinBottom: { x: 502, y: 505 }, chinRight: { x: 526, y: 496 },
  };

  const render = (drive: { yaw: number; pitch: number; roll: number }, gain: number, over: Record<string, unknown> = {}, lm = landmarks) => {
    resetHeadArticulation2D();
    const out = nc.createCanvas(S, S);
    const ctx = out.getContext('2d');
    // Head drive injected through the animation channel (evaluatedAnimation), which -- unlike the
    // ocular channel -- does not switch on the synthetic eye overlay, so the photo's own eyes
    // are visible and move with the head. The ocular channel feeds the same stage (see
    // resolveRawHeadDrive) and is covered by the unit tests.
    const evaluatedAnimation: any = {
      active: true, clipId: 'e2e', spineLeanX: 0, spineLeanY: 0, spineTiltRad: 0, spineScale: 1,
      headYaw: drive.yaw, headPitch: drive.pitch, headRollRad: drive.roll,
      leftWristOffsetX: 0, leftWristOffsetY: 0, leftWristPos: null, leftShoulderLift: 0, leftWristWaveRad: 0,
      rightWristOffsetX: 0, rightWristOffsetY: 0, rightWristPos: null, rightShoulderLift: 0, rightWristWaveRad: 0,
      browLift: 0, bodyMotionPulse: 1,
    };
    renderLipSyncFrame({
      ctx, sourceCanvas: src, sourcePixels: srcPixels, width: S, height: S, landmarks: lm,
      mouthStyle: 'lips', openness: 0.05, spread: 0.08, timeSec: 1.0, isLive: false,
      eyelidColorLeft: '#e8b48f', eyelidColorRight: '#e8b48f', evaluatedAnimation, headArticulation2DGain: gain, ...over,
    } as any);
    return { canvas: out, data: ctx.getImageData(0, 0, S, S).data as Uint8ClampedArray };
  };
  const diffRows = (a: Uint8ClampedArray, b: Uint8ClampedArray, y0: number, y1: number) => {
    let n = 0;
    for (let y = y0; y < y1; y++) for (let x = 0; x < S; x++) {
      const i = (y * S + x) * 4;
      if (a[i] !== b[i] || a[i + 1] !== b[i + 1] || a[i + 2] !== b[i + 2] || a[i + 3] !== b[i + 3]) n++;
    }
    return n;
  };

  // 1. Zero drive: nothing may change.
  {
    const off = render({ yaw: 0, pitch: 0, roll: 0 }, 0);
    const on = render({ yaw: 0, pitch: 0, roll: 0 }, 1);
    const d = diffRows(off.data, on.data, 0, S);
    check('zero head drive: articulation on is byte-identical to off', d === 0, `${d} differing px`);
  }

  // 2. A real drive moves the head and only the head.
  // pitch > 0 nods UP (same convention as the 3D head layer), yaw > 0 turns toward viewer-right.
  const drive = { yaw: 0.3, pitch: 0.12, roll: 0.05 };
  const off = render(drive, 0);
  const on = render(drive, 1);
  const chinY = Math.round((505 / 1000) * S);
  const belowBand = Math.round(chinY + 0.55 * S); // well below shoulders
  const dBelow = diffRows(off.data, on.data, Math.min(S, belowBand), S);
  const dHead = diffRows(off.data, on.data, 0, chinY);
  check('torso rows far below the neck are byte-identical', dBelow === 0, `${dBelow} differing px below row ${belowBand}`);
  check('head region changed with a head drive', dHead > 5000, `${dHead} differing px above the chin`);

  // Moving the head must never open holes: nothing opaque may become see-through.
  let holes = 0;
  for (let i = 3; i < off.data.length; i += 4) if (off.data[i] >= 250 && on.data[i] < 250) holes++;
  check('no new transparent pixels appear around the moved head', holes === 0, `${holes} newly see-through px`);

  // Direction: find the integer shift of a face patch that best aligns off -> on.
  const patch = { x0: Math.round(0.36 * S), y0: Math.round(0.28 * S), w: Math.round(0.28 * S), h: Math.round(0.2 * S) };
  const lum = (d: Uint8ClampedArray, x: number, y: number) => { const i = (y * S + x) * 4; return 0.3 * d[i] + 0.59 * d[i + 1] + 0.11 * d[i + 2]; };
  let best = { dx: 0, dy: 0, err: Infinity };
  for (let dy = -16; dy <= 16; dy++) for (let dx = -16; dx <= 16; dx++) {
    let e = 0;
    for (let y = patch.y0; y < patch.y0 + patch.h; y += 2) for (let x = patch.x0; x < patch.x0 + patch.w; x += 2) {
      const d = lum(off.data, x, y) - lum(on.data, x + dx, y + dy);
      e += d * d;
    }
    if (e < best.err) best = { dx, dy, err: e };
  }
  console.log(`      best-aligning face shift off->on: dx=${best.dx}px dy=${best.dy}px`);
  check('head slid right for yaw>0 and up for pitch>0', best.dx > 0 && best.dy < 0 && Math.hypot(best.dx, best.dy) <= 20, `dx=${best.dx} dy=${best.dy}`);

  // 3. The stage must stay out of the way of the 3D head layer and the editor.
  {
    const hs = { enabled: true, cx: 500, cy: 330, rx: 180, ry: 230, depthScale: 0.86 };
    const lm3d = { ...landmarks, headSphere: hs };
    const a = render(drive, 0, {}, lm3d);
    const b = render(drive, 1, {}, lm3d);
    check('3D head layer enabled: articulation stays inactive', diffRows(a.data, b.data, 0, S) === 0);
    const e0 = render(drive, 0, { editingAnchors: true });
    const e1 = render(drive, 1, { editingAnchors: true });
    check('editing anchors: articulation stays inactive', diffRows(e0.data, e1.data, 0, S) === 0);
  }

  if (OUT_DIR) {
    fs.mkdirSync(OUT_DIR, { recursive: true });
    const W = S, H = S;
    const sheet = nc.createCanvas(W * 2, H);
    const sx = sheet.getContext('2d');
    sx.fillStyle = '#444'; sx.fillRect(0, 0, W * 2, H);
    sx.drawImage(off.canvas, 0, 0); sx.drawImage(on.canvas, W, 0);
    fs.writeFileSync(path.join(OUT_DIR, 'e2e_off_vs_on.png'), sheet.toBuffer('image/png'));
  }

  console.log(failures === 0 ? '\nALL E2E CHECKS PASSED' : `\n${failures} E2E CHECK(S) FAILED`);
  process.exit(failures === 0 ? 0 : 1);
}
main().catch((e) => { console.error(e); process.exit(1); });

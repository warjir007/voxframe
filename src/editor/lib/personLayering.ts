// Dedicated person-layering module logic (pre-rigging preparation).
//
// Auto layering fuses three MediaPipe signals, each optional:
//   - ImageSegmenter (selfie multiclass): hair / face-skin / body-skin /
//     clothes / others / background categories per pixel.
//   - PoseLandmarker: shoulder/elbow/wrist/hip/knee/ankle joints, blended
//     into the existing body-rig anchors only when they agree (<180 units),
//     so a wild pose detection can never wreck a calibrated rig.
//   - FaceLandmarker: nose/eye centre refines the head layer centre.
// Pixels are then assigned to 12 layers (background, legs, upper arms,
// torso, forearms, hands, head, hair) by category first, then by nearest
// bone capsule. With no segmentation model the same assignment runs purely
// geometrically, so the module still works offline / CDN-blocked.
//
// Masks are baked at 256x256 as white-alpha PNG data URLs and stored in
// bodyRig.layerPackage (saved with the avatar profile). Paint strokes are
// stored separately and applied at preview/export time.
import { applyImageCorsPolicy } from '../../core/helpers/portraitImage';
import type {
  BodyRigState, FaceLandmarks, PersonLayer, PersonLayerId,
  PersonLayerPackage, Point2D,
} from '../../core/types';
import {
  deriveDefaultArmpitPoint,
  deriveDefaultUpperArmEdgePoint,
} from '../../player/lib/bodyrig/ikDefaultRig';
import {
  withFilteredTfliteInfoAsync,
  withFilteredTfliteInfoSync,
} from './tfliteLogFilter';

export const PERSON_LAYER_DEFS: Array<{ id: PersonLayerId; label: string; color: string }> = [
  { id: 'background', label: '背景', color: '#94a3b8' },
  { id: 'leftLeg', label: '左腿', color: '#38bdf8' },
  { id: 'rightLeg', label: '右腿', color: '#818cf8' },
  { id: 'leftUpperArm', label: '左上臂', color: '#f59e0b' },
  { id: 'rightUpperArm', label: '右上臂', color: '#f97316' },
  { id: 'torso', label: '躯干', color: '#34d399' },
  { id: 'leftForearm', label: '左前臂', color: '#fbbf24' },
  { id: 'rightForearm', label: '右前臂', color: '#fb923c' },
  { id: 'leftHand', label: '左手', color: '#facc15' },
  { id: 'rightHand', label: '右手', color: '#fdba74' },
  { id: 'head', label: '头部', color: '#f472b6' },
  { id: 'hair', label: '头发', color: '#a78bfa' },
];
export const PERSON_LAYER_IDS = PERSON_LAYER_DEFS.map((d) => d.id);
export const layerColor = (id: PersonLayerId) =>
  PERSON_LAYER_DEFS.find((d) => d.id === id)?.color ?? '#94a3b8';
export const layerLabel = (id: PersonLayerId) =>
  PERSON_LAYER_DEFS.find((d) => d.id === id)?.label ?? id;

// MediaPipe selfie multiclass categories.
export const SEG_BG = 0, SEG_HAIR = 1, SEG_BODY = 2, SEG_FACE = 3, SEG_CLOTHES = 4, SEG_OTHER = 5;

const clamp = (v: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, v));
const dist = (a: Point2D, b: Point2D) => Math.hypot(a.x - b.x, a.y - b.y);
function distSeg(p: Point2D, a: Point2D, b: Point2D): number {
  const dx = b.x - a.x, dy = b.y - a.y, l2 = dx * dx + dy * dy;
  const t = l2 ? clamp(((p.x - a.x) * dx + (p.y - a.y) * dy) / l2, 0, 1) : 0;
  return Math.hypot(p.x - (a.x + dx * t), p.y - (a.y + dy * t));
}

export type LayerJoints = Record<string, Point2D>;

/** Joints seeded from the existing calibrated rig + face landmarks. */
export function jointsFromRig(bodyRig: BodyRigState, landmarks: FaceLandmarks): LayerJoints {
  const a = bodyRig.anchors;
  const eyeMid = {
    x: (landmarks.leftEye.x + landmarks.rightEye.x) / 2,
    y: (landmarks.leftEye.y + landmarks.rightEye.y) / 2,
  };
  const headCenter = {
    x: eyeMid.x,
    y: (eyeMid.y + (landmarks.chinBottom?.y ?? a.neck.y)) / 2,
  };
  const leg = (side: 'left' | 'right'): [Point2D, Point2D, Point2D] => {
    const l = side === 'left' ? a.leftLeg : a.rightLeg;
    if (l) return [l.hip, l.knee, l.ankle];
    const s = side === 'left' ? -1 : 1;
    const hip = { x: a.pelvis.x + s * 55, y: a.pelvis.y };
    return [hip, { x: hip.x + s * 12, y: Math.min(985, hip.y + 190) },
      { x: hip.x + s * 16, y: Math.min(995, hip.y + 370) }];
  };
  const [lHip, lKnee, lAnkle] = leg('left');
  const [rHip, rKnee, rAnkle] = leg('right');
  return {
    neck: a.neck, chest: a.chestCenter, pelvis: a.pelvis, headCenter,
    chin: landmarks.chinBottom ?? a.neck,
    leftShoulder: a.leftArm.shoulder, leftElbow: a.leftArm.elbow,
    leftWrist: a.leftArm.wrist, leftPalm: a.leftArm.palmCenter ?? a.leftArm.wrist,
    rightShoulder: a.rightArm.shoulder, rightElbow: a.rightArm.elbow,
    rightWrist: a.rightArm.wrist, rightPalm: a.rightArm.palmCenter ?? a.rightArm.wrist,
    leftHip: lHip, leftKnee: lKnee, leftAnkle: lAnkle,
    rightHip: rHip, rightKnee: rKnee, rightAnkle: rAnkle,
  };
}

export const JOINT_LABELS: Record<string, string> = {
  neck: '颈', chest: '胸', pelvis: '骨盆', headCenter: '头心', chin: '下巴',
  leftShoulder: '左肩', leftElbow: '左肘', leftWrist: '左腕', leftPalm: '左掌',
  rightShoulder: '右肩', rightElbow: '右肘', rightWrist: '右腕', rightPalm: '右掌',
  leftHip: '左髋', leftKnee: '左膝', leftAnkle: '左踝',
  rightHip: '右髋', rightKnee: '右膝', rightAnkle: '右踝',
};

interface Capsule { id: PersonLayerId; a: Point2D; b: Point2D; r: number }
function capsules(j: LayerJoints): Capsule[] {
  const shoulderW = Math.max(60, dist(j.leftShoulder, j.rightShoulder));
  const armR = clamp(shoulderW * 0.16, 26, 70);
  const legR = clamp(shoulderW * 0.2, 32, 86);
  const headR = clamp(dist(j.headCenter, j.chin) * 1.15, 55, 190);
  return [
    { id: 'leftHand', a: j.leftWrist, b: j.leftPalm, r: armR * 0.95 },
    { id: 'rightHand', a: j.rightWrist, b: j.rightPalm, r: armR * 0.95 },
    { id: 'leftForearm', a: j.leftElbow, b: j.leftWrist, r: armR * 0.85 },
    { id: 'rightForearm', a: j.rightElbow, b: j.rightWrist, r: armR * 0.85 },
    { id: 'leftUpperArm', a: j.leftShoulder, b: j.leftElbow, r: armR },
    { id: 'rightUpperArm', a: j.rightShoulder, b: j.rightElbow, r: armR },
    { id: 'leftLeg', a: j.leftHip, b: j.leftAnkle, r: legR },
    { id: 'rightLeg', a: j.rightHip, b: j.rightAnkle, r: legR },
    { id: 'head', a: j.headCenter, b: j.chin, r: headR },
    { id: 'torso', a: j.neck, b: j.pelvis, r: shoulderW * 0.52 },
  ];
}

/** Assign one pixel (0..1000 space) to a layer. category -1 = no segmentation. */
export function assignPixelToLayer(category: number, p: Point2D, joints: LayerJoints): PersonLayerId {
  if (category === SEG_HAIR) return 'hair';
  if (category === SEG_FACE) return 'head';
  if (category === SEG_BG) return 'background';
  let best: PersonLayerId = 'background';
  let bestScore = Infinity;
  for (const c of capsules(joints)) {
    const score = distSeg(p, c.a, c.b) / c.r;
    if (score < bestScore) { bestScore = score; best = c.id; }
  }
  const isPersonCat = category === SEG_BODY || category === SEG_CLOTHES || category === SEG_OTHER;
  if (isPersonCat) {
    // Segmentation says person: never drop to background. Far from every
    // bone it is clothing/torso mass; hair category already handled above.
    if (bestScore > 2.2) return p.y < joints.neck.y ? 'hair' : 'torso';
    return best;
  }
  // Geometric-only mode: inside a capsule (with a little slack) or background.
  return bestScore <= 1.12 ? best : 'background';
}

export function emptyLayerPackage(joints: LayerJoints, source: PersonLayerPackage['source'] = 'manual'): PersonLayerPackage {
  const now = Date.now();
  return {
    version: 1, createdAt: now, updatedAt: now, source, detectors: [],
    joints: { ...joints },
    layers: PERSON_LAYER_DEFS.map((d, i) => ({
      id: d.id, label: d.label, visible: true, opacity: 1, order: i, paintStrokes: [],
    })),
    readyForRigging: false,
  };
}

export function sortedLayers(pkg: PersonLayerPackage): PersonLayer[] {
  return [...pkg.layers].sort((a, b) => a.order - b.order);
}

/** Move a layer one step toward front (+1) or back (-1); orders renormalized. */
export function moveLayer(pkg: PersonLayerPackage, id: PersonLayerId, dir: 1 | -1): PersonLayerPackage {
  const list = sortedLayers(pkg);
  const i = list.findIndex((l) => l.id === id);
  const k = i + dir;
  if (i < 0 || k < 0 || k >= list.length) return pkg;
  [list[i], list[k]] = [list[k], list[i]];
  const orderOf = new Map(list.map((l, n) => [l.id, n]));
  return touch({
    ...pkg,
    layers: pkg.layers.map((l) => ({ ...l, order: orderOf.get(l.id) ?? l.order })),
  });
}

export function touch(pkg: PersonLayerPackage): PersonLayerPackage {
  return { ...pkg, updatedAt: Date.now() };
}

const isPt = (v: unknown): v is Point2D =>
  !!v && typeof v === 'object' &&
  Number.isFinite((v as Point2D).x) && Number.isFinite((v as Point2D).y);

/** Validate/sanitize an imported or profile-stored package; null if unusable. */
export function sanitizeLayerPackage(raw: unknown): PersonLayerPackage | null {
  if (!raw || typeof raw !== 'object') return null;
  const r = raw as Partial<PersonLayerPackage>;
  if (!Array.isArray(r.layers) || !r.joints || typeof r.joints !== 'object') return null;
  const joints: LayerJoints = {};
  for (const [k, v] of Object.entries(r.joints)) {
    if (isPt(v)) joints[k] = { x: clamp(v.x, 0, 1000), y: clamp(v.y, 0, 1000) };
  }
  if (Object.keys(joints).length < 6) return null;
  const byId = new Map<PersonLayerId, PersonLayer>();
  for (const l of r.layers as PersonLayer[]) {
    if (!l || !PERSON_LAYER_IDS.includes(l.id)) continue;
    byId.set(l.id, {
      id: l.id, label: layerLabel(l.id),
      visible: l.visible !== false,
      opacity: clamp(Number.isFinite(l.opacity) ? l.opacity : 1, 0, 1),
      order: Number.isFinite(l.order) ? l.order : PERSON_LAYER_IDS.indexOf(l.id),
      maskDataUrl: typeof l.maskDataUrl === 'string' && l.maskDataUrl.startsWith('data:image/')
        ? l.maskDataUrl : undefined,
      coverage: Number.isFinite(l.coverage) ? clamp(l.coverage!, 0, 1) : undefined,
      paintStrokes: Array.isArray(l.paintStrokes)
        ? l.paintStrokes.filter((s) => isPt(s) && Number.isFinite(s.r)).slice(0, 4000)
            .map((s) => ({ x: clamp(s.x, 0, 1000), y: clamp(s.y, 0, 1000),
              r: clamp(s.r, 2, 220), mode: s.mode === 'erase' ? 'erase' as const : 'add' as const }))
        : [],
    });
  }
  // Fill any missing layers so the module always shows the full stack.
  for (const d of PERSON_LAYER_DEFS) {
    if (!byId.has(d.id)) {
      byId.set(d.id, { id: d.id, label: d.label, visible: true, opacity: 1,
        order: PERSON_LAYER_IDS.indexOf(d.id), paintStrokes: [] });
    }
  }
  const layers = [...byId.values()].sort((a, b) => a.order - b.order)
    .map((l, i) => ({ ...l, order: i }));
  return {
    version: 1,
    createdAt: Number.isFinite(r.createdAt) ? r.createdAt! : Date.now(),
    updatedAt: Number.isFinite(r.updatedAt) ? r.updatedAt! : Date.now(),
    source: (['mediapipe', 'geometric', 'import', 'manual', 'grid'] as const).includes(r.source as never)
      ? r.source! : 'import',
    detectors: Array.isArray(r.detectors) ? r.detectors.filter((d) => typeof d === 'string') : [],
    joints, layers,
    backgroundFillDataUrl: typeof r.backgroundFillDataUrl === 'string' &&
      r.backgroundFillDataUrl.startsWith('data:image/') ? r.backgroundFillDataUrl : undefined,
    readyForRigging: r.readyForRigging === true,
  };
}

/** Hand-off: write package joints into rig anchors + prep binding modes & distortion-safe pivots. */
export function applyLayerPackageToRig(
  bodyRig: BodyRigState, pkg: PersonLayerPackage,
): BodyRigState {
  const j = pkg.joints;
  const neck = j.neck ?? bodyRig.anchors.neck;
  const chestCenter = j.chest ?? bodyRig.anchors.chestCenter;
  const pelvis = j.pelvis ?? bodyRig.anchors.pelvis;
  const lShoulder = j.leftShoulder ?? bodyRig.anchors.leftArm.shoulder;
  const rShoulder = j.rightShoulder ?? bodyRig.anchors.rightArm.shoulder;

  const arm = (side: 'left' | 'right') => {
    const cur = side === 'left' ? bodyRig.anchors.leftArm : bodyRig.anchors.rightArm;
    const shoulder = side === 'left' ? lShoulder : rShoulder;
    const otherShoulder = side === 'left' ? rShoulder : lShoulder;
    const armForPivot = { shoulder, upperArmWidth: cur.upperArmWidth };
    return {
      ...cur,
      shoulder,
      elbow: j[`${side}Elbow`] ?? cur.elbow,
      wrist: j[`${side}Wrist`] ?? cur.wrist,
      palmCenter: j[`${side}Palm`] ?? cur.palmCenter,
      armpit: deriveDefaultArmpitPoint(armForPivot, chestCenter, otherShoulder),
      upperArmEdge: deriveDefaultUpperArmEdgePoint(armForPivot, neck, chestCenter, otherShoulder),
      confidence: Math.max(cur.confidence ?? 0.86, 0.86),
      visible: true,
    };
  };
  const leg = (side: 'left' | 'right') => {
    const cur = side === 'left' ? bodyRig.anchors.leftLeg : bodyRig.anchors.rightLeg;
    if (!j[`${side}Hip`]) return cur;
    return {
      hip: j[`${side}Hip`], knee: j[`${side}Knee`] ?? j[`${side}Hip`],
      ankle: j[`${side}Ankle`] ?? j[`${side}Hip`],
      side, confidence: cur?.confidence ?? 0.8, visible: true,
      zLayer: cur?.zLayer ?? 'front-of-torso' as const,
    };
  };
  const torsoMask = pkg.layers.find((l) => l.id === 'torso')?.maskDataUrl ?? '';
  return {
    ...bodyRig,
    detected: true,
    hasVisibleArms: true,
    ikEnabled: true,
    bindingMode: 'rig-v2',
    partVisibility: {
      ...(bodyRig.partVisibility ?? {}),
      leftArm: true,
      rightArm: true,
      leftHand: true,
      rightHand: true,
    },
    anchors: {
      ...bodyRig.anchors,
      neck,
      chestCenter,
      pelvis,
      leftArm: arm('left'),
      rightArm: arm('right'),
      leftLeg: leg('left'),
      rightLeg: leg('right'),
    },
    rigV2: {
      version: 2,
      joints: {
        leftShoulder: lShoulder, leftElbow: j.leftElbow, leftWrist: j.leftWrist,
        rightShoulder: rShoulder, rightElbow: j.rightElbow, rightWrist: j.rightWrist,
      },
      partMaskDataUrl: bodyRig.rigV2?.partMaskDataUrl || torsoMask,
      weightOverrides: bodyRig.rigV2?.weightOverrides ?? [],
      limits: bodyRig.rigV2?.limits ?? {},
    },
    armLayers: {
      ...(bodyRig.armLayers ?? {
        side: 'right' as const, parts: [], bodyPatch: '',
        limits: { shoulder: [0, 45] as [number, number], elbow: [0, 60] as [number, number], wrist: [-25, 25] as [number, number] },
      }),
      version: 2 as const,
      joints: {
        s: rShoulder,
        e: j.rightElbow ?? bodyRig.anchors.rightArm.elbow,
        w: j.rightWrist ?? bodyRig.anchors.rightArm.wrist,
      },
      bodyPatch: pkg.backgroundFillDataUrl || bodyRig.armLayers?.bodyPatch || '',
      safeRange: bodyRig.armLayers?.safeRange ?? [-15, 30] as [number, number],
      paintStrokes: bodyRig.armLayers?.paintStrokes ?? [],
      accepted: false,
    },
    layerPackage: touch({ ...pkg, readyForRigging: true }),
  };
}

// ---------------------------------------------------------------------------
// Browser-side auto segmentation (lazy MediaPipe, geometric fallback)
// ---------------------------------------------------------------------------
const WASM_URL = 'https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@1.5.0/wasm';
const SEG_URL = 'https://storage.googleapis.com/mediapipe-models/image_segmenter/selfie_multiclass_256x256/float32/latest/selfie_multiclass_256x256.tflite';
const POSE_URL = 'https://storage.googleapis.com/mediapipe-models/pose_landmarker/pose_landmarker_full/float16/latest/pose_landmarker_full.task';
const FACE_URL = 'https://storage.googleapis.com/mediapipe-models/face_landmarker/face_landmarker/float16/latest/face_landmarker.task';
export const LAYER_MASK_SIZE = 256;

export function loadSquarePortrait(src: string, size = 512): Promise<HTMLCanvasElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    applyImageCorsPolicy(img, src);
    img.onload = () => {
      const c = document.createElement('canvas');
      c.width = size; c.height = size;
      const ctx = c.getContext('2d')!;
      const s = Math.max(size / img.naturalWidth, size / img.naturalHeight);
      const w = img.naturalWidth * s, h = img.naturalHeight * s;
      ctx.drawImage(img, (size - w) / 2, (size - h) / 2, w, h);
      resolve(c);
    };
    img.onerror = () => reject(new Error('原图加载失败'));
    img.src = src;
  });
}

export function maskDataUrl(alpha: Uint8Array, size: number): string {
  const c = document.createElement('canvas');
  c.width = size; c.height = size;
  const ctx = c.getContext('2d')!;
  const img = ctx.createImageData(size, size);
  for (let i = 0; i < size * size; i++) {
    img.data[i * 4] = 255; img.data[i * 4 + 1] = 255; img.data[i * 4 + 2] = 255;
    img.data[i * 4 + 3] = alpha[i];
  }
  ctx.putImageData(img, 0, 0);
  return c.toDataURL('image/png');
}

/** Person-removed background: nearest-background diffusion fill. */
export function makeBackgroundFill(
  square: HTMLCanvasElement, personAlpha: Uint8Array, maskSize: number,
): string {
  const size = 512;
  const plate = document.createElement('canvas');
  plate.width = size; plate.height = size;
  const pctx = plate.getContext('2d')!;
  pctx.drawImage(square, 0, 0, size, size);
  // Diffusion fill at mask resolution: BFS from known background pixels,
  // each hole pixel inherits its nearest background colour. (Blur/downscale
  // of transparent pixels turns black, so do it explicitly.)
  const small = document.createElement('canvas');
  small.width = maskSize; small.height = maskSize;
  const sctx = small.getContext('2d')!;
  sctx.drawImage(square, 0, 0, maskSize, maskSize);
  const img = sctx.getImageData(0, 0, maskSize, maskSize);
  // Dilate the person mask 2px so edge fringe colours never seed the fill,
  // and only background connected to the frame border counts as known:
  // segmentation holes inside the person must not seed person colours.
  const holeMask = new Uint8Array(maskSize * maskSize);
  for (let y = 0; y < maskSize; y++) for (let x = 0; x < maskSize; x++) {
    if (!personAlpha[y * maskSize + x]) continue;
    for (let dy = -2; dy <= 2; dy++) for (let dx = -2; dx <= 2; dx++) {
      const nx = x + dx, ny = y + dy;
      if (nx >= 0 && ny >= 0 && nx < maskSize && ny < maskSize) holeMask[ny * maskSize + nx] = 1;
    }
  }
  const known = new Uint8Array(maskSize * maskSize);
  const queue: number[] = [];
  const seedBorder = (i: number) => { if (!holeMask[i] && !known[i]) { known[i] = 1; queue.push(i); } };
  for (let x = 0; x < maskSize; x++) { seedBorder(x); seedBorder((maskSize - 1) * maskSize + x); }
  for (let y = 0; y < maskSize; y++) { seedBorder(y * maskSize); seedBorder(y * maskSize + maskSize - 1); }
  // Flood the border-connected background first (colours unchanged), then
  // the same BFS continues into the hole inheriting nearest bg colour.
  for (let head = 0; head < queue.length; head++) {
    const i = queue[head], x = i % maskSize, y = (i / maskSize) | 0;
    const nb = [x > 0 ? i - 1 : -1, x < maskSize - 1 ? i + 1 : -1,
      y > 0 ? i - maskSize : -1, y < maskSize - 1 ? i + maskSize : -1];
    for (const n of nb) {
      if (n < 0 || known[n] || holeMask[n]) continue;
      known[n] = 1; queue.push(n);
    }
  }
  for (let head = 0; head < queue.length; head++) {
    const i = queue[head], x = i % maskSize, y = (i / maskSize) | 0;
    const nb = [x > 0 ? i - 1 : -1, x < maskSize - 1 ? i + 1 : -1,
      y > 0 ? i - maskSize : -1, y < maskSize - 1 ? i + maskSize : -1];
    for (const n of nb) {
      if (n < 0 || known[n]) continue;
      known[n] = 1;
      img.data[n * 4] = img.data[i * 4];
      img.data[n * 4 + 1] = img.data[i * 4 + 1];
      img.data[n * 4 + 2] = img.data[i * 4 + 2];
      img.data[n * 4 + 3] = 255;
      queue.push(n);
    }
  }
  sctx.putImageData(img, 0, 0);
  // Punch person out of the sharp plate, lay it over the smooth fill.
  const hole = document.createElement('canvas');
  hole.width = maskSize; hole.height = maskSize;
  const hctx = hole.getContext('2d')!;
  const himg = hctx.createImageData(maskSize, maskSize);
  for (let i = 0; i < maskSize * maskSize; i++) himg.data[i * 4 + 3] = personAlpha[i];
  hctx.putImageData(himg, 0, 0);
  pctx.globalCompositeOperation = 'destination-out';
  pctx.drawImage(hole, 0, 0, size, size);
  const out = document.createElement('canvas');
  out.width = size; out.height = size;
  const octx = out.getContext('2d')!;
  octx.imageSmoothingEnabled = true;
  octx.drawImage(small, 0, 0, size, size);
  octx.drawImage(plate, 0, 0);
  return out.toDataURL('image/jpeg', 0.85);
}

export interface AutoLayerResult { pkg: PersonLayerPackage; notes: string[] }

export interface AutoSegmentSignalResult {
  joints: LayerJoints;
  categories: Uint8Array | null;
  catW: number;
  catH: number;
  detectors: string[];
  notes: string[];
  aborted: boolean;
}

type VisionModule = Awaited<typeof import('@mediapipe/tasks-vision')>;
type VisionFileset = Awaited<ReturnType<VisionModule['FilesetResolver']['forVisionTasks']>>;
type SegModel = Awaited<ReturnType<VisionModule['ImageSegmenter']['createFromOptions']>>;
type PoseModel = Awaited<ReturnType<VisionModule['PoseLandmarker']['createFromOptions']>>;
type FaceModel = Awaited<ReturnType<VisionModule['FaceLandmarker']['createFromOptions']>>;

// Cached singleton MediaPipe instances across runs so repeated portraits stay fast.
let cachedVisionPromise: Promise<{ vision: VisionModule; fileset: VisionFileset }> | null = null;
let cachedSegPromise: Promise<SegModel> | null = null;
let cachedPosePromise: Promise<PoseModel> | null = null;
let cachedFacePromise: Promise<FaceModel> | null = null;

async function getVisionFileset(): Promise<{ vision: VisionModule; fileset: VisionFileset }> {
  if (!cachedVisionPromise) {
    cachedVisionPromise = (async () => {
      const vision = await import('@mediapipe/tasks-vision');
      const fileset = await vision.FilesetResolver.forVisionTasks(WASM_URL);
      return { vision, fileset };
    })().catch((err) => {
      cachedVisionPromise = null;
      throw err;
    });
  }
  return cachedVisionPromise;
}

async function getCachedSegmenter(): Promise<SegModel> {
  if (!cachedSegPromise) {
    cachedSegPromise = (async () => {
      const { vision, fileset } = await getVisionFileset();
      let model: SegModel | null = null;
      try {
        model = await vision.ImageSegmenter.createFromOptions(fileset, {
          baseOptions: { modelAssetPath: SEG_URL },
          runningMode: 'IMAGE',
          outputCategoryMask: true,
          outputConfidenceMasks: false,
        });
        return model;
      } catch (err) {
        try { (model as { close?: () => void } | null)?.close?.(); } catch { /* ignore */ }
        throw err;
      }
    })().catch((err) => {
      cachedSegPromise = null;
      throw err;
    });
  }
  return cachedSegPromise;
}

async function getCachedPose(): Promise<PoseModel> {
  if (!cachedPosePromise) {
    cachedPosePromise = (async () => {
      const { vision, fileset } = await getVisionFileset();
      let model: PoseModel | null = null;
      try {
        model = await vision.PoseLandmarker.createFromOptions(fileset, {
          baseOptions: { modelAssetPath: POSE_URL },
          runningMode: 'IMAGE',
          numPoses: 1,
          minPoseDetectionConfidence: 0.35,
          minPosePresenceConfidence: 0.35,
        });
        return model;
      } catch (err) {
        try { (model as { close?: () => void } | null)?.close?.(); } catch { /* ignore */ }
        throw err;
      }
    })().catch((err) => {
      cachedPosePromise = null;
      throw err;
    });
  }
  return cachedPosePromise;
}

async function getCachedFace(): Promise<FaceModel> {
  if (!cachedFacePromise) {
    cachedFacePromise = (async () => {
      const { vision, fileset } = await getVisionFileset();
      let model: FaceModel | null = null;
      try {
        model = await vision.FaceLandmarker.createFromOptions(fileset, {
          baseOptions: { modelAssetPath: FACE_URL },
          runningMode: 'IMAGE',
          numFaces: 1,
          minFaceDetectionConfidence: 0.28,
          minFacePresenceConfidence: 0.28,
        });
        return model;
      } catch (err) {
        try { (model as { close?: () => void } | null)?.close?.(); } catch { /* ignore */ }
        throw err;
      }
    })().catch((err) => {
      cachedFacePromise = null;
      throw err;
    });
  }
  return cachedFacePromise;
}

/** Release all cached MediaPipe WASM models cleanly. */
export async function disposeCachedMediaPipeModels(): Promise<void> {
  const safeClose = async (p: Promise<{ close?: () => void }> | null) => {
    if (!p) return;
    try {
      const m = await p;
      m?.close?.();
    } catch { /* ignore */ }
  };
  await Promise.all([
    safeClose(cachedSegPromise),
    safeClose(cachedPosePromise),
    safeClose(cachedFacePromise),
  ]);
  cachedSegPromise = null;
  cachedPosePromise = null;
  cachedFacePromise = null;
}

/** Run cached MediaPipe segmentation/pose/face detectors with progress and cancellation. */
export async function detectPersonLayerSignals(
  square: HTMLCanvasElement,
  bodyRig: BodyRigState,
  landmarks: FaceLandmarks,
  opts?: {
    onProgress?: (msg: string, pct?: number) => void;
    signal?: AbortSignal;
  },
): Promise<AutoSegmentSignalResult> {
  const notes: string[] = [];
  const detectors: string[] = [];
  let joints = jointsFromRig(bodyRig, landmarks);
  let categories: Uint8Array | null = null;
  let catW = 0, catH = 0;
  let aborted = false;

  const isAborted = () => Boolean(opts?.signal?.aborted);
  const progress = (msg: string, pct: number) => opts?.onProgress?.(msg, pct);

  try {
    await withFilteredTfliteInfoAsync(async () => {
      progress('准备 AI 分割与姿态模型…', 12);
      if (isAborted()) { aborted = true; return; }

      // 1. ImageSegmenter
      let seg: SegModel | null = null;
      try {
        progress('正在识别人物主体与头发分割…', 28);
        seg = await getCachedSegmenter();
        if (isAborted()) { aborted = true; return; }
        let segRes: ReturnType<SegModel['segment']> | null = null;
        try {
          segRes = withFilteredTfliteInfoSync(() => seg!.segment(square));
          const mask = segRes.categoryMask;
          if (mask) {
            categories = mask.getAsUint8Array().slice();
            catW = mask.width;
            catH = mask.height;
            detectors.push('segmentation');
          }
        } finally {
          segRes?.close?.();
        }
      } catch {
        // Evict and close broken instance so next attempt can recover cleanly
        try { seg?.close?.(); } catch { /* ignore */ }
        cachedSegPromise = null;
        notes.push('分割模型未加载，已用几何胶囊分层');
      }

      if (isAborted()) { aborted = true; return; }

      // 2. PoseLandmarker
      let pose: PoseModel | null = null;
      try {
        progress('正在校正肩/肘/腕与躯干关节点…', 58);
        pose = await getCachedPose();
        if (isAborted()) { aborted = true; return; }
        let poseRes: ReturnType<PoseModel['detect']> | null = null;
        try {
          poseRes = withFilteredTfliteInfoSync(() => pose!.detect(square));
          const lm = poseRes.landmarks?.[0];
          if (lm) {
            detectors.push('pose');
            const pt = (i: number): Point2D => ({ x: lm[i].x * 1000, y: lm[i].y * 1000 });
            const blendNear = (key: string, p: Point2D) => {
              if (joints[key] && dist(joints[key], p) < 180) {
                joints = {
                  ...joints,
                  [key]: {
                    x: joints[key].x * 0.45 + p.x * 0.55,
                    y: joints[key].y * 0.45 + p.y * 0.55,
                  },
                };
              }
            };
            const pairs: Array<[string, string, number, number]> = [
              ['leftShoulder', 'rightShoulder', 11, 12],
              ['leftElbow', 'rightElbow', 13, 14],
              ['leftWrist', 'rightWrist', 15, 16],
              ['leftHip', 'rightHip', 23, 24],
              ['leftKnee', 'rightKnee', 25, 26],
              ['leftAnkle', 'rightAnkle', 27, 28],
            ];
            for (const [lk, rk, li, ri] of pairs) {
              const lp = pt(li), rp = pt(ri);
              if (dist(joints[lk], lp) + dist(joints[rk], rp) <= dist(joints[lk], rp) + dist(joints[rk], lp)) {
                blendNear(lk, lp); blendNear(rk, rp);
              } else {
                blendNear(lk, rp); blendNear(rk, lp);
              }
            }
          } else {
            notes.push('未检出姿态，关节沿用现有骨骼锚点');
          }
        } finally {
          poseRes?.close?.();
        }
      } catch {
        try { pose?.close?.(); } catch { /* ignore */ }
        cachedPosePromise = null;
        notes.push('姿态模型未加载，关节沿用现有骨骼锚点');
      }

      if (isAborted()) { aborted = true; return; }

      // 3. FaceLandmarker
      let face: FaceModel | null = null;
      try {
        progress('正在对齐面部中心…', 82);
        face = await getCachedFace();
        if (isAborted()) { aborted = true; return; }
        let faceRes: ReturnType<FaceModel['detect']> | null = null;
        try {
          faceRes = withFilteredTfliteInfoSync(() => face!.detect(square));
          const lm = faceRes.faceLandmarks?.[0];
          if (lm?.[1]) {
            detectors.push('face');
            const nose = { x: lm[1].x * 1000, y: lm[1].y * 1000 };
            if (dist(joints.headCenter, nose) < 220) {
              joints = {
                ...joints,
                headCenter: {
                  x: joints.headCenter.x * 0.5 + nose.x * 0.5,
                  y: joints.headCenter.y * 0.65 + nose.y * 0.35,
                },
              };
            }
          }
        } finally {
          (faceRes as { close?: () => void } | null)?.close?.();
        }
      } catch {
        try { face?.close?.(); } catch { /* ignore */ }
        cachedFacePromise = null;
        notes.push('人脸模型未加载，头心沿用面部锚点');
      }
    });
  } catch {
    notes.push('MediaPipe 未加载（离线/CDN），已用几何胶囊分层');
  }

  if (aborted) notes.push('已取消自动分析，保留几何预分层');
  progress('生成图层标签图…', 95);
  return { joints, categories, catW, catH, detectors, notes, aborted };
}

/** Build a single mutually-exclusive label map (1..12 per pixel) at `size x size`. */
export function buildLabelMapFromCategoriesAndJoints(
  categories: Uint8Array | null,
  catW: number,
  catH: number,
  joints: LayerJoints,
  size = 512,
): Uint8Array {
  const labelOf = new Map<PersonLayerId, number>(
    PERSON_LAYER_IDS.map((id, i) => [id, i + 1]),
  );
  const labels = new Uint8Array(size * size);
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const p = { x: ((x + 0.5) / size) * 1000, y: ((y + 0.5) / size) * 1000 };
      let cat = -1;
      if (categories && catW > 0 && catH > 0) {
        const cx = Math.min(catW - 1, Math.floor((x / size) * catW));
        const cy = Math.min(catH - 1, Math.floor((y / size) * catH));
        cat = categories[cy * catW + cx];
      }
      const id = assignPixelToLayer(cat, p, joints);
      labels[y * size + x] = labelOf.get(id) ?? 1;
    }
  }
  return labels;
}

export async function autoSegmentPersonLayers(
  portraitSrc: string, bodyRig: BodyRigState, landmarks: FaceLandmarks,
  onProgress?: (msg: string, pct?: number) => void,
  signal?: AbortSignal,
): Promise<AutoLayerResult> {
  const square = await loadSquarePortrait(portraitSrc, 512);
  const sig = await detectPersonLayerSignals(square, bodyRig, landmarks, { onProgress, signal });
  const size = LAYER_MASK_SIZE;
  const alphas = new Map<PersonLayerId, Uint8Array>(
    PERSON_LAYER_IDS.map((id) => [id, new Uint8Array(size * size)]));
  const counts = new Map<PersonLayerId, number>(PERSON_LAYER_IDS.map((id) => [id, 0]));
  const personAlpha = new Uint8Array(size * size);
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const p = { x: ((x + 0.5) / size) * 1000, y: ((y + 0.5) / size) * 1000 };
      let cat = -1;
      if (sig.categories && sig.catW > 0 && sig.catH > 0) {
        const cx = Math.min(sig.catW - 1, Math.floor((x / size) * sig.catW));
        const cy = Math.min(sig.catH - 1, Math.floor((y / size) * sig.catH));
        cat = sig.categories[cy * sig.catW + cx];
      }
      const id = assignPixelToLayer(cat, p, sig.joints);
      const i = y * size + x;
      alphas.get(id)![i] = 255;
      counts.set(id, counts.get(id)! + 1);
      if (id !== 'background') personAlpha[i] = 255;
    }
  }
  const pkg = emptyLayerPackage(sig.joints, sig.detectors.length ? 'mediapipe' : 'geometric');
  pkg.detectors = sig.detectors;
  pkg.layers = pkg.layers.map((l) => ({
    ...l,
    maskDataUrl: maskDataUrl(alphas.get(l.id)!, size),
    coverage: counts.get(l.id)! / (size * size),
  }));
  pkg.backgroundFillDataUrl = makeBackgroundFill(square, personAlpha, size);
  const empty = pkg.layers.filter((l) => (l.coverage ?? 0) < 0.0005 && l.id !== 'background');
  if (empty.length) sig.notes.push(`以下层几乎为空（照片可能未拍到）：${empty.map((l) => l.label).join('、')}`);
  return { pkg, notes: sig.notes };
}

// ---------------------------------------------------------------------------
// Multi-scale coarse-to-fine grid layering (8x8 -> 16x16 -> 32x32 -> 64x64)
// ---------------------------------------------------------------------------
export const GRID_LAYER_SIZES = [8, 16, 32, 64] as const;
export type GridLayerSize = (typeof GRID_LAYER_SIZES)[number];

export interface GridStageMeta {
  size: GridLayerSize;
  label: string;
  shortLabel: string;
  hint: string;
  cellMaskPx: number;
}

export const GRID_STAGE_META: Record<GridLayerSize, GridStageMeta> = {
  8: {
    size: 8,
    label: '阶段1 · 大格 8×8',
    shortLabel: '8×8 大格',
    hint: '先用大格子快速铺出背景、躯干、头部与四肢大致区块',
    cellMaskPx: LAYER_MASK_SIZE / 8,
  },
  16: {
    size: 16,
    label: '阶段2 · 中格 16×16',
    shortLabel: '16×16 中格',
    hint: '缩小格子细分肩颈、手臂、头发与衣服分界',
    cellMaskPx: LAYER_MASK_SIZE / 16,
  },
  32: {
    size: 32,
    label: '阶段3 · 小格 32×32',
    shortLabel: '32×32 小格',
    hint: '用小格子精修手腕、手指、下颌线与袖口边缘',
    cellMaskPx: LAYER_MASK_SIZE / 32,
  },
  64: {
    size: 64,
    label: '阶段4 · 微格 64×64',
    shortLabel: '64×64 微格',
    hint: '微格像素级收边，消除残留杂边与重叠区域',
    cellMaskPx: LAYER_MASK_SIZE / 64,
  },
};

export interface GridCellCoord {
  gx: number;
  gy: number;
}

/** Map normalized 0..1000 canvas point into discrete 0..(gridSize-1) cell index. */
export function pointToGridCell(pt: Point2D, gridSize: number): GridCellCoord {
  const n = Math.max(1, Math.round(gridSize));
  return {
    gx: clamp(Math.floor((pt.x / 1000) * n), 0, n - 1),
    gy: clamp(Math.floor((pt.y / 1000) * n), 0, n - 1),
  };
}

/** Supercover grid traversal between two 0..1000 points so fast drags never skip cells. */
export function traceGridCellsBetween(a: Point2D, b: Point2D, gridSize: number): GridCellCoord[] {
  const n = Math.max(1, Math.round(gridSize));
  const c0 = pointToGridCell(a, n);
  const c1 = pointToGridCell(b, n);
  if (c0.gx === c1.gx && c0.gy === c1.gy) return [c0];

  const x0 = clamp((a.x / 1000) * n, 0, n - 1e-6);
  const y0 = clamp((a.y / 1000) * n, 0, n - 1e-6);
  const x1 = clamp((b.x / 1000) * n, 0, n - 1e-6);
  const y1 = clamp((b.y / 1000) * n, 0, n - 1e-6);
  const steps = Math.max(
    1,
    Math.ceil(Math.max(Math.abs(x1 - x0), Math.abs(y1 - y0)) * 2),
  );
  const seen = new Set<number>();
  const out: GridCellCoord[] = [];
  for (let s = 0; s <= steps; s++) {
    const t = s / steps;
    const gx = clamp(Math.floor(x0 + (x1 - x0) * t), 0, n - 1);
    const gy = clamp(Math.floor(y0 + (y1 - y0) * t), 0, n - 1);
    const key = gy * n + gx;
    if (!seen.has(key)) {
      seen.add(key);
      out.push({ gx, gy });
    }
  }
  return out;
}

/** Exact integer pixel bounds [x0..x1) x [y0..y1) on a maskSize x maskSize canvas. */
export function gridCellPixelBounds(
  gx: number,
  gy: number,
  gridSize: number,
  maskSize = LAYER_MASK_SIZE,
): { x0: number; y0: number; x1: number; y1: number } {
  const n = Math.max(1, Math.round(gridSize));
  const cx = clamp(gx, 0, n - 1);
  const cy = clamp(gy, 0, n - 1);
  return {
    x0: Math.floor((cx * maskSize) / n),
    y0: Math.floor((cy * maskSize) / n),
    x1: Math.floor(((cx + 1) * maskSize) / n),
    y1: Math.floor(((cy + 1) * maskSize) / n),
  };
}

export type LayerMaskMap = Map<PersonLayerId, Uint8Array>;

export function createLayerMaskMap(
  initialFillLayer?: PersonLayerId,
  maskSize = LAYER_MASK_SIZE,
): LayerMaskMap {
  const map: LayerMaskMap = new Map();
  for (const id of PERSON_LAYER_IDS) {
    const buf = new Uint8Array(maskSize * maskSize);
    if (initialFillLayer === id) buf.fill(255);
    map.set(id, buf);
  }
  return map;
}

export function cloneLayerMaskMap(masks: LayerMaskMap): LayerMaskMap {
  const out: LayerMaskMap = new Map();
  for (const id of PERSON_LAYER_IDS) {
    const src = masks.get(id);
    out.set(id, src ? src.slice() : new Uint8Array(LAYER_MASK_SIZE * LAYER_MASK_SIZE));
  }
  return out;
}

/**
 * Fill or erase grid cells at resolution `gridSize` in `masks`.
 * - 'fill': assigns cells strictly to `targetLayer` (255) and clears other layers (0)
 *   so finer sub-cells carve cleanly out of coarser parent cells.
 * - 'erase': clears cells (0) only on `targetLayer`.
 * Returns the set of layer IDs whose pixel buffers actually changed.
 */
export function applyGridCellsToMasks(
  masks: LayerMaskMap,
  maskSize: number,
  gridSize: number,
  cells: ReadonlyArray<GridCellCoord>,
  targetLayer: PersonLayerId,
  mode: 'fill' | 'erase',
): Set<PersonLayerId> {
  const changed = new Set<PersonLayerId>();
  const targetBuf = masks.get(targetLayer);
  if (!targetBuf || !cells.length) return changed;

  const otherIds = mode === 'fill'
    ? PERSON_LAYER_IDS.filter((id) => id !== targetLayer)
    : [];

  for (const cell of cells) {
    const { x0, y0, x1, y1 } = gridCellPixelBounds(cell.gx, cell.gy, gridSize, maskSize);
    for (let y = y0; y < y1; y++) {
      const row = y * maskSize;
      for (let x = x0; x < x1; x++) {
        const idx = row + x;
        if (mode === 'fill') {
          if (targetBuf[idx] !== 255) {
            targetBuf[idx] = 255;
            changed.add(targetLayer);
          }
          for (const oid of otherIds) {
            const ob = masks.get(oid);
            if (ob && ob[idx] !== 0) {
              ob[idx] = 0;
              changed.add(oid);
            }
          }
        } else if (targetBuf[idx] !== 0) {
          targetBuf[idx] = 0;
          changed.add(targetLayer);
        }
      }
    }
  }
  return changed;
}

/** Fill any pixels currently unassigned across all 12 layers into `background`. */
export function fillUnassignedAsBackground(
  masks: LayerMaskMap,
  maskSize = LAYER_MASK_SIZE,
): { filledPixels: number; changed: boolean } {
  const bg = masks.get('background');
  if (!bg) return { filledPixels: 0, changed: false };
  const total = maskSize * maskSize;
  let filledPixels = 0;
  for (let i = 0; i < total; i++) {
    let covered = false;
    for (const id of PERSON_LAYER_IDS) {
      const buf = masks.get(id);
      if (buf && buf[i] > 0) {
        covered = true;
        break;
      }
    }
    if (!covered) {
      bg[i] = 255;
      filledPixels++;
    }
  }
  return { filledPixels, changed: filledPixels > 0 };
}

/** Combine all non-background layer masks into a binary person alpha buffer. */
export function computePersonAlphaFromMasks(
  masks: LayerMaskMap,
  maskSize = LAYER_MASK_SIZE,
): Uint8Array {
  const out = new Uint8Array(maskSize * maskSize);
  for (const id of PERSON_LAYER_IDS) {
    if (id === 'background') continue;
    const buf = masks.get(id);
    if (!buf) continue;
    for (let i = 0; i < out.length; i++) {
      if (buf[i] > out[i]) out[i] = buf[i];
    }
  }
  return out;
}

export function computeGridCoverageSummary(
  masks: LayerMaskMap,
  maskSize = LAYER_MASK_SIZE,
): { assignedPixels: number; unassignedPixels: number; assignedRatio: number } {
  const total = maskSize * maskSize;
  let assignedPixels = 0;
  for (let i = 0; i < total; i++) {
    for (const id of PERSON_LAYER_IDS) {
      const buf = masks.get(id);
      if (buf && buf[i] > 0) {
        assignedPixels++;
        break;
      }
    }
  }
  const unassignedPixels = total - assignedPixels;
  return {
    assignedPixels,
    unassignedPixels,
    assignedRatio: total > 0 ? assignedPixels / total : 0,
  };
}

function loadImgSrc(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = reject;
    img.src = src;
  });
}

/** Decode all 12 layer masks from an existing PersonLayerPackage into Uint8Arrays. */
export async function decodeLayerMasksFromPackage(
  pkg: PersonLayerPackage,
  maskSize = LAYER_MASK_SIZE,
): Promise<LayerMaskMap> {
  const masks = createLayerMaskMap(undefined, maskSize);
  const canvas = document.createElement('canvas');
  canvas.width = maskSize;
  canvas.height = maskSize;
  const ctx = canvas.getContext('2d')!;
  for (const layer of pkg.layers) {
    const buf = masks.get(layer.id);
    if (!buf) continue;
    if (!layer.maskDataUrl) {
      // Legacy unmasked manual layer: only background starts filled; empty layers stay 0.
      if (pkg.source === 'manual' && layer.id === 'background') buf.fill(255);
      continue;
    }
    try {
      const img = await loadImgSrc(layer.maskDataUrl);
      ctx.clearRect(0, 0, maskSize, maskSize);
      ctx.drawImage(img, 0, 0, maskSize, maskSize);
      const data = ctx.getImageData(0, 0, maskSize, maskSize).data;
      for (let i = 0; i < maskSize * maskSize; i++) {
        buf[i] = data[i * 4 + 3];
      }
    } catch {
      // Keep zero buffer if decode fails
    }
  }
  return masks;
}

/** Bake working mask map back into PersonLayerPackage (re-encoding only changed layers). */
export function commitLayerMasksToPackage(
  pkg: PersonLayerPackage,
  masks: LayerMaskMap,
  changedIds: ReadonlySet<PersonLayerId> | 'all',
  gridSizeUsed?: GridLayerSize,
  squarePortrait?: HTMLCanvasElement | null,
  maskSize = LAYER_MASK_SIZE,
): PersonLayerPackage {
  const total = maskSize * maskSize;
  const nextDetectors = [...(pkg.detectors ?? [])];
  if (gridSizeUsed) {
    const tag = `grid-${gridSizeUsed}x${gridSizeUsed}`;
    if (!nextDetectors.includes(tag)) nextDetectors.push(tag);
  }
  const layers = pkg.layers.map((layer) => {
    const buf = masks.get(layer.id);
    if (!buf) return layer;
    let sum = 0;
    for (let i = 0; i < total; i++) {
      if (buf[i] > 0) sum++;
    }
    const shouldEncode =
      changedIds === 'all' || changedIds.has(layer.id) || !layer.maskDataUrl;
    return {
      ...layer,
      maskDataUrl: shouldEncode ? maskDataUrl(buf, maskSize) : layer.maskDataUrl,
      coverage: sum / total,
    };
  });
  let backgroundFillDataUrl = pkg.backgroundFillDataUrl;
  if (squarePortrait) {
    const personAlpha = computePersonAlphaFromMasks(masks, maskSize);
    backgroundFillDataUrl = makeBackgroundFill(squarePortrait, personAlpha, maskSize);
  }
  return touch({
    ...pkg,
    source: pkg.source === 'manual' ? 'grid' : pkg.source,
    detectors: nextDetectors,
    layers,
    backgroundFillDataUrl,
  });
}

/** Initialize a fresh package ready for coarse-to-fine grid layering (all masks explicit blank). */
export function createBlankGridLayerPackage(
  joints: LayerJoints,
  initialGridSize: GridLayerSize = 8,
  maskSize = LAYER_MASK_SIZE,
): PersonLayerPackage {
  const base = emptyLayerPackage(joints, 'grid');
  base.detectors = [`grid-${initialGridSize}x${initialGridSize}`];
  const emptyPng = maskDataUrl(new Uint8Array(maskSize * maskSize), maskSize);
  return {
    ...base,
    layers: base.layers.map((l) => ({
      ...l,
      maskDataUrl: emptyPng,
      coverage: 0,
    })),
  };
}


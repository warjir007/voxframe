import { useCallback, useEffect, useRef, useState } from 'react';
import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import type { FaceLandmarks } from '../core/types';
import { applyImageCorsPolicy } from '../core/helpers/portraitImage';
import { analyzeHairstyle, type HairMaskAlpha } from './hairReconstruct';
import {
  buildHairFromGroom,
  buildHairPreset,
  generateGroomFromProfile,
  HAIR_PRESETS,
  normToWorld,
  projectOutsideSkull,
  worldToNorm,
  type BuiltHairGroom,
  type HairGroomData,
  type HairGuideStrand,
  type HairHeadBounds,
  type HairPresetId,
  type Vec3Tuple,
} from './hairStrandEngine';
import {
  buildExternalAiHairPrompt,
  compileParametricHair,
  createDefaultHairRecipe,
  exportHairJson,
  parseHairParamFile,
  sanitizeHairRecipe,
  type HairBangStyle,
  type HairBaseStyle,
  type HairFadeType,
  type HairFinishMode,
  type HairHighlightStyle,
  type ParametricHairRecipe,
  type SkullGeometrySpec,
} from './parametricHair';

type GroomTool = 'draw' | 'comb' | 'erase' | 'orbit';

interface Props {
  portraitSrc: string;
  landmarks: FaceLandmarks;
  initialGroom?: HairGroomData | null;
  initialRecipe?: ParametricHairRecipe | null;
  defaultHairColor?: string;
  hairMask?: HairMaskAlpha | null;
  skullSpec?: SkullGeometrySpec | null;
  onApply: (groom: HairGroomData, recipe: ParametricHairRecipe | null) => void;
  onClose: () => void;
}

const STUDIO_TARGET: HairHeadBounds = {
  centerX: 0,
  centerZ: 0,
  minY: -1.0,
  maxY: 1.0,
  width: 1.62,
  height: 2.0,
  depth: 1.72,
};

const QUICK_COLORS = [
  '#1b1716',
  '#2d221c',
  '#4a3225',
  '#6e472f',
  '#8c6239',
  '#b8925a',
  '#7c2d23',
  '#4b5563',
];

const MAX_UNDO = 20;

const isSoftwareGl = (() => {
  try {
    const gl = document.createElement('canvas').getContext('webgl2');
    if (!gl) return true;
    const ext = gl.getExtension('WEBGL_debug_renderer_info');
    const param = ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER;
    const gpu = String(gl.getParameter(param));
    gl.getExtension('WEBGL_lose_context')?.loseContext();
    return /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(gpu);
  } catch {
    return false;
  }
})();

function cloneGroom(g: HairGroomData): HairGroomData {
  return {
    ...g,
    strands: g.strands.map((s) => ({ ...s, points: s.points.map((p) => [p[0], p[1], p[2]] as Vec3Tuple) })),
  };
}

/**
 * Resample a raw pointer polyline into evenly-spaced smooth control points (5..8 pts).
 */
function resampleStrandPoints(raw: Vec3Tuple[], count = 7): Vec3Tuple[] {
  if (raw.length < 2) return raw;
  const dists = [0];
  let total = 0;
  for (let i = 1; i < raw.length; i++) {
    const dx = raw[i][0] - raw[i - 1][0];
    const dy = raw[i][1] - raw[i - 1][1];
    const dz = raw[i][2] - raw[i - 1][2];
    total += Math.sqrt(dx * dx + dy * dy + dz * dz);
    dists.push(total);
  }
  if (total < 0.08) return [raw[0], raw[raw.length - 1]];
  const out: Vec3Tuple[] = [];
  for (let k = 0; k < count; k++) {
    const target = (k / (count - 1)) * total;
    let seg = 1;
    while (seg < dists.length - 1 && dists[seg] < target) seg++;
    const d0 = dists[seg - 1];
    const d1 = dists[seg];
    const f = d1 > d0 ? (target - d0) / (d1 - d0) : 0;
    const a = raw[seg - 1];
    const b = raw[seg];
    out.push(
      projectOutsideSkull([
        a[0] + (b[0] - a[0]) * f,
        a[1] + (b[1] - a[1]) * f,
        a[2] + (b[2] - a[2]) * f,
      ], 1.05),
    );
  }
  return out;
}

/**
 * Build a crisp studio mannequin head textured on the front with the portrait photo
 * so users immediately recognize their subject's face while grooming 3D hair.
 */
function buildStudioHeadMesh(portraitSrc: string): {
  group: THREE.Group;
  dispose: () => void;
} {
  const group = new THREE.Group();
  const rx = STUDIO_TARGET.width * 0.5;
  const ry = STUDIO_TARGET.height * 0.5;
  const rz = STUDIO_TARGET.depth * 0.5;

  // Base smooth skin ellipsoid
  const skinMat = new THREE.MeshStandardMaterial({
    color: '#d9bfa9',
    roughness: 0.78,
    metalness: 0.02,
  });
  const headGeo = new THREE.SphereGeometry(1, 48, 36);
  headGeo.scale(rx, ry, rz);
  const headMesh = new THREE.Mesh(headGeo, skinMat);
  headMesh.name = 'studio-head';
  group.add(headMesh);

  // Subtle neck cylinder for realistic hair-length reference (chin/neck/collarbone)
  const neckGeo = new THREE.CylinderGeometry(rx * 0.42, rx * 0.48, 1.05, 28);
  const neckMesh = new THREE.Mesh(neckGeo, skinMat);
  neckMesh.position.set(0, -1.36, -0.08);
  group.add(neckMesh);

  // Subtle shoulder silhouette so long hair lengths read naturally
  const shoulderGeo = new THREE.CapsuleGeometry(0.46, 1.2, 8, 20);
  shoulderGeo.rotateZ(Math.PI / 2);
  shoulderGeo.scale(1.1, 0.72, 0.65);
  const shoulderMat = new THREE.MeshStandardMaterial({
    color: '#334155',
    roughness: 0.85,
    metalness: 0.05,
  });
  const shoulders = new THREE.Mesh(shoulderGeo, shoulderMat);
  shoulders.position.set(0, -2.02, -0.08);
  group.add(shoulders);

  // Subtle left/right ears for side-lock alignment
  const earGeo = new THREE.SphereGeometry(0.16, 16, 12);
  earGeo.scale(0.48, 1.15, 0.72);
  const earL = new THREE.Mesh(earGeo, skinMat);
  earL.position.set(-rx * 0.99, -0.04, -0.04);
  const earR = new THREE.Mesh(earGeo, skinMat);
  earR.position.set(rx * 0.99, -0.04, -0.04);
  group.add(earL, earR);

  // Project front portrait photo smoothly onto the face front hemisphere (read-only preview)
  let photoTex: THREE.Texture | null = null;
  const img = new Image();
  applyImageCorsPolicy(img, portraitSrc);
  img.onload = () => {
    const faceCanvas = document.createElement('canvas');
    faceCanvas.width = 512;
    faceCanvas.height = 512;
    const fctx = faceCanvas.getContext('2d');
    if (!fctx) return;
    fctx.drawImage(img, 0, 0, 512, 512);
    const tex = new THREE.CanvasTexture(faceCanvas);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.needsUpdate = true;
    photoTex = tex;

    // Sample average skin tint for matching head & neck sides
    const d = fctx.getImageData(210, 230, 92, 92).data;
    let r = 0, g = 0, b = 0, n = 0;
    for (let i = 0; i < d.length; i += 16) {
      r += d[i]; g += d[i + 1]; b += d[i + 2]; n++;
    }
    if (n > 0) {
      skinMat.color.setRGB(r / n / 255, g / n / 255, b / n / 255, THREE.SRGBColorSpace);
    }

    // Soft curved front portrait plane aligned to face proportions
    const fpGeo = new THREE.PlaneGeometry(rx * 1.62, ry * 1.62, 24, 24);
    const pos = fpGeo.attributes.position as THREE.BufferAttribute;
    for (let i = 0; i < pos.count; i++) {
      const px = pos.getX(i);
      const py = pos.getY(i);
      const nx = px / (rx * 1.02);
      const ny = py / (ry * 1.02);
      const r2 = nx * nx + ny * ny;
      const z = rz * Math.sqrt(Math.max(0.06, 1 - Math.min(0.94, r2))) + 0.015;
      pos.setZ(i, z);
    }
    fpGeo.computeVertexNormals();
    const fpMat = new THREE.MeshBasicMaterial({
      map: tex,
      transparent: true,
      opacity: 0.96,
      depthWrite: false,
    });
    // Radial soft alpha mask so portrait blends smoothly into head ellipsoid
    const alphaCanvas = document.createElement('canvas');
    alphaCanvas.width = 256;
    alphaCanvas.height = 256;
    const actx = alphaCanvas.getContext('2d')!;
    const grad = actx.createRadialGradient(128, 128, 60, 128, 128, 124);
    grad.addColorStop(0, 'rgba(255,255,255,1)');
    grad.addColorStop(0.68, 'rgba(255,255,255,0.92)');
    grad.addColorStop(1, 'rgba(0,0,0,0)');
    actx.fillStyle = grad;
    actx.fillRect(0, 0, 256, 256);
    const aTex = new THREE.CanvasTexture(alphaCanvas);
    fpMat.alphaMap = aTex;

    const faceDecal = new THREE.Mesh(fpGeo, fpMat);
    faceDecal.name = 'studio-face-decal';
    faceDecal.renderOrder = 1;
    group.add(faceDecal);
  };
  img.src = portraitSrc;

  return {
    group,
    dispose: () => {
      photoTex?.dispose();
      group.traverse((o) => {
        const m = o as THREE.Mesh;
        if (!m.isMesh) return;
        m.geometry.dispose();
        ([] as THREE.Material[]).concat(m.material).forEach((x) => {
          const b = x as THREE.MeshBasicMaterial;
          b.alphaMap?.dispose();
          x.dispose();
        });
      });
    },
  };
}

export function HairGroomStudioModal({
  portraitSrc,
  landmarks,
  initialGroom,
  initialRecipe,
  defaultHairColor = '#2d221c',
  hairMask,
  skullSpec,
  onApply,
  onClose,
}: Props) {
  const mountRef = useRef<HTMLDivElement>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [groom, setGroom] = useState<HairGroomData>(() => {
    if (initialGroom) return cloneGroom(initialGroom);
    const profile = analyzeHairstyle(landmarks, { mask: hairMask, color: defaultHairColor });
    return generateGroomFromProfile(profile);
  });
  const [recipe, setRecipe] = useState<ParametricHairRecipe | null>(() => initialRecipe ?? null);
  const [inspectorTab, setInspectorTab] = useState<'groom' | 'param'>('groom');
  const [pasteText, setPasteText] = useState('');
  const [copiedPrompt, setCopiedPrompt] = useState(false);
  const groomRef = useRef<HairGroomData>(groom);
  groomRef.current = groom;

  const [tool, setTool] = useState<GroomTool>('draw');
  const toolRef = useRef<GroomTool>(tool);
  toolRef.current = tool;

  const [mirror, setMirror] = useState(true);
  const mirrorRef = useRef(mirror);
  mirrorRef.current = mirror;

  const [refOverlay, setRefOverlay] = useState(true);
  const [refAlpha, setRefAlpha] = useState(0.32);
  const [undoCount, setUndoCount] = useState(0);
  const undoStackRef = useRef<HairGroomData[]>([]);
  const nextIdRef = useRef<number>(
    Math.max(100, ...groom.strands.map((s) => s.id + 1)),
  );
  const [stats, setStats] = useState({ strands: groom.strands.length, cards: 0 });
  const [statusMsg, setStatusMsg] = useState('当前已载入基础发束供参考；点“清空”可从零开始绘制，右键/双指旋转查看 360°');

  const rebuildSceneHairRef = useRef<((g: HairGroomData) => void) | null>(null);
  const resetCameraRef = useRef<((front?: boolean) => void) | null>(null);
  const controlsRef = useRef<OrbitControls | null>(null);

  const pushUndo = useCallback((snapshot: HairGroomData) => {
    undoStackRef.current.push(cloneGroom(snapshot));
    if (undoStackRef.current.length > MAX_UNDO) undoStackRef.current.shift();
    setUndoCount(undoStackRef.current.length);
  }, []);

  const handleUndo = useCallback(() => {
    const prev = undoStackRef.current.pop();
    if (!prev) return;
    setUndoCount(undoStackRef.current.length);
    setGroom(prev);
    setStatusMsg('已撤销上一步发束操作');
  }, []);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.stopPropagation();
        onClose();
      } else if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'z') {
        e.preventDefault();
        handleUndo();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose, handleUndo]);

  // Synchronize React groom edits immediately into the live 3D scene.
  useEffect(() => {
    rebuildSceneHairRef.current?.(groom);
  }, [groom]);

  // Update OrbitControls behavior when switching between Draw/Comb/Erase vs Orbit.
  useEffect(() => {
    const ctrl = controlsRef.current;
    if (!ctrl) return;
    if (tool === 'orbit') {
      ctrl.mouseButtons = {
        LEFT: THREE.MOUSE.ROTATE,
        MIDDLE: THREE.MOUSE.DOLLY,
        RIGHT: THREE.MOUSE.PAN,
      };
      ctrl.touches = {
        ONE: THREE.TOUCH.ROTATE,
        TWO: THREE.TOUCH.DOLLY_PAN,
      };
    } else {
      ctrl.mouseButtons = {
        LEFT: -1 as unknown as THREE.MOUSE,
        MIDDLE: THREE.MOUSE.DOLLY,
        RIGHT: THREE.MOUSE.ROTATE,
      };
      ctrl.touches = {
        ONE: -1 as unknown as THREE.TOUCH,
        TWO: THREE.TOUCH.DOLLY_PAN,
      };
    }
  }, [tool]);

  // Main Three.js grooming viewport lifecycle (initialized once).
  useEffect(() => {
    const host = mountRef.current;
    if (!host) return;
    let dead = false;
    let raf = 0;

    const renderer = new THREE.WebGLRenderer({
      antialias: !isSoftwareGl,
      alpha: false,
      powerPreference: 'high-performance',
    });
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.08;
    renderer.setPixelRatio(isSoftwareGl ? 1 : Math.min(window.devicePixelRatio, 2));
    renderer.setSize(Math.max(1, host.clientWidth), Math.max(1, host.clientHeight));
    host.appendChild(renderer.domElement);

    const scene = new THREE.Scene();
    scene.background = new THREE.Color('#131927');

    // Warm key + cool sky hemisphere + subtle back rim light to show off Kajiya-Kay angel rings!
    scene.add(new THREE.HemisphereLight('#dbeafe', '#334155', 1.45));
    const keyLight = new THREE.DirectionalLight('#fff8ee', 2.0);
    keyLight.position.set(2.4, 3.2, 3.0);
    scene.add(keyLight);
    const rimLight = new THREE.DirectionalLight('#bfdbfe', 1.2);
    rimLight.position.set(-2.5, 2.0, -3.2);
    scene.add(rimLight);

    const camera = new THREE.PerspectiveCamera(
      34,
      Math.max(1, host.clientWidth) / Math.max(1, host.clientHeight),
      0.1,
      50,
    );
    camera.position.set(0, 0.08, 4.9);

    const controls = new OrbitControls(camera, renderer.domElement);
    controls.enableDamping = !isSoftwareGl;
    controls.dampingFactor = 0.08;
    controls.minDistance = 2.0;
    controls.maxDistance = 9.0;
    controls.target.set(0, -0.18, 0);
    controls.mouseButtons = {
      LEFT: -1 as unknown as THREE.MOUSE,
      MIDDLE: THREE.MOUSE.DOLLY,
      RIGHT: THREE.MOUSE.ROTATE,
    };
    controls.touches = {
      ONE: -1 as unknown as THREE.TOUCH,
      TWO: THREE.TOUCH.DOLLY_PAN,
    };
    controls.update();
    controlsRef.current = controls;

    resetCameraRef.current = (front = true) => {
      camera.position.set(front ? 0 : 1.6, 0.08, front ? 4.9 : 4.5);
      controls.target.set(0, -0.18, 0);
      controls.update();
    };

    const head = buildStudioHeadMesh(portraitSrc);
    scene.add(head.group);

    // Invisible raycast proxy ellipsoid slightly larger than the skull for smooth drawing.
    const proxyGeo = new THREE.SphereGeometry(1.07, 32, 24);
    proxyGeo.scale(STUDIO_TARGET.width * 0.5, STUDIO_TARGET.height * 0.5, STUDIO_TARGET.depth * 0.5);
    const proxyMesh = new THREE.Mesh(
      proxyGeo,
      new THREE.MeshBasicMaterial({ visible: false }),
    );
    scene.add(proxyMesh);

    // Live stroke preview ribbon line while dragging.
    const previewGeo = new THREE.BufferGeometry();
    const previewMat = new THREE.LineBasicMaterial({ color: '#fbbf24', depthTest: false });
    const previewLine = new THREE.Line(previewGeo, previewMat);
    previewLine.renderOrder = 10;
    previewLine.visible = false;
    scene.add(previewLine);

    let currentHair: BuiltHairGroom | null = null;
    const maxAniso = renderer.capabilities.getMaxAnisotropy();

    const rebuildHair = (g: HairGroomData) => {
      if (dead) return;
      if (currentHair) {
        currentHair.dispose();
        currentHair = null;
      }
      currentHair = buildHairFromGroom(g, STUDIO_TARGET, { maxAnisotropy: maxAniso });
      scene.add(currentHair.group);
      setStats({ strands: currentHair.strandCount, cards: currentHair.cardCount });
    };
    rebuildSceneHairRef.current = rebuildHair;
    rebuildHair(groomRef.current);

    // Raycasting helpers (pre-allocated, zero GC).
    const raycaster = new THREE.Raycaster();
    const ndc = new THREE.Vector2();
    const camPlane = new THREE.Plane();
    const camDir = new THREE.Vector3();
    const hitPt = new THREE.Vector3();
    const dragPts: Vec3Tuple[] = [];
    let isDragging = false;
    let lastCombWorld = new THREE.Vector3();
    let combUndoSaved = false;
    let eraseUndoSaved = false;

    const getPointerNDC = (e: PointerEvent) => {
      const rect = renderer.domElement.getBoundingClientRect();
      ndc.set(
        ((e.clientX - rect.left) / Math.max(1, rect.width)) * 2 - 1,
        -((e.clientY - rect.top) / Math.max(1, rect.height)) * 2 + 1,
      );
    };

    const raycastGroomPoint = (e: PointerEvent): Vec3Tuple | null => {
      getPointerNDC(e);
      raycaster.setFromCamera(ndc, camera);
      const hits = raycaster.intersectObject(proxyMesh, false);
      if (hits.length > 0) {
        return projectOutsideSkull(worldToNorm(hits[0].point, STUDIO_TARGET), 1.055);
      }
      // Outside the head silhouette (drawing long flowing hair down to shoulders):
      // intersect camera-facing drape plane passing through skull center.
      camera.getWorldDirection(camDir);
      camPlane.setFromNormalAndCoplanarPoint(camDir, new THREE.Vector3(0, 0, 0));
      if (raycaster.ray.intersectPlane(camPlane, hitPt)) {
        const n = worldToNorm(hitPt, STUDIO_TARGET);
        if (Math.abs(n[0]) < 2.2 && n[1] > -2.8 && n[1] < 1.8) {
          return projectOutsideSkull(n, 1.055);
        }
      }
      return null;
    };

    const onPointerDown = (e: PointerEvent) => {
      if (e.button !== 0 || toolRef.current === 'orbit') return;
      renderer.domElement.setPointerCapture(e.pointerId);
      isDragging = true;
      combUndoSaved = false;
      eraseUndoSaved = false;

      if (toolRef.current === 'draw') {
        dragPts.length = 0;
        const p = raycastGroomPoint(e);
        if (p) dragPts.push(p);
        previewLine.visible = true;
      } else if (toolRef.current === 'comb') {
        const p = raycastGroomPoint(e);
        if (p) normToWorld(p, STUDIO_TARGET, lastCombWorld);
      } else if (toolRef.current === 'erase') {
        const p = raycastGroomPoint(e);
        if (p) eraseNear(p);
      }
    };

    const eraseNear = (normPt: Vec3Tuple) => {
      const radiusSq = 0.28 * 0.28;
      const cur = groomRef.current;
      const keep = cur.strands.filter((s) => {
        for (const pt of s.points) {
          const dx = pt[0] - normPt[0];
          const dy = pt[1] - normPt[1];
          const dz = pt[2] - normPt[2];
          if (dx * dx + dy * dy + dz * dz < radiusSq) return false;
        }
        return true;
      });
      if (keep.length < cur.strands.length) {
        if (!eraseUndoSaved) {
          pushUndo(cur);
          eraseUndoSaved = true;
        }
        const next = { ...cur, strands: keep };
        setGroom(next);
        setStatusMsg(`已移除 ${cur.strands.length - keep.length} 束头发`);
      }
    };

    const onPointerMove = (e: PointerEvent) => {
      if (!isDragging || toolRef.current === 'orbit') return;
      const p = raycastGroomPoint(e);
      if (!p) return;

      if (toolRef.current === 'draw') {
        const prev = dragPts[dragPts.length - 1];
        if (!prev || Math.hypot(p[0] - prev[0], p[1] - prev[1], p[2] - prev[2]) > 0.06) {
          dragPts.push(p);
          const linePts = dragPts.map((pt) => normToWorld(pt, STUDIO_TARGET));
          previewGeo.setFromPoints(linePts);
        }
      } else if (toolRef.current === 'comb') {
        const curW = normToWorld(p, STUDIO_TARGET);
        const deltaW = curW.clone().sub(lastCombWorld);
        if (deltaW.lengthSq() < 0.0004) return;
        lastCombWorld.copy(curW);

        const deltaN: Vec3Tuple = [
          (deltaW.x / (STUDIO_TARGET.width * 0.5)) * 0.85,
          (deltaW.y / (STUDIO_TARGET.height * 0.5)) * 0.85,
          (deltaW.z / (STUDIO_TARGET.depth * 0.5)) * 0.85,
        ];
        const radius = 0.52;
        const cur = groomRef.current;
        let touched = false;
        const nextStrands = cur.strands.map((s) => {
          let changed = false;
          const nextPts = s.points.map((pt, idx) => {
            if (idx === 0) return pt; // keep roots anchored cleanly on scalp
            const d = Math.hypot(pt[0] - p[0], pt[1] - p[1], pt[2] - p[2]);
            if (d > radius) return pt;
            const w = (1 - d / radius) * (idx / (s.points.length - 1));
            changed = true;
            return projectOutsideSkull([
              pt[0] + deltaN[0] * w,
              pt[1] + deltaN[1] * w,
              pt[2] + deltaN[2] * w,
            ], 1.045);
          });
          if (!changed) return s;
          touched = true;
          return { ...s, points: nextPts, userDrawn: true };
        });
        if (touched) {
          if (!combUndoSaved) {
            pushUndo(cur);
            combUndoSaved = true;
          }
          setGroom({ ...cur, strands: nextStrands });
        }
      } else if (toolRef.current === 'erase') {
        eraseNear(p);
      }
    };

    const onPointerUp = () => {
      if (!isDragging) return;
      isDragging = false;
      previewLine.visible = false;

      if (toolRef.current === 'draw' && dragPts.length >= 2) {
        const resampled = resampleStrandPoints(dragPts, 7);
        const cur = groomRef.current;
        pushUndo(cur);

        const newStrands: HairGuideStrand[] = [];
        const baseId = nextIdRef.current++;
        newStrands.push({
          id: baseId,
          points: resampled,
          width: 1.0,
          slot: 1,
          layer: 'cutout',
          userDrawn: true,
        });
        // Add mirrored opposite-side lock when L/R Symmetry is active
        if (mirrorRef.current) {
          const avgAbsX = resampled.reduce((sum, pt) => sum + Math.abs(pt[0]), 0) / resampled.length;
          if (avgAbsX > 0.14) {
            newStrands.push({
              id: nextIdRef.current++,
              points: resampled.map((pt) => [-pt[0], pt[1], pt[2]] as Vec3Tuple),
              width: 1.0,
              slot: 1,
              layer: 'cutout',
              userDrawn: true,
            });
          }
        }
        setGroom({ ...cur, strands: [...cur.strands, ...newStrands] });
        setStatusMsg(mirrorRef.current && newStrands.length === 2
          ? '已对称新增 2 束立体发片（含子发束与各向异性光泽）'
          : '已新增 1 束立体发片');
      }
      dragPts.length = 0;
    };

    renderer.domElement.addEventListener('pointerdown', onPointerDown);
    renderer.domElement.addEventListener('pointermove', onPointerMove);
    renderer.domElement.addEventListener('pointerup', onPointerUp);
    renderer.domElement.addEventListener('pointercancel', onPointerUp);

    const ro = new ResizeObserver(() => {
      const w = host.clientWidth;
      const h = host.clientHeight;
      if (!w || !h) return;
      renderer.setSize(w, h);
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
    });
    ro.observe(host);

    const startTime = performance.now() / 1000;
    const renderLoop = () => {
      if (dead) return;
      const t = performance.now() / 1000 - startTime;
      currentHair?.setSway(t);
      controls.update();
      renderer.render(scene, camera);
      if (isSoftwareGl) {
        window.setTimeout(() => { raf = requestAnimationFrame(renderLoop); }, 80);
      } else {
        raf = requestAnimationFrame(renderLoop);
      }
    };
    renderLoop();

    return () => {
      dead = true;
      cancelAnimationFrame(raf);
      ro.disconnect();
      renderer.domElement.removeEventListener('pointerdown', onPointerDown);
      renderer.domElement.removeEventListener('pointermove', onPointerMove);
      renderer.domElement.removeEventListener('pointerup', onPointerUp);
      renderer.domElement.removeEventListener('pointercancel', onPointerUp);
      rebuildSceneHairRef.current = null;
      resetCameraRef.current = null;
      controlsRef.current = null;
      currentHair?.dispose();
      head.dispose();
      proxyGeo.dispose();
      previewGeo.dispose();
      previewMat.dispose();
      controls.dispose();
      renderer.dispose();
      renderer.forceContextLoss();
      renderer.domElement.remove();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [portraitSrc]);

  const applyPreset = (id: HairPresetId) => {
    pushUndo(groom);
    const next = buildHairPreset(id, groom.baseColor);
    setRecipe(null);
    setGroom(next);
    setStatusMsg(`已载入专业预设「${next.presetName}」，可继续手绘或梳理微调`);
  };

  const applyAutoFromPhoto = () => {
    pushUndo(groom);
    const profile = analyzeHairstyle(landmarks, { mask: hairMask, color: groom.baseColor });
    const next = generateGroomFromProfile(profile);
    setRecipe(null);
    setGroom(next);
    setStatusMsg(`已按原图轮廓自动生成「${profile.style}」立体发束，可继续精修`);
  };

  const updateRecipe = (updater: (r: ParametricHairRecipe) => ParametricHairRecipe) => {
    const rawBase = recipe ?? createDefaultHairRecipe(groom.baseColor);
    const ensured = rawBase.zones ? rawBase : sanitizeHairRecipe(rawBase).recipe;
    const nextRecipe = updater(ensured);
    setRecipe(nextRecipe);
    const compiled = compileParametricHair(nextRecipe);
    setGroom(compiled);
  };

  const handleImportText = (raw: string, sourceLabel: string) => {
    try {
      const parsed = parseHairParamFile(raw);
      pushUndo(groom);
      setRecipe(parsed.recipe ?? null);
      setGroom(parsed.groom);
      const warnNote = parsed.warnings.length > 0 ? `（提示：${parsed.warnings[0]}）` : '';
      setStatusMsg(`已从${sourceLabel}导入「${parsed.label}」${warnNote}`);
    } catch (err) {
      setStatusMsg(`导入失败：${(err as Error).message}`);
    }
  };

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => handleImportText(String(reader.result ?? ''), file.name);
    reader.onerror = () => setStatusMsg('读取文件失败，请确认是 UTF-8 JSON 文本文件');
    reader.readAsText(file);
  };

  const handleExportJson = () => {
    const json = exportHairJson(groom, recipe);
    const blob = new Blob([json], { type: 'application/json;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${(recipe?.meta?.name ?? groom.presetName ?? 'hairstyle').replace(/[^\w\u4e00-\u9fa5-]+/g, '_')}.hair.json`;
    a.click();
    URL.revokeObjectURL(url);
    setStatusMsg('已导出参数化发型 JSON 文件');
  };

  const handleCopyPrompt = async () => {
    const promptText = buildExternalAiHairPrompt(skullSpec);
    try {
      await navigator.clipboard.writeText(promptText);
      setCopiedPrompt(true);
      setStatusMsg('已复制含头颅几何参数的 v2 AI 提示词，发给任意带图 AI 即可生成 JSON');
      window.setTimeout(() => setCopiedPrompt(false), 2200);
    } catch {
      setPasteText(promptText);
      setStatusMsg('剪贴板受限，已将含头颅参数的 AI 提示词填入下方文本框供手动复制');
    }
  };

  const sampleColorFromPhoto = () => {
    const img = new Image();
    applyImageCorsPolicy(img, portraitSrc);
    img.onload = () => {
      const c = document.createElement('canvas');
      c.width = 128;
      c.height = 128;
      const ctx = c.getContext('2d', { willReadFrequently: true });
      if (!ctx) return;
      ctx.drawImage(img, 0, 0, 128, 128);
      // Sample upper crown strip where hair sits
      const data = ctx.getImageData(32, 6, 64, 24).data;
      let r = 0, g = 0, b = 0, n = 0;
      for (let i = 0; i < data.length; i += 4) {
        if (data[i + 3] < 200) continue;
        // Prefer darker/rich hair pixels over bright background sky
        const lum = 0.299 * data[i] + 0.587 * data[i + 1] + 0.114 * data[i + 2];
        if (lum > 215) continue;
        r += data[i]; g += data[i + 1]; b += data[i + 2]; n++;
      }
      if (n < 10) return;
      const hx = (v: number) => Math.max(0, Math.min(255, Math.round(v / n))).toString(16).padStart(2, '0');
      const hex = `#${hx(r)}${hx(g)}${hx(b)}`;
      setGroom((prev) => ({ ...prev, baseColor: hex }));
      setStatusMsg(`已从原图吸取发色 ${hex}`);
    };
    img.src = portraitSrc;
  };

  const handleClear = () => {
    pushUndo(groom);
    setGroom((prev) => ({ ...prev, strands: [] }));
    setStatusMsg('已清空发束，请拖动绘制或点击预设快速开始');
  };

  const toolBtn = (id: GroomTool, label: string, hintTitle: string) => (
    <button
      key={id}
      type="button"
      aria-pressed={tool === id}
      title={hintTitle}
      onClick={() => setTool(id)}
      className={`min-h-9 flex-1 rounded-lg px-2 text-xs font-semibold transition-colors ${
        tool === id
          ? 'bg-amber-500 text-slate-950'
          : 'bg-slate-800 text-slate-200 hover:bg-slate-700'
      }`}
    >
      {label}
    </button>
  );

  return (
    <div
      className="fixed inset-0 z-[160] flex items-center justify-center bg-slate-950/92 p-2 sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-label="专业 3D 发型梳理工作室"
    >
      <div className="flex h-[94dvh] w-full max-w-5xl flex-col overflow-hidden rounded-2xl border border-slate-700 bg-slate-900 text-slate-100 shadow-2xl">
        {/* Top bar */}
        <header className="flex shrink-0 items-center justify-between gap-3 border-b border-slate-800 px-4 py-2.5">
          <div className="min-w-0">
            <div className="flex items-center gap-2">
              <h3 className="truncate text-sm font-bold sm:text-base">专业 3D 发束造型室</h3>
              <span className="shrink-0 rounded-md bg-amber-500/15 px-2 py-0.5 text-[11px] font-medium tabular-nums text-amber-300">
                {stats.strands} 导引束 · {stats.cards} 发片
              </span>
            </div>
            <p className="truncate text-[11px] text-slate-400">{statusMsg}</p>
          </div>
          <div className="flex shrink-0 items-center gap-2">
            <button
              type="button"
              onClick={() => resetCameraRef.current?.(true)}
              className="rounded-lg bg-slate-800 px-2.5 py-1.5 text-xs font-semibold text-slate-200 hover:bg-slate-700"
            >
              正视图
            </button>
            <button
              type="button"
              onClick={() => resetCameraRef.current?.(false)}
              className="hidden rounded-lg bg-slate-800 px-2.5 py-1.5 text-xs font-semibold text-slate-200 hover:bg-slate-700 sm:inline-flex"
            >
              侧视图
            </button>
            <button
              type="button"
              onClick={onClose}
              aria-label="关闭造型室"
              className="grid h-8 w-8 place-items-center rounded-full bg-slate-800 text-lg text-slate-200 hover:bg-slate-700"
            >
              ×
            </button>
          </div>
        </header>

        {/* Main split: 3D grooming canvas + inspector */}
        <div className="flex min-h-0 flex-1 flex-col md:flex-row">
          {/* Isolated WebGL viewport */}
          <div className="relative min-h-[300px] flex-1 overflow-hidden bg-[#131927]">
            <div ref={mountRef} className="absolute inset-0 touch-none" />
            {/* Optional ghosted original portrait overlay for front tracing reference */}
            {refOverlay && (
              <img
                src={portraitSrc}
                alt=""
                aria-hidden="true"
                className="pointer-events-none absolute top-1/2 left-1/2 h-[66%] w-auto -translate-x-1/2 -translate-y-[53%] select-none object-contain"
                style={{ opacity: refAlpha }}
              />
            )}
            {/* Compact viewport hint bar (solid rgba, zero backdrop-blur over WebGL) */}
            <div className="pointer-events-none absolute bottom-2.5 left-1/2 -translate-x-1/2 rounded-full bg-slate-950/82 px-3 py-1 text-[11px] text-slate-300">
              {tool === 'draw' && '左键拖动画出发束 · 右键拖动旋转视角 · 滚轮缩放'}
              {tool === 'comb' && '左键拖动梳理发束走向 · 右键旋转视角'}
              {tool === 'erase' && '左键点击或划过要删除的发束'}
              {tool === 'orbit' && '拖动 360° 自由检查发型侧面与后脑勺'}
            </div>
          </div>

          {/* Right grooming inspector */}
          <aside className="flex max-h-[44dvh] w-full shrink-0 flex-col gap-2.5 overflow-y-auto border-t border-slate-800 bg-slate-900 p-3 text-xs md:max-h-none md:w-72 md:border-t-0 md:border-l">
            {/* Inspector mode tabs */}
            <div className="grid grid-cols-2 gap-1 rounded-lg bg-slate-950/70 p-1">
              <button
                type="button"
                aria-pressed={inspectorTab === 'groom'}
                onClick={() => setInspectorTab('groom')}
                className={`min-h-8 rounded-md text-xs font-semibold transition-colors ${
                  inspectorTab === 'groom' ? 'bg-amber-500 text-slate-950' : 'text-slate-300 hover:bg-slate-800'
                }`}
              >
                造型工具
              </button>
              <button
                type="button"
                aria-pressed={inspectorTab === 'param'}
                onClick={() => setInspectorTab('param')}
                className={`min-h-8 rounded-md text-xs font-semibold transition-colors ${
                  inspectorTab === 'param' ? 'bg-sky-500 text-slate-950' : 'text-slate-300 hover:bg-slate-800'
                }`}
              >
                AI 参数 / 导入
              </button>
            </div>

            <input
              ref={fileInputRef}
              type="file"
              accept=".json,.txt,application/json"
              className="sr-only"
              onChange={handleFileChange}
            />

            {inspectorTab === 'param' ? (
              <div className="flex flex-col gap-2.5">
                <div className="grid grid-cols-2 gap-1.5">
                  <button
                    type="button"
                    onClick={() => fileInputRef.current?.click()}
                    className="min-h-9 rounded-lg bg-sky-500/20 px-2 font-semibold text-sky-200 border border-sky-500/40 hover:bg-sky-500/30"
                  >
                    导入 JSON 文件
                  </button>
                  <button
                    type="button"
                    onClick={handleExportJson}
                    className="min-h-9 rounded-lg bg-slate-800 px-2 font-semibold text-slate-200 hover:bg-slate-700"
                  >
                    导出 JSON
                  </button>
                </div>

                <button
                  type="button"
                  onClick={handleCopyPrompt}
                  className="min-h-9 rounded-lg bg-amber-500/20 px-2.5 font-semibold text-amber-200 border border-amber-500/40 hover:bg-amber-500/30"
                >
                  {copiedPrompt ? '已复制 v2 提示词 ✓' : '复制 AI 提示词（含头颅参数）'}
                </button>

                {skullSpec && (
                  <div className="flex items-center justify-between gap-2 rounded-lg border border-slate-700/70 bg-slate-950/70 px-2.5 py-1.5 text-[10px] tabular-nums text-slate-300">
                    <span>
                      头颅比例 W:H:D {skullSpec.aspectRatios.widthToHeight.toFixed(2)}:1.00:{skullSpec.aspectRatios.depthToHeight.toFixed(2)}
                    </span>
                    <span className="text-sky-300">
                      发际线 {skullSpec.normalizedAnchors.hairlineY.toFixed(2)}
                    </span>
                  </div>
                )}

                <div>
                  <div className="mb-1 text-[11px] font-semibold text-slate-400">
                    直接粘贴 AI 输出的 v2 / v1 JSON 生成
                  </div>
                  <textarea
                    rows={4}
                    value={pasteText}
                    onChange={(e) => setPasteText(e.target.value)}
                    placeholder='支持直接粘贴含 ```json 代码块的回复...'
                    className="w-full resize-none rounded-lg border border-slate-700 bg-slate-950 p-2 font-mono text-[11px] text-slate-200 placeholder:text-slate-500 focus:border-sky-500 focus:outline-none"
                  />
                  <button
                    type="button"
                    disabled={!pasteText.trim()}
                    onClick={() => handleImportText(pasteText, '粘贴文本')}
                    className="mt-1 min-h-8 w-full rounded-lg bg-sky-500 font-bold text-slate-950 hover:bg-sky-400 disabled:opacity-40"
                  >
                    解析生成 3D 头发
                  </button>
                </div>

                <div className="flex flex-col gap-1.5 rounded-lg border border-slate-800 bg-slate-800/40 p-2">
                  <div className="text-[11px] font-semibold text-slate-300">
                    v2 分区高精度调节（即时重编译）
                  </div>
                  {(() => {
                    const base = recipe ?? createDefaultHairRecipe(groom.baseColor);
                    const r = base.zones ? base : sanitizeHairRecipe(base).recipe;
                    const z = r.zones!;
                    const finishMode: HairFinishMode = r.finish?.mode ?? 'matte';
                    const fadeType: HairFadeType = r.fade?.type ?? 'none';
                    const hlStyle: HairHighlightStyle = r.palette.highlightStyle ?? 'none';
                    return (
                      <>
                        <label className="flex items-center justify-between gap-2">
                          <span className="text-slate-400">基础发型</span>
                          <select
                            value={r.shape.baseStyle}
                            onChange={(e) => updateRecipe((cur) => ({
                              ...cur,
                              shape: { ...cur.shape, baseStyle: e.target.value as HairBaseStyle },
                            }))}
                            className="rounded bg-slate-950 px-2 py-1 text-[11px] text-slate-100 border border-slate-700"
                          >
                            <option value="mens-short">mens-short 男士短发</option>
                            <option value="crew-cut">crew-cut 美式寸头</option>
                            <option value="side-part">side-part 商务侧分</option>
                            <option value="textured-crop">textured-crop 微分碎盖</option>
                            <option value="comma-hair">comma-hair 韩式逗号</option>
                            <option value="slick-back">slick-back 复古背头</option>
                            <option value="wolf-cut">wolf-cut 狼尾碎剪</option>
                            <option value="hime-cut">hime-cut 公主切</option>
                            <option value="straight">straight 直发</option>
                            <option value="wavy">wavy 波浪</option>
                            <option value="curly">curly 卷发</option>
                            <option value="bob">bob 波波头</option>
                            <option value="layered">layered 层次发</option>
                            <option value="short-crop">short-crop 短碎发</option>
                            <option value="pixie">pixie 精灵短发</option>
                            <option value="ponytail">ponytail 马尾</option>
                            <option value="bun">bun 丸子头</option>
                            <option value="twintails">twintails 双马尾</option>
                            <option value="afro">afro 爆炸卷</option>
                          </select>
                        </label>
                        <label className="flex items-center justify-between gap-2">
                          <span className="text-slate-400">质感模式</span>
                          <select
                            value={finishMode}
                            onChange={(e) => {
                              const mode = e.target.value as HairFinishMode;
                              const sheen = mode === 'matte' ? 0.24 : mode === 'natural' ? 0.40 : mode === 'silky' ? 0.62 : 0.92;
                              updateRecipe((cur) => ({
                                ...cur,
                                finish: { ...(cur.finish ?? { mode }), mode },
                                palette: { ...cur.palette, sheen },
                              }));
                            }}
                            className="rounded bg-slate-950 px-2 py-1 text-[11px] text-slate-100 border border-slate-700"
                          >
                            <option value="matte">干爽哑光 matte</option>
                            <option value="natural">自然柔和 natural</option>
                            <option value="silky">柔顺丝滑 silky</option>
                            <option value="wet">油头湿感 wet</option>
                          </select>
                        </label>
                        <label className="flex items-center justify-between gap-2">
                          <span className="text-slate-400">两侧渐层</span>
                          <select
                            value={fadeType}
                            onChange={(e) => {
                              const type = e.target.value as HairFadeType;
                              const fVal = type === 'undercut' ? 0.92 : type === 'high' ? 0.85 : type === 'mid' ? 0.72 : type === 'low' ? 0.48 : type === 'taper' ? 0.35 : 0;
                              updateRecipe((cur) => ({
                                ...cur,
                                fade: { ...(cur.fade ?? { type, blendHeight: 0.08, baseLength: 0.05 }), type },
                                zones: {
                                  ...cur.zones!,
                                  leftSide: { ...cur.zones!.leftSide, fade: fVal },
                                  rightSide: { ...cur.zones!.rightSide, fade: fVal },
                                  back: { ...cur.zones!.back, fade: fVal * 0.9 },
                                },
                              }));
                            }}
                            className="rounded bg-slate-950 px-2 py-1 text-[11px] text-slate-100 border border-slate-700"
                          >
                            <option value="none">无渐层 none</option>
                            <option value="taper">自然收边 taper</option>
                            <option value="low">低渐层 low</option>
                            <option value="mid">中渐层 mid</option>
                            <option value="high">高渐层 high</option>
                            <option value="undercut">铲青掏空 undercut</option>
                          </select>
                        </label>
                        <label className="flex items-center justify-between gap-2">
                          <span className="text-slate-400">挑染样式</span>
                          <select
                            value={hlStyle}
                            onChange={(e) => updateRecipe((cur) => ({
                              ...cur,
                              palette: {
                                ...cur.palette,
                                highlightStyle: e.target.value as HairHighlightStyle,
                                highlightMix: e.target.value === 'none' ? 0 : Math.max(0.22, cur.palette.highlightMix ?? 0.25),
                                highlightColor: cur.palette.highlightColor ?? '#9b7b56',
                              },
                            }))}
                            className="rounded bg-slate-950 px-2 py-1 text-[11px] text-slate-100 border border-slate-700"
                          >
                            <option value="none">纯色 none</option>
                            <option value="balayage">渐层挑染 balayage</option>
                            <option value="babylights">细碎高光 babylights</option>
                            <option value="chunky">块状挑染 chunky</option>
                            <option value="inner">挂耳染 inner</option>
                            <option value="money-piece">脸周挑染 money-piece</option>
                          </select>
                        </label>
                        <label className="flex items-center justify-between gap-2">
                          <span className="text-slate-400">刘海样式</span>
                          <select
                            value={z.front.style}
                            onChange={(e) => {
                              const style = e.target.value as HairBangStyle;
                              updateRecipe((cur) => ({
                                ...cur,
                                bangs: { ...cur.bangs, style },
                                zones: { ...cur.zones!, front: { ...cur.zones!.front, style } },
                              }));
                            }}
                            className="rounded bg-slate-950 px-2 py-1 text-[11px] text-slate-100 border border-slate-700"
                          >
                            <option value="none">无刘海</option>
                            <option value="buzz">寸头短额 buzz</option>
                            <option value="comma">韩式逗号 comma</option>
                            <option value="pompadour">背头飞机 pompadour</option>
                            <option value="curtain">八字刘海</option>
                            <option value="air">空气刘海</option>
                            <option value="wispy">碎刘海</option>
                            <option value="full">齐刘海</option>
                            <option value="side-swept">斜刘海</option>
                            <option value="choppy">眉上碎盖</option>
                          </select>
                        </label>
                        <label className="flex items-center gap-2">
                          <span className="w-12 shrink-0 text-slate-300">顶发长</span>
                          <input type="range" min={0.04} max={1.8} step={0.04} value={z.top.length}
                            onChange={(e) => updateRecipe((cur) => ({ ...cur, zones: { ...cur.zones!, top: { ...cur.zones!.top, length: Number(e.target.value) } } }))}
                            className="h-5 min-w-0 flex-1 accent-sky-400" />
                          <span className="w-9 text-right tabular-nums text-slate-400">{z.top.length.toFixed(2)}</span>
                        </label>
                        <label className="flex items-center gap-2">
                          <span className="w-12 shrink-0 text-slate-300">顶仰角</span>
                          <input type="range" min={-1} max={1} step={0.05} value={z.top.sweepPitch}
                            onChange={(e) => updateRecipe((cur) => ({ ...cur, zones: { ...cur.zones!, top: { ...cur.zones!.top, sweepPitch: Number(e.target.value) } } }))}
                            className="h-5 min-w-0 flex-1 accent-sky-400" />
                          <span className="w-9 text-right tabular-nums text-slate-400">{z.top.sweepPitch.toFixed(2)}</span>
                        </label>
                        <label className="flex items-center gap-2">
                          <span className="w-12 shrink-0 text-slate-300">顶方向</span>
                          <input type="range" min={-180} max={180} step={5} value={z.top.sweepAzimuthDeg}
                            onChange={(e) => updateRecipe((cur) => ({ ...cur, zones: { ...cur.zones!, top: { ...cur.zones!.top, sweepAzimuthDeg: Number(e.target.value) } } }))}
                            className="h-5 min-w-0 flex-1 accent-sky-400" />
                          <span className="w-9 text-right tabular-nums text-slate-400">{Math.round(z.top.sweepAzimuthDeg)}°</span>
                        </label>
                        <label className="flex items-center gap-2">
                          <span className="w-12 shrink-0 text-slate-300">两侧Fade</span>
                          <input type="range" min={0} max={1} step={0.04} value={z.leftSide.fade}
                            onChange={(e) => {
                              const v = Number(e.target.value);
                              updateRecipe((cur) => ({
                                ...cur,
                                zones: {
                                  ...cur.zones!,
                                  leftSide: { ...cur.zones!.leftSide, fade: v },
                                  rightSide: { ...cur.zones!.rightSide, fade: v },
                                },
                              }));
                            }}
                            className="h-5 min-w-0 flex-1 accent-sky-400" />
                          <span className="w-9 text-right tabular-nums text-slate-400">{z.leftSide.fade.toFixed(2)}</span>
                        </label>
                        <label className="flex items-center gap-2">
                          <span className="w-12 shrink-0 text-slate-300">刘海长</span>
                          <input type="range" min={0} max={1.25} step={0.04} value={z.front.length}
                            onChange={(e) => {
                              const v = Number(e.target.value);
                              updateRecipe((cur) => ({
                                ...cur,
                                bangs: { ...cur.bangs, length: Math.min(1, v) },
                                zones: { ...cur.zones!, front: { ...cur.zones!.front, length: v } },
                              }));
                            }}
                            className="h-5 min-w-0 flex-1 accent-sky-400" />
                          <span className="w-9 text-right tabular-nums text-slate-400">{z.front.length.toFixed(2)}</span>
                        </label>
                        <label className="flex items-center gap-2">
                          <span className="w-12 shrink-0 text-slate-300">逗号弯</span>
                          <input type="range" min={-1} max={1} step={0.05} value={z.front.commaCurve}
                            onChange={(e) => updateRecipe((cur) => ({ ...cur, zones: { ...cur.zones!, front: { ...cur.zones!.front, commaCurve: Number(e.target.value) } } }))}
                            className="h-5 min-w-0 flex-1 accent-sky-400" />
                          <span className="w-9 text-right tabular-nums text-slate-400">{z.front.commaCurve.toFixed(2)}</span>
                        </label>
                        <label className="flex items-center gap-2">
                          <span className="w-12 shrink-0 text-slate-300">中缝宽</span>
                          <input type="range" min={0} max={1} step={0.04} value={z.front.splitRatio}
                            onChange={(e) => updateRecipe((cur) => ({ ...cur, zones: { ...cur.zones!, front: { ...cur.zones!.front, splitRatio: Number(e.target.value) } } }))}
                            className="h-5 min-w-0 flex-1 accent-sky-400" />
                          <span className="w-9 text-right tabular-nums text-slate-400">{z.front.splitRatio.toFixed(2)}</span>
                        </label>
                        <label className="flex items-center gap-2">
                          <span className="w-12 shrink-0 text-slate-300">左鬓长</span>
                          <input type="range" min={-0.35} max={2.2} step={0.05} value={z.leftSide.length}
                            onChange={(e) => {
                              const v = Number(e.target.value);
                              updateRecipe((cur) => ({
                                ...cur,
                                sides: { ...cur.sides, leftLength: v },
                                zones: { ...cur.zones!, leftSide: { ...cur.zones!.leftSide, length: v } },
                              }));
                            }}
                            className="h-5 min-w-0 flex-1 accent-sky-400" />
                          <span className="w-9 text-right tabular-nums text-slate-400">{z.leftSide.length.toFixed(2)}</span>
                        </label>
                        <label className="flex items-center gap-2">
                          <span className="w-12 shrink-0 text-slate-300">右鬓长</span>
                          <input type="range" min={-0.35} max={2.2} step={0.05} value={z.rightSide.length}
                            onChange={(e) => {
                              const v = Number(e.target.value);
                              updateRecipe((cur) => ({
                                ...cur,
                                sides: { ...cur.sides, rightLength: v },
                                zones: { ...cur.zones!, rightSide: { ...cur.zones!.rightSide, length: v } },
                              }));
                            }}
                            className="h-5 min-w-0 flex-1 accent-sky-400" />
                          <span className="w-9 text-right tabular-nums text-slate-400">{z.rightSide.length.toFixed(2)}</span>
                        </label>
                        <label className="flex items-center gap-2">
                          <span className="w-12 shrink-0 text-slate-300">后发长</span>
                          <input type="range" min={-0.45} max={2.5} step={0.05} value={z.back.length}
                            onChange={(e) => {
                              const v = Number(e.target.value);
                              updateRecipe((cur) => ({
                                ...cur,
                                back: { ...cur.back, length: v },
                                zones: { ...cur.zones!, back: { ...cur.zones!.back, length: v } },
                              }));
                            }}
                            className="h-5 min-w-0 flex-1 accent-sky-400" />
                          <span className="w-9 text-right tabular-nums text-slate-400">{z.back.length.toFixed(2)}</span>
                        </label>
                        <label className="flex items-center gap-2">
                          <span className="w-12 shrink-0 text-slate-300">尾卷向</span>
                          <input type="range" min={-0.45} max={0.45} step={0.03} value={z.back.endCurl}
                            onChange={(e) => {
                              const v = Number(e.target.value);
                              updateRecipe((cur) => ({
                                ...cur,
                                shape: { ...cur.shape, endCurl: v },
                                zones: { ...cur.zones!, back: { ...cur.zones!.back, endCurl: v } },
                              }));
                            }}
                            className="h-5 min-w-0 flex-1 accent-sky-400" />
                          <span className="w-9 text-right tabular-nums text-slate-400">{z.back.endCurl.toFixed(2)}</span>
                        </label>
                        <label className="flex items-center gap-2">
                          <span className="w-12 shrink-0 text-slate-300">花白比</span>
                          <input type="range" min={0} max={0.65} step={0.02} value={r.palette.saltPepper ?? 0}
                            onChange={(e) => updateRecipe((cur) => ({
                              ...cur,
                              palette: { ...cur.palette, saltPepper: Number(e.target.value) },
                            }))}
                            className="h-5 min-w-0 flex-1 accent-sky-400" />
                          <span className="w-9 text-right tabular-nums text-slate-400">{(r.palette.saltPepper ?? 0).toFixed(2)}</span>
                        </label>
                      </>
                    );
                  })()}
                </div>
              </div>
            ) : (
            <>
            {/* Grooming tools */}
            <div>
              <div className="mb-1.5 text-[11px] font-semibold text-slate-400">造型工具</div>
              <div className="grid grid-cols-2 gap-1.5">
                {toolBtn('draw', '绘发束', '在 3D 头部绘制立体发片')}
                {toolBtn('comb', '梳理', '推动弯曲已有发束走向')}
                {toolBtn('erase', '擦除', '删除指定区域的发束')}
                {toolBtn('orbit', '旋转视角', '360° 旋转检查发型')}
              </div>
              <div className="mt-1.5 flex items-center gap-2">
                <label className="flex min-h-8 flex-1 cursor-pointer items-center gap-1.5 rounded-lg bg-slate-800/80 px-2 text-slate-200">
                  <input
                    type="checkbox"
                    checked={mirror}
                    onChange={(e) => setMirror(e.target.checked)}
                    className="h-3.5 w-3.5 accent-amber-500"
                  />
                  <span>左右对称绘制</span>
                </label>
                <button
                  type="button"
                  disabled={undoCount === 0}
                  onClick={handleUndo}
                  className="min-h-8 rounded-lg bg-slate-800 px-2.5 font-semibold text-slate-200 hover:bg-slate-700 disabled:opacity-40"
                >
                  撤销
                </button>
                <button
                  type="button"
                  onClick={handleClear}
                  className="min-h-8 rounded-lg bg-slate-800 px-2.5 font-semibold text-slate-200 hover:bg-slate-700"
                >
                  清空
                </button>
              </div>
            </div>

            {/* Reference photo overlay */}
            <div className="rounded-lg border border-slate-800 bg-slate-800/45 p-2">
              <div className="flex items-center justify-between gap-2">
                <label className="flex cursor-pointer items-center gap-1.5 text-slate-200">
                  <input
                    type="checkbox"
                    checked={refOverlay}
                    onChange={(e) => setRefOverlay(e.target.checked)}
                    className="h-3.5 w-3.5 accent-sky-500"
                  />
                  <span>原图临摹参考层</span>
                </label>
                <span className="tabular-nums text-[11px] text-slate-400">
                  {Math.round(refAlpha * 100)}%
                </span>
              </div>
              {refOverlay && (
                <input
                  type="range"
                  min={0.1}
                  max={0.75}
                  step={0.05}
                  value={refAlpha}
                  onChange={(e) => setRefAlpha(Number(e.target.value))}
                  className="mt-1 h-6 w-full accent-sky-500"
                />
              )}
            </div>

            {/* Professional hairstyle presets (separated into Men's dry/matte vs Women's) */}
            <div>
              <div className="mb-1.5 flex items-center justify-between">
                <span className="text-[11px] font-semibold text-slate-400">专业发型预设</span>
                <button
                  type="button"
                  onClick={applyAutoFromPhoto}
                  className="rounded-md bg-amber-500/20 px-2 py-0.5 text-[11px] font-semibold text-amber-300 hover:bg-amber-500/30"
                >
                  按照片生成
                </button>
              </div>
              <div className="mb-1 text-[10px] font-medium text-sky-300">男士干爽哑光</div>
              <div className="mb-2 grid grid-cols-3 gap-1.5">
                {HAIR_PRESETS.filter((p) => p.group === 'male').map((p) => (
                  <button
                    key={p.id}
                    type="button"
                    title={p.desc}
                    onClick={() => applyPreset(p.id)}
                    className="min-h-8 rounded-lg border border-sky-500/30 bg-slate-800 px-1.5 text-[11px] font-semibold text-slate-100 hover:border-sky-400 hover:bg-slate-700"
                  >
                    {p.label}
                  </button>
                ))}
              </div>
              <div className="mb-1 text-[10px] font-medium text-amber-300">女士发型</div>
              <div className="grid grid-cols-3 gap-1.5">
                {HAIR_PRESETS.filter((p) => p.group === 'female').map((p) => (
                  <button
                    key={p.id}
                    type="button"
                    title={p.desc}
                    onClick={() => applyPreset(p.id)}
                    className="min-h-8 rounded-lg border border-slate-700 bg-slate-800 px-1.5 text-[11px] font-semibold text-slate-200 hover:border-amber-500/60 hover:bg-slate-700"
                  >
                    {p.label}
                  </button>
                ))}
              </div>
            </div>

            {/* Color controls */}
            <div>
              <div className="mb-1 flex items-center justify-between">
                <span className="text-[11px] font-semibold text-slate-400">发色与取色</span>
                <button
                  type="button"
                  onClick={sampleColorFromPhoto}
                  className="text-[11px] font-medium text-sky-300 hover:text-sky-200"
                >
                  吸取原图发色
                </button>
              </div>
              <div className="flex items-center gap-1.5">
                <input
                  type="color"
                  value={groom.baseColor}
                  aria-label="主发色"
                  onChange={(e) => setGroom((prev) => ({ ...prev, baseColor: e.target.value }))}
                  className="h-7 w-9 shrink-0 cursor-pointer rounded border border-slate-600 bg-transparent"
                />
                <div className="flex flex-1 flex-wrap gap-1">
                  {QUICK_COLORS.map((c) => (
                    <button
                      key={c}
                      type="button"
                      aria-label={`选择发色 ${c}`}
                      onClick={() => setGroom((prev) => ({ ...prev, baseColor: c }))}
                      className={`h-5 w-5 rounded-full border ${
                        groom.baseColor.toLowerCase() === c.toLowerCase()
                          ? 'border-amber-400 ring-1 ring-amber-400'
                          : 'border-slate-600'
                      }`}
                      style={{ backgroundColor: c }}
                    />
                  ))}
                </div>
              </div>
            </div>

            {/* Strand & anisotropic shader parameters */}
            <div className="flex flex-col gap-1">
              <div className="text-[11px] font-semibold text-slate-400">发丝与材质参数</div>
              <label className="flex items-center gap-2">
                <span className="w-12 shrink-0 text-slate-300">光泽度</span>
                <input
                  type="range" min={0.1} max={1.5} step={0.05} value={groom.sheen}
                  onChange={(e) => setGroom((prev) => ({ ...prev, sheen: Number(e.target.value) }))}
                  className="h-6 min-w-0 flex-1 accent-amber-500"
                />
                <span className="w-8 text-right tabular-nums text-slate-400">{groom.sheen.toFixed(2)}</span>
              </label>
              <label className="flex items-center gap-2">
                <span className="w-12 shrink-0 text-slate-300">发束宽</span>
                <input
                  type="range" min={0.5} max={1.7} step={0.05} value={groom.cardWidth}
                  onChange={(e) => setGroom((prev) => ({ ...prev, cardWidth: Number(e.target.value) }))}
                  className="h-6 min-w-0 flex-1 accent-amber-500"
                />
                <span className="w-8 text-right tabular-nums text-slate-400">{groom.cardWidth.toFixed(2)}</span>
              </label>
              <label className="flex items-center gap-2">
                <span className="w-12 shrink-0 text-slate-300">子发束</span>
                <input
                  type="range" min={0} max={5} step={1} value={groom.clumpDensity}
                  onChange={(e) => setGroom((prev) => ({ ...prev, clumpDensity: Number(e.target.value) }))}
                  className="h-6 min-w-0 flex-1 accent-amber-500"
                />
                <span className="w-8 text-right tabular-nums text-slate-400">{groom.clumpDensity}</span>
              </label>
              <label className="flex items-center gap-2">
                <span className="w-12 shrink-0 text-slate-300">蓬松度</span>
                <input
                  type="range" min={0} max={0.32} step={0.01} value={groom.volume}
                  onChange={(e) => setGroom((prev) => ({ ...prev, volume: Number(e.target.value) }))}
                  className="h-6 min-w-0 flex-1 accent-amber-500"
                />
                <span className="w-8 text-right tabular-nums text-slate-400">{groom.volume.toFixed(2)}</span>
              </label>
              <label className="flex items-center gap-2">
                <span className="w-12 shrink-0 text-slate-300">卷曲度</span>
                <input
                  type="range" min={0} max={1.4} step={0.05} value={groom.wave}
                  onChange={(e) => setGroom((prev) => ({ ...prev, wave: Number(e.target.value) }))}
                  className="h-6 min-w-0 flex-1 accent-amber-500"
                />
                <span className="w-8 text-right tabular-nums text-slate-400">{groom.wave.toFixed(2)}</span>
              </label>
              <label className="mt-0.5 flex cursor-pointer items-center gap-1.5 text-slate-200">
                <input
                  type="checkbox"
                  checked={groom.hasScalpCap !== false}
                  onChange={(e) => setGroom((prev) => ({ ...prev, hasScalpCap: e.target.checked }))}
                  className="h-3.5 w-3.5 accent-amber-500"
                />
                <span>头皮底色衬底（防露缝）</span>
              </label>
            </div>
            </>
            )}
          </aside>
        </div>

        {/* Footer actions */}
        <footer className="flex shrink-0 items-center justify-end gap-2 border-t border-slate-800 px-4 py-2.5">
          <button
            type="button"
            onClick={onClose}
            className="min-h-9 rounded-lg bg-slate-800 px-4 text-xs font-semibold text-slate-200 hover:bg-slate-700"
          >
            取消
          </button>
          <button
            type="button"
            onClick={() => onApply(cloneGroom(groom), recipe)}
            className="min-h-9 rounded-lg bg-amber-500 px-5 text-xs font-bold text-slate-950 hover:bg-amber-400"
          >
            应用发束到 3D 角色
          </button>
        </footer>
      </div>
    </div>
  );
}

export default HairGroomStudioModal;

import { useEffect, useId, useRef, useState } from 'react';
import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import type { BodyRigState, FaceLandmarks, MouthStyle, ThroatMotionConfig } from '../core/types';
import { applyImageCorsPolicy } from '../core/helpers/portraitImage';
import { deriveThroatAnchor, getThroatConfigFast } from '../core/anchorStorage';
import { getLastRenderedHeadTexture, preparePortraitBuffer, renderLipSyncFrame } from '../player/api/lipSyncRenderer';
import { harmonizeFace } from './harmonizeFace';
import { AnchorHeadRenderer } from './anchorHead';
import { createAnchorMesh } from './anchorMesh';
import { DEFAULT_BACK_ALIGN, loadBackPhoto, type BackAlign, type BackPhoto } from './backShell';
import {
  effectiveFaceFitMode, faceFitModeNote, hasAnchorMesh, loadFaceFitMode, saveFaceFitMode,
  type FaceFitMode,
} from './faceFitMode';
import { buildFace, DEFAULT_FIT, findHead, headBox, type BuiltFaceMesh, type FaceFit } from './faceOnModel';
import { projectFace, type HeadAlphaMask, type ProjectedFace, type SpeechThroatInput } from './projectFace';
import {
  applyFaceDrive, idleFaceDrive, idleHeadPoseDrive, mirrorFaceParams, resolveHeadPose,
  type FaceDrive, type HeadPoseDrive, type SharedFaceFrame,
} from './faceFrame';
import {
  ANIM_SECONDS, buildProceduralBody, DEFAULT_COLORS, DEFAULT_NECK_FRONT_FLAT_RATIO,
  deriveProportions, poseGenerated, samplePhotoColors, updateSculptedNeckFlatRatio, type TestAnim,
} from './proceduralBody';
import { analyzeHairstyle, type HairMaskAlpha } from './hairReconstruct';
import {
  buildHairFromGroom,
  generateGroomFromProfile,
  type BuiltHairGroom,
  type HairGroomData,
  type HairHeadBounds,
} from './hairStrandEngine';
import { HairGroomStudioModal } from './HairGroomStudioModal';
import {
  buildExternalAiHairPrompt,
  exportHairJson,
  extractSkullGeometrySpec,
  parseHairParamFile,
  type ParametricHairRecipe,
  type SkullGeometrySpec,
} from './parametricHair';

interface Props {
  portraitSrc: string;
  landmarks: FaceLandmarks;
  bodyRig?: BodyRigState | null;
  mouthStyle: MouthStyle;
  /** Latest main-stage frame; the 3D face mirrors it exactly. */
  faceFrameRef: { current: SharedFaceFrame | null };
  onUpdateThroatConfig?: (patch: Partial<ThroatMotionConfig>) => void;
  onClose: () => void;
}

/** Code control, also exposed as window.avatar3d while the panel is open. */
export interface Avatar3DApi {
  bones: () => string[];
  /** Rotate a bone by radians relative to its rest pose. */
  rotate: (bone: string, x: number, y: number, z: number) => void;
  clips: () => string[];
  play: (clip: string) => void;
  reset: () => void;
  /** Uniformly scale the character height around y=0 (grounded feet). */
  setHeight: (scale: number) => void;
  getHeight: () => number;
  setAdamsApple: (prominence: number) => void;
  getAdamsApple: () => number;
  setNeckFrontFlat: (flatRatio: number) => void;
  getNeckFrontFlat: () => number;
  resetView: () => void;
}

const SIZE = 720;
const HEIGHT_MIN = 0.5;
const HEIGHT_MAX = 1.6;
const DEFAULT_BASE_HEIGHT_CM = 170;

function clampHeightScale(v: number): number {
  if (!Number.isFinite(v)) return 1;
  return Math.max(HEIGHT_MIN, Math.min(HEIGHT_MAX, v));
}

function createStudioFloorTexture(): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 512;
  c.height = 512;
  const g = c.getContext('2d')!;
  const cx = 256;
  const cy = 256;
  const grad = g.createRadialGradient(cx, cy, 8, cx, cy, 248);
  grad.addColorStop(0, 'rgba(51, 65, 85, 0.72)');
  grad.addColorStop(0.55, 'rgba(30, 41, 59, 0.55)');
  grad.addColorStop(0.85, 'rgba(15, 23, 42, 0.22)');
  grad.addColorStop(1, 'rgba(15, 23, 42, 0)');
  g.fillStyle = grad;
  g.fillRect(0, 0, 512, 512);

  // Subtle concentric rings give an instant real-world scale reference.
  g.lineWidth = 2;
  [0.24, 0.46, 0.68].forEach((frac, i) => {
    g.strokeStyle = `rgba(148, 163, 184, ${0.26 - i * 0.06})`;
    g.beginPath();
    g.arc(cx, cy, 248 * frac, 0, Math.PI * 2);
    g.stroke();
  });

  // Faint cross axis under feet.
  g.strokeStyle = 'rgba(148, 163, 184, 0.14)';
  g.lineWidth = 1.5;
  g.beginPath();
  g.moveTo(cx - 170, cy);
  g.lineTo(cx + 170, cy);
  g.moveTo(cx, cy - 170);
  g.lineTo(cx, cy + 170);
  g.stroke();

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function createContactShadowTexture(): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 128;
  c.height = 128;
  const g = c.getContext('2d')!;
  const grad = g.createRadialGradient(64, 64, 4, 64, 64, 60);
  grad.addColorStop(0, 'rgba(2, 6, 23, 0.62)');
  grad.addColorStop(0.55, 'rgba(2, 6, 23, 0.26)');
  grad.addColorStop(1, 'rgba(2, 6, 23, 0)');
  g.fillStyle = grad;
  g.fillRect(0, 0, 128, 128);
  return new THREE.CanvasTexture(c);
}

export function TalkingHead3D(props: Props) {
  const hostRef = useRef<HTMLDivElement>(null);
  const live = useRef(props);
  live.current = props;
  const [mode, setMode] = useState<'generated' | 'upload'>('generated');
  const [file, setFile] = useState<File | null>(null);
  const [backPhoto, setBackPhoto] = useState<BackPhoto | null>(null);
  const [backAlign, setBackAlign] = useState<BackAlign>(DEFAULT_BACK_ALIGN);
  const [backNote, setBackNote] = useState('');
  // Read by the render loop, so a new photo never reloads the model.
  const backPhotoRef = useRef<BackPhoto | null>(null);
  backPhotoRef.current = backPhoto;
  const backAlignRef = useRef<BackAlign>(DEFAULT_BACK_ALIGN);
  backAlignRef.current = backAlign;
  const [fit, setFit] = useState<FaceFit>(DEFAULT_FIT);
  // How the 2D face goes onto the 3D head: landmark texture projection into
  // the model materials, or the anchor editor's saved 468-pt 3D mesh shell.
  const [faceFitMode, setFaceFitModeState] = useState<FaceFitMode>(() => loadFaceFitMode());
  const setFaceFitMode = (m: FaceFitMode) => { saveFaceFitMode(m); setFaceFitModeState(m); };
  const [flip, setFlip] = useState(false);
  const [regen, setRegen] = useState(0);
  const [anim, setAnim] = useState<TestAnim>('idle');
  const [fullscreen, setFullscreen] = useState(false);
  const [controlsOpen, setControlsOpen] = useState(true);
  const [heightScale, setHeightScaleState] = useState(1);
  const [baseHeightCm, setBaseHeightCm] = useState(DEFAULT_BASE_HEIGHT_CM);
  const heightScaleRef = useRef(1);
  const resetViewRef = useRef<(() => void) | null>(null);
  // The panel is full-screen on phones, so the main stage's TTS/Live controls
  // are unreachable while it is open and the shared mouth refs sit at 0 —
  // the face looked frozen. A local test drive + manual slider prove and
  // preview the talking path without leaving the panel.
  const [talking, setTalking] = useState(false);
  const talkTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const [manualMouth, setManualMouth] = useState(0);
  // Project the 2D portrait's real hair, temples, and ears directly onto the 3D head.
  const [photoHairEars, setPhotoHairEars] = useState(true);
  // Optional 3D volumetric hair card layer (overlays cleanly when enabled or after JSON/studio apply).
  const [hairOn, setHairOn] = useState(false);
  const [hairVolume, setHairVolume] = useState(1);
  const [hairLength, setHairLength] = useState(1);
  const [hairStyle, setHairStyle] = useState('');
  // Professional 3D hair grooming studio state (updates in-place without rebuilding WebGL).
  const [groomOpen, setGroomOpen] = useState(false);
  const [customGroom, setCustomGroom] = useState<HairGroomData | null>(null);
  const [customRecipe, setCustomRecipe] = useState<ParametricHairRecipe | null>(null);
  const [hairImportNote, setHairImportNote] = useState('');
  const [pasteOpen, setPasteOpen] = useState(false);
  const [pasteJson, setPasteJson] = useState('');
  const hairFileInputRef = useRef<HTMLInputElement>(null);
  const skullSpecRef = useRef<SkullGeometrySpec | null>(null);
  const [hairSheen, setHairSheen] = useState(0.35);
  const [hairSway, setHairSway] = useState(true);
  const photoHairEarsRef = useRef(true);
  const hairOnRef = useRef(false);
  const customGroomRef = useRef<HairGroomData | null>(null);
  const hairSheenRef = useRef(0.35);
  const hairSwayRef = useRef(true);
  const hairMaskRef = useRef<HairMaskAlpha | null>(null);
  const defaultHairColorRef = useRef(DEFAULT_COLORS.hair);
  const rebuildHairRef = useRef<(() => void) | null>(null);
  const updateHairShaderRef = useRef<((sheen: number, sway: boolean) => void) | null>(null);
  const updatePhotoHairEarsRef = useRef<((enabled: boolean) => void) | null>(null);
  const initialAdamsApple = getThroatConfigFast(props.landmarks).adamsApple ?? 1.0;
  const [adamsApple, setAdamsAppleState] = useState(initialAdamsApple);
  const adamsAppleRef = useRef(initialAdamsApple);
  const updateAdamsAppleRef = useRef<((prominence: number) => void) | null>(null);
  const initialNeckFlat =
    getThroatConfigFast(props.landmarks).neckFrontFlatRatio ?? DEFAULT_NECK_FRONT_FLAT_RATIO;
  const [neckFrontFlat, setNeckFrontFlatState] = useState(initialNeckFlat);
  const neckFrontFlatRef = useRef(initialNeckFlat);
  const updateNeckFrontFlatRef = useRef<((flatRatio: number) => void) | null>(null);
  photoHairEarsRef.current = photoHairEars;
  hairOnRef.current = hairOn;
  customGroomRef.current = customGroom;
  hairSheenRef.current = hairSheen;
  hairSwayRef.current = hairSway;
  const faceDrive = useRef<FaceDrive>(idleFaceDrive());
  // Head-turn drive: shared pose is 0 unless main stage is Live, so the
  // panel needs its own auto/manual turn or the head sits frontal.
  const [headPoseUi, setHeadPoseUi] = useState<HeadPoseDrive>(() => idleHeadPoseDrive(performance.now() / 1000));
  const headPoseDrive = useRef<HeadPoseDrive>(headPoseUi);
  const updateHeadPose = (patch: Partial<HeadPoseDrive>) => {
    const next = { ...headPoseDrive.current, ...patch };
    if (patch.auto && !headPoseDrive.current.auto) next.autoStart = performance.now() / 1000;
    headPoseDrive.current = next;
    setHeadPoseUi(next);
  };
  const mouthStatusRef = useRef<HTMLSpanElement>(null);
  const animRef = useRef<{ name: TestAnim; start: number }>({ name: 'idle', start: 0 });
  const [msg, setMsg] = useState('正在按照片比例生成 3D 模型…');
  const verts = props.landmarks.headSphere?.meshData?.verts;

  const setHeightScale = (next: number) => {
    const clamped = clampHeightScale(next);
    heightScaleRef.current = clamped;
    setHeightScaleState(clamped);
  };

  const updateAdamsApple = (next: number) => {
    const clamped = Math.max(0, Math.min(2.5, Math.round(next * 100) / 100));
    adamsAppleRef.current = clamped;
    setAdamsAppleState(clamped);
    updateAdamsAppleRef.current?.(clamped);
    live.current.onUpdateThroatConfig?.({ adamsApple: clamped });
  };

  const updateNeckFrontFlat = (next: number) => {
    const clamped = Math.max(0, Math.min(0.8, Math.round(next * 100) / 100));
    neckFrontFlatRef.current = clamped;
    setNeckFrontFlatState(clamped);
    updateNeckFrontFlatRef.current?.(clamped);
    live.current.onUpdateThroatConfig?.({ neckFrontFlatRatio: clamped });
  };

  const playAnim = (name: TestAnim) => {
    animRef.current = { name, start: performance.now() / 1000 };
    setAnim(name);
  };

  const toggleFullscreen = () => {
    setFullscreen((prev) => {
      const next = !prev;
      if (next) setControlsOpen(true);
      return next;
    });
  };

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && fullscreen) {
        setFullscreen(false);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [fullscreen]);

  useEffect(() => () => {
    if (talkTimerRef.current) clearTimeout(talkTimerRef.current);
  }, []);

  useEffect(() => {
    const host = hostRef.current;
    if (!host || (mode === 'upload' && !file)) return;
    let dead = false, raf = 0;
    const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true });
    renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
    renderer.setSize(host.clientWidth, host.clientHeight);
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    host.appendChild(renderer.domElement);
    const scene = new THREE.Scene();
    scene.add(new THREE.HemisphereLight(0xffffff, 0x555566, 2.5));
    const key = new THREE.DirectionalLight(0xffffff, 1.6);
    key.position.set(1.5, 2.5, 2.5);
    scene.add(key);
    const camera = new THREE.PerspectiveCamera(
      30,
      Math.max(1, host.clientWidth) / Math.max(1, host.clientHeight),
      0.01,
      1000,
    );
    const controls = new OrbitControls(camera, renderer.domElement);
    controls.enableDamping = true;
    controls.dampingFactor = 0.08;
    controls.minDistance = 0.25;
    controls.maxDistance = 14;
    controls.maxPolarAngle = Math.PI * 0.515;

    // Fixed-scale studio reference floor outside avatarRoot so height changes
    // are immediately legible in 3D space without floating or z-fighting.
    const floorTex = createStudioFloorTexture();
    const floor = new THREE.Mesh(
      new THREE.PlaneGeometry(3.2, 3.2),
      new THREE.MeshBasicMaterial({ map: floorTex, transparent: true, depthWrite: false }),
    );
    floor.rotation.x = -Math.PI / 2;
    floor.position.y = -0.002;
    scene.add(floor);

    const shadowTex = createContactShadowTexture();
    const contactShadow = new THREE.Mesh(
      new THREE.PlaneGeometry(0.95, 0.95),
      new THREE.MeshBasicMaterial({ map: shadowTex, transparent: true, depthWrite: false }),
    );
    contactShadow.rotation.x = -Math.PI / 2;
    contactShadow.position.y = 0.001;
    contactShadow.visible = false;
    scene.add(contactShadow);

    // Uniform scaling pivot fixed at y = 0 (feet remain planted at all heights,
    // and the head-attached face mesh scales rigidly with zero distortion).
    const avatarRoot = new THREE.Group();
    let curHeight = clampHeightScale(heightScaleRef.current);
    avatarRoot.scale.setScalar(curHeight);
    scene.add(avatarRoot);

    let baseFrameBox: THREE.Box3 | null = null;
    let baseShadowWidth = 0.95;

    // Phone rotation / fullscreen toggle / sheet resize: keep the canvas matched to its box.
    const syncSize = () => {
      const w = host.clientWidth, h = host.clientHeight;
      if (!w || !h) return;
      renderer.setSize(w, h);
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
    };
    const ro = new ResizeObserver(syncSize);
    ro.observe(host);

    // Talking portrait in its rest pose: flipY=false & generateMipmaps=false match
    // headFaceMesh3D.ts for true sRGB colors and zero-stall texSubImage2D uploads.
    const frame = document.createElement('canvas');
    frame.width = frame.height = SIZE;
    const ctx = frame.getContext('2d')!;
    const texture = new THREE.CanvasTexture(frame);
    texture.flipY = false;
    texture.generateMipmaps = false;
    texture.minFilter = THREE.LinearFilter;
    texture.magFilter = THREE.LinearFilter;
    texture.colorSpace = THREE.NoColorSpace;
    let source: HTMLCanvasElement | null = null;
    let texAllocated = false;
    let lastHeadSnapSeq = -1;
    let lastFaceSig = '';
    let lastStatusTs = 0;
    let tonePending = false;
    const dirtyOut = { x: 0, y: 0, w: 0, h: 0 };

    // Zero-stall WebGL2 sub-region upload directly from `srcCanvas` into `texture`:
    //  - No `gl.getParameter` (which forces a synchronous CPU<->GPU pipeline flush).
    //  - No intermediate `subCanvas` allocation or `ctx.drawImage` CPU copy.
    //  - Uses `renderer.resetState()` (pure JS cache reset) so Three.js stays consistent.
    const uploadFaceRegion = (
      srcCanvas: HTMLCanvasElement,
      rect: { x: number; y: number; w: number; h: number } | null,
    ) => {
      const sameSize = srcCanvas.width === SIZE && srcCanvas.height === SIZE;
      if (!sameSize) {
        ctx.clearRect(0, 0, SIZE, SIZE);
        ctx.drawImage(srcCanvas, 0, 0, SIZE, SIZE);
        texture.needsUpdate = true;
        texAllocated = true;
        return;
      }
      if (!texAllocated) {
        if (srcCanvas !== frame) {
          ctx.clearRect(0, 0, SIZE, SIZE);
          ctx.drawImage(srcCanvas, 0, 0, SIZE, SIZE);
        }
        texture.needsUpdate = true;
        texAllocated = true;
        return;
      }
      const fullUpload = !rect || rect.w <= 0 || rect.h <= 0 || rect.w * rect.h >= SIZE * SIZE * 0.78;
      if (fullUpload && srcCanvas === frame) {
        texture.needsUpdate = true;
        return;
      }
      try {
        const gl = renderer.getContext() as WebGL2RenderingContext;
        const texProps = renderer.properties.get(texture) as { __webglTexture?: WebGLTexture };
        const glTex = texProps.__webglTexture;
        if (!glTex || gl.isContextLost() || typeof gl.texSubImage2D !== 'function') {
          if (srcCanvas !== frame) {
            ctx.clearRect(0, 0, SIZE, SIZE);
            ctx.drawImage(srcCanvas, 0, 0, SIZE, SIZE);
          }
          texture.needsUpdate = true;
          return;
        }
        const dx = fullUpload ? 0 : Math.max(0, rect.x | 0);
        const dy = fullUpload ? 0 : Math.max(0, rect.y | 0);
        const dw = fullUpload ? SIZE : Math.min(SIZE - dx, rect.w | 0);
        const dh = fullUpload ? SIZE : Math.min(SIZE - dy, rect.h | 0);
        if (dw <= 0 || dh <= 0) return;

        gl.activeTexture(gl.TEXTURE0);
        gl.bindTexture(gl.TEXTURE_2D, glTex);
        gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, 0);
        if (!fullUpload && renderer.capabilities.isWebGL2) {
          gl.pixelStorei(gl.UNPACK_ROW_LENGTH, SIZE);
          gl.pixelStorei(gl.UNPACK_SKIP_PIXELS, dx);
          gl.pixelStorei(gl.UNPACK_SKIP_ROWS, dy);
          gl.texSubImage2D(gl.TEXTURE_2D, 0, dx, dy, dw, dh, gl.RGBA, gl.UNSIGNED_BYTE, srcCanvas);
          gl.pixelStorei(gl.UNPACK_ROW_LENGTH, 0);
          gl.pixelStorei(gl.UNPACK_SKIP_PIXELS, 0);
          gl.pixelStorei(gl.UNPACK_SKIP_ROWS, 0);
        } else {
          gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, gl.RGBA, gl.UNSIGNED_BYTE, srcCanvas);
        }
        renderer.resetState();
      } catch {
        if (srcCanvas !== frame) {
          ctx.clearRect(0, 0, SIZE, SIZE);
          ctx.drawImage(srcCanvas, 0, 0, SIZE, SIZE);
        }
        texture.needsUpdate = true;
      }
    };

    const rest = new Map<string, { bone: THREE.Object3D; q: THREE.Quaternion }>();
    let mixer: THREE.AnimationMixer | null = null;
    const clock = new THREE.Clock();
    let genBones: Map<string, THREE.Bone> | null = null;
    let headBone: THREE.Object3D | null = null;
    let builtGroom: BuiltHairGroom | null = null;
    let hairTarget: THREE.Object3D | null = null;
    let hairBox: THREE.Box3 | null = null;
    let hairMask: HairMaskAlpha | null = null;
    let fullHeadMask: HeadAlphaMask | null = null;
    let hairOnlyMask: HeadAlphaMask | null = null;
    let hairCapMesh: THREE.Object3D | null = null;
    let hairColor = DEFAULT_COLORS.hair;
    let restHeadInv: THREE.Matrix4 | null = null;
    let faceMeta: {
      landmarkFit: BuiltFaceMesh['landmarkFit'];
      targetSurface: BuiltFaceMesh['targetSurface'];
    } | null = null;

    // Anchor-mesh mode: directly reuses the anchor editor's headFaceMesh3D
    // geometry, mask, pivot, relief and rotation matrix as a real 3D mesh.
    let anchorHead: AnchorHeadRenderer | null = null;
    let anchorMesh: ReturnType<typeof createAnchorMesh> | null = null;
    let underlayPlane: THREE.Mesh | null = null;
    let appliedBack: BackPhoto | null = null;
    let appliedBackAlign = '';
    let rearCap: THREE.Mesh | null = null;
    let lastUnderlayCanvas: HTMLCanvasElement | null = null;
    let lastUnderlayCropKey = '';
    let anchorPlane: THREE.Mesh | null = null;
    let anchorFaceUploaded = false;
    let anchorLocalCenter: THREE.Vector3 | null = null;
    let anchorHeadObj: THREE.Object3D | null = null;
    let anchorBoxSize = new THREE.Vector3(0.2, 0.26, 0.2);
    let groomBounds: HairHeadBounds | null = null;
    const neckStart = new THREE.Vector3(), neckEnd = new THREE.Vector3();
    const shoulderStart = new THREE.Vector3(), shoulderEnd = new THREE.Vector3(), neckScale = new THREE.Vector3();

    const disposeHair = () => {
      if (builtGroom) {
        builtGroom.dispose();
        builtGroom = null;
      }
      groomBounds = null;
      anchorMesh?.setPhotoHair(photoHairEarsRef.current, hairOnlyMask);
      projected?.setPhotoHair(true);
    };

    const targetFromBox = (b: THREE.Box3): HairHeadBounds => {
      const sz = b.getSize(new THREE.Vector3());
      const c = b.getCenter(new THREE.Vector3());
      return {
        centerX: c.x,
        centerZ: c.z,
        minY: b.min.y,
        maxY: b.max.y,
        width: Math.max(0.05, sz.x),
        height: Math.max(0.05, sz.y),
        depth: Math.max(0.05, sz.z),
      };
    };

    const rebuildHair = () => {
      disposeHair();
      if (!hairOn || !hairTarget || !hairBox || dead) return;
      if ((anchorPlane || (projected && photoHairEarsRef.current)) && !hairOnlyMask) {
        setHairStyle('等待独立头发遮罩；保留照片头发以避免重复轮廓');
        return;
      }

      const surface = anchorPlane ? targetFromBox(hairBox) : faceMeta?.targetSurface ?? targetFromBox(hairBox);
      const attachGroom = (built: BuiltHairGroom) => {
        groomBounds = surface;
        if (anchorMesh) {
          anchorMesh.mesh.add(built.group);
          anchorMesh.setPhotoHair(false, hairOnlyMask);
        } else if (restHeadInv) {
          built.group.applyMatrix4(restHeadInv);
          hairTarget!.add(built.group);
        } else {
          scene.add(built.group);
          hairTarget!.attach(built.group);
        }
        builtGroom = built;
        projected?.setPhotoHair(false);
      };
      skullSpecRef.current = extractSkullGeometrySpec(surface, live.current.landmarks);
      const maxAniso = renderer.capabilities.getMaxAnisotropy();
      const custom = customGroomRef.current;

      if (custom && custom.strands.length > 0) {
        const groomData: HairGroomData = {
          ...custom,
          sheen: hairSheenRef.current,
        };
        const built = buildHairFromGroom(groomData, surface, { maxAnisotropy: maxAniso });
        attachGroom(built);
        setHairStyle(`3D 精修 · ${built.strandCount} 束 / ${built.cardCount} 发片`);
        return;
      }

      const profile = analyzeHairstyle(live.current.landmarks, { mask: hairMask, color: hairColor });
      const baseGroom = generateGroomFromProfile(profile);
      const scaledGroom: HairGroomData = {
        ...baseGroom,
        sheen: hairSheenRef.current,
        volume: Math.min(0.32, baseGroom.volume * hairVolume),
        strands: baseGroom.strands.map((s) => ({
          ...s,
          points: s.points.map((pt) => [
            pt[0],
            pt[1] < 0.2 ? pt[1] * (0.45 + 0.55 * hairLength) : pt[1],
            pt[2],
          ] as [number, number, number]),
        })),
      };
      const built = buildHairFromGroom(scaledGroom, surface, { maxAnisotropy: maxAniso });
      attachGroom(built);
      setHairStyle(`${profile.style} · 立体发束`);
    };
    rebuildHairRef.current = rebuildHair;
    updateHairShaderRef.current = (sheenVal: number, swayOn: boolean) => {
      if (!builtGroom) return;
      builtGroom.setSheen(sheenVal);
      if (!swayOn) builtGroom.setSway(0, 0);
    };

    updatePhotoHairEarsRef.current = (enabled: boolean) => {
      projected?.setPhotoHairEars(enabled);
      if (projected && !hairOnlyMask) rebuildHair();
      anchorMesh?.setPhotoHair(enabled && !builtGroom, hairOnlyMask);
      if (hairCapMesh) hairCapMesh.visible = !anchorPlane && !hairOnRef.current && !enabled;
    };
    updateAdamsAppleRef.current = (prominence: number) => {
      projected?.setAdamsApple(prominence);
    };
    updateNeckFrontFlatRef.current = (flatRatio: number) => {
      if (projected) {
        projected.setNeckFrontFlat(flatRatio);
      } else if (genNeckMesh) {
        updateSculptedNeckFlatRatio(genNeckMesh.geometry, flatRatio);
      }
    };

    // Load BOTH masks separately:
    //  - `fullMaskSrc` (MediaPipe multiclass head silhouette): includes face + EARS + hair!
    //  - `hairOnlySrc` (dedicated hair segmenter / painted mask): refines wispy hair strands.
    const lm0 = live.current.landmarks;
    const fullMaskSrc = lm0.headSphere?.meshData?.hairMaskDataUrl ?? null;
    const hairOnlySrc = (lm0.hairRegionMaskEnabled !== false && lm0.hairRegionMaskDataUrl)
      ? lm0.hairRegionMaskDataUrl
      : null;

    const decodeMaskAlpha = (src: string, onReady: (alpha: Uint8ClampedArray) => void) => {
      const mImg = new Image();
      mImg.onload = () => {
        if (dead) return;
        try {
          const mc = document.createElement('canvas');
          mc.width = 512; mc.height = 512;
          const mctx = mc.getContext('2d', { willReadFrequently: true })!;
          mctx.drawImage(mImg, 0, 0, 512, 512);
          const data = mctx.getImageData(0, 0, 512, 512).data;
          const alpha = new Uint8ClampedArray(512 * 512);
          for (let i = 0; i < alpha.length; i++) alpha[i] = data[i * 4 + 3];
          onReady(alpha);
        } catch { /* mask unreadable: anatomical fallback still applies */ }
      };
      mImg.src = src;
    };

    if (fullMaskSrc) {
      decodeMaskAlpha(fullMaskSrc, (alpha) => {
        fullHeadMask = { width: 512, height: 512, alpha };
        if (!hairOnlySrc) {
          hairMask = { width: 512, height: 512, alpha, hairOnly: false };
          hairMaskRef.current = hairMask;
          rebuildHair();
        }
        projected?.setHeadMask({ fullMask: fullHeadMask, hairOnlyMask });
      });
    }
    if (hairOnlySrc) {
      decodeMaskAlpha(hairOnlySrc, (alpha) => {
        hairOnlyMask = { width: 512, height: 512, alpha };
        hairMask = { width: 512, height: 512, alpha, hairOnly: true };
        hairMaskRef.current = hairMask;
        rebuildHair();
        projected?.setHeadMask({ fullMask: fullHeadMask, hairOnlyMask });
      });
    }
    let faceHandle: BuiltFaceMesh | null = null;
    let projected: ProjectedFace | null = null;
    let lastThroatLm: FaceLandmarks | null = null;
    let cachedThroatAnchor: { x: number; y: number } | null = null;
    let lastThroatAnchorX = Number.NaN;
    let lastThroatAnchorY = Number.NaN;
    let lastThroatRadiusScale = Number.NaN;
    const throatInput: SpeechThroatInput = {
      openness: 0,
      lipPress: 0,
      labiodental: 0,
      peakHz: 0,
      timeSec: 0,
      enabled: true,
      intensity: 1,
      radiusScale: 1,
      submentalPull: 0.85,
      pitchFollow: 1,
      anchor: null,
    };
    let fitNote = '';
    let genRest: Map<string, THREE.Euler> | null = null;
    let genNeckMesh: THREE.Mesh | null = null;
    let url: string | null = null;

    const frameCamera = (box: THREE.Box3, scale = 1) => {
      const scaled = box.clone();
      scaled.min.multiplyScalar(scale);
      scaled.max.multiplyScalar(scale);
      const h = Math.max(0.2, scaled.max.y - scaled.min.y);
      const c = scaled.getCenter(new THREE.Vector3());
      const fovRad = THREE.MathUtils.degToRad(camera.fov);
      // True vertical fit with ~28% head-to-toe breathing room so tall presets stay in frame.
      const dist = (h / (2 * Math.tan(fovRad / 2))) * 1.28;
      camera.position.set(c.x + h * 0.28, c.y + h * 0.04, c.z + dist);
      controls.target.copy(c);
      controls.update();
    };

    const resetView = () => {
      syncSize();
      if (baseFrameBox) frameCamera(baseFrameBox, curHeight);
    };
    resetViewRef.current = resetView;

    const updateShadow = (scale: number) => {
      const s = Math.max(0.35, baseShadowWidth * (0.35 + 0.65 * scale));
      contactShadow.scale.set(s, s, 1);
    };

    const setupApi = (clips: string[], play: (name: string) => void) => {
      const reset = () => {
        mixer?.stopAllAction();
        rest.forEach(({ bone, q }) => bone.quaternion.copy(q));
        animRef.current = { name: 'idle', start: performance.now() / 1000 };
      };
      const api: Avatar3DApi = {
        bones: () => [...rest.keys()],
        rotate: (name, x, y, z) => {
          const r = rest.get(name);
          if (r) r.bone.quaternion.copy(r.q).multiply(new THREE.Quaternion().setFromEuler(new THREE.Euler(x, y, z)));
        },
        clips: () => clips,
        play,
        reset,
        setHeight: (s) => setHeightScale(s),
        getHeight: () => heightScaleRef.current,
        setAdamsApple: (v) => updateAdamsApple(v),
        getAdamsApple: () => adamsAppleRef.current,
        setNeckFrontFlat: (v) => updateNeckFrontFlat(v),
        getNeckFrontFlat: () => neckFrontFlatRef.current,
        resetView,
      };
      (window as unknown as { avatar3d?: Avatar3DApi }).avatar3d = api;
      return api;
    };

    const attachFace = (model: THREE.Object3D, head: THREE.Object3D | null, box: THREE.Box3) => {
      headBone = head;
      hairTarget = head ?? model;
      hairBox = box;
      hairTarget.updateMatrixWorld(true);
      restHeadInv = hairTarget.matrixWorld.clone().invert();
      faceMeta = null;
      fitNote = '';
      if (verts) {
        const fitMode = effectiveFaceFitMode(faceFitMode, verts);
        if (fitMode === 'anchor-mesh') {
          // Direct reuse (option A): no Three.js shell, no material paint —
          // the anchor editor's renderer draws the head, plate shows it.
          anchorHead = new AnchorHeadRenderer(SIZE);
          const neck = genBones && model.getObjectByName('neck');
          anchorMesh = createAnchorMesh(frame, neck instanceof THREE.SkinnedMesh ? neck : undefined);
          anchorPlane = anchorMesh.mesh;
          scene.add(anchorPlane);
          anchorHeadObj = head ?? model;
          anchorBoxSize = box.getSize(new THREE.Vector3());
          anchorHeadObj.updateMatrixWorld(true);
          anchorLocalCenter = anchorHeadObj.worldToLocal(box.getCenter(new THREE.Vector3()));
          // Generated body: hide its skull/hair cap — the plate is the head.
          // Uploaded model: head geometry stays, plate covers it from front.
          model.traverse((o) => {
            if (o.name === 'head-skull' || o.name === 'hair-cap') o.visible = false;
          });
          // The editor mesh has no back of head: close it with a hair-coloured rear half
          // inset and shifted backward so it never pokes through the curved ears, temples, or hair.
          if (model.getObjectByName('head-skull')) {
            const rear = new THREE.Mesh(
              new THREE.SphereGeometry(0.5, 32, 24, Math.PI, Math.PI),
              new THREE.MeshStandardMaterial({ color: hairColor || '#2a211d', roughness: 0.85 }),
            );
            rear.scale.set(anchorBoxSize.x * 0.88, anchorBoxSize.y * 0.90, anchorBoxSize.z * 0.82);
            box.getCenter(rear.position);
            rear.position.z -= anchorBoxSize.z * 0.16;
            rear.renderOrder = 1;
            scene.add(rear);
            anchorHeadObj.attach(rear);
            rearCap = rear;
          }
          fitNote = ' · 锚点编辑同款 3D 网格';
        } else {
          // Register landmarks onto the bare head surface BEFORE adding reconstructed hair.
          faceHandle = buildFace(verts, texture, model, box, fit, head);
          faceMeta = {
            landmarkFit: faceHandle.landmarkFit,
            targetSurface: faceHandle.targetSurface,
          };
          scene.add(faceHandle.mesh);
          (head ?? model).attach(faceHandle.mesh);
          // Project the live talking texture (face + optional hair/ears) directly into the 3D
          // head's own smooth material so there is zero floating step or protruding corner.
          const initThroatCfg = getThroatConfigFast(live.current.landmarks);
          const initThroatAnchor = live.current.landmarks.throat ?? deriveThroatAnchor(live.current.landmarks);
          lastThroatLm = null;
          lastThroatAnchorX = Number.NaN;
          lastThroatAnchorY = Number.NaN;
          lastThroatRadiusScale = Number.NaN;
          projected = projectFace(model, head, box, faceHandle, texture, 384, {
            photoHairEars: photoHairEarsRef.current,
            headMask: { fullMask: fullHeadMask, hairOnlyMask },
            hairColor,
            throatAnchor: initThroatAnchor,
            throatRadiusScale: initThroatCfg.radiusScale,
            adamsApple: adamsAppleRef.current,
            neckFrontFlatRatio: neckFrontFlatRef.current,
          });
          if (projected) {
            faceHandle.mesh.visible = false;
          }
          fitNote = ' · 原图等比保真 0% 畸变'
            + (projected ? ' · 面部/头发/耳朵直投网格' : ' · 平滑曲面贴合');
          tonePending = true;
        }
      }
      rebuildHair();
    };

    const buildGenerated = (colors = DEFAULT_COLORS) => {
      if (dead || genBones) return;
      const p = deriveProportions(live.current.landmarks, live.current.bodyRig);
      hairColor = colors.hair;
      const body = buildProceduralBody(p, colors, {
        hairCap: true,
        adamsApple: adamsAppleRef.current,
        neckFrontFlatRatio: neckFrontFlatRef.current,
      });
      genNeckMesh = (body.group.getObjectByName('neck') as THREE.Mesh | undefined) ?? null;
      hairCapMesh = body.group.getObjectByName('hair-cap') ?? null;
      if (hairCapMesh) hairCapMesh.visible = !hairOnRef.current && (!photoHairEarsRef.current || faceFitMode === 'anchor-mesh');
      // Hide the body's built-in flat disc so our fixed-scale studio floor stays clean.
      body.group.children.forEach((child) => {
        const mesh = child as THREE.Mesh;
        if (mesh.isMesh && mesh.geometry instanceof THREE.CircleGeometry) {
          mesh.visible = false;
        }
      });
      avatarRoot.scale.setScalar(1);
      avatarRoot.add(body.group);
      avatarRoot.updateMatrixWorld(true);
      genBones = body.bones;
      genRest = new Map([...body.bones].map(([n, b]) => [n, b.rotation.clone()]));
      body.bones.forEach((bone, name) => rest.set(name, { bone, q: bone.quaternion.clone() }));
      attachFace(body.group, body.head, body.headBox);

      curHeight = clampHeightScale(heightScaleRef.current);
      avatarRoot.scale.setScalar(curHeight);
      setBaseHeightCm(Math.round(p.totalHeight * 100) || DEFAULT_BASE_HEIGHT_CM);
      baseShadowWidth = Math.max(0.75, p.shoulderW * 2.1);
      contactShadow.visible = true;
      updateShadow(curHeight);

      baseFrameBox = new THREE.Box3(
        new THREE.Vector3(-0.65, -0.02, -0.3),
        new THREE.Vector3(0.65, p.totalHeight * 1.12, 0.3),
      );
      frameCamera(baseFrameBox, curHeight);
      setupApi(['idle', 'wave', 'nod'], (name) => {
        if (name === 'idle' || name === 'wave' || name === 'nod') playAnim(name);
      });
      setMsg(`已按照片生成 · 约 ${p.headsTall.toFixed(1)} 头身 · 依据${p.source}`
        + `${p.estimated ? '（照片未拍到的部位按标准比例）' : ''}`
        + `${verts ? fitNote : '；先运行 MediaPipe 3D 头可贴上真人脸'}`);
    };

    const img = new Image();
    applyImageCorsPolicy(img, live.current.portraitSrc);
    img.onload = () => {
      if (dead) return;
      source = preparePortraitBuffer(img, SIZE).buffer;
      // Pre-seed the face canvas once with the full portrait so faceOnly updates
      // only ever need to redraw and upload the small animated face dirty rect.
      ctx.clearRect(0, 0, SIZE, SIZE);
      ctx.drawImage(source, 0, 0, SIZE, SIZE);
      texAllocated = false;
      lastFaceSig = '';
      texture.needsUpdate = true;
      const colors = samplePhotoColors(source, live.current.landmarks, live.current.bodyRig);
      hairColor = colors.hair;
      defaultHairColorRef.current = colors.hair;
      projected?.setHairColor(colors.hair);
      if (mode === 'generated') {
        buildGenerated(colors);
      } else {
        rebuildHair(); // uploaded model may already be attached
      }
    };
    img.onerror = () => {
      if (mode === 'generated') buildGenerated();
      else setMsg('头像图片加载失败');
    };
    img.src = live.current.portraitSrc;
    // Never leave the user staring at an empty stage if the photo stalls.
    const stall = mode === 'generated' ? setTimeout(() => buildGenerated(), 2500) : 0;

    if (mode === 'upload' && file) {
      url = URL.createObjectURL(file);
      setMsg('正在加载模型…');
      new GLTFLoader().load(url, (gltf) => {
        if (dead) return;
        const model = gltf.scene;
        model.rotation.y = flip ? Math.PI : 0;
        avatarRoot.scale.setScalar(1);
        avatarRoot.add(model);
        avatarRoot.updateMatrixWorld(true);
        // Normalize uploaded model feet to y=0 and center horizontally so height scaling
        // stays firmly planted on the floor without drifting off-center.
        const rawBox = new THREE.Box3().setFromObject(model);
        const center = rawBox.getCenter(new THREE.Vector3());
        model.position.x -= center.x;
        model.position.z -= center.z;
        model.position.y -= rawBox.min.y;
        avatarRoot.updateMatrixWorld(true);
        model.traverse((o) => {
          if ((o as THREE.Bone).isBone) rest.set(o.name, { bone: o, q: o.quaternion.clone() });
        });
        const head = findHead(model);
        attachFace(model, head, headBox(model, head));

        const groundedBox = new THREE.Box3().setFromObject(model);
        const size = groundedBox.getSize(new THREE.Vector3());
        curHeight = clampHeightScale(heightScaleRef.current);
        avatarRoot.scale.setScalar(curHeight);
        setBaseHeightCm(size.y > 0.3 && size.y < 3.5 ? Math.round(size.y * 100) : DEFAULT_BASE_HEIGHT_CM);
        baseShadowWidth = Math.max(0.6, Math.max(size.x, size.z) * 1.15);
        contactShadow.visible = true;
        updateShadow(curHeight);

        baseFrameBox = groundedBox;
        frameCamera(baseFrameBox, curHeight);
        mixer = new THREE.AnimationMixer(model);
        const api = setupApi(gltf.animations.map((a) => a.name), (name) => {
          const clip = gltf.animations.find((a) => a.name === name);
          if (clip) { mixer?.stopAllAction(); mixer!.clipAction(clip).play(); }
        });
        setMsg(head
          ? `已贴到头部${fitNote}。动画：${api.clips().join('、') || '无'}；控制台可用 window.avatar3d`
          : `没找到头部骨骼，脸是静态放置的${fitNote}`);
      }, undefined, () => setMsg('模型读取失败，请用单文件 .glb 或 .vrm'));
    }

    const loop = () => {
      const p = live.current;
      const now = performance.now() / 1000;
      const dt = Math.min(0.05, clock.getDelta());
      if (source && verts) {
        // Mirror the main portrait's exact frame (blink, mouth incl.
        // tongue/lip-press, brows, gaze, expression, photo-blink);
        // in-panel test drives overlay on top when active.
        const shared = p.faceFrameRef.current;
        const drive = faceDrive.current;
        const testActive =
          drive.manualMouth > 0.01 ||
          now < drive.testUntil ||
          now < drive.expressionUntil ||
          (drive.blinkStart >= 0 && now - drive.blinkStart < 0.36);

        const tCfg = getThroatConfigFast(p.landmarks);
        if (p.landmarks !== lastThroatLm) {
          lastThroatLm = p.landmarks;
          cachedThroatAnchor = p.landmarks.throat ?? deriveThroatAnchor(p.landmarks);
        }
        const curThroatAnchor = p.landmarks.throat ?? cachedThroatAnchor;
        if (
          curThroatAnchor &&
          (curThroatAnchor.x !== lastThroatAnchorX || curThroatAnchor.y !== lastThroatAnchorY)
        ) {
          lastThroatAnchorX = curThroatAnchor.x;
          lastThroatAnchorY = curThroatAnchor.y;
          throatInput.anchor = curThroatAnchor;
        } else {
          throatInput.anchor = undefined;
        }
        if (tCfg.radiusScale !== lastThroatRadiusScale) {
          lastThroatRadiusScale = tCfg.radiusScale;
          throatInput.radiusScale = tCfg.radiusScale;
        } else {
          throatInput.radiusScale = undefined;
        }

        // Fast path 1: when no local test drive is overriding and the main stage
        // already rendered a fresh neutral-space headTexBuf for this frame, upload
        // directly from `snap.canvas` with zero duplicate renderLipSyncFrame CPU work.
        const snap = !testActive && !anchorPlane ? getLastRenderedHeadTexture() : null;
        const snapFresh = Boolean(
          snap &&
          snap.canvas &&
          snap.seq > 0 &&
          shared &&
          Math.abs(snap.timeSec - shared.timeSec) < 0.12,
        );
        if (snapFresh && snap && snap.canvas) {
          if (snap.seq !== lastHeadSnapSeq) {
            const missedFrame = lastHeadSnapSeq < 0 || snap.seq !== lastHeadSnapSeq + 1;
            lastHeadSnapSeq = snap.seq;
            // Sync full frame on first paint or after a skipped frame so no eye/mouth pixels lag.
            const r = !missedFrame && snap.rect && snap.rect.w > 0 && snap.rect.h > 0 ? snap.rect : null;
            uploadFaceRegion(snap.canvas, r);
          }
          const openNow = shared?.openness ?? 0;
          faceHandle?.setJawOpen(openNow);
          if (projected) {
            throatInput.openness = openNow;
            throatInput.lipPress = shared?.lipPress ?? 0;
            throatInput.labiodental = shared?.labiodental ?? 0;
            throatInput.peakHz = shared?.peakHz ?? 0;
            throatInput.timeSec = now;
            throatInput.enabled = tCfg.enabled;
            throatInput.intensity = tCfg.intensity;
            throatInput.submentalPull = tCfg.submentalPull;
            throatInput.pitchFollow = tCfg.pitchFollow;
            projected.setSpeechThroat(throatInput);
          }
          if (mouthStatusRef.current && now - lastStatusTs > 0.14) {
            lastStatusTs = now;
            const blink = Math.max(shared?.ocular?.blinkLeft ?? 0, shared?.photoBlinkLeft ?? 0);
            const hp = resolveHeadPose(shared, headPoseDrive.current, now);
            mouthStatusRef.current.textContent =
              `口型 ${Math.round(openNow * 100)}% · 眨眼 ${Math.round(blink * 100)}% · 转头 ${Math.round(hp.yaw * 180 / Math.PI)}° ${hp.source}`;
          }
        } else {
          // Force full sync if switching back from fast path 1 later.
          lastHeadSnapSeq = -1;
          const params = mirrorFaceParams(shared, {
            ctx, sourceCanvas: source, width: SIZE, height: SIZE,
            landmarks: p.landmarks, mouthStyle: p.mouthStyle, timeSec: now,
          });
          const driveLabel = applyFaceDrive(params, drive, now);
          const oc = params.ocular;
          // Skip redundant 2D redraw + GPU upload when facial state is unchanged.
          const sig = testActive
            ? ''
            : [
                Math.round(params.openness * 200),
                Math.round(params.spread * 200),
                Math.round((params.roundness ?? 0) * 200),
                Math.round((params.lipPress ?? 0) * 100),
                Math.round((params.labiodental ?? 0) * 100),
                Math.round((params.tongueLift ?? 0) * 50),
                Math.round((oc?.blinkLeft ?? 0) * 100),
                Math.round((oc?.blinkRight ?? 0) * 100),
                Math.round((params.photoBlinkLeft ?? 0) * 100),
                Math.round((oc?.browLY ?? 0) * 50),
                Math.round((oc?.browRY ?? 0) * 50),
                Math.round((oc?.eyeBallX ?? 0) * 50),
                Math.round((oc?.eyeBallY ?? 0) * 50),
                params.expression ?? '',
                Math.round((params.emotionIntensity ?? 0) * 20),
              ].join('|');

          const faceDirty = testActive || (Boolean(anchorMesh) && !anchorFaceUploaded) || sig !== lastFaceSig;
          if (faceDirty) {
            lastFaceSig = sig;
            // Fast path 2: skip body/backdrop/head-sphere passes and redraw + upload
            // only the compact face dirty rect directly to the GPU.
            params.faceOnly = true;
            params.faceOnlyRect = dirtyOut;
            renderLipSyncFrame(params);
            uploadFaceRegion(frame, dirtyOut.w > 0 && dirtyOut.h > 0 ? dirtyOut : null);
            if (anchorMesh && source) anchorFaceUploaded = true;
          }
          const backAlignKey = `${backAlignRef.current.scale}|${backAlignRef.current.dx}|${backAlignRef.current.dy}`;
          if (anchorMesh && (appliedBack !== backPhotoRef.current || appliedBackAlign !== backAlignKey)) {
            appliedBack = backPhotoRef.current;
            appliedBackAlign = backAlignKey;
            anchorMesh.setBack(appliedBack, backAlignRef.current);
          }
          if (rearCap) rearCap.visible = !appliedBack && !builtGroom;
          if (anchorHead && anchorMesh && source) {
            // Same live face, geometry and pose matrix as the anchor editor.
            // Uniforms update every frame on the GPU; texture re-uploads only when faceDirty.
            anchorHead.updateMesh(anchorMesh, {
              source,
              liveFace: frame,
              landmarks: p.landmarks,
              mouthStyle: p.mouthStyle,
              pose: resolveHeadPose(shared, headPoseDrive.current, now),
              jawOpen: params.openness,
              timeSec: now,
            }, faceDirty);
            if (appliedBack) {
              if (underlayPlane) {
                (underlayPlane.material as THREE.MeshBasicMaterial).map?.dispose();
                (underlayPlane.material as THREE.Material).dispose();
                underlayPlane.geometry.dispose();
                underlayPlane.removeFromParent();
                underlayPlane = null;
              }
            } else {
            const under = anchorHead.hairUnderlay;
            const c = anchorHead.crop;
            const cropKey = `${Math.round(c.x)}:${Math.round(c.y)}:${Math.round(c.w)}:${Math.round(c.h)}`;
            if (under && (under !== lastUnderlayCanvas || cropKey !== lastUnderlayCropKey)) {
              if (underlayPlane) {
                (underlayPlane.material as THREE.MeshBasicMaterial).map?.dispose();
                (underlayPlane.material as THREE.Material).dispose();
                underlayPlane.geometry.dispose();
                underlayPlane.removeFromParent();
              }
              const map = new THREE.CanvasTexture(under);
              map.colorSpace = THREE.SRGBColorSpace;
              map.repeat.set(c.w / SIZE, c.h / SIZE);
              map.offset.set(c.x / SIZE, 1 - (c.y + c.h) / SIZE);
              underlayPlane = new THREE.Mesh(
                new THREE.PlaneGeometry(1, 1),
                new THREE.MeshBasicMaterial({ map, transparent: true, depthWrite: false, toneMapped: false }),
              );
              // Keep safely behind the backward-curving outer ear/hair rings so it never clips them.
              underlayPlane.position.z = -0.38;
              underlayPlane.renderOrder = 4;
              anchorMesh.mesh.add(underlayPlane);
              lastUnderlayCanvas = under;
              lastUnderlayCropKey = cropKey;
            }
            }
            if (underlayPlane) underlayPlane.visible = photoHairEarsRef.current && !builtGroom;
          }
          faceHandle?.setJawOpen(params.openness);
          if (projected) {
            throatInput.openness = params.openness;
            throatInput.lipPress = params.lipPress ?? 0;
            throatInput.labiodental = params.labiodental ?? 0;
            throatInput.peakHz = params.peakHz ?? 0;
            throatInput.timeSec = now;
            throatInput.enabled = tCfg.enabled;
            throatInput.intensity = tCfg.intensity;
            throatInput.submentalPull = tCfg.submentalPull;
            throatInput.pitchFollow = tCfg.pitchFollow;
            projected.setSpeechThroat(throatInput);
          }
          if (mouthStatusRef.current && now - lastStatusTs > 0.14) {
            lastStatusTs = now;
            const blink = Math.max(oc?.blinkLeft ?? 0, params.photoBlinkLeft ?? 0);
            const hp = resolveHeadPose(shared, headPoseDrive.current, now);
            mouthStatusRef.current.textContent =
              `口型 ${Math.round(params.openness * 100)}% · 眨眼 ${Math.round(blink * 100)}% · 转头 ${Math.round(hp.yaw * 180 / Math.PI)}° ${hp.source}`;
          }
        }
      }
      const pose = resolveHeadPose(p.faceFrameRef.current, headPoseDrive.current, now);
      if (genBones && genRest) {
        const a = animRef.current;
        const elapsed = now - a.start;
        if (elapsed > ANIM_SECONDS[a.name]) {
          animRef.current = { name: 'idle', start: now };
          setAnim('idle');
        }
        poseGenerated(genBones, genRest, now, animRef.current.name, now - animRef.current.start,
          anchorPlane ? null : pose);
        const neck = genBones.get('Neck'), head = genBones.get('Head');
        if (neck && head) anchorMesh?.followNeck(neck, head);
      }
      mixer?.update(dt);
      // Smoothly damp uniform character scale at 60fps with zero WebGL rebuilds.
      const targetHeight = clampHeightScale(heightScaleRef.current);
      if (Math.abs(curHeight - targetHeight) > 0.0005) {
        curHeight = THREE.MathUtils.damp(curHeight, targetHeight, 10, dt);
        avatarRoot.scale.setScalar(curHeight);
        updateShadow(curHeight);
        // Only nudge the camera back if a tall scale would clip the head above the frame,
        // keeping the floor fixed so height growth remains unmistakably visible.
        if (baseFrameBox) {
          const topY = baseFrameBox.max.y * curHeight;
          const dist = camera.position.distanceTo(controls.target);
          const halfVisH = Math.tan(THREE.MathUtils.degToRad(camera.fov) / 2) * dist;
          const neededTop = topY * 1.1;
          const currentTop = controls.target.y + halfVisH;
          if (neededTop > currentTop) {
            const extra = neededTop - currentTop;
            const dir = camera.position.clone().sub(controls.target).normalize();
            camera.position.addScaledVector(dir, extra * 2.2);
          }
        }
      }
      // Head pose mirrors the portrait too: texture head pose is zeroed
      // in mirrorFaceParams, the 3D head bone carries it instead.
      if (anchorPlane) {
        // Face rotation is already in the anchor shader.
      } else if (genBones) {
        // Handled by poseGenerated above.
      } else if (headBone) {
        const r = rest.get(headBone.name);
        if (r) {
          headBone.quaternion.copy(r.q).multiply(
            new THREE.Quaternion().setFromEuler(
              new THREE.Euler(-pose.pitch, pose.yaw, -pose.roll)));
        }
      }
      controls.update();
      builtGroom?.setPose(now, pose.yaw, pose.pitch, pose.roll, hairSwayRef.current);
      if (tonePending && source && faceHandle) {
        tonePending = false;
        if (projected) {
          projected.setColors(ctx, hairColor);
        } else {
          harmonizeFace(renderer, scene, camera, faceHandle.mesh, ctx);
        }
      }
      if (anchorPlane && anchorHead && anchorHeadObj && anchorLocalCenter) {
        anchorHeadObj.updateWorldMatrix(true, false);
        const center = anchorHeadObj.localToWorld(anchorLocalCenter.clone());
        const rootScale = avatarRoot.scale.x || 1;
        const c = anchorHead.crop;
        // Plate height maps the crop onto the model head box: crop spans
        // c.h portrait px where 2*sphereRy px = the head envelope height.
        const plateH = anchorBoxSize.y * (c.h / Math.max(1, 2 * anchorHead.sphereRy)) * fit.scale * rootScale;
        const plateW = plateH * (c.w / Math.max(1, c.h));
        const fwd = new THREE.Vector3(0, 0, flip ? -1 : 1);
        center.addScaledVector(fwd, anchorBoxSize.z * 0.2 * rootScale + fit.z * anchorBoxSize.y * rootScale);
        // Keep the sphere centre on the model head centre even when the
        // crop extends further down for long hair.
        const pxToWorld = (anchorBoxSize.y / Math.max(1, 2 * anchorHead.sphereRy)) * fit.scale * rootScale;
        center.x += ((c.x + c.w / 2) - anchorHead.sphereCx) * pxToWorld
          + fit.x * anchorBoxSize.y * rootScale;
        center.y -= ((c.y + c.h / 2) - anchorHead.sphereCy) * pxToWorld
          + fit.y * anchorBoxSize.y * rootScale;
        if (genBones) {
          const pivot = anchorLocalCenter.clone().applyMatrix4(anchorHeadObj.matrixWorld);
          anchorHeadObj.getWorldQuaternion(anchorPlane.quaternion);
          center.sub(pivot).applyQuaternion(anchorPlane.quaternion).add(pivot);
          if (flip) anchorPlane.rotateY(Math.PI);
        } else {
          anchorPlane.rotation.set(0, flip ? Math.PI : 0, 0);
        }
        anchorPlane.position.copy(center);
        anchorPlane.scale.set(plateW, plateH, plateW);
        anchorMesh?.syncBridge();
        if (builtGroom && groomBounds) anchorMesh?.syncHair(builtGroom.group, groomBounds);
      }
      if (builtGroom && genBones && genNeckMesh) {
        const neck = genBones.get('Neck'), head = genBones.get('Head');
        const left = genBones.get('LeftShoulder'), right = genBones.get('RightShoulder');
        if (neck && head && left && right) {
          neck.getWorldPosition(neckStart);
          head.getWorldPosition(neckEnd);
          neckEnd.lerp(neckStart, 0.2);
          left.getWorldPosition(shoulderStart);
          right.getWorldPosition(shoulderEnd);
          genNeckMesh.getWorldScale(neckScale);
          if (!genNeckMesh.geometry.boundingBox) genNeckMesh.geometry.computeBoundingBox();
          const bounds = genNeckMesh.geometry.boundingBox!;
          const radius = Math.max(bounds.max.x - bounds.min.x, bounds.max.z - bounds.min.z)
            * 0.5 * Math.max(Math.abs(neckScale.x), Math.abs(neckScale.z));
          builtGroom.setClearance({
            neck: [neckStart, neckEnd, radius],
            shoulders: [shoulderStart, shoulderEnd, radius],
          });
        } else {
          builtGroom.setClearance(null);
        }
      }
      renderer.render(scene, camera);
      raf = requestAnimationFrame(loop);
    };
    loop();

    return () => {
      dead = true;
      clearTimeout(stall);
      ro.disconnect();
      cancelAnimationFrame(raf);
      resetViewRef.current = null;
      if (underlayPlane) {
        (underlayPlane.material as THREE.MeshBasicMaterial).map?.dispose();
      }
      anchorMesh?.dispose();
      rebuildHairRef.current = null;
      updateHairShaderRef.current = null;
      updatePhotoHairEarsRef.current = null;
      updateAdamsAppleRef.current = null;
      updateNeckFrontFlatRef.current = null;
      if (url) URL.revokeObjectURL(url);
      delete (window as unknown as { avatar3d?: Avatar3DApi }).avatar3d;
      disposeHair();
      controls.dispose();
      projected?.dispose();
      if (genNeckMesh instanceof THREE.SkinnedMesh) genNeckMesh.skeleton.dispose();
      texture.dispose();
      floorTex.dispose();
      shadowTex.dispose();
      scene.traverse((o) => {
        const m = o as THREE.Mesh;
        if (!m.isMesh) return;
        m.geometry.dispose();
        ([] as THREE.Material[]).concat(m.material).forEach((x) => {
          const std = x as THREE.MeshStandardMaterial;
          if (std.map && m.userData?.generatedHair) std.map.dispose();
          x.dispose();
        });
      });
      renderer.dispose();
      renderer.forceContextLoss();
      renderer.domElement.remove();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [mode, file, fit, flip, verts, props.portraitSrc, regen, hairOn, hairVolume, hairLength, faceFitMode]);

  useEffect(() => {
    rebuildHairRef.current?.();
  }, [customGroom]);

  useEffect(() => {
    updateHairShaderRef.current?.(hairSheen, hairSway);
  }, [hairSheen, hairSway]);

  useEffect(() => {
    updatePhotoHairEarsRef.current?.(photoHairEars);
  }, [photoHairEars]);

  const propAdamsApple = getThroatConfigFast(props.landmarks).adamsApple ?? 1.0;
  useEffect(() => {
    adamsAppleRef.current = propAdamsApple;
    setAdamsAppleState(propAdamsApple);
    updateAdamsAppleRef.current?.(propAdamsApple);
  }, [propAdamsApple]);

  const propNeckFrontFlat =
    getThroatConfigFast(props.landmarks).neckFrontFlatRatio ?? DEFAULT_NECK_FRONT_FLAT_RATIO;
  useEffect(() => {
    neckFrontFlatRef.current = propNeckFrontFlat;
    setNeckFrontFlatState(propNeckFrontFlat);
    updateNeckFrontFlatRef.current?.(propNeckFrontFlat);
  }, [propNeckFrontFlat]);

  useEffect(() => {
    const id = requestAnimationFrame(() => resetViewRef.current?.());
    return () => cancelAnimationFrame(id);
  }, [fullscreen]);

  const fileInputId = useId();
  const displayHeightCm = Math.round(baseHeightCm * heightScale);

  const slider = (key: keyof FaceFit, label: string, min: number, max: number) => (
    <label className="flex min-h-9 items-center gap-2 text-xs">
      <span className="w-12 shrink-0 whitespace-nowrap text-slate-200">{label}</span>
      <input type="range" className="h-9 min-w-0 flex-1 accent-blue-500" min={min} max={max} step={0.01} value={fit[key]}
        aria-label={label}
        onChange={(e) => setFit({ ...fit, [key]: Number(e.target.value) })} />
      <span className="w-10 shrink-0 text-right text-xs tabular-nums text-slate-400">{fit[key].toFixed(2)}</span>
    </label>
  );

  const segBtn = (active: boolean) =>
    `min-h-10 flex-1 rounded-lg px-2 text-sm font-semibold transition-colors ${active ? 'bg-blue-600 text-white' : 'bg-slate-800 text-slate-300 hover:bg-slate-700 active:bg-slate-700'}`;
  const animBtn = (name: TestAnim, label: string) => (
    <button type="button" onClick={() => playAnim(name)} aria-pressed={anim === name}
      className={`min-h-10 flex-1 rounded-lg px-2 text-sm font-semibold transition-colors ${anim === name ? 'bg-emerald-600 text-white' : 'bg-slate-800 text-slate-200 hover:bg-slate-700 active:bg-slate-700'}`}>
      {label}
    </button>
  );

  const heightControl = (
    <div className="mb-1.5 rounded-xl border border-slate-700/70 bg-slate-800/70 px-3 py-2">
      <div className="flex items-center justify-between gap-2 text-xs">
        <span className="font-semibold text-slate-200">身高大小</span>
        <div className="flex items-center gap-2">
          <span className="tabular-nums text-blue-300 font-semibold">
            {displayHeightCm} cm · {heightScale.toFixed(2)}x
          </span>
          {Math.abs(heightScale - 1) > 0.005 && (
            <button
              type="button"
              onClick={() => setHeightScale(1)}
              className="rounded-md bg-slate-700 px-1.5 py-0.5 text-[11px] font-medium text-slate-200 hover:bg-slate-600 active:bg-slate-600"
            >
              还原
            </button>
          )}
        </div>
      </div>
      <div className="mt-1 flex items-center gap-2">
        <span className="text-[11px] tabular-nums text-slate-400">{Math.round(baseHeightCm * HEIGHT_MIN)}</span>
        <input
          type="range"
          className="h-9 min-w-0 flex-1 accent-sky-400"
          min={HEIGHT_MIN}
          max={HEIGHT_MAX}
          step={0.01}
          value={heightScale}
          aria-label="身高大小"
          onChange={(e) => setHeightScale(Number(e.target.value))}
        />
        <span className="text-[11px] tabular-nums text-slate-400">{Math.round(baseHeightCm * HEIGHT_MAX)}</span>
      </div>
      <div className="mt-1 flex gap-1.5" role="group" aria-label="身高快捷预设">
        {[
          { label: '0.80x', val: 0.8 },
          { label: '1.00x', val: 1.0 },
          { label: '1.15x', val: 1.15 },
          { label: '1.35x', val: 1.35 },
        ].map((preset) => {
          const active = Math.abs(heightScale - preset.val) < 0.015;
          return (
            <button
              key={preset.label}
              type="button"
              onClick={() => setHeightScale(preset.val)}
              aria-pressed={active}
              className={`min-h-7 flex-1 rounded-md px-1 text-[11px] font-semibold tabular-nums transition-colors ${
                active
                  ? 'bg-sky-500 text-slate-950'
                  : 'bg-slate-900/70 text-slate-300 hover:bg-slate-700'
              }`}
            >
              {preset.label}
            </button>
          );
        })}
      </div>
    </div>
  );

  const adamsAppleControl = (
    <div className="mb-1.5 rounded-xl border border-slate-700/70 bg-slate-800/70 px-3 py-2">
      <div className="flex items-center justify-between gap-2 text-xs">
        <span className="font-semibold text-slate-200">喉结凸起度</span>
        <div className="flex items-center gap-2">
          <span className="tabular-nums text-teal-300 font-semibold">
            {adamsApple.toFixed(2)}x
          </span>
          {Math.abs(adamsApple - 1) > 0.01 && (
            <button
              type="button"
              onClick={() => updateAdamsApple(1)}
              className="rounded-md bg-slate-700 px-1.5 py-0.5 text-[11px] font-medium text-slate-200 hover:bg-slate-600 active:bg-slate-600"
            >
              还原
            </button>
          )}
        </div>
      </div>
      <div className="mt-1 flex items-center gap-2">
        <span className="text-[11px] tabular-nums text-slate-400">平</span>
        <input
          type="range"
          className="h-9 min-w-0 flex-1 accent-teal-400"
          min={0}
          max={2.5}
          step={0.05}
          value={adamsApple}
          aria-label="喉结凸起度"
          onChange={(e) => updateAdamsApple(Number(e.target.value))}
        />
        <span className="text-[11px] tabular-nums text-slate-400">凸</span>
      </div>
      <div className="mt-1 flex gap-1.5" role="group" aria-label="喉结凸起预设">
        {[
          { label: '平滑 0', val: 0 },
          { label: '自然 1.0', val: 1.0 },
          { label: '明显 1.8', val: 1.8 },
        ].map((preset) => {
          const active = Math.abs(adamsApple - preset.val) < 0.04;
          return (
            <button
              key={preset.label}
              type="button"
              onClick={() => updateAdamsApple(preset.val)}
              aria-pressed={active}
              className={`min-h-7 flex-1 rounded-md px-1 text-[11px] font-semibold tabular-nums transition-colors ${
                active
                  ? 'bg-teal-400 text-slate-950'
                  : 'bg-slate-900/70 text-slate-300 hover:bg-slate-700'
              }`}
            >
              {preset.label}
            </button>
          );
        })}
      </div>
    </div>
  );

  const neckFrontFlatControl = (
    <div className="mb-1.5 rounded-xl border border-slate-700/70 bg-slate-800/70 px-3 py-2">
      <div className="flex items-center justify-between gap-2 text-xs">
        <span className="font-semibold text-slate-200">前颈平坦占比</span>
        <div className="flex items-center gap-2">
          <span className="tabular-nums text-teal-300 font-semibold">
            {Math.round(neckFrontFlat * 100)}%
          </span>
          {Math.abs(neckFrontFlat - DEFAULT_NECK_FRONT_FLAT_RATIO) > 0.005 && (
            <button
              type="button"
              onClick={() => updateNeckFrontFlat(DEFAULT_NECK_FRONT_FLAT_RATIO)}
              className="rounded-md bg-slate-700 px-1.5 py-0.5 text-[11px] font-medium text-slate-200 hover:bg-slate-600 active:bg-slate-600"
            >
              还原
            </button>
          )}
        </div>
      </div>
      <div className="mt-1 flex items-center gap-2">
        <span className="text-[11px] tabular-nums text-slate-400">全圆</span>
        <input
          type="range"
          className="h-9 min-w-0 flex-1 accent-teal-400"
          min={0}
          max={0.8}
          step={0.01}
          value={neckFrontFlat}
          aria-label="前颈平坦占比"
          onChange={(e) => updateNeckFrontFlat(Number(e.target.value))}
        />
        <span className="text-[11px] tabular-nums text-slate-400">宽平</span>
      </div>
      <div className="mt-1 flex gap-1.5" role="group" aria-label="前颈平坦占比预设">
        {[
          { label: '全圆 0%', val: 0 },
          { label: '1/4 25%', val: 0.25 },
          { label: '1/3 33%', val: 0.33 },
          { label: '半平 50%', val: 0.5 },
          { label: '宽平 70%', val: 0.7 },
        ].map((preset) => {
          const active = Math.abs(neckFrontFlat - preset.val) < 0.02;
          return (
            <button
              key={preset.label}
              type="button"
              onClick={() => updateNeckFrontFlat(preset.val)}
              aria-pressed={active}
              className={`min-h-7 flex-1 rounded-md px-1 text-[11px] font-semibold tabular-nums transition-colors ${
                active
                  ? 'bg-teal-400 text-slate-950'
                  : 'bg-slate-900/70 text-slate-300 hover:bg-slate-700'
              }`}
            >
              {preset.label}
            </button>
          );
        })}
      </div>
    </div>
  );

  const controlsBody = (
    <>
      {heightControl}
      {(mode === 'generated' || Boolean(verts)) && adamsAppleControl}
      {(mode === 'generated' || Boolean(verts)) && neckFrontFlatControl}
      {mode === 'generated' && (
        <div className="mb-1 flex gap-2" role="group" aria-label="动作测试">
          {animBtn('idle', '待机')}
          {animBtn('wave', '👋 挥手')}
          {animBtn('nod', '点头')}
        </div>
      )}
      <div className="mb-1 rounded-xl border border-slate-700/70 bg-slate-800/70 px-3 py-1.5">
        <label className="flex min-h-9 cursor-pointer items-center gap-2 text-sm">
          <input type="checkbox" className="h-5 w-5 shrink-0 accent-sky-400" checked={photoHairEars}
            onChange={(e) => setPhotoHairEars(e.target.checked)} />
          <span className="font-semibold text-slate-100">贴合原图头发与耳朵</span>
          <span className="min-w-0 truncate text-[11px] text-sky-300">零畸变 · 零延迟</span>
        </label>
        <label className="flex min-h-9 cursor-pointer items-center gap-2 text-sm">
          <input type="checkbox" className="h-5 w-5 shrink-0 accent-amber-500" checked={hairOn}
            onChange={(e) => setHairOn(e.target.checked)} />
          <span className="font-semibold text-slate-100">叠加 3D 立体发束</span>
          {hairOn && hairStyle && (
            <span className="min-w-0 truncate text-xs text-amber-300">{hairStyle}</span>
          )}
        </label>
        <>
            <div className="mb-1 flex gap-2">
              <button
                type="button"
                onClick={() => setGroomOpen(true)}
                className="min-h-9 flex-1 rounded-lg bg-amber-500/20 px-2 text-xs font-semibold text-amber-200 border border-amber-500/40 hover:bg-amber-500/30 active:bg-amber-500/35"
              >
                {customGroom ? '✨ 打开 3D 发束造型室（继续精修）' : '✨ 打开专业 3D 发束造型室'}
              </button>
              {customGroom && (
                <button
                  type="button"
                  onClick={() => { setCustomGroom(null); setCustomRecipe(null); setHairImportNote(''); }}
                  className="min-h-9 rounded-lg bg-slate-700/80 px-2.5 text-xs font-semibold text-slate-200 hover:bg-slate-600"
                >
                  重置
                </button>
              )}
            </div>
            <input
              ref={hairFileInputRef}
              type="file"
              accept=".json,.txt,application/json"
              className="sr-only"
              onChange={(e) => {
                const f = e.target.files?.[0];
                e.target.value = '';
                if (!f) return;
                const reader = new FileReader();
                reader.onload = () => {
                  try {
                    const parsed = parseHairParamFile(String(reader.result ?? ''));
                    setHairOn(true);
                    setHairSheen(parsed.groom.sheen);
                    setCustomRecipe(parsed.recipe ?? null);
                    setCustomGroom(parsed.groom);
                    setHairImportNote(`已导入：${parsed.label}`);
                  } catch (err) {
                    setHairImportNote(`导入失败：${(err as Error).message}`);
                  }
                };
                reader.readAsText(f);
              }}
            />
            <div className="mb-1 flex flex-wrap gap-1.5">
              <button
                type="button"
                onClick={() => hairFileInputRef.current?.click()}
                className="min-h-8 flex-1 rounded-lg border border-sky-500/40 bg-sky-500/15 px-2 text-[11px] font-semibold text-sky-200 hover:bg-sky-500/25"
              >
                导入文件
              </button>
              <button
                type="button"
                aria-expanded={pasteOpen}
                onClick={() => setPasteOpen((prev) => !prev)}
                className={`min-h-8 flex-1 rounded-lg px-2 text-[11px] font-semibold transition-colors ${
                  pasteOpen
                    ? 'border border-sky-400 bg-sky-500/30 text-white'
                    : 'border border-sky-500/40 bg-sky-500/15 text-sky-200 hover:bg-sky-500/25'
                }`}
              >
                粘贴 JSON
              </button>
              <button
                type="button"
                onClick={async () => {
                  const spec = skullSpecRef.current ?? extractSkullGeometrySpec(null, live.current.landmarks);
                  const promptText = buildExternalAiHairPrompt(spec);
                  try {
                    await navigator.clipboard.writeText(promptText);
                    setHairImportNote('已复制含头颅几何参数的 v2 AI 提示词');
                  } catch {
                    setPasteOpen(true);
                    setPasteJson(promptText);
                    setHairImportNote('剪贴板受限，已将含头颅参数的提示词填入下方框供手动复制');
                  }
                }}
                className="min-h-8 flex-1 rounded-lg bg-slate-700/80 px-2 text-[11px] font-semibold text-slate-200 hover:bg-slate-600"
              >
                复制 AI 提示词
              </button>
              {customGroom && (
                <button
                  type="button"
                  onClick={() => {
                    const json = exportHairJson(customGroom, customRecipe);
                    const blob = new Blob([json], { type: 'application/json;charset=utf-8' });
                    const url = URL.createObjectURL(blob);
                    const a = document.createElement('a');
                    a.href = url;
                    a.download = `${(customRecipe?.meta?.name ?? customGroom.presetName ?? 'hairstyle').replace(/[^\w\u4e00-\u9fa5-]+/g, '_')}.hair.json`;
                    a.click();
                    URL.revokeObjectURL(url);
                  }}
                  className="min-h-8 rounded-lg bg-slate-700/80 px-2 text-[11px] font-semibold text-slate-200 hover:bg-slate-600"
                >
                  导出
                </button>
              )}
            </div>
            {pasteOpen && (
              <div className="mb-1.5 rounded-lg border border-sky-500/35 bg-slate-900/90 p-2">
                <textarea
                  rows={4}
                  value={pasteJson}
                  onChange={(e) => setPasteJson(e.target.value)}
                  placeholder='直接粘贴 AI 输出的 avatar3d.hair.v2 / v1 JSON（支持 ```json 代码块）...'
                  className="w-full resize-y rounded-md border border-slate-700 bg-slate-950 p-2 font-mono text-[11px] leading-snug text-slate-200 placeholder:text-slate-500 focus:border-sky-400 focus:outline-none"
                />
                <div className="mt-1.5 flex gap-1.5">
                  <button
                    type="button"
                    disabled={!pasteJson.trim()}
                    onClick={() => {
                      try {
                        const parsed = parseHairParamFile(pasteJson);
                        setHairOn(true);
                        setHairSheen(parsed.groom.sheen);
                        setCustomRecipe(parsed.recipe ?? null);
                        setCustomGroom(parsed.groom);
                        const warn = parsed.warnings.length > 0 ? `（${parsed.warnings[0]}）` : '';
                        setHairImportNote(`已从粘贴文本生成：${parsed.label}${warn}`);
                      } catch (err) {
                        setHairImportNote(`解析失败：${(err as Error).message}`);
                      }
                    }}
                    className="min-h-8 flex-1 rounded-md bg-sky-500 px-2 text-[11px] font-bold text-slate-950 hover:bg-sky-400 disabled:opacity-40"
                  >
                    解析生成 3D 头发
                  </button>
                  <button
                    type="button"
                    onClick={() => setPasteJson('')}
                    className="min-h-8 rounded-md bg-slate-800 px-2.5 text-[11px] font-semibold text-slate-300 hover:bg-slate-700"
                  >
                    清空
                  </button>
                </div>
              </div>
            )}
            {hairImportNote && (
              <p className="mb-1 text-[11px] leading-snug text-sky-300">{hairImportNote}</p>
            )}
            {hairOn && (
              <>
                <label className="flex min-h-9 items-center gap-2 text-xs">
                  <span className="w-12 shrink-0 whitespace-nowrap text-slate-200">发丝光泽</span>
                  <input type="range" className="h-9 min-w-0 flex-1 accent-amber-500" min={0.1} max={1.5} step={0.05}
                    value={hairSheen} aria-label="发丝各向异性光泽"
                    onChange={(e) => setHairSheen(Number(e.target.value))} />
                  <span className="w-10 shrink-0 text-right text-xs tabular-nums text-slate-400">{hairSheen.toFixed(2)}</span>
                </label>
                <label className="flex min-h-8 cursor-pointer items-center gap-2 text-xs text-slate-200">
                  <input type="checkbox" className="h-4 w-4 accent-amber-500" checked={hairSway}
                    onChange={(e) => setHairSway(e.target.checked)} />
                  <span>自然发梢微风飘动</span>
                </label>
                {!customGroom && (
                  <>
                    <label className="flex min-h-9 items-center gap-2 text-xs">
                      <span className="w-12 shrink-0 whitespace-nowrap text-slate-200">发量</span>
                      <input type="range" className="h-9 min-w-0 flex-1 accent-amber-500" min={0.6} max={1.6} step={0.05}
                        value={hairVolume} aria-label="发量"
                        onChange={(e) => setHairVolume(Number(e.target.value))} />
                      <span className="w-10 shrink-0 text-right text-xs tabular-nums text-slate-400">{hairVolume.toFixed(2)}</span>
                    </label>
                    <label className="flex min-h-9 items-center gap-2 text-xs">
                      <span className="w-12 shrink-0 whitespace-nowrap text-slate-200">发长</span>
                      <input type="range" className="h-9 min-w-0 flex-1 accent-amber-500" min={0.4} max={1.8} step={0.05}
                        value={hairLength} aria-label="发长"
                        onChange={(e) => setHairLength(Number(e.target.value))} />
                      <span className="w-10 shrink-0 text-right text-xs tabular-nums text-slate-400">{hairLength.toFixed(2)}</span>
                    </label>
                  </>
                )}
              </>
            )}
          </>
      </div>
      <div className="mb-1 flex items-center gap-2">
        <button type="button" aria-pressed={talking}
          onClick={() => {
            const on = !talking;
            setTalking(on);
            if (talkTimerRef.current) {
              clearTimeout(talkTimerRef.current);
              talkTimerRef.current = null;
            }
            faceDrive.current.testUntil = on ? performance.now() / 1000 + 6 : 0;
            if (on) talkTimerRef.current = setTimeout(() => setTalking(false), 6100);
          }}
          className={`min-h-10 flex-1 rounded-lg px-2 text-sm font-semibold ${talking ? 'bg-rose-600 text-white' : 'bg-blue-600 text-white hover:bg-blue-500 active:bg-blue-700'}`}>
          {talking ? '⏹ 停止测试' : '🗣 测试说话'}
        </button>
        <span ref={mouthStatusRef} className="min-w-0 flex-1 truncate text-xs text-slate-400">
          口型 0% · 眨眼 0% · 与主图同步中
        </span>
      </div>
      <div className="mb-1 flex gap-2" role="group" aria-label="面部测试">
        <button type="button"
          onClick={() => { faceDrive.current.blinkStart = performance.now() / 1000; }}
          className="min-h-10 flex-1 rounded-lg bg-slate-800 px-2 text-sm font-semibold text-slate-200 hover:bg-slate-700 active:bg-slate-700">
          👁 眨眼
        </button>
        <button type="button"
          onClick={() => { faceDrive.current.expressionUntil = performance.now() / 1000 + 2.6; }}
          className="min-h-10 flex-1 rounded-lg bg-slate-800 px-2 text-sm font-semibold text-slate-200 hover:bg-slate-700 active:bg-slate-700">
          😊 表情
        </button>
      </div>
      <div className="mb-1 flex gap-2" role="group" aria-label="转头">
        <button type="button" aria-pressed={headPoseUi.auto}
          onClick={() => updateHeadPose({ auto: !headPoseUi.auto, yawDeg: 0, pitchDeg: 0, rollDeg: 0 })}
          className={`min-h-10 flex-1 rounded-lg px-2 text-sm font-semibold ${headPoseUi.auto ? 'bg-sky-600 text-white' : 'bg-slate-800 text-slate-200 hover:bg-slate-700'}`}>
          🔄 自动转头{headPoseUi.auto ? '开' : '关'}
        </button>
        <button type="button"
          onClick={() => updateHeadPose({ yawDeg: 0, pitchDeg: 0, rollDeg: 0, auto: false })}
          className="min-h-10 flex-1 rounded-lg bg-slate-800 px-2 text-sm font-semibold text-slate-200 hover:bg-slate-700">
          回正
        </button>
      </div>
      {([
        ['yawDeg', '左右转', -28, 28],
        ['pitchDeg', '上下点头', -16, 16],
        ['rollDeg', '歪头', -12, 12],
      ] as const).map(([key, label, min, max]) => (
        <label key={key} className="flex min-h-9 items-center gap-2 text-xs">
          <span className="w-16 shrink-0 whitespace-nowrap text-slate-200">{label}</span>
          <input type="range" className="h-9 min-w-0 flex-1 accent-sky-500" min={min} max={max} step={1}
            value={headPoseUi[key]} aria-label={label}
            onChange={(e) => updateHeadPose({ [key]: Number(e.target.value), auto: false })} />
          <span className="w-10 shrink-0 text-right text-xs tabular-nums text-slate-400">
            {Math.round(headPoseUi[key])}°
          </span>
        </label>
      ))}
      <p className="mb-1 text-xs leading-snug text-slate-400">
        拖动画面是绕相机看；头本身靠自动转头/滑杆转，主图 Live 时自动跟主图同步。
      </p>
      <label className="flex min-h-9 items-center gap-2 text-xs">
        <span className="w-12 shrink-0 whitespace-nowrap text-slate-200">张嘴</span>
        <input type="range" className="h-9 min-w-0 flex-1 accent-rose-500" min={0} max={1} step={0.01}
          value={manualMouth} aria-label="手动张嘴"
          onChange={(e) => {
            const v = Number(e.target.value);
            setManualMouth(v);
            faceDrive.current.manualMouth = v;
          }} />
        <span className="w-10 shrink-0 text-right text-xs tabular-nums text-slate-400">
          {Math.round(manualMouth * 100)}%
        </span>
      </label>
      {slider('scale', '脸大小', 0.6, 1.6)}
      {slider('x', '左右', -0.3, 0.3)}
      {slider('y', '上下', -0.5, 0.5)}
      {slider('z', '前后', -0.3, 0.3)}
      {slider('relief', '立体', 0, 1.2)}
      {mode === 'upload' && (
        <label className="flex min-h-10 cursor-pointer items-center gap-3 text-sm">
          <input type="checkbox" className="h-5 w-5 shrink-0 accent-blue-500" checked={flip}
            onChange={(e) => setFlip(e.target.checked)} />
          模型背对时转 180°
        </label>
      )}
    </>
  );

  const sourceSelector = (
    <>
      <div className="flex gap-2" role="group" aria-label="模型来源">
        <button type="button" className={segBtn(mode === 'generated')} aria-pressed={mode === 'generated'}
          onClick={() => { setMode('generated'); setRegen((n) => n + 1); }}>
          ✨ 按照片生成
        </button>
        <button type="button" className={segBtn(mode === 'upload')} aria-pressed={mode === 'upload'}
          onClick={() => setMode('upload')}>
          上传模型
        </button>
      </div>
      {mode === 'upload' && (
        <>
          <input id={fileInputId} type="file" accept=".glb,.gltf,.vrm" className="sr-only"
            onChange={(e) => setFile(e.target.files?.[0] ?? null)} />
          <label htmlFor={fileInputId}
            className="mt-2 flex min-h-11 cursor-pointer items-center justify-center gap-2 rounded-xl border border-dashed border-blue-400/70 bg-blue-500/10 px-3 text-sm font-semibold text-blue-200 hover:bg-blue-500/20 active:bg-blue-500/25">
            <span aria-hidden>⬆</span>
            <span className="min-w-0 truncate">{file ? `更换模型 · ${file.name}` : '上传 3D 模型（.glb / .vrm）'}</span>
          </label>
        </>
      )}
      <p className="mt-1.5 text-xs leading-snug text-slate-300 line-clamp-2">
        {mode === 'upload' && !verts
          ? '请先在编辑器里运行 MediaPipe 自动拟合 3D 头部（facemesh），再上传模型。'
          : msg}
      </p>
      <div className="mt-2">
        <div className="mb-1 text-xs font-semibold text-slate-200">贴脸方式</div>
        <div className="flex gap-2" role="group" aria-label="贴脸方式">
          <button type="button" className={segBtn(faceFitMode === 'projection')}
            aria-pressed={faceFitMode === 'projection'}
            onClick={() => setFaceFitMode('projection')}>
            地标投影
          </button>
          <button type="button" className={segBtn(faceFitMode === 'anchor-mesh')}
            aria-pressed={faceFitMode === 'anchor-mesh'}
            disabled={!hasAnchorMesh(verts)}
            onClick={() => setFaceFitMode('anchor-mesh')}>
            锚点编辑网格
          </button>
        </div>
        <p className="mt-1 text-xs leading-snug text-slate-400">
          {faceFitModeNote(faceFitMode, verts)}
        </p>
        {faceFitMode === 'anchor-mesh' && (
          <div className="mt-2 flex items-center gap-2 text-xs text-slate-300">
            <label className="min-h-9 cursor-pointer rounded-lg bg-slate-700/80 px-2.5 py-2 font-semibold hover:bg-slate-600">
              {backPhoto ? '更换背面照' : '上传背面照'}
              <input type="file" accept="image/*" className="sr-only"
                onChange={async (e) => {
                  const f = e.target.files?.[0];
                  e.target.value = '';
                  if (!f) return;
                  try {
                    setBackPhoto(await loadBackPhoto(f));
                    setBackNote('背面已合成，拖动画面转到背后查看。');
                  } catch {
                    setBackNote('没有识别到头部：请用纯色背景或抠好图的背面照。');
                  }
                }} />
            </label>
            {backPhoto && (
              <button type="button" className="min-h-9 rounded-lg px-2.5 hover:bg-slate-700"
                onClick={() => { setBackPhoto(null); setBackNote(''); }}>移除</button>
            )}
            <span role="status">{backNote}</span>
          </div>
        )}
        {faceFitMode === 'anchor-mesh' && backPhoto && (
          <div className="mt-1.5 space-y-0.5 text-xs text-slate-300">
            {([
              ['背面缩放', 'scale', 0.7, 1.4],
              ['背面左右', 'dx', -0.2, 0.2],
              ['背面上下', 'dy', -0.2, 0.2],
            ] as const).map(([label, key, min, max]) => (
              <label key={key} className="flex items-center gap-2">
                <span className="w-14 shrink-0">{label}</span>
                <input type="range" className="h-8 min-w-0 flex-1 accent-blue-500"
                  min={min} max={max} step={0.01} value={backAlign[key]}
                  aria-label={label}
                  onChange={(e) => setBackAlign((a) => ({ ...a, [key]: Number(e.target.value) }))} />
                <span className="w-10 shrink-0 text-right tabular-nums">{backAlign[key].toFixed(2)}</span>
              </label>
            ))}
            <button type="button" className="min-h-8 rounded-lg px-2 hover:bg-slate-700"
              onClick={() => setBackAlign(DEFAULT_BACK_ALIGN)}>背面位置重置</button>
          </div>
        )}
      </div>
    </>
  );

  const iconBtn = 'grid h-10 w-10 shrink-0 place-items-center rounded-full bg-slate-800/90 text-sm text-slate-100 hover:bg-slate-700 active:bg-slate-700 border border-slate-700/80';

  return (
    <div
      className={
        fullscreen
          ? 'fixed inset-0 z-[120] bg-slate-950'
          : 'fixed inset-0 z-[100] bg-black/50 desk:pointer-events-none desk:bg-transparent'
      }
    >
      <section
        aria-label="3D 身体模型"
        className={
          fullscreen
            ? 'pointer-events-auto relative h-full w-full overflow-hidden bg-[radial-gradient(circle_at_50%_38%,#334155,#0f172a_74%)] text-slate-100'
            : 'pointer-events-auto absolute inset-0 flex flex-col bg-slate-900 text-slate-100 shadow-2xl desk:inset-auto desk:right-3 desk:bottom-3 desk:max-h-[92dvh] desk:w-96 desk:overflow-hidden desk:rounded-2xl desk:border desk:border-slate-700/70'
        }
        style={
          fullscreen
            ? undefined
            : {
                paddingTop: 'env(safe-area-inset-top)',
                paddingBottom: 'env(safe-area-inset-bottom)',
                paddingLeft: 'env(safe-area-inset-left)',
                paddingRight: 'env(safe-area-inset-right)',
              }
        }
      >
        <header
          className={
            fullscreen
              ? 'pointer-events-none absolute inset-x-0 top-0 z-10 flex items-center justify-between gap-2 px-4 py-3'
              : 'flex shrink-0 items-center gap-2 px-4 pt-3 pb-2 landscape:pt-1 landscape:pb-0'
          }
          style={
            fullscreen
              ? {
                  paddingTop: 'max(12px, env(safe-area-inset-top))',
                  paddingLeft: 'max(16px, env(safe-area-inset-left))',
                  paddingRight: 'max(16px, env(safe-area-inset-right))',
                }
              : undefined
          }
        >
          <div
            className={
              fullscreen
                ? 'pointer-events-auto flex min-w-0 items-center gap-2 rounded-full border border-slate-700/80 bg-slate-900/90 px-3.5 py-1.5 shadow-lg'
                : 'flex min-w-0 flex-1 items-center gap-2'
            }
          >
            <h2 className={fullscreen ? 'truncate text-sm font-bold text-slate-100' : 'truncate text-base font-bold'}>
              3D 身体模型
            </h2>
            {fullscreen && (
              <span className="shrink-0 rounded-full bg-sky-500/20 px-2 py-0.5 text-[11px] font-semibold tabular-nums text-sky-300">
                {displayHeightCm} cm
              </span>
            )}
          </div>
          <div className={fullscreen ? 'pointer-events-auto flex items-center gap-2' : 'flex shrink-0 items-center gap-2'}>
            <button
              type="button"
              onClick={() => resetViewRef.current?.()}
              aria-label="重置视角"
              title="重置视角"
              className={
                fullscreen
                  ? 'flex h-10 items-center gap-1.5 rounded-full border border-slate-700/80 bg-slate-900/90 px-3 text-xs font-semibold text-slate-100 shadow-lg hover:bg-slate-800 active:bg-slate-700'
                  : iconBtn
              }
            >
              <span aria-hidden>⌖</span>
              {fullscreen && <span className="hidden sm:inline">重置视角</span>}
            </button>
            <button
              type="button"
              onClick={toggleFullscreen}
              aria-label={fullscreen ? '退出全屏' : '全屏显示'}
              aria-pressed={fullscreen}
              title={fullscreen ? '退出全屏 (Esc)' : '全屏显示'}
              className={
                fullscreen
                  ? 'flex h-10 items-center gap-1.5 rounded-full border border-slate-700/80 bg-slate-900/90 px-3 text-xs font-semibold text-slate-100 shadow-lg hover:bg-slate-800 active:bg-slate-700'
                  : 'flex h-10 shrink-0 items-center gap-1 rounded-full border border-sky-500/40 bg-sky-500/15 px-3 text-xs font-semibold text-sky-200 hover:bg-sky-500/25 active:bg-sky-500/30'
              }
            >
              <span aria-hidden>{fullscreen ? '⤡' : '⤢'}</span>
              <span className={fullscreen ? 'hidden sm:inline' : ''}>{fullscreen ? '退出全屏' : '全屏'}</span>
            </button>
            <button
              type="button"
              onClick={props.onClose}
              aria-label="关闭"
              title="关闭"
              className={`${iconBtn} text-lg leading-none${fullscreen ? ' shadow-lg' : ''}`}
            >
              ×
            </button>
          </div>
        </header>

        {!fullscreen && (
          <div className="shrink-0 px-4 pb-2">
            {sourceSelector}
          </div>
        )}

        <div className={fullscreen ? 'h-full w-full' : 'flex min-h-0 flex-1 flex-col landscape:flex-row desk:flex-col'}>
          {/* Persistent 3D WebGL stage — never unmounts on fullscreen toggle */}
          <div
            className={
              fullscreen
                ? 'absolute inset-0 touch-none overflow-hidden'
                : 'relative min-h-44 flex-1 touch-none overflow-hidden bg-[radial-gradient(circle_at_50%_35%,#334155,#0f172a_75%)] desk:h-72 desk:flex-none'
            }
          >
            <div ref={hostRef} className="absolute inset-0" />
            {mode === 'upload' && !file && (
              <div className="pointer-events-none absolute inset-0 grid place-items-center px-6 text-center text-sm text-slate-300">
                上传带骨骼的人形模型后<br />在这里预览，拖动可旋转、滚轮或双指缩放
              </div>
            )}
          </div>

          {/* Controls: right-side floating inspector on desktop fullscreen, collapsible bottom dock on mobile fullscreen, standard pane otherwise */}
          <div
            className={
              fullscreen
                ? 'pointer-events-none absolute inset-x-0 bottom-0 z-10 flex flex-col items-center px-3 desk:inset-x-auto desk:top-16 desk:right-4 desk:bottom-4 desk:w-80 desk:items-end desk:px-0'
                : 'max-h-[46dvh] shrink-0 overflow-y-auto px-4 py-2 landscape:max-h-none landscape:w-64 landscape:overflow-y-auto desk:max-h-none desk:min-h-0 desk:flex-1'
            }
            style={
              fullscreen
                ? {
                    paddingBottom: 'max(12px, env(safe-area-inset-bottom))',
                    paddingLeft: 'max(12px, env(safe-area-inset-left))',
                    paddingRight: 'max(12px, env(safe-area-inset-right))',
                  }
                : undefined
            }
          >
            {fullscreen && (
              <button
                type="button"
                onClick={() => setControlsOpen((o) => !o)}
                aria-expanded={controlsOpen}
                className="pointer-events-auto mb-2 flex h-9 items-center gap-1.5 rounded-full border border-slate-700/80 bg-slate-900/92 px-3.5 text-xs font-semibold text-slate-200 shadow-lg hover:bg-slate-800 active:bg-slate-700"
              >
                <span aria-hidden>{controlsOpen ? '▾' : '▴'}</span>
                <span>{controlsOpen ? '收起控制面板' : `展开控制 · 身高 ${displayHeightCm} cm`}</span>
              </button>
            )}
            {(!fullscreen || controlsOpen) && (
              <div
                className={
                  fullscreen
                    ? 'pointer-events-auto w-full max-w-md max-h-[42dvh] overflow-y-auto rounded-2xl border border-slate-700/80 bg-slate-900/92 px-4 py-3 shadow-2xl desk:max-h-full desk:max-w-none'
                    : ''
                }
              >
                {fullscreen && (
                  <div className="mb-2 border-b border-slate-800 pb-2">
                    {sourceSelector}
                  </div>
                )}
                {controlsBody}
              </div>
            )}
          </div>
        </div>
      </section>
      {groomOpen && (
        <HairGroomStudioModal
          portraitSrc={props.portraitSrc}
          landmarks={props.landmarks}
          initialGroom={customGroom}
          initialRecipe={customRecipe}
          defaultHairColor={defaultHairColorRef.current}
          hairMask={hairMaskRef.current}
          skullSpec={skullSpecRef.current ?? extractSkullGeometrySpec(null, props.landmarks)}
          onApply={(nextGroom, nextRecipe) => {
            setHairOn(true);
            setHairSheen(nextGroom.sheen);
            setCustomRecipe(nextRecipe);
            setCustomGroom(nextGroom);
            setHairImportNote(nextRecipe?.meta?.name ? `已应用参数化发型：${nextRecipe.meta.name}` : '');
            setGroomOpen(false);
          }}
          onClose={() => setGroomOpen(false)}
        />
      )}
    </div>
  );
}

export default TalkingHead3D;

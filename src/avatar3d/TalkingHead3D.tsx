import { useEffect, useId, useRef, useState } from 'react';
import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import type { BodyRigState, FaceLandmarks, MouthStyle } from '../core/types';
import { applyImageCorsPolicy } from '../core/helpers/portraitImage';
import { getLastRenderedHeadTexture, preparePortraitBuffer, renderLipSyncFrame } from '../player/api/lipSyncRenderer';
import { harmonizeFace } from './harmonizeFace';
import { projectFace, type ProjectedFace } from './projectFace';
import { createStrandTexture, dressHair, paintPhotoHair } from './hairTexture';
import { buildFace, DEFAULT_FIT, findHead, headBox, type BuiltFaceMesh, type FaceFit } from './faceOnModel';
import {
  applyFaceDrive, idleFaceDrive, mirrorFaceParams, sharedHeadPose,
  type FaceDrive, type SharedFaceFrame,
} from './faceFrame';
import {
  ANIM_SECONDS, buildProceduralBody, DEFAULT_COLORS, deriveProportions,
  poseGenerated, samplePhotoColors, type TestAnim,
} from './proceduralBody';
import { analyzeHairstyle, buildHairMesh, type HairMaskAlpha } from './hairReconstruct';

interface Props {
  portraitSrc: string;
  landmarks: FaceLandmarks;
  bodyRig?: BodyRigState | null;
  mouthStyle: MouthStyle;
  /** Latest main-stage frame; the 3D face mirrors it exactly. */
  faceFrameRef: { current: SharedFaceFrame | null };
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
  const [fit, setFit] = useState<FaceFit>(DEFAULT_FIT);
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
  // Hairstyle reconstructed from the photo (segmentation mask + hair anchors).
  const [hairOn, setHairOn] = useState(true);
  const [hairVolume, setHairVolume] = useState(1);
  const [hairLength, setHairLength] = useState(1);
  const [hairStyle, setHairStyle] = useState('');
  const faceDrive = useRef<FaceDrive>(idleFaceDrive());
  const mouthStatusRef = useRef<HTMLSpanElement>(null);
  const animRef = useRef<{ name: TestAnim; start: number }>({ name: 'idle', start: 0 });
  const [msg, setMsg] = useState('正在按照片比例生成 3D 模型…');
  const verts = props.landmarks.headSphere?.meshData?.verts;

  const setHeightScale = (next: number) => {
    const clamped = clampHeightScale(next);
    heightScaleRef.current = clamped;
    setHeightScaleState(clamped);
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
    let projected: ProjectedFace | null = null;
    const strands = createStrandTexture();
    const hairCanvas = document.createElement('canvas');
    hairCanvas.width = hairCanvas.height = 720;
    const photoHair = new THREE.CanvasTexture(hairCanvas);
    photoHair.colorSpace = THREE.NoColorSpace;
    let hairPainted = false;
    const dirtyOut = { x: 0, y: 0, w: 0, h: 0 };
    const subCanvas = document.createElement('canvas');
    const subCtx = subCanvas.getContext('2d');

    const uploadFaceRegion = (rect: { x: number; y: number; w: number; h: number } | null) => {
      if (!texAllocated) {
        texture.needsUpdate = true;
        texAllocated = true;
        return;
      }
      if (!rect || rect.w <= 0 || rect.h <= 0 || rect.w * rect.h >= SIZE * SIZE * 0.8) {
        texture.needsUpdate = true;
        return;
      }
      try {
        const gl = renderer.getContext();
        const texProps = renderer.properties.get(texture) as { __webglTexture?: WebGLTexture };
        const glTex = texProps.__webglTexture;
        if (!glTex || !subCtx) {
          texture.needsUpdate = true;
          return;
        }
        const dx = Math.max(0, rect.x | 0);
        const dy = Math.max(0, rect.y | 0);
        const dw = Math.min(SIZE - dx, rect.w | 0);
        const dh = Math.min(SIZE - dy, rect.h | 0);
        if (dw <= 0 || dh <= 0) return;
        if (subCanvas.width !== dw || subCanvas.height !== dh) {
          subCanvas.width = dw;
          subCanvas.height = dh;
        }
        subCtx.clearRect(0, 0, dw, dh);
        subCtx.drawImage(frame, dx, dy, dw, dh, 0, 0, dw, dh);
        const prevTex = gl.getParameter(gl.TEXTURE_BINDING_2D) as WebGLTexture | null;
        gl.bindTexture(gl.TEXTURE_2D, glTex);
        gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, 0);
        gl.texSubImage2D(gl.TEXTURE_2D, 0, dx, dy, gl.RGBA, gl.UNSIGNED_BYTE, subCanvas);
        gl.bindTexture(gl.TEXTURE_2D, prevTex);
      } catch {
        texture.needsUpdate = true;
      }
    };

    const rest = new Map<string, { bone: THREE.Object3D; q: THREE.Quaternion }>();
    let mixer: THREE.AnimationMixer | null = null;
    const clock = new THREE.Clock();
    let genBones: Map<string, THREE.Bone> | null = null;
    let headBone: THREE.Object3D | null = null;
    let hairGroup: THREE.Group | null = null;
    let hairTarget: THREE.Object3D | null = null;
    let hairBox: THREE.Box3 | null = null;
    let hairMask: HairMaskAlpha | null = null;
    let hairColor = DEFAULT_COLORS.hair;

    const rebuildHair = () => {
      if (hairGroup) {
        hairGroup.parent?.remove(hairGroup);
        hairGroup.traverse((o) => {
          const m = o as THREE.Mesh;
          if (m.isMesh) {
            m.geometry.dispose();
            ([] as THREE.Material[]).concat(m.material).forEach((x) => x.dispose());
          }
        });
        hairGroup = null;
      }
      if (!hairOn || !hairTarget || !hairBox || dead) return;
      const profile = analyzeHairstyle(live.current.landmarks, { mask: hairMask, color: hairColor });
      hairGroup = buildHairMesh(profile, hairBox, { volumeMul: hairVolume, lengthMul: hairLength });
      if (faceHandle) dressHair(hairGroup, faceHandle.mesh, strands, photoHair, profile.color);
      scene.add(hairGroup);
      hairTarget.attach(hairGroup);
      setHairStyle(`${profile.style} · 依据${profile.source}`);
    };

    // Load the MediaPipe head/hair segmentation mask saved by autofit (or the
    // painted hair-region mask) to measure the photo's actual hairstyle.
    const lm0 = live.current.landmarks;
    const maskSrc = (lm0.hairRegionMaskEnabled !== false && lm0.hairRegionMaskDataUrl)
      || lm0.headSphere?.meshData?.hairMaskDataUrl;
    const hairOnly = Boolean(lm0.hairRegionMaskDataUrl && maskSrc === lm0.hairRegionMaskDataUrl);
    if (maskSrc) {
      const mImg = new Image();
      mImg.onload = () => {
        if (dead) return;
        try {
          const mc = document.createElement('canvas');
          mc.width = 256; mc.height = 256;
          const mctx = mc.getContext('2d', { willReadFrequently: true })!;
          mctx.drawImage(mImg, 0, 0, 256, 256);
          const data = mctx.getImageData(0, 0, 256, 256).data;
          const alpha = new Uint8ClampedArray(256 * 256);
          for (let i = 0; i < alpha.length; i++) alpha[i] = data[i * 4 + 3];
          hairMask = { width: 256, height: 256, alpha, hairOnly };
          rebuildHair();
        } catch { /* mask unreadable: anchors/default profile still applies */ }
      };
      mImg.src = maskSrc;
    }
    let faceHandle: BuiltFaceMesh | null = null;
    let fitNote = '';
    let genRest: Map<string, THREE.Euler> | null = null;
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
        resetView,
      };
      (window as unknown as { avatar3d?: Avatar3DApi }).avatar3d = api;
      return api;
    };

    const attachFace = (model: THREE.Object3D, head: THREE.Object3D | null, box: THREE.Box3) => {
      headBone = head;
      hairTarget = head ?? model;
      hairBox = box;
      if (!verts) { rebuildHair(); return; }
      // Attach face while avatarRoot is at unit scale so headBox coordinates match 1:1.
      faceHandle = buildFace(verts, texture, model, box, fit, null, head);
      const fr = faceHandle.fitReport;
      fitNote = ` · 地标对齐残差 ${fr.meanPx.toFixed(1)}px（旧 ${fr.legacyMeanPx.toFixed(1)}px，${fr.detected}）`;
      scene.add(faceHandle.mesh);
      (head ?? model).attach(faceHandle.mesh);
      tonePending = true;
      rebuildHair();
      projected = projectFace(model, head, box, faceHandle.mesh, texture);
      faceHandle.mesh.visible = !projected;
    };

    const buildGenerated = (colors = DEFAULT_COLORS) => {
      if (dead || genBones) return;
      const p = deriveProportions(live.current.landmarks, live.current.bodyRig);
      hairColor = colors.hair;
      const body = buildProceduralBody(p, colors, { hairCap: !hairOn });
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
        + `${verts ? `，脸已贴合，可拖动旋转${fitNote}` : '；先运行 MediaPipe 3D 头可贴上真人脸'}`);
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
          : '没找到头部骨骼，脸是静态放置的');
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

        // Fast path 1: when no local test drive is overriding and the main stage
        // already rendered a fresh neutral-space headTexBuf for this frame, copy its
        // pixels directly with zero duplicate renderLipSyncFrame CPU work.
        const snap = !testActive ? getLastRenderedHeadTexture() : null;
        const snapFresh = Boolean(
          snap &&
          snap.canvas &&
          snap.width === SIZE &&
          snap.height === SIZE &&
          snap.seq > 0 &&
          shared &&
          Math.abs(snap.timeSec - shared.timeSec) < 0.05,
        );
        if (snapFresh && snap && snap.canvas) {
          if (snap.seq !== lastHeadSnapSeq) {
            lastHeadSnapSeq = snap.seq;
            const r = snap.rect;
            if (r && r.w > 0 && r.h > 0) {
              ctx.drawImage(snap.canvas, r.x, r.y, r.w, r.h, r.x, r.y, r.w, r.h);
              uploadFaceRegion(r);
            } else {
              ctx.drawImage(snap.canvas, 0, 0, SIZE, SIZE);
              uploadFaceRegion(null);
            }
          }
          const openNow = shared?.openness ?? 0;
          faceHandle?.setJawOpen(openNow);
          if (mouthStatusRef.current && now - lastStatusTs > 0.14) {
            lastStatusTs = now;
            const blink = Math.max(shared?.ocular?.blinkLeft ?? 0, shared?.photoBlinkLeft ?? 0);
            mouthStatusRef.current.textContent =
              `口型 ${Math.round(openNow * 100)}% · 眨眼 ${Math.round(blink * 100)}% · 零延迟直传`;
          }
        } else {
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

          if (testActive || sig !== lastFaceSig) {
            lastFaceSig = sig;
            // Fast path 2: skip body/backdrop/head-sphere passes and redraw + upload
            // only the compact face dirty rect via gl.texSubImage2D.
            params.faceOnly = true;
            params.faceOnlyRect = dirtyOut;
            renderLipSyncFrame(params);
            uploadFaceRegion(dirtyOut.w > 0 && dirtyOut.h > 0 ? dirtyOut : null);
          }
          faceHandle?.setJawOpen(params.openness);
          if (mouthStatusRef.current && now - lastStatusTs > 0.14) {
            lastStatusTs = now;
            const blink = Math.max(oc?.blinkLeft ?? 0, params.photoBlinkLeft ?? 0);
            mouthStatusRef.current.textContent =
              `口型 ${Math.round(params.openness * 100)}% · 眨眼 ${Math.round(blink * 100)}% · ${driveLabel}`;
          }
        }
      }
      if (genBones && genRest) {
        const a = animRef.current;
        const elapsed = now - a.start;
        if (elapsed > ANIM_SECONDS[a.name]) {
          animRef.current = { name: 'idle', start: now };
          setAnim('idle');
        }
        poseGenerated(genBones, genRest, now, animRef.current.name, now - animRef.current.start);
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
      const pose = sharedHeadPose(p.faceFrameRef.current);
      if (genBones) {
        const head = genBones.get('Head');
        if (head) {
          head.rotation.x += -pose.pitch;
          head.rotation.y += pose.yaw;
          head.rotation.z += -pose.roll;
        }
      } else if (headBone && p.faceFrameRef.current?.isLive) {
        const r = rest.get(headBone.name);
        if (r) {
          headBone.quaternion.copy(r.q).multiply(
            new THREE.Quaternion().setFromEuler(
              new THREE.Euler(-pose.pitch, pose.yaw, -pose.roll)));
        }
      }
      controls.update();
      // The portrait and its hair mask load independently of the model.
      if (!hairPainted && source && hairMask && live.current.landmarks.headSphere?.meshData?.verts) {
        hairPainted = true;
        const lm = live.current.landmarks;
        const v = lm.headSphere!.meshData!.verts;
        paintPhotoHair(hairCanvas, source, hairMask, {
          cx: (v[234 * 3] + v[454 * 3]) / 2, cy: (v[10 * 3 + 1] + v[152 * 3 + 1]) / 2,
          rx: Math.abs(v[454 * 3] - v[234 * 3]) * 0.54, ry: (v[152 * 3 + 1] - v[10 * 3 + 1]) * 0.56,
        });
        photoHair.needsUpdate = true;
      }
      if (tonePending && source && faceHandle) {
        tonePending = false;
        if (projected) {
          projected.setColors(ctx, samplePhotoColors(source, live.current.landmarks, live.current.bodyRig).hair);
        } else {
          harmonizeFace(renderer, scene, camera, faceHandle.mesh, ctx);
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
      if (url) URL.revokeObjectURL(url);
      delete (window as unknown as { avatar3d?: Avatar3DApi }).avatar3d;
      controls.dispose();
      texture.dispose();
      floorTex.dispose();
      shadowTex.dispose();
      scene.traverse((o) => {
        const m = o as THREE.Mesh;
        if (!m.isMesh) return;
        m.geometry.dispose();
        ([] as THREE.Material[]).concat(m.material).forEach((x) => x.dispose());
      });
      strands.dispose();
      photoHair.dispose();
      renderer.dispose();
      renderer.forceContextLoss();
      renderer.domElement.remove();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [mode, file, fit, flip, verts, props.portraitSrc, regen, hairOn, hairVolume, hairLength]);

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

  const controlsBody = (
    <>
      {heightControl}
      {mode === 'generated' && (
        <div className="mb-1 flex gap-2" role="group" aria-label="动作测试">
          {animBtn('idle', '待机')}
          {animBtn('wave', '👋 挥手')}
          {animBtn('nod', '点头')}
        </div>
      )}
      <div className="mb-1 rounded-xl border border-slate-700/70 bg-slate-800/70 px-3 py-1.5">
        <label className="flex min-h-9 cursor-pointer items-center gap-2 text-sm">
          <input type="checkbox" className="h-5 w-5 shrink-0 accent-amber-500" checked={hairOn}
            onChange={(e) => setHairOn(e.target.checked)} />
          <span className="font-semibold text-slate-100">💇 按照片重建发型</span>
          {hairOn && hairStyle && (
            <span className="min-w-0 truncate text-xs text-amber-300">{hairStyle}</span>
          )}
        </label>
        {hairOn && (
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
    </div>
  );
}

export default TalkingHead3D;

import { useEffect, useId, useRef, useState } from 'react';
import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import type { BodyRigState, FaceLandmarks, MouthStyle } from '../core/types';
import { applyImageCorsPolicy } from '../core/helpers/portraitImage';
import { preparePortraitBuffer, renderLipSyncFrame } from '../player/api/lipSyncRenderer';
import { buildFace, DEFAULT_FIT, findHead, headBox, type FaceFit } from './faceOnModel';
import {
  applyFaceDrive, idleFaceDrive, mirrorFaceParams, sharedHeadPose,
  type FaceDrive, type SharedFaceFrame,
} from './faceFrame';
import {
  ANIM_SECONDS, buildProceduralBody, DEFAULT_COLORS, deriveProportions,
  poseGenerated, samplePhotoColors, type TestAnim,
} from './proceduralBody';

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
}

const SIZE = 720;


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
  // The panel is full-screen on phones, so the main stage's TTS/Live controls
  // are unreachable while it is open and the shared mouth refs sit at 0 —
  // the face looked frozen. A local test drive + manual slider prove and
  // preview the talking path without leaving the panel.
  const [talking, setTalking] = useState(false);
  const [manualMouth, setManualMouth] = useState(0);
  const faceDrive = useRef<FaceDrive>(idleFaceDrive());
  const mouthStatusRef = useRef<HTMLSpanElement>(null);
  const animRef = useRef<{ name: TestAnim; start: number }>({ name: 'idle', start: 0 });
  const [msg, setMsg] = useState('正在按照片比例生成 3D 模型…');
  const verts = props.landmarks.headSphere?.meshData?.verts;

  const playAnim = (name: TestAnim) => {
    animRef.current = { name, start: performance.now() / 1000 };
    setAnim(name);
  };

  useEffect(() => {
    const host = hostRef.current;
    if (!host || (mode === 'upload' && !file)) return;
    let dead = false, raf = 0;
    const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true });
    renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
    renderer.setSize(host.clientWidth, host.clientHeight);
    host.appendChild(renderer.domElement);
    const scene = new THREE.Scene();
    scene.add(new THREE.HemisphereLight(0xffffff, 0x555566, 2.5));
    const key = new THREE.DirectionalLight(0xffffff, 1.6);
    key.position.set(1.5, 2.5, 2.5);
    scene.add(key);
    const camera = new THREE.PerspectiveCamera(30, host.clientWidth / host.clientHeight, 0.01, 1000);
    const controls = new OrbitControls(camera, renderer.domElement);
    controls.enableDamping = true;
    // Phone rotation / sheet resize: keep the canvas matched to its box.
    const ro = new ResizeObserver(() => {
      const w = host.clientWidth, h = host.clientHeight;
      if (!w || !h) return;
      renderer.setSize(w, h);
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
    });
    ro.observe(host);

    // Talking portrait in its rest pose: the face mesh UVs index straight into it.
    const frame = document.createElement('canvas');
    frame.width = frame.height = SIZE;
    const ctx = frame.getContext('2d')!;
    const texture = new THREE.CanvasTexture(frame);
    texture.colorSpace = THREE.SRGBColorSpace;
    let source: HTMLCanvasElement | null = null;

    const rest = new Map<string, { bone: THREE.Object3D; q: THREE.Quaternion }>();
    let mixer: THREE.AnimationMixer | null = null;
    const clock = new THREE.Clock();
    let genBones: Map<string, THREE.Bone> | null = null;
    let headBone: THREE.Object3D | null = null;
    let genRest: Map<string, THREE.Euler> | null = null;
    let url: string | null = null;

    const frameCamera = (box: THREE.Box3) => {
      const h = box.max.y - box.min.y;
      const c = box.getCenter(new THREE.Vector3());
      camera.position.set(c.x + h * 0.35, c.y + h * 0.08, c.z + h * 2.05);
      controls.target.copy(c);
      controls.update();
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
      };
      (window as unknown as { avatar3d?: Avatar3DApi }).avatar3d = api;
      return api;
    };

    const attachFace = (model: THREE.Object3D, head: THREE.Object3D | null, box: THREE.Box3) => {
      headBone = head;
      if (!verts) return;
      const face = buildFace(verts, texture, model, box, fit);
      scene.add(face);
      (head ?? model).attach(face);
    };

    const buildGenerated = (colors = DEFAULT_COLORS) => {
      if (dead || genBones) return;
      const p = deriveProportions(live.current.landmarks, live.current.bodyRig);
      const body = buildProceduralBody(p, colors);
      scene.add(body.group);
      genBones = body.bones;
      genRest = new Map([...body.bones].map(([n, b]) => [n, b.rotation.clone()]));
      body.bones.forEach((bone, name) => rest.set(name, { bone, q: bone.quaternion.clone() }));
      attachFace(body.group, body.head, body.headBox);
      frameCamera(new THREE.Box3(
        new THREE.Vector3(-0.65, -0.05, -0.3), new THREE.Vector3(0.65, p.totalHeight * 1.14, 0.3)));
      setupApi(['idle', 'wave', 'nod'], (name) => {
        if (name === 'idle' || name === 'wave' || name === 'nod') playAnim(name);
      });
      setMsg(`已按照片生成 · 约 ${p.headsTall.toFixed(1)} 头身 · 依据${p.source}`
        + `${p.estimated ? '（照片未拍到的部位按标准比例）' : ''}`
        + `${verts ? '，脸已贴合，可拖动旋转' : '；先运行 MediaPipe 3D 头可贴上真人脸'}`);
    };

    const img = new Image();
    applyImageCorsPolicy(img, live.current.portraitSrc);
    img.onload = () => {
      if (dead) return;
      source = preparePortraitBuffer(img, SIZE).buffer;
      if (mode === 'generated') {
        buildGenerated(samplePhotoColors(source, live.current.landmarks, live.current.bodyRig));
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
        scene.add(model);
        model.updateMatrixWorld(true);
        model.traverse((o) => {
          if ((o as THREE.Bone).isBone) rest.set(o.name, { bone: o, q: o.quaternion.clone() });
        });
        const head = findHead(model);
        attachFace(model, head, headBox(model, head));
        frameCamera(new THREE.Box3().setFromObject(model));
        mixer = new THREE.AnimationMixer(model);
        const api = setupApi(gltf.animations.map((a) => a.name), (name) => {
          const clip = gltf.animations.find((a) => a.name === name);
          if (clip) { mixer?.stopAllAction(); mixer!.clipAction(clip).play(); }
        });
        setMsg(head
          ? `已贴到头部。动画：${api.clips().join('、') || '无'}；控制台可用 window.avatar3d`
          : '没找到头部骨骼，脸是静态放置的');
      }, undefined, () => setMsg('模型读取失败，请用单文件 .glb 或 .vrm'));
    }

    const loop = () => {
      const p = live.current;
      const now = performance.now() / 1000;
      if (source && verts) {
        // Mirror the main portrait's exact frame (blink, mouth incl.
        // tongue/lip-press, brows, gaze, expression, photo-blink);
        // in-panel test drives overlay on top when active.
        const shared = p.faceFrameRef.current;
        const params = mirrorFaceParams(shared, {
          ctx, sourceCanvas: source, width: SIZE, height: SIZE,
          landmarks: p.landmarks, mouthStyle: p.mouthStyle, timeSec: now,
        });
        const driveLabel = applyFaceDrive(params, faceDrive.current, now);
        if (mouthStatusRef.current && Math.floor(now * 6) !== Math.floor((now - 0.016) * 6)) {
          const blink = Math.max(params.ocular?.blinkLeft ?? 0, params.photoBlinkLeft ?? 0);
          mouthStatusRef.current.textContent =
            `口型 ${Math.round(params.openness * 100)}% · 眨眼 ${Math.round(blink * 100)}% · ${driveLabel}`;
        }
        ctx.clearRect(0, 0, SIZE, SIZE);
        renderLipSyncFrame(params);
        texture.needsUpdate = true;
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
      mixer?.update(clock.getDelta());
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
      renderer.render(scene, camera);
      raf = requestAnimationFrame(loop);
    };
    loop();

    return () => {
      dead = true;
      clearTimeout(stall);
      ro.disconnect();
      cancelAnimationFrame(raf);
      if (url) URL.revokeObjectURL(url);
      delete (window as unknown as { avatar3d?: Avatar3DApi }).avatar3d;
      controls.dispose();
      texture.dispose();
      scene.traverse((o) => {
        const m = o as THREE.Mesh;
        if (!m.isMesh) return;
        m.geometry.dispose();
        ([] as THREE.Material[]).concat(m.material).forEach((x) => x.dispose());
      });
      renderer.dispose();
      renderer.forceContextLoss();
      renderer.domElement.remove();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [mode, file, fit, flip, verts, props.portraitSrc, regen]);

  const fileInputId = useId();
  const slider = (key: keyof FaceFit, label: string, min: number, max: number) => (
    <label className="flex min-h-11 items-center gap-2 text-sm">
      <span className="w-10 shrink-0">{label}</span>
      <input type="range" className="h-11 min-w-0 flex-1 accent-blue-500" min={min} max={max} step={0.01} value={fit[key]}
        aria-label={label}
        onChange={(e) => setFit({ ...fit, [key]: Number(e.target.value) })} />
      <span className="w-10 shrink-0 text-right text-xs tabular-nums text-slate-400">{fit[key].toFixed(2)}</span>
    </label>
  );

  const segBtn = (active: boolean) =>
    `min-h-11 flex-1 rounded-lg px-2 text-sm font-semibold ${active ? 'bg-blue-600 text-white' : 'bg-slate-800 text-slate-300 active:bg-slate-700'}`;
  const animBtn = (name: TestAnim, label: string) => (
    <button type="button" onClick={() => playAnim(name)} aria-pressed={anim === name}
      className={`min-h-11 flex-1 rounded-lg px-2 text-sm font-semibold ${anim === name ? 'bg-emerald-600 text-white' : 'bg-slate-800 text-slate-200 active:bg-slate-700'}`}>
      {label}
    </button>
  );

  return (
    <div className="fixed inset-0 z-[100] bg-black/50 desk:pointer-events-none desk:bg-transparent">
      <section
        aria-label="3D 身体模型"
        className="pointer-events-auto absolute inset-0 flex flex-col bg-slate-900 text-slate-100 shadow-2xl desk:inset-auto desk:right-3 desk:bottom-3 desk:max-h-[92dvh] desk:w-96 desk:overflow-hidden desk:rounded-2xl"
        style={{
          paddingTop: 'env(safe-area-inset-top)',
          paddingBottom: 'env(safe-area-inset-bottom)',
          paddingLeft: 'env(safe-area-inset-left)',
          paddingRight: 'env(safe-area-inset-right)',
        }}
      >
        <header className="flex shrink-0 items-center gap-2 px-4 pt-3 pb-2 landscape:pt-1 landscape:pb-0">
          <h2 className="min-w-0 flex-1 truncate text-base font-bold">3D 身体模型</h2>
          <button type="button" onClick={props.onClose} aria-label="关闭"
            className="grid h-11 w-11 shrink-0 place-items-center rounded-full bg-slate-800 text-xl leading-none active:bg-slate-700">
            ×
          </button>
        </header>

        <div className="shrink-0 px-4 pb-2">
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
                className="mt-2 flex min-h-12 landscape:min-h-11 cursor-pointer items-center justify-center gap-2 rounded-xl border border-dashed border-blue-400/70 bg-blue-500/10 px-3 text-sm font-semibold text-blue-200 active:bg-blue-500/25">
                <span aria-hidden>⬆</span>
                <span className="min-w-0 truncate">{file ? `更换模型 · ${file.name}` : '上传 3D 模型（.glb / .vrm）'}</span>
              </label>
            </>
          )}
          <p className="mt-2 text-sm leading-snug text-slate-300 landscape:mt-1 landscape:line-clamp-2 landscape:text-xs">
            {mode === 'upload' && !verts
              ? '请先在编辑器里运行 MediaPipe 自动拟合 3D 头部（facemesh），再上传模型。'
              : msg}
          </p>
        </div>

        <div className="flex min-h-0 flex-1 flex-col landscape:flex-row desk:flex-col">
          <div className="relative min-h-44 flex-1 touch-none overflow-hidden bg-[radial-gradient(circle_at_50%_35%,#334155,#0f172a_75%)] desk:h-72 desk:flex-none">
            <div ref={hostRef} className="absolute inset-0" />
            {mode === 'upload' && !file && (
              <div className="pointer-events-none absolute inset-0 grid place-items-center px-6 text-center text-sm text-slate-400">
                上传带骨骼的人形模型后<br />在这里预览，拖动可旋转、双指缩放
              </div>
            )}
          </div>

          <div className="max-h-[46dvh] shrink-0 overflow-y-auto px-4 py-2 landscape:max-h-none landscape:w-64 landscape:overflow-y-auto desk:max-h-none">
            {mode === 'generated' && (
              <div className="mb-1 flex gap-2" role="group" aria-label="动作测试">
                {animBtn('idle', '待机')}
                {animBtn('wave', '👋 挥手')}
                {animBtn('nod', '点头')}
              </div>
            )}
            <div className="mb-1 flex items-center gap-2">
              <button type="button" aria-pressed={talking}
                onClick={() => {
                  const on = !talking;
                  setTalking(on);
                  faceDrive.current.testUntil = on ? performance.now() / 1000 + 6 : 0;
                  if (on) setTimeout(() => setTalking(false), 6100);
                }}
                className={`min-h-11 flex-1 rounded-lg px-2 text-sm font-semibold ${talking ? 'bg-rose-600 text-white' : 'bg-blue-600 text-white active:bg-blue-700'}`}>
                {talking ? '⏹ 停止测试' : '🗣 测试说话'}
              </button>
              <span ref={mouthStatusRef} className="min-w-0 flex-1 truncate text-xs text-slate-400">
                口型 0% · 眨眼 0% · 与主图同步中
              </span>
            </div>
            <div className="mb-1 flex gap-2" role="group" aria-label="面部测试">
              <button type="button"
                onClick={() => { faceDrive.current.blinkStart = performance.now() / 1000; }}
                className="min-h-11 flex-1 rounded-lg bg-slate-800 px-2 text-sm font-semibold text-slate-200 active:bg-slate-700">
                👁 眨眼
              </button>
              <button type="button"
                onClick={() => { faceDrive.current.expressionUntil = performance.now() / 1000 + 2.6; }}
                className="min-h-11 flex-1 rounded-lg bg-slate-800 px-2 text-sm font-semibold text-slate-200 active:bg-slate-700">
                😊 表情
              </button>
            </div>
            <label className="flex min-h-11 items-center gap-2 text-sm">
              <span className="w-10 shrink-0">张嘴</span>
              <input type="range" className="h-11 min-w-0 flex-1 accent-rose-500" min={0} max={1} step={0.01}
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
            {slider('scale', '大小', 0.6, 1.6)}
            {slider('x', '左右', -0.3, 0.3)}
            {slider('y', '上下', -0.5, 0.5)}
            {slider('z', '前后', -0.3, 0.3)}
            {slider('relief', '立体', 0, 1.2)}
            {mode === 'upload' && (
              <label className="flex min-h-11 cursor-pointer items-center gap-3 text-sm">
                <input type="checkbox" className="h-5 w-5 shrink-0 accent-blue-500" checked={flip}
                  onChange={(e) => setFlip(e.target.checked)} />
                模型背对时转 180°
              </label>
            )}
          </div>
        </div>
      </section>
    </div>
  );
}

export default TalkingHead3D;

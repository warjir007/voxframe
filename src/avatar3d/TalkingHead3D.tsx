import { useEffect, useId, useRef, useState } from 'react';
import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import type { FaceLandmarks, MouthStyle } from '../core/types';
import { preparePortraitBuffer, renderLipSyncFrame } from '../player/api/lipSyncRenderer';
import { buildFace, DEFAULT_FIT, findHead, headBox, type FaceFit } from './faceOnModel';

interface Props {
  portraitSrc: string;
  landmarks: FaceLandmarks;
  mouthStyle: MouthStyle;
  openRef: { current: number };
  spreadRef: { current: number };
  roundRef: { current: number };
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
  const [file, setFile] = useState<File | null>(null);
  const [fit, setFit] = useState<FaceFit>(DEFAULT_FIT);
  const [flip, setFlip] = useState(false);
  const [msg, setMsg] = useState('请上传带骨骼的人形模型（.glb / .vrm）');
  const verts = props.landmarks.headSphere?.meshData?.verts;

  useEffect(() => {
    const host = hostRef.current;
    if (!host || !file || !verts) return;
    let dead = false, raf = 0;
    const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true });
    renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
    renderer.setSize(host.clientWidth, host.clientHeight);
    host.appendChild(renderer.domElement);
    const scene = new THREE.Scene();
    scene.add(new THREE.HemisphereLight(0xffffff, 0x555566, 2.5));
    const camera = new THREE.PerspectiveCamera(30, host.clientWidth / host.clientHeight, 0.01, 1000);
    const controls = new OrbitControls(camera, renderer.domElement);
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
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => { if (!dead) source = preparePortraitBuffer(img, SIZE).buffer; };
    img.onerror = () => setMsg('头像图片加载失败');
    img.src = live.current.portraitSrc;

    const rest = new Map<string, { bone: THREE.Object3D; q: THREE.Quaternion }>();
    let mixer: THREE.AnimationMixer | null = null;
    const clock = new THREE.Clock();

    const url = URL.createObjectURL(file);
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
      const box = headBox(model, head);
      const face = buildFace(verts, texture, model, box, fit);
      scene.add(face);
      (head ?? model).attach(face);

      const all = new THREE.Box3().setFromObject(model);
      const h = all.max.y - all.min.y;
      const c = all.getCenter(new THREE.Vector3());
      camera.position.set(c.x, c.y, c.z + h * 2.3);
      controls.target.copy(c);
      controls.update();

      mixer = new THREE.AnimationMixer(model);
      const reset = () => {
        mixer?.stopAllAction();
        rest.forEach(({ bone, q }) => bone.quaternion.copy(q));
      };
      const api: Avatar3DApi = {
        bones: () => [...rest.keys()],
        rotate: (name, x, y, z) => {
          const r = rest.get(name);
          if (r) r.bone.quaternion.copy(r.q).multiply(new THREE.Quaternion().setFromEuler(new THREE.Euler(x, y, z)));
        },
        clips: () => gltf.animations.map((a) => a.name),
        play: (name) => {
          const clip = gltf.animations.find((a) => a.name === name);
          if (clip) { reset(); mixer!.clipAction(clip).play(); }
        },
        reset,
      };
      (window as unknown as { avatar3d?: Avatar3DApi }).avatar3d = api;
      setMsg(head
        ? `已贴到头部。动画：${api.clips().join('、') || '无'}；控制台可用 window.avatar3d`
        : '没找到头部骨骼，脸是静态放置的');
    }, undefined, () => setMsg('模型读取失败，请用单文件 .glb 或 .vrm'));

    const loop = () => {
      const p = live.current;
      if (source) {
        ctx.clearRect(0, 0, SIZE, SIZE);
        renderLipSyncFrame({
          ctx, sourceCanvas: source, width: SIZE, height: SIZE,
          landmarks: { ...p.landmarks, headSphere: undefined },
          mouthStyle: p.mouthStyle,
          openness: p.openRef.current, spread: p.spreadRef.current, roundness: p.roundRef.current,
          timeSec: performance.now() / 1000, isLive: false,
          eyelidColorLeft: '#e8b48f', eyelidColorRight: '#e8b48f',
        });
        texture.needsUpdate = true;
      }
      mixer?.update(clock.getDelta());
      renderer.render(scene, camera);
      raf = requestAnimationFrame(loop);
    };
    loop();

    return () => {
      dead = true;
      ro.disconnect();
      cancelAnimationFrame(raf);
      URL.revokeObjectURL(url);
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
  }, [file, fit, flip, verts, props.portraitSrc]);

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
          <input id={fileInputId} type="file" accept=".glb,.gltf,.vrm" className="sr-only"
            onChange={(e) => setFile(e.target.files?.[0] ?? null)} />
          <label htmlFor={fileInputId}
            className="flex min-h-12 landscape:min-h-11 cursor-pointer items-center justify-center gap-2 rounded-xl border border-dashed border-blue-400/70 bg-blue-500/10 px-3 text-sm font-semibold text-blue-200 active:bg-blue-500/25">
            <span aria-hidden>⬆</span>
            <span className="min-w-0 truncate">{file ? `更换模型 · ${file.name}` : '上传 3D 模型（.glb / .vrm）'}</span>
          </label>
          <p className="mt-2 text-sm leading-snug text-slate-300 landscape:mt-1 landscape:line-clamp-2 landscape:text-xs">
            {verts ? msg : '请先在编辑器里运行 MediaPipe 自动拟合 3D 头部（facemesh），再上传模型。'}
          </p>
        </div>

        <div className="flex min-h-0 flex-1 flex-col landscape:flex-row desk:flex-col">
          <div className="relative min-h-44 flex-1 touch-none overflow-hidden bg-[radial-gradient(circle_at_50%_35%,#334155,#0f172a_75%)] desk:h-72 desk:flex-none">
            <div ref={hostRef} className="absolute inset-0" />
            {!file && (
              <div className="pointer-events-none absolute inset-0 grid place-items-center px-6 text-center text-sm text-slate-400">
                上传带骨骼的人形模型后<br />在这里预览，拖动可旋转、双指缩放
              </div>
            )}
          </div>

          <div className="max-h-[46dvh] shrink-0 overflow-y-auto px-4 py-2 landscape:max-h-none landscape:w-64 landscape:overflow-y-auto desk:max-h-none">
            {slider('scale', '大小', 0.6, 1.6)}
            {slider('x', '左右', -0.3, 0.3)}
            {slider('y', '上下', -0.5, 0.5)}
            {slider('z', '前后', -0.3, 0.3)}
            {slider('relief', '立体', 0, 1.2)}
            <label className="flex min-h-11 cursor-pointer items-center gap-3 text-sm">
              <input type="checkbox" className="h-5 w-5 shrink-0 accent-blue-500" checked={flip}
                onChange={(e) => setFlip(e.target.checked)} />
              模型背对时转 180°
            </label>
          </div>
        </div>
      </section>
    </div>
  );
}

export default TalkingHead3D;

import { useEffect, useRef, useState } from 'react';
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

  const slider = (key: keyof FaceFit, label: string, min: number, max: number) => (
    <label className="flex items-center gap-2">
      <span className="w-10">{label}</span>
      <input type="range" className="flex-1" min={min} max={max} step={0.01} value={fit[key]}
        onChange={(e) => setFit({ ...fit, [key]: Number(e.target.value) })} />
    </label>
  );

  return (
    <div className="fixed right-2 bottom-2 z-[100] w-80 max-w-[95vw] max-h-[90vh] overflow-auto rounded-xl bg-slate-900 p-3 text-xs text-slate-100 shadow-2xl">
      <div className="flex justify-between mb-2">
        <input type="file" accept=".glb,.gltf,.vrm" onChange={(e) => setFile(e.target.files?.[0] ?? null)} />
        <button onClick={props.onClose}>关闭</button>
      </div>
      <p className="mb-2">{verts ? msg : '请先在编辑器里运行 MediaPipe 自动拟合 3D 头部（facemesh），再打开本面板。'}</p>
      <div ref={hostRef} className="h-72 w-full" />
      {slider('scale', '大小', 0.6, 1.6)}
      {slider('x', '左右', -0.3, 0.3)}
      {slider('y', '上下', -0.5, 0.5)}
      {slider('z', '前后', -0.3, 0.3)}
      {slider('relief', '立体', 0, 1.2)}
      <label><input type="checkbox" checked={flip} onChange={(e) => setFlip(e.target.checked)} /> 模型背对时转 180°</label>
    </div>
  );
}

export default TalkingHead3D;

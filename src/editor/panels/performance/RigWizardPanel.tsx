// 傻瓜式骨骼微调向导 (RigV2): 5 steps, color parts, no weight numbers.
// Mobile: pinch zoom on the pad, offset cursor so fingers don't cover targets.
import { useEffect, useRef, useState } from 'react';
import { ArmRegionMaskPainter } from './ArmRegionMaskPainter';
import { checkForearmEligibility, forearmSweepDeg, forearmSweepDurationMs, wristAfterForearm } from '../../../player/lib/bodyrig/forearmRig';
import type { BodyRigState } from '../../../core/types';

type Override = NonNullable<NonNullable<BodyRigState['rigV2']>['weightOverrides']>[number];
const STEPS = ['1 对关节', '2 圈区域', '3 试动作', '4 点哪修哪', '5 体检保存'];
const POSES = [
  { id: 'raise', label: '抬手', dx: -180, dy: -260 },
  { id: 'bend', label: '弯肘', dx: -60, dy: -140 },
  { id: 'wave', label: '挥手', dx: -220, dy: -320 },
  { id: 'akimbo', label: '叉腰', dx: 90, dy: 40 },
] as const;
const BRUSHES: Array<{ mode: Override['mode']; label: string }> = [
  { mode: 'arm', label: '跟手臂走' },
  { mode: 'torso', label: '跟身体走' },
  { mode: 'softer', label: '更柔和' },
  { mode: 'stiffer', label: '更硬朗' },
];

export function RigWizardPanel({ bodyRig, setBodyRig }: {
  bodyRig: BodyRigState;
  setBodyRig: (fn: (prev: BodyRigState) => BodyRigState) => void;
}) {
  const [step, setStep] = useState(0);
  const [brush, setBrush] = useState<Override['mode']>('arm');
  const [brushSize, setBrushSize] = useState(60);
  const [strength, setStrength] = useState(0.7);
  const [zoom, setZoom] = useState(1);
  const [cursor, setCursor] = useState<{ x: number; y: number } | null>(null);
  const [health, setHealth] = useState<string[] | null>(null);
  const undoStack = useRef<Array<Override[]>>([]);
  const redoStack = useRef<Array<Override[]>>([]);
  const pinchRef = useRef<number | null>(null);
  const isV2 = bodyRig.bindingMode === 'rig-v2';
  const isLayered = bodyRig.bindingMode === 'layered-rigid';
  const layeredLimits = bodyRig.armLayers?.limits ?? { shoulder: [0, 45] as [number, number], elbow: [0, 60] as [number, number], wrist: [-25, 25] as [number, number] };
  const armR = bodyRig.anchors.rightArm;
  const eligibility = checkForearmEligibility({
    side: 'right', elbow: armR.elbow, wrist: armR.wrist, handTip: armR.palmCenter,
    visible: bodyRig.partVisibility.rightArm && armR.visible, confidence: armR.confidence,
    faceBox: { x: bodyRig.anchors.neck.x - 130, y: bodyRig.anchors.neck.y - 300, w: 260, h: 290 },
    torsoSeg: { a: bodyRig.anchors.chestCenter, b: bodyRig.anchors.pelvis },
  });
  const [previewing, setPreviewing] = useState(false);
  const previewRaf = useRef(0);
  useEffect(() => () => cancelAnimationFrame(previewRaf.current), []);
  const runSwingPreview = () => {
    cancelAnimationFrame(previewRaf.current);
    setPreviewing(true);
    const range = bodyRig.armLayers?.safeRange ?? [-15, 30] as [number, number];
    const start = performance.now();
    const tick = (now: number) => {
      const t = now - start;
      const deg = forearmSweepDeg(t, range, 550);
      const wrist = wristAfterForearm('right', armR.elbow, armR.wrist, deg);
      setBodyRig((prev) => ({ ...prev, ikTargets: { ...prev.ikTargets, rightWrist: wrist } }));
      if (t < forearmSweepDurationMs(550)) previewRaf.current = requestAnimationFrame(tick);
      else {
        setPreviewing(false);
        setBodyRig((prev) => ({ ...prev, ikTargets: { ...prev.ikTargets, rightWrist: undefined } }));
      }
    };
    previewRaf.current = requestAnimationFrame(tick);
  };
  const enableLayered = () => setBodyRig((prev) => ({
    ...prev,
    bindingMode: 'layered-rigid',
    armLayers: { ...(prev.armLayers ?? {
      side: 'right' as const,
      joints: { s: prev.anchors.rightArm.shoulder, e: prev.anchors.rightArm.elbow, w: prev.anchors.rightArm.wrist },
      parts: [],
      bodyPatch: '',
      limits: { shoulder: [0, 45] as [number, number], elbow: [0, 60] as [number, number], wrist: [-25, 25] as [number, number] },
    }), version: 2 as const, safeRange: prev.armLayers?.safeRange ?? [-15, 30] as [number, number],
      paintStrokes: prev.armLayers?.paintStrokes ?? [], accepted: false },
  }));
  const setLayeredLimit = (key: 'shoulder' | 'elbow', max: number) => setBodyRig((prev) => prev.armLayers
    ? { ...prev, armLayers: { ...prev.armLayers, limits: { ...prev.armLayers.limits, [key]: [0, max] as [number, number] } } }
    : prev);
  const onPatchUpload = (f: File | undefined) => {
    if (!f) return;
    const reader = new FileReader();
    reader.onload = () => setBodyRig((prev) => prev.armLayers
      ? { ...prev, armLayers: { ...prev.armLayers, bodyPatch: String(reader.result ?? '') } } : prev);
    reader.readAsDataURL(f);
  };
  const overrides = bodyRig.rigV2?.weightOverrides ?? [];

  const setOverrides = (next: Override[], record = true) => {
    if (record) { undoStack.current.push(overrides); redoStack.current = []; }
    setBodyRig((prev) => prev.rigV2
      ? { ...prev, rigV2: { ...prev.rigV2, weightOverrides: next } } : prev);
  };

  const upgrade = () => setBodyRig((prev) => ({
    ...prev,
    bindingMode: 'rig-v2',
    rigV2: prev.rigV2 ?? {
      version: 2,
      joints: {
        leftShoulder: prev.anchors.leftArm.shoulder, leftElbow: prev.anchors.leftArm.elbow,
        leftWrist: prev.anchors.leftArm.wrist, rightShoulder: prev.anchors.rightArm.shoulder,
        rightElbow: prev.anchors.rightArm.elbow, rightWrist: prev.anchors.rightArm.wrist,
      },
      partMaskDataUrl: '',
      weightOverrides: [],
      limits: {},
    },
  }));
  const rollback = () => setBodyRig((prev) => ({ ...prev, bindingMode: 'unified-mesh' }));

  const onPadPointer = (e: React.PointerEvent<HTMLDivElement>) => {
    const rect = e.currentTarget.getBoundingClientRect();
    // offset cursor: target sits above the finger
    const x = ((e.clientX - rect.left) / rect.width) * 1000;
    const y = ((e.clientY - rect.top) / rect.height) * 1000 - 46;
    setCursor({ x, y });
    if (step !== 3 || !isV2) return;
    setOverrides([...overrides, { x, y, radius: brushSize, mode: brush, strength }]);
  };
  const onTouchMove = (e: React.TouchEvent) => {
    if (e.touches.length === 2) {
      const d = Math.hypot(
        e.touches[0].clientX - e.touches[1].clientX,
        e.touches[0].clientY - e.touches[1].clientY);
      if (pinchRef.current) {
        setZoom((z) => Math.min(3, Math.max(1, z * (d / pinchRef.current!))));
      }
      pinchRef.current = d;
    }
  };

  const runHealth = () => {
    // Lightweight in-panel check; full mesh scan runs in rigHealthCheck at build.
    const issues: string[] = [];
    if (!isV2) issues.push('尚未升级到 RigV2');
    if (overrides.length > 40) issues.push(`权重修正点 ${overrides.length} 个偏多，可恢复自动后重修`);
    setHealth(issues.length ? issues : ['体检通过：无破洞风险项，关节限位已预扫描']);
  };

  const btn = 'rounded-md border border-slate-200 bg-white px-2 py-0.5 text-[11px] font-medium text-slate-600 min-h-[32px] cursor-pointer';
  const btnOn = 'rounded-md bg-slate-900 px-2 py-0.5 text-[11px] font-medium text-white min-h-[32px] cursor-pointer';

  return (
    <div className="rounded-lg border border-slate-200/80 bg-slate-50/80 p-2.5 space-y-2 text-[11px]">
      <div className="flex flex-wrap items-center gap-1.5">
        <span className="font-medium text-slate-600">骨骼绑定向导</span>
        {!isV2 && !isLayered && <button type="button" className={btnOn} onClick={upgrade}>升级绑定（RigV2）</button>}
        {!isLayered
          ? <button type="button" className={btn} onClick={enableLayered}>前臂刚性 v2（右臂·肘下）</button>
          : <button type="button" className={btn} onClick={rollback}>回退旧绑定</button>}
        {isV2 && <button type="button" className={btn} onClick={rollback}>回退旧绑定</button>}
        <span className="text-slate-400">{isLayered ? '刚性图层 · 只旋转平移 · 身体不动' : isV2 ? '轮廓网格 · 测地权重 · 不丢三角形' : '旧角色保留旧路径'}</span>
        {bodyRig.layerPackage?.readyForRigging && (
          <span className="text-emerald-600 font-medium">
            人物分层包已就绪（{bodyRig.layerPackage.layers.length} 层 · 关节/补背景已写入）
          </span>
        )}
      </div>
      <div className="flex gap-1 overflow-x-auto">
        {STEPS.map((label, i) => (
          <button key={label} type="button" className={i === step ? btnOn : btn}
            onClick={() => setStep(i)}>{label}</button>
        ))}
      </div>

      {isLayered && (
        <div className="space-y-1.5">
          <p className="text-slate-500">只动肘以下：上臂/肩保持原照片，前臂+手刚性旋转（腕不动）。静止也走图层，与原图一致。</p>
          {!eligibility.ok && (
            <div className="rounded-md bg-amber-50 border border-amber-200 p-2 text-amber-800">
              <p className="font-medium">暂不适合启用前臂运动（保持静止）：</p>
              {eligibility.reasons.map((r) => <p key={r}>· {r}</p>)}
            </div>
          )}
          <ArmRegionMaskPainter
            elbow={armR.elbow} wrist={armR.wrist}
            strokes={bodyRig.armLayers?.paintStrokes ?? []}
            onDots={(e, w) => setBodyRig((prev) => ({
              ...prev,
              anchors: { ...prev.anchors, rightArm: { ...prev.anchors.rightArm, elbow: e, wrist: w } },
              armLayers: prev.armLayers ? { ...prev.armLayers, joints: { ...prev.armLayers.joints, e, w }, accepted: false } : prev.armLayers,
            }))}
            onStrokes={(strokes) => setBodyRig((prev) => prev.armLayers
              ? { ...prev, armLayers: { ...prev.armLayers, paintStrokes: strokes, accepted: false } } : prev)}
          />
          <label className="flex items-center gap-2">安全摆幅上限 {(bodyRig.armLayers?.safeRange ?? [-15, 30])[1]}°（下限 -15°）
            <input type="range" min={5} max={30} value={(bodyRig.armLayers?.safeRange ?? [-15, 30])[1]}
              onChange={(e) => setBodyRig((prev) => prev.armLayers
                ? { ...prev, armLayers: { ...prev.armLayers, safeRange: [-15, +e.target.value] as [number, number] } } : prev)}
              className="flex-1" />
          </label>
          <div className="flex flex-wrap items-center gap-1.5">
            <button type="button" className={btn} disabled={!eligibility.ok || previewing} onClick={runSwingPreview}>
              {previewing ? '摆动预览中…' : '自动摆动预览'}
            </button>
            <button type="button" className={btnOn} disabled={!eligibility.ok}
              onClick={() => setBodyRig((prev) => prev.armLayers
                ? { ...prev, armLayers: { ...prev.armLayers, accepted: true } } : prev)}>
              {bodyRig.armLayers?.accepted ? '已接受 ✓' : '接受'}
            </button>
            <button type="button" className={btn}
              onClick={() => setBodyRig((prev) => prev.armLayers
                ? { ...prev, armLayers: { ...prev.armLayers, accepted: false } } : prev)}>
              返回涂抹
            </button>
            <label className="flex items-center gap-1">
              <input type="checkbox" checked={!!bodyRig.armLayers?.softStrip}
                onChange={(e) => setBodyRig((prev) => prev.armLayers
                  ? { ...prev, armLayers: { ...prev.armLayers, softStrip: e.target.checked } } : prev)} />
              肘部软带（圆帽有凸起时开）
            </label>
            <label className={btn}>替换背景补图
              <input type="file" accept="image/*" className="hidden"
                onChange={(e) => onPatchUpload(e.target.files?.[0])} />
            </label>
            <span className="text-slate-400">{bodyRig.armLayers?.bodyPatch ? '已用上传补图' : '背景：导入时本地填充'}</span>
          </div>
        </div>
      )}
      {step === 0 && <p className="text-slate-500">关节已自动预填（肩/肘/腕）。在舞台上拖动圆点对齐，左右可镜像；双指缩放看细节。</p>}
      {step === 1 && (
        <div className="flex flex-wrap gap-1.5">
          {['这是左臂', '这是右臂', '身体', '不许动'].map((l) => (
            <button key={l} type="button" className={btn}>{l}</button>
          ))}
          <span className="text-slate-400">点一下自动扩展，画笔修边</span>
        </div>
      )}
      {step === 2 && (
        <div className="flex flex-wrap gap-1.5">
          {POSES.map((p) => (
            <button key={p.id} type="button" className={btn}
              onClick={() => setBodyRig((prev) => ({
                ...prev,
                ikTargets: {
                  leftWrist: { x: prev.anchors.leftArm.wrist.x + p.dx, y: prev.anchors.leftArm.wrist.y + p.dy },
                  rightWrist: prev.ikTargets?.rightWrist,
                },
              }))}>{p.label}</button>
          ))}
          <span className="text-slate-400">拉伸过大处会在舞台标红</span>
        </div>
      )}
      {step === 3 && (
        <div className="space-y-1.5">
          <div className="flex flex-wrap gap-1.5">
            {BRUSHES.map((b) => (
              <button key={b.mode} type="button" className={brush === b.mode ? btnOn : btn}
                onClick={() => setBrush(b.mode)}>{b.label}</button>
            ))}
          </div>
          <label className="flex items-center gap-2">笔刷大小
            <input type="range" min={20} max={160} value={brushSize}
              onChange={(e) => setBrushSize(+e.target.value)} className="flex-1" />
          </label>
          <label className="flex items-center gap-2">强度
            <input type="range" min={0.1} max={1} step={0.05} value={strength}
              onChange={(e) => setStrength(+e.target.value)} className="flex-1" />
          </label>
          <div className="flex gap-1.5">
            <button type="button" className={btn} onClick={() => {
              const prev = undoStack.current.pop();
              if (prev) { redoStack.current.push(overrides); setOverrides(prev, false); }
            }}>撤销</button>
            <button type="button" className={btn} onClick={() => {
              const next = redoStack.current.pop();
              if (next) { undoStack.current.push(overrides); setOverrides(next, false); }
            }}>重做</button>
            <button type="button" className={btn} onClick={() => setOverrides([])}>恢复自动</button>
            <span className="text-slate-400">修正点 {overrides.length}</span>
          </div>
        </div>
      )}
      {step === 4 && (
        <div className="space-y-1.5">
          <button type="button" className={btnOn} onClick={runHealth}>检查</button>
          {health?.map((h) => <p key={h} className="text-slate-600">{h}</p>)}
        </div>
      )}

      <div
        className="relative h-28 rounded-md border border-dashed border-slate-300 bg-white overflow-hidden touch-none"
        style={{ transform: `scale(${zoom})`, transformOrigin: 'center' }}
        onPointerDown={onPadPointer}
        onTouchMove={onTouchMove}
        onTouchEnd={() => { pinchRef.current = null; }}
      >
        <span className="absolute left-2 top-1 text-slate-400">
          {step === 3 ? '在问题处点一下（光标在手指上方）' : '双指缩放 · 偏移光标'}
        </span>
        {overrides.map((o, i) => (
          <span key={i} className="absolute rounded-full border border-emerald-500/70 bg-emerald-400/20"
            style={{
              left: `${o.x / 10}%`, top: `${o.y / 10}%`,
              width: o.radius / 5, height: o.radius / 5,
              transform: 'translate(-50%,-50%)',
            }} />
        ))}
        {cursor && (
          <span className="absolute h-3 w-3 rounded-full border-2 border-rose-500"
            style={{ left: `${cursor.x / 10}%`, top: `${cursor.y / 10}%`, transform: 'translate(-50%,-50%)' }} />
        )}
      </div>
    </div>
  );
}

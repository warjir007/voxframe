import { useEffect, useState } from 'react';
import { refineDepth } from '../../../core/sideDepth';
import type { FaceLandmarks } from '../../../core/types';
import { checkSideView, SIDE_SLOTS, sidePrompt, type SideSlot, type SideView } from '../../../core/sideViews';
import { analyzeSidePhoto } from '../../lib/sideViewAnalyze';

interface Props {
  landmarks: FaceLandmarks;
  onChange: (next: FaceLandmarks) => void;
}

export function SideViewsPanel({ landmarks, onChange }: Props) {
  const [consent, setConsent] = useState(false);
  const [ai, setAi] = useState(true);
  const [busy, setBusy] = useState<SideSlot | null>(null);
  const [notes, setNotes] = useState<Partial<Record<SideSlot, string>>>({});
  const views = landmarks.sideViews ?? [];
  const front = landmarks.headSphere?.meshData?.verts;
  const note = (slot: SideSlot, text: string) => setNotes((n) => ({ ...n, [slot]: text }));

  // Redo mesh depth whenever the photos change or the mesh is re-fitted.
  useEffect(() => {
    const hs = landmarks.headSphere;
    const mesh = hs?.meshData;
    if (!hs || !mesh) return;
    const key = views.map((v) => `${v.slot}:${v.yawDeg.toFixed(1)}:${v.dataUrl.length}`).join('|');
    if ((mesh.sideDepthKey ?? '') === key) return;
    const baseZ = mesh.baseZ ?? mesh.verts.filter((_, i) => i % 3 === 2);
    const base = mesh.verts.map((n, i) => (i % 3 === 2 ? baseZ[(i - 2) / 3] : n));
    onChange({
      ...landmarks,
      headSphere: { ...hs, meshData: { ...mesh, baseZ, sideDepthKey: key, verts: refineDepth(base, views) } },
    });
  }, [landmarks, views, onChange]);

  const upload = async (slot: SideSlot, file: File) => {
    if (!front) return;
    setBusy(slot);
    try {
      const found = await analyzeSidePhoto(file);
      if (!found) return note(slot, '没有检测到人脸（纯侧脸常会失败，请换小一点的角度）');
      const problems = checkSideView(slot, found.points, found.yawDeg, front);
      if (problems.length && !window.confirm(`${problems.join('\n')}\n\n仍要使用吗？`)) return note(slot, problems.join('；'));
      const view: SideView = { slot, ...found, aiGenerated: ai };
      onChange({ ...landmarks, sideViews: [...views.filter((v) => v.slot !== slot), view] });
      note(slot, problems.length ? `已使用（${problems.join('；')}）` : '检查通过');
    } catch (error) {
      note(slot, `读取失败：${error instanceof Error ? error.message : String(error)}`);
    } finally {
      setBusy(null);
    }
  };

  return (
    <div className="space-y-1.5 rounded-lg border border-white/10 p-2 text-[11px] text-slate-200">
      <div className="font-semibold">多角度照片（正面使用角色原图）</div>
      <label className="flex items-start gap-1.5">
        <input type="checkbox" checked={consent} onChange={(e) => setConsent(e.target.checked)} />
        <span>照片是本人或已获授权。把照片交给其他 AI 生成时，它会收到这张照片。</span>
      </label>
      <label className="flex items-center gap-1.5">
        <input type="checkbox" checked={ai} onChange={(e) => setAi(e.target.checked)} />
        <span>接下来上传的是 AI 生成图</span>
      </label>
      {!front && <p className="text-amber-200">请先生成 3D 网格。</p>}
      {SIDE_SLOTS.map(({ slot, label, angle }) => {
        const view = views.find((v) => v.slot === slot);
        return (
          <div key={slot} className="flex flex-wrap items-center gap-1.5">
            <span className="w-12 shrink-0">{label}</span>
            {view && <img src={view.dataUrl} alt={label} className="h-9 w-9 rounded object-cover" />}
            <button
              type="button"
              className="min-h-[28px] rounded bg-white/10 px-2 cursor-pointer"
              onClick={() => void navigator.clipboard.writeText(sidePrompt(angle)).then(
                () => note(slot, '提示词已复制'),
                () => note(slot, sidePrompt(angle))
              )}
            >
              复制提示词
            </button>
            <label className={`flex min-h-[28px] items-center rounded bg-indigo-500/30 px-2 ${consent && front ? 'cursor-pointer' : 'opacity-40'}`}>
              {busy === slot ? '检查中…' : view ? '替换' : '上传'}
              <input
                type="file"
                accept="image/png,image/jpeg,image/webp"
                className="hidden"
                disabled={!consent || !front || busy !== null}
                onChange={(e) => {
                  const file = e.target.files?.[0];
                  e.target.value = '';
                  if (file) void upload(slot, file);
                }}
              />
            </label>
            {view && (
              <button
                type="button"
                className="min-h-[28px] rounded px-2 text-rose-200 cursor-pointer"
                onClick={() => onChange({ ...landmarks, sideViews: views.filter((v) => v.slot !== slot) })}
              >
                删除
              </button>
            )}
            {view?.aiGenerated && <span className="rounded bg-amber-500/25 px-1">AI 生成</span>}
            {notes[slot] && <p className="w-full whitespace-pre-wrap text-slate-400">{notes[slot]}</p>}
          </div>
        );
      })}
    </div>
  );
}

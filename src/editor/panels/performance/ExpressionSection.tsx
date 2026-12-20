// 表演 · 表情: quick chips + searchable bottom-sheet picker for the full
// expression library (was a 24+ button wall), auto toggle, intensity.
import { useMemo, useState } from 'react';
import { ChevronDown, Smile } from 'lucide-react';
import { ALL_EXPRESSION_OPTIONS } from '../../../core/options';
import type { AvatarExpression } from '../../../core/types';
import { SliderRow } from '../../ui/primitives';
import { PickerSheet, ChipScroller, chipCls } from './PickerSheet';
import type { PerformanceTabProps } from './types';

type Props = Pick<PerformanceTabProps,
  'autoExpression' | 'setAutoExpression' | 'avatarExpression' | 'setAvatarExpression' |
  'avatarExpressionRef' | 'targetEmotionIntensityRef' | 'avatarEmotionIntensityRef' |
  'setAvatarEmotionIntensity' | 'lastEmotionUpdateTimeRef' | 'setConfigEmotionId' |
  'emotionOcularMap'>;

const QUICK = ['neutral', 'happy', 'sad', 'angry', 'surprise', 'joy'] as const;

export function ExpressionSection(p: Props) {
  const [sheet, setSheet] = useState(false);
  const [query, setQuery] = useState('');
  const [intensity, setIntensity] = useState(() =>
    Math.round((p.avatarEmotionIntensityRef.current || 0.85) * 100));
  const options = useMemo(() => [
    ...ALL_EXPRESSION_OPTIONS,
    ...Object.keys(p.emotionOcularMap)
      .filter((k) => !ALL_EXPRESSION_OPTIONS.some((o) => o.id === k))
      .map((k) => ({ id: k as AvatarExpression, label: k.charAt(0).toUpperCase() + k.slice(1), zh: undefined as string | undefined })),
  ], [p.emotionOcularMap]);
  const current = options.find((o) => o.id === p.avatarExpression);
  const filtered = options.filter((o) =>
    !query || o.label.toLowerCase().includes(query.toLowerCase()) || (o.zh ?? '').includes(query));

  const pick = (id: AvatarExpression) => {
    p.setAutoExpression(false);
    p.setAvatarExpression(id);
    p.avatarExpressionRef.current = id;
    p.targetEmotionIntensityRef.current = 0.85;
    p.avatarEmotionIntensityRef.current = 0.85;
    p.setAvatarEmotionIntensity(0.85);
    setIntensity(85);
    p.lastEmotionUpdateTimeRef.current = performance.now();
    p.setConfigEmotionId(id);
    setSheet(false);
  };

  return (
    <div className="space-y-3">
      <div className="flex items-center justify-between gap-2">
        <span className="flex items-center gap-1.5 text-xs font-semibold text-slate-800">
          <Smile className="h-3.5 w-3.5 text-blue-600" /> 当前表情
          <span className="font-normal text-slate-500">
            {p.autoExpression ? '自动跟随对话' : current ? `${current.label}${current.zh ? ` ${current.zh}` : ''}` : p.avatarExpression}
          </span>
        </span>
        <button type="button" aria-pressed={p.autoExpression}
          onClick={() => p.setAutoExpression((v) => !v)}
          className={chipCls(p.autoExpression, true)}
          title="Automatically adapt facial expression to dialogue emotion">
          自动表情 {p.autoExpression ? '开' : '关'}
        </button>
      </div>

      <div className="flex items-start gap-1.5">
      <div className="min-w-0 flex-1"><ChipScroller>
        {QUICK.map((id) => {
          const o = options.find((x) => x.id === id);
          if (!o) return null;
          return (
            <button key={id} type="button" onClick={() => pick(id)}
              className={chipCls(!p.autoExpression && p.avatarExpression === id)}>
              {o.zh ?? o.label}
            </button>
          );
        })}
      </ChipScroller></div>
        <button type="button" onClick={() => setSheet(true)}
          className="inline-flex shrink-0 items-center gap-0.5 rounded-md border border-blue-200 bg-blue-50 px-2.5 py-1 text-[12px] font-medium text-blue-700 min-h-[36px] cursor-pointer whitespace-nowrap">
          全部表情 <ChevronDown className="h-3 w-3" />
        </button>
      </div>

      <SliderRow label="表情强度" hint="手动表情的强度（自动表情时由对话情绪驱动）"
        value={intensity} min={10} max={100} step={5}
        onChange={(v) => {
          setIntensity(v);
          p.targetEmotionIntensityRef.current = v / 100;
          p.avatarEmotionIntensityRef.current = v / 100;
          p.setAvatarEmotionIntensity(v / 100);
        }}
        format={(v) => `${Math.round(v)}%`} />

      <PickerSheet open={sheet} title="选择表情" onClose={() => setSheet(false)}
        search={query} onSearch={setQuery}>
        <div className="grid grid-cols-3 gap-1.5 pb-2">
          {filtered.map((o) => (
            <button key={o.id} type="button" onClick={() => pick(o.id)}
              className={`rounded-lg px-2 py-2 text-[12px] font-medium min-h-[40px] cursor-pointer ${
                p.avatarExpression === o.id
                  ? 'bg-blue-600 text-white'
                  : 'border border-slate-200 bg-white text-slate-700 hover:bg-slate-50'}`}>
              {o.label}{o.zh ? <span className="block text-[10px] opacity-70">{o.zh}</span> : null}
            </button>
          ))}
          {filtered.length === 0 && <p className="col-span-3 py-4 text-center text-xs text-slate-400">无匹配表情</p>}
        </div>
      </PickerSheet>
    </div>
  );
}

// 表演 · 动作: gestures, animation clips, body rhythm (heartbeat / limb
// motion / scale), and studio entry points. Rig internals live in 高级.
import { Film, Hand, HeartPulse, Pause, PersonStanding, Play, RefreshCw, Waves } from 'lucide-react';
import { INTENT_LABELS } from '../../../player/api/gestureEngine';
import { SliderRow } from '../../ui/primitives';
import { chipCls } from './PickerSheet';
import type { PerformanceTabProps } from './types';

type Props = Pick<PerformanceTabProps,
  'gesturesEnabled' | 'setGesturesEnabled' | 'gestureIntensity' | 'setGestureIntensity' |
  'activeGestureLabelRef' | 'isLive' | 'manualGestureOverride' | 'setManualGestureOverride' |
  'characterAnimations' | 'activeAnimationId' | 'setActiveAnimationId' |
  'animationLoopMode' | 'setAnimationLoopMode' |
  'heartbeatEnabled' | 'setHeartbeatEnabled' | 'heartbeatBpm' | 'setHeartbeatBpm' | 'liveBpmTextRef' |
  'bodyMotionEnabled' | 'setBodyMotionEnabled' | 'bodyMotionMode' | 'setBodyMotionMode' |
  'bodyMotionIntensity' | 'setBodyMotionIntensity' |
  'avatarScale' | 'setAvatarScale' | 'setAvatarScaleInput' |
  'bodyRig' | 'bodyRigNotice' | 'handleDetectBodyRig' | 'isDetectingBodyRig' |
  'editingAnchors' | 'setEditingAnchors' | 'setAnchorOrganTab' | 'setAnchorEditTarget' |
  'setSelectedAnchorKey' | 'setHandAnchorStudioSide' | 'setShowHandAnchorStudio' | 'setShowMotionStudio'>;

export function MotionSection(props: Props) {
  const { gesturesEnabled, setGesturesEnabled, gestureIntensity, setGestureIntensity,
    activeGestureLabelRef, isLive, manualGestureOverride, setManualGestureOverride,
    characterAnimations, activeAnimationId, setActiveAnimationId,
    animationLoopMode, setAnimationLoopMode,
    heartbeatEnabled, setHeartbeatEnabled, heartbeatBpm, setHeartbeatBpm, liveBpmTextRef,
    bodyMotionEnabled, setBodyMotionEnabled, bodyMotionMode, setBodyMotionMode,
    bodyMotionIntensity, setBodyMotionIntensity,
    avatarScale, setAvatarScale, setAvatarScaleInput,
    bodyRig, bodyRigNotice, handleDetectBodyRig, isDetectingBodyRig,
    editingAnchors, setEditingAnchors, setAnchorOrganTab, setAnchorEditTarget,
    setSelectedAnchorKey, setHandAnchorStudioSide, setShowHandAnchorStudio, setShowMotionStudio } = props;
  return (
    <div className="space-y-5">
      {/* 手势 */}
      <div className="space-y-2">
        <div className="flex items-center justify-between gap-2">
          <span className="flex items-center gap-1.5 text-xs font-semibold text-slate-800">
            <PersonStanding className="h-3.5 w-3.5 text-blue-600" /> 姿态与手势
          </span>
          <button type="button" aria-pressed={gesturesEnabled}
            onClick={() => setGesturesEnabled((v) => !v)} className={chipCls(gesturesEnabled)}>
            {gesturesEnabled ? '开' : '关'}
          </button>
        </div>
        <div className="flex items-center gap-2">
          <span className="shrink-0 text-[11px] text-slate-500">强度</span>
          <input aria-label="Gesture Intensity" type="range" min={0.4} max={1.6} step={0.1}
            disabled={!gesturesEnabled} value={gestureIntensity}
            onChange={(e) => setGestureIntensity(Number(e.target.value))}
            className="h-1.5 min-w-0 flex-1 cursor-pointer disabled:opacity-40" />
          <span className="w-8 text-right font-mono text-[11px] tabular-nums text-slate-600">{gestureIntensity.toFixed(1)}x</span>
        </div>
        <p ref={activeGestureLabelRef} className="truncate text-[11px] text-slate-500">
          {gesturesEnabled ? (isLive ? 'Conversational · Natural Sway' : 'Sentence-synced') : 'Static'}
        </p>
          <div className="-mx-1 flex items-start gap-1.5 overflow-x-auto px-1 pb-1 [&>button]:shrink-0 [&>button]:whitespace-nowrap [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
            <button
              type="button"
              onClick={() => setManualGestureOverride(null)}
              className={`rounded-md px-2 py-1 text-[11px] font-medium transition-colors min-h-[36px] cursor-pointer ${
                manualGestureOverride === null
                  ? 'bg-emerald-600 text-white'
                  : 'border border-slate-200 bg-white text-slate-600 hover:bg-slate-100'
              }`}
            >
              自动手势
            </button>
            {(
              [
                { id: 'greeting', label: 'Greeting' },
                { id: 'gratitude', label: 'Gratitude' },
                { id: 'emphasis', label: 'Emphasis' },
                { id: 'enumeration', label: 'Counting' },
                { id: 'question', label: 'Question' },
                { id: 'negation', label: 'Negation' },
                { id: 'pointing', label: 'Pointing' },
                { id: 'thinking', label: 'Chin-Touch' },
                { id: 'invitation', label: 'Invitation' },
                { id: 'size-degree', label: 'Size/Degree' },
                { id: 'excitement', label: 'Excitement' },
                { id: 'calm', label: 'Calm' },
              ] as const
            ).map((g) => (
              <button
                key={g.id}
                type="button"
                onClick={() => {
                  setGesturesEnabled(true);
                  setManualGestureOverride(g.id);
                }}
                title={INTENT_LABELS[g.id]}
                className={`rounded-md px-2 py-1 text-[11px] font-medium transition-colors min-h-[36px] cursor-pointer ${
                  manualGestureOverride === g.id
                    ? 'bg-blue-600 text-white'
                    : 'border border-slate-200 bg-white text-slate-700 hover:bg-slate-100'
                }`}
              >
                {g.label}
              </button>
            ))}
          </div>
      </div>

      {/* 动作动画 */}
          {/* Character Animation Player & Quick-Trigger */}
          <div className="rounded-lg border border-slate-200/80 bg-slate-50/80 p-3 space-y-2.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-1.5 text-xs">
                <Play className="h-3.5 w-3.5 text-blue-600" />
                <span className="font-semibold text-slate-800">动作动画</span>
                <span className="rounded bg-blue-100 px-1.5 py-0.5 text-[10px] font-medium text-blue-700">
                  {characterAnimations.length} Clips
                </span>
              </div>
              <div className="flex items-center gap-1.5 text-[11px]">
                <button
                  type="button"
                  onClick={() => setAnimationLoopMode((v) => !v)}
                  className={`rounded px-2 py-0.5 font-medium transition-colors min-h-[36px] cursor-pointer ${
                    animationLoopMode ? 'bg-blue-600 text-white' : 'border border-slate-200 bg-white text-slate-600'
                  }`}
                >
                  Loop: {animationLoopMode ? 'On' : 'Once'}
                </button>
                {activeAnimationId && (
                  <button
                    type="button"
                    onClick={() => setActiveAnimationId(null)}
                    className="rounded border border-red-200 bg-red-50 px-2 py-0.5 font-medium text-red-600 hover:bg-red-100 min-h-[36px] cursor-pointer"
                  >
                    Stop
                  </button>
                )}
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-1.5">
              {characterAnimations.map((anim) => {
                const isPlaying = activeAnimationId === anim.id;
                return (
                  <button
                    key={anim.id}
                    type="button"
                    onClick={() => {
                      if (isPlaying) {
                        setActiveAnimationId(null);
                      } else {
                        setActiveAnimationId(anim.id);
                      }
                    }}
                    title={`${anim.name} (${anim.durationSec.toFixed(1)}s, ${anim.keyframes.length} kfs)`}
                    className={`inline-flex items-center gap-1 rounded-md px-2.5 py-1 text-[11px] font-medium transition-colors min-h-[36px] cursor-pointer ${
                      isPlaying
                        ? 'bg-blue-600 text-white shadow-sm ring-1 ring-blue-400'
                        : 'border border-slate-200 bg-white text-slate-700 hover:bg-slate-100'
                    }`}
                  >
                    {isPlaying ? <Pause className="h-2.5 w-2.5 fill-current" /> : <Play className="h-2.5 w-2.5 fill-current" />}
                    {anim.name}
                  </button>
                );
              })}
            </div>
          </div>

      {/* 身体律动 */}
      <div className="space-y-3">
        <span className="flex items-center gap-1.5 text-xs font-semibold text-slate-800">
          <Waves className="h-3.5 w-3.5 text-blue-600" /> 身体律动
        </span>
        <div className="flex items-center justify-between gap-2">
          <button type="button" aria-pressed={heartbeatEnabled}
            onClick={() => setHeartbeatEnabled((v) => !v)}
            className={`inline-flex items-center gap-1.5 ${chipCls(heartbeatEnabled)}`}>
            <HeartPulse className="h-3.5 w-3.5" /> 心跳 {heartbeatEnabled ? '开' : '关'}
          </button>
          <span ref={liveBpmTextRef} className="font-mono text-xs tabular-nums text-slate-600">
            {heartbeatEnabled ? `${heartbeatBpm} BPM` : 'Paused'}
          </span>
        </div>
        <input aria-label="Heartbeat BPM" type="range" min={20} max={115} step={1}
          disabled={!heartbeatEnabled} value={heartbeatBpm}
          onChange={(e) => setHeartbeatBpm(Number(e.target.value))}
          className="h-1.5 w-full cursor-pointer disabled:opacity-40" />
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => setBodyMotionEnabled((v) => !v)}
              aria-pressed={bodyMotionEnabled}
              className={`inline-flex items-center gap-1.5 rounded-md px-2.5 py-1 text-xs font-medium transition-colors min-h-[36px] cursor-pointer whitespace-nowrap ${
                bodyMotionEnabled
                  ? 'bg-blue-600 text-white hover:bg-blue-700'
                  : 'border border-slate-200 bg-white text-slate-600 hover:bg-slate-100'
              }`}
            >
              <Waves className="h-3.5 w-3.5" />
              Limb Motion {bodyMotionEnabled ? 'On' : 'Off'}
            </button>

            <div className="flex items-center rounded-md border border-slate-200 bg-slate-50 p-0.5 text-[11px]">
              {(
                [
                  { id: 'tentacles', label: 'Tentacles' },
                  { id: 'sway', label: 'Sway' },
                  { id: 'bounce', label: 'Bounce' },
                ] as const
              ).map((m) => (
                <button
                  key={m.id}
                  type="button"
                  onClick={() => {
                    setBodyMotionMode(m.id);
                    if (!bodyMotionEnabled) setBodyMotionEnabled(true);
                  }}
                  className={`rounded px-2 py-0.5 font-medium transition-colors min-h-[36px] cursor-pointer whitespace-nowrap ${
                    bodyMotionMode === m.id && bodyMotionEnabled
                      ? 'bg-white text-slate-900 shadow-2xs'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  {m.label}
                </button>
              ))}
            </div>
          </div>

          <div className="flex items-center gap-2">
            <span className="text-[11px] font-medium text-slate-500">Intensity</span>
            <input
              aria-label="Limb Motion Intensity"
              type="range"
              min={0.4}
              max={1.6}
              step={0.1}
              disabled={!bodyMotionEnabled}
              value={bodyMotionIntensity}
              onChange={(e) => setBodyMotionIntensity(Number(e.target.value))}
              className="h-1.5 w-24 cursor-pointer disabled:opacity-40"
            />
            <span className="w-8 text-right font-mono text-[11px] tabular-nums text-slate-600">
              {bodyMotionIntensity.toFixed(1)}x
            </span>
          </div>
        </div>
        <SliderRow label="身形缩放" hint="缩小为迷你身形比例（舞台呈现，不改锚点）"
          value={avatarScale} min={0.35} max={1.3} step={0.05}
          onChange={(v) => { const sc = Math.round(v * 100) / 100; setAvatarScale(sc); setAvatarScaleInput(sc.toFixed(2)); }}
          format={(v) => `${Math.round(v * 100)}%${v < 0.99 ? ' 迷你' : ''}`} />
      </div>

      {/* 骨骼与工作室入口 */}
      <div className="space-y-2">
        <div className="flex items-center justify-between gap-2">
          <span className="flex items-center gap-1.5 text-xs font-semibold text-slate-800">
            <Hand className="h-3.5 w-3.5 text-blue-600" /> 身体骨骼与手部
          </span>
          <span className="font-mono text-[11px] text-slate-500">
            {bodyRig.source === 'gemini-vision'
              ? `${Math.round(bodyRig.overallConfidence * 100)}% AI Rig`
              : bodyRig.source === 'manual' ? 'Manual Rig' : 'Auto Fallback'}
          </span>
        </div>
        {bodyRigNotice && <p className="text-[11px] font-medium text-blue-700">{bodyRigNotice}</p>}
        <div className="grid grid-cols-2 gap-1.5">
          <button type="button" onClick={handleDetectBodyRig} disabled={isDetectingBodyRig}
            className="inline-flex items-center justify-center gap-1.5 rounded-md bg-blue-600 px-2 py-1.5 text-[12px] font-medium text-white hover:bg-blue-700 disabled:opacity-50 min-h-[36px] cursor-pointer">
            <RefreshCw className={`h-3 w-3 ${isDetectingBodyRig ? 'animate-spin' : ''}`} />
            {isDetectingBodyRig ? '识别绑定中…' : '一键识别并绑定骨骼'}
          </button>
          <button type="button"
            onClick={() => { setAnchorOrganTab('body'); setAnchorEditTarget('body'); setSelectedAnchorKey(null); if (!editingAnchors) setEditingAnchors(true); }}
            className="rounded-md border border-slate-200 bg-white px-2 py-1.5 text-[12px] font-medium text-slate-700 hover:bg-slate-100 min-h-[36px] cursor-pointer">
            编辑 IK 骨骼
          </button>
          <button type="button"
            onClick={() => { setHandAnchorStudioSide('right'); setShowHandAnchorStudio(true); }}
            className="inline-flex items-center justify-center gap-1 rounded-md border border-blue-200 bg-blue-50 px-2 py-1.5 text-[12px] font-medium text-blue-700 hover:bg-blue-100 min-h-[36px] cursor-pointer">
            <Hand className="h-3 w-3" /> 手部锚点
          </button>
          <button type="button" onClick={() => setShowMotionStudio(true)}
            className="inline-flex items-center justify-center gap-1 rounded-md border border-blue-200 bg-blue-50 px-2 py-1.5 text-[12px] font-medium text-blue-700 hover:bg-blue-100 min-h-[36px] cursor-pointer">
            <Film className="h-3 w-3" /> 动作编排
          </button>
        </div>
      </div>
    </div>
  );
}

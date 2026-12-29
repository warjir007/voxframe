import React, { useEffect, useMemo, useState } from 'react';
import {
  ArrowDown,
  ArrowLeft,
  ArrowRight,
  ArrowUp,
  Check,
  Crosshair,
  HelpCircle,
  MousePointerClick,
  Move,
  RotateCcw,
  Sparkles,
  Undo2,
} from 'lucide-react';
import { ANCHOR_META, type AnchorOrganTab } from '../../lib/anchorTransforms';
import { autoFitHeadSphereFromLandmarks, getEyeCustomConfig, getThroatConfig } from '../../../core/anchorStorage';
import { MUSCLE_BONE_PALETTE, resolveBodyJointMuscleTarget } from '../../../player/api/bodyRigEngine';
import type { AnchorEditorRegionProps } from './types';
import { BODY_JOINT_LABELS, FOCUS_RING, getAnchorDisplayLabel } from './shared';

const REGION_INFO: Record<
  AnchorOrganTab,
  { name: string; intro: string; tip: string }
> = {
  mouth: {
    name: '嘴巴',
    intro: '嘴巴：让说话时的嘴型看着自然，上下唇能一起动、下巴跟着张。',
    tip: '嘴角、上唇中点、下唇中点是嘴巴最重要的 4 个点。',
  },
  eyes: {
    name: '眼睛',
    intro: '眼睛：先把左右眼球中心放准，眨眼和眼神才会自然。',
    tip: '先选中左眼或右眼中心，再拖动；两只眼会一起调整。',
  },
  eyebrows: {
    name: '眉毛',
    intro: '眉毛：先选一个喜欢的眉形，再微调眉头/眉峰/眉尾的位置。',
    tip: '眉头、眉峰、眉尾决定眉毛的神态，不懂就用下面的预设。',
  },
  face: {
    name: '脸部轮廓',
    intro: '脸部轮廓：控制转头时脸的边缘，点太多容易乱，保持默认也能用。',
    tip: '太阳穴和脸颊边缘点决定转头时脸会不会被拉坏。',
  },
  hair: {
    name: '头发',
    intro: '头发：头顶、发际线和发梢的点决定头发怎么跟着头动。',
    tip: '先不改也行，默认设置已经能用。',
  },
  chin: {
    name: '下巴 / 喉咙',
    intro: '下巴和喉咙：让嘴巴张开时下巴跟着动，说话时喉咙轻微起伏。',
    tip: '担心下巴太僵，可以打开下面的「喉咙微动」。',
  },
  glasses: {
    name: '眼镜',
    intro: '眼镜：让眼镜框保持稳定，不会跟着眉毛和眼皮一起扭。',
    tip: '大多数情况只要打开「左右对称」就够了。',
  },
  body: {
    name: '身体',
    intro: '身体：摆正肩膀、手肘、手腕，或者套用预设手势。',
    tip: '肩膀、手肘、手腕是身体最重要的 3 个点。',
  },
  all: {
    name: '全部',
    intro: '这里显示所有部位的点。新手建议先在上面选具体部位再改。',
    tip: '先在「嘴巴 / 眼睛 / 眉毛」里改，简单很多。',
  },
};

const BODY_QUICK_JOINTS: Array<{ id: string; label: string }> = [
  { id: 'neck', label: '脖子' },
  { id: 'chest', label: '胸口' },
  { id: 'pelvis', label: '骨盆' },
  { id: 'l-shoulder', label: '左肩' },
  { id: 'r-shoulder', label: '右肩' },
  { id: 'l-elbow', label: '左肘' },
  { id: 'r-elbow', label: '右肘' },
  { id: 'l-wrist', label: '左腕' },
  { id: 'r-wrist', label: '右腕' },
  { id: 'l-knee', label: '左膝' },
  { id: 'r-knee', label: '右膝' },
  { id: 'l-foot', label: '左脚' },
  { id: 'r-foot', label: '右脚' },
];

const NUDGE_STEPS = [0.5, 1, 3, 5, 7] as const;

interface ActionButtonProps {
  label: string;
  desc?: string;
  onClick?: () => void;
  disabled?: boolean;
  active?: boolean;
  tone?: 'neutral' | 'primary' | 'amber' | 'rose';
  onPointerDown?: React.PointerEventHandler<HTMLButtonElement>;
  onPointerUp?: React.PointerEventHandler<HTMLButtonElement>;
  onPointerLeave?: React.PointerEventHandler<HTMLButtonElement>;
  onPointerCancel?: React.PointerEventHandler<HTMLButtonElement>;
  ariaLabel?: string;
}

const ActionButton: React.FC<ActionButtonProps> = ({
  label,
  desc,
  onClick,
  disabled = false,
  active = false,
  tone = 'neutral',
  onPointerDown,
  onPointerUp,
  onPointerLeave,
  onPointerCancel,
  ariaLabel,
}) => {
  const toneCls =
    tone === 'primary'
      ? 'border-sky-400/40 bg-sky-500/15 text-sky-50'
      : tone === 'amber'
        ? 'border-amber-400/40 bg-amber-500/15 text-amber-50'
        : tone === 'rose'
          ? 'border-rose-400/35 bg-rose-500/10 text-rose-50'
          : 'border-white/10 bg-white/5 text-slate-100';
  return (
    <button
      type="button"
      onClick={onClick}
      onPointerDown={onPointerDown}
      onPointerUp={onPointerUp}
      onPointerLeave={onPointerLeave}
      onPointerCancel={onPointerCancel}
      disabled={disabled}
      aria-label={ariaLabel}
      aria-pressed={active || undefined}
      className={`flex w-full min-h-[38px] sm:min-h-[48px] items-center justify-between gap-2 rounded-lg sm:rounded-xl border px-2.5 sm:px-3 py-1.5 sm:py-2 text-left transition-colors cursor-pointer touch-manipulation active:scale-[0.99] disabled:cursor-not-allowed disabled:opacity-40 ${FOCUS_RING} ${
        active ? 'border-sky-300/70 bg-sky-500 text-white' : `${toneCls} hover:bg-white/10`
      }`}
    >
      <span className="min-w-0">
        <span className="block text-[11.5px] sm:text-[12.5px] font-semibold leading-tight">{label}</span>
        {desc ? (
          <span className={`mt-0.5 block text-[9.5px] sm:text-[10.5px] leading-snug ${active ? 'text-sky-100/85' : 'text-slate-400'}`}>
            {desc}
          </span>
        ) : null}
      </span>
      {active ? <Check className="h-3.5 w-3.5 sm:h-4 sm:w-4 shrink-0" /> : null}
    </button>
  );
};

/** Two-tap destructive action: first tap arms it, second tap confirms. */
const ConfirmAction: React.FC<{
  label: string;
  desc?: string;
  confirmLabel?: string;
  onConfirm: () => void;
}> = ({ label, desc, confirmLabel = '再点一次确认', onConfirm }) => {
  const [armed, setArmed] = useState(false);
  useEffect(() => {
    if (!armed) return;
    const timer = window.setTimeout(() => setArmed(false), 5000);
    return () => window.clearTimeout(timer);
  }, [armed]);
  return (
    <ActionButton
      label={armed ? confirmLabel : label}
      desc={armed ? '如果点错了，等几秒会自动取消' : desc}
      tone="rose"
      active={armed}
      onClick={() => {
        if (armed) {
          setArmed(false);
          onConfirm();
        } else {
          setArmed(true);
        }
      }}
    />
  );
};

const StepCard: React.FC<{ step: number | string; title: string; children: React.ReactNode }> = ({
  step,
  title,
  children,
}) => (
  <section className="rounded-xl sm:rounded-2xl border border-white/10 bg-slate-950/55 p-2 sm:p-3 space-y-1.5 sm:space-y-2.5">
    <div className="flex items-center gap-1.5 sm:gap-2">
      <span className="flex h-5 w-5 sm:h-6 sm:w-6 shrink-0 items-center justify-center rounded-full bg-sky-500/20 font-mono text-[10px] sm:text-[11px] font-bold text-sky-300">
        {step}
      </span>
      <h3 className="text-[11.5px] sm:text-[12.5px] font-bold text-slate-100">{title}</h3>
    </div>
    {children}
  </section>
);

/**
 * Beginner-first anchor editing panel ("傻瓜模式").
 *
 * Shows a 3-step flow, a short list of the important points for the active
 * body part, a big direction pad, and one-tap common fixes. Everything else
 * stays available in the existing professional panels (toggled by the shell),
 * so no advanced capability is removed.
 */
export const AnchorBeginnerPanel: React.FC<AnchorEditorRegionProps> = (props) => {
  const {
    anchorOrganTab,
    landmarks,
    selectedAnchorKey,
    selectedBodyAnchorId,
    selectedMeta,
    selectedPt,
    selectedBodyPt,
    onSelectAnchorKey,
    onSelectBodyAnchorId,
    onNudgeSelected,
    nudgeStep,
    onSetNudgeStep,
    onFocusActiveTarget,
    onFocusMouthZoom,
    onFocusEyesZoom,
    onFocusBrowsZoom,
    onResetSelectedAnchorToOrigin,
    onResetToOrigin,
    onResetPresetAnchors,
    onAlignLipSingleLine,
    onSeparateCoincidentLips,
    onScaleMouth,
    onAutoEstimateMouthPerspective,
    syncJawWithMouth,
    onToggleSyncJawWithMouth,
    placingEyeStep,
    onStartPlaceEyes,
    onToggleSyncBothEyes,
    onScaleEyes,
    onHoldPreviewBlink,
    onAutoAdaptEyeOcclusionFromPerspective,
    eyebrowRaise,
    onChangeEyebrowRaise,
    onApplyEyebrowPreset,
    onScaleFace,
    onResetFaceAnchors,
    onAddHairAnchor,
    onRemoveHairAnchor,
    onResetHairAnchors,
    onUpdateThroatConfig,
    glassesSymmetric,
    onToggleGlassesSymmetric,
    isolateGlassesLayer,
    onToggleIsolateGlassesLayer,
    bodyDragMode,
    onSetBodyDragMode,
    onResetBodyIk,
    onResetBodyRigToFace,
    onOpenHandStudio,
    hoveredBodyAnchorId = null,
    showBodyMuscleOverlay = true,
    onToggleBodyMuscleOverlay,
    onUpdateHeadSphere,
    onAutoFitHeadCapsuleMediaPipe,
    mediaPipeFitting = false,
    mediaPipeStatus = null,
    editingHeadMask = false,
    onToggleEditingHeadMask,
    editingChinProtectMask = false,
    onToggleEditingChinProtectMask,
    editingEyeIrisMask = false,
    onToggleEditingEyeIrisMask,
    onAutoDetectEyesMediaPipe,
    onUnifyScleraColor,
    mediaPipeEyeFitting = false,
    mediaPipeEyeStatus = null,
    onAutoDetectMouthMediaPipe,
    mediaPipeMouthFitting = false,
    mediaPipeMouthStatus = null,
    lipPairSummary,
  } = props;

  const info = REGION_INFO[anchorOrganTab];
  const isBody = anchorOrganTab === 'body';
  const throatCfg = useMemo(() => getThroatConfig(landmarks), [landmarks]);
  const syncEyes = landmarks.syncBothEyes !== false;

  const quickAnchors = useMemo(() => {
    if (anchorOrganTab === 'all' || anchorOrganTab === 'glasses' || anchorOrganTab === 'body') {
      return [];
    }
    return ANCHOR_META.filter((m) => {
      if (m.organ !== anchorOrganTab) return false;
      if (anchorOrganTab === 'eyebrows') return m.group === 'eyeRig' || m.group === 'fineBrow';
      return !m.sub;
    }).map((m) => ({ key: m.key, label: m.zh }));
  }, [anchorOrganTab]);

  const hasSelection = isBody ? Boolean(selectedBodyAnchorId) : Boolean(selectedAnchorKey);
  const selectedLabel = isBody
    ? selectedBodyAnchorId
      ? BODY_JOINT_LABELS[selectedBodyAnchorId] || selectedBodyAnchorId
      : null
    : selectedAnchorKey
      ? selectedMeta?.zh || getAnchorDisplayLabel(selectedAnchorKey)
      : null;
  const selectedPoint = isBody ? selectedBodyPt : selectedPt;

  const nudge = (dx: number, dy: number) => {
    if (!hasSelection) return;
    onNudgeSelected(dx, dy);
  };

  const selectedCard = (
    <StepCard step={3} title="调整选中的点">
      {hasSelection ? (
        <div className="space-y-2.5">
          <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-sky-400/30 bg-sky-950/40 px-2.5 py-2">
            <div className="min-w-0">
              <div className="text-[10.5px] text-slate-400">正在调整</div>
              <div className="truncate text-[12.5px] font-bold text-sky-100">{selectedLabel}</div>
            </div>
            {selectedPoint ? (
              <div className="font-mono text-[10.5px] tabular-nums text-slate-300">
                X {selectedPoint.x.toFixed(1)} · Y {selectedPoint.y.toFixed(1)}
              </div>
            ) : null}
          </div>

          <div className="text-center text-[11px] text-slate-400">
            直接在画面上拖动这个点，或用下面的大按钮一点点挪
          </div>

          <div className="mx-auto grid w-[132px] sm:w-[164px] grid-cols-3 gap-1 sm:gap-1.5">
            <span />
            <button
              type="button"
              onClick={() => nudge(0, -nudgeStep)}
              aria-label="向上移动"
              title="向上移动"
              className={`flex h-9 sm:h-11 items-center justify-center rounded-lg sm:rounded-xl bg-white/10 text-white hover:bg-sky-500 active:scale-95 cursor-pointer touch-manipulation ${FOCUS_RING}`}
            >
              <ArrowUp className="h-4 w-4 sm:h-5 sm:w-5" />
            </button>
            <span />
            <button
              type="button"
              onClick={() => nudge(-nudgeStep, 0)}
              aria-label="向左移动"
              title="向左移动"
              className={`flex h-9 sm:h-11 items-center justify-center rounded-lg sm:rounded-xl bg-white/10 text-white hover:bg-sky-500 active:scale-95 cursor-pointer touch-manipulation ${FOCUS_RING}`}
            >
              <ArrowLeft className="h-4 w-4 sm:h-5 sm:w-5" />
            </button>
            <button
              type="button"
              onClick={() => onFocusActiveTarget()}
              aria-label="让画面回到这个点"
              title="让画面回到这个点"
              className={`flex h-9 sm:h-11 items-center justify-center rounded-lg sm:rounded-xl bg-sky-500/25 text-sky-300 hover:bg-sky-500/45 active:scale-95 cursor-pointer touch-manipulation ${FOCUS_RING}`}
            >
              <Crosshair className="h-3.5 w-3.5 sm:h-4 sm:w-4" />
            </button>
            <button
              type="button"
              onClick={() => nudge(nudgeStep, 0)}
              aria-label="向右移动"
              title="向右移动"
              className={`flex h-9 sm:h-11 items-center justify-center rounded-lg sm:rounded-xl bg-white/10 text-white hover:bg-sky-500 active:scale-95 cursor-pointer touch-manipulation ${FOCUS_RING}`}
            >
              <ArrowRight className="h-4 w-4 sm:h-5 sm:w-5" />
            </button>
            <span />
            <button
              type="button"
              onClick={() => nudge(0, nudgeStep)}
              aria-label="向下移动"
              title="向下移动"
              className={`flex h-9 sm:h-11 items-center justify-center rounded-lg sm:rounded-xl bg-white/10 text-white hover:bg-sky-500 active:scale-95 cursor-pointer touch-manipulation ${FOCUS_RING}`}
            >
              <ArrowDown className="h-4 w-4 sm:h-5 sm:w-5" />
            </button>
            <span />
          </div>

          <div>
            <div className="mb-1 text-[10px] sm:text-[11px] font-medium text-slate-400">每次移动多少</div>
            <div className="grid grid-cols-5 gap-1 sm:gap-1.5">
              {NUDGE_STEPS.map((stepVal) => (
                <button
                  key={stepVal}
                  type="button"
                  onClick={() => onSetNudgeStep(stepVal)}
                  aria-pressed={nudgeStep === stepVal}
                  className={`min-h-[30px] sm:min-h-[40px] rounded-md sm:rounded-lg px-1 font-mono text-[10.5px] sm:text-[11.5px] font-semibold cursor-pointer touch-manipulation ${
                    nudgeStep === stepVal
                      ? 'bg-sky-500 text-white'
                      : 'bg-white/10 text-slate-300 hover:bg-white/15'
                  }`}
                >
                  {stepVal}
                </button>
              ))}
            </div>
            <div className="mt-1 text-[9.5px] sm:text-[10px] text-slate-500">
              数值越小越精细；一般用 1 或 3 就好。
            </div>
          </div>

          <div className="flex flex-wrap gap-1.5">
            {onResetSelectedAnchorToOrigin ? (
              <button
                type="button"
                onClick={() => onResetSelectedAnchorToOrigin()}
                className="inline-flex min-h-[32px] sm:min-h-[40px] flex-1 items-center justify-center gap-1 rounded-lg bg-amber-500/15 px-2.5 text-[10.5px] sm:text-[11.5px] font-semibold text-amber-200 hover:bg-amber-500/25 cursor-pointer touch-manipulation"
              >
                <RotateCcw className="h-3 w-3 sm:h-3.5 sm:w-3.5" />
                恢复这个点
              </button>
            ) : null}
            <button
              type="button"
              onClick={() => {
                if (isBody) onSelectBodyAnchorId?.(null);
                else onSelectAnchorKey(null);
              }}
              className="inline-flex min-h-[32px] sm:min-h-[40px] flex-1 items-center justify-center gap-1 rounded-lg bg-white/10 px-2.5 text-[10.5px] sm:text-[11.5px] font-semibold text-slate-200 hover:bg-white/20 cursor-pointer touch-manipulation"
            >
              取消选中
            </button>
          </div>
        </div>
      ) : (
        <div className="rounded-xl border border-dashed border-white/15 bg-white/5 px-3 py-4 text-center">
          <MousePointerClick className="mx-auto mb-1.5 h-5 w-5 text-sky-300" />
          <div className="text-[12px] font-semibold text-slate-100">还没有选中点</div>
          <div className="mt-1 text-[11px] leading-snug text-slate-400">
            在画面上点一下小圆点，或点上面「常用位置」里的名字。
          </div>
        </div>
      )}
    </StepCard>
  );

  const renderRegionActions = () => {
    switch (anchorOrganTab) {
      case 'mouth': {
        const coincidentCount = lipPairSummary.coincidentUpperKeys.size;
        return (
          <>
            {onAutoDetectMouthMediaPipe && (
              <ActionButton
                label={
                  mediaPipeMouthFitting
                    ? mediaPipeMouthStatus || 'MediaPipe 正在识别整个嘴巴...'
                    : 'MediaPipe 一键锚定整个嘴巴（40 点）'
                }
                desc={
                  !mediaPipeMouthFitting && mediaPipeMouthStatus
                    ? mediaPipeMouthStatus
                    : '外唇 20 点 + 内唇 20 点一次精准锚定，完成后放大嘴部逐点微调，撤销可恢复'
                }
                tone="primary"
                disabled={mediaPipeMouthFitting}
                onClick={() => onAutoDetectMouthMediaPipe()}
              />
            )}
            <ActionButton
              label="自动测算侧脸角度"
              desc="侧脸 / 3-4 分脸照片用：一键把嘴巴透视调到合适角度"
              tone="primary"
              onClick={() => onAutoEstimateMouthPerspective()}
            />
            <ActionButton
              label={syncJawWithMouth ? '下巴跟着嘴巴动：已开启' : '下巴跟着嘴巴动：已关闭'}
              desc="关掉后，动嘴巴时下巴不会一起动"
              active={syncJawWithMouth}
              onClick={() => onToggleSyncJawWithMouth()}
            />
            <div className="grid grid-cols-2 gap-1.5">
              <ActionButton label="嘴巴缩小 5%" onClick={() => onScaleMouth(0.95)} />
              <ActionButton label="嘴巴放大 5%" onClick={() => onScaleMouth(1.05)} />
            </div>
            <ActionButton
              label="让上下唇贴合（闭口）"
              desc="说话闭口时，上下唇线自然对成一条"
              onClick={() => onAlignLipSingleLine()}
            />
            <ActionButton
              label="把粘住的上下唇线分开"
              desc={coincidentCount > 0 ? `当前有 ${coincidentCount} 对唇线重合` : '只有上下唇线重合时才需要'}
              disabled={coincidentCount === 0}
              onClick={() => onSeparateCoincidentLips()}
            />
            <ActionButton
              label="把画面放大到嘴巴"
              desc="看不清细节时点这里"
              onClick={() => onFocusMouthZoom()}
            />
          </>
        );
      }
      case 'eyes':
        return (
          <>
            {onAutoDetectEyesMediaPipe && (
              <ActionButton
                label={
                  mediaPipeEyeFitting
                    ? mediaPipeEyeStatus || 'MediaPipe 正在识别双眼...'
                    : 'MediaPipe 一键识别眼部轮廓'
                }
                desc={
                  !mediaPipeEyeFitting && mediaPipeEyeStatus
                    ? mediaPipeEyeStatus
                    : '自动精确定位 16 点眼眶 + 上眼睑折痕，实现自然眨眼'
                }
                tone="primary"
                disabled={mediaPipeEyeFitting}
                onClick={() => onAutoDetectEyesMediaPipe()}
              />
            )}
            {onToggleEditingEyeIrisMask && (
              <ActionButton
                label={editingEyeIrisMask ? '完成眼珠涂抹精修' : '涂抹 / 擦除精修眼珠'}
                desc={
                  editingEyeIrisMask
                    ? '正在画布上精修：青色补涂完整眼珠，橡皮擦去掉多余睫毛或眼框边'
                    : landmarks.eyeIrisMaskDataUrl
                      ? '已应用手绘精修蒙版，点击继续调整青色眼珠轮廓'
                      : '识别后可用画笔补全缺损眼珠，或用橡皮擦剔除多余睫毛'
                }
                active={editingEyeIrisMask}
                onClick={() =>
                  onToggleEditingEyeIrisMask(editingEyeIrisMask ? false : true, 'brush')
                }
              />
            )}
            {onUnifyScleraColor && (() => {
              const isScleraUniform = Boolean(getEyeCustomConfig(landmarks, 'left').scleraUniform);
              return (
                <ActionButton
                  label={isScleraUniform ? '✓ 已统一眼底色（点此取消）' : '一键统一眼底色'}
                  desc={
                    isScleraUniform
                      ? '眼眶内眼珠以外区域已统一为原图眼白颜色，无缝衔接不穿帮'
                      : '自动提取原图眼白颜色并统一填充眼珠以外区域，消除转眼色差'
                  }
                  active={isScleraUniform}
                  onClick={() => onUnifyScleraColor(!isScleraUniform, 'both')}
                />
              );
            })()}
            <ActionButton
              label={placingEyeStep === 'idle' ? '重新点眼睛位置' : '再点一次：取消重新定位'}
              desc={
                placingEyeStep === 'idle'
                  ? '按提示依次点左眼中心、右眼中心'
                  : '继续在画面上点眼睛中心，或点这里取消'
              }
              tone={onAutoDetectEyesMediaPipe ? 'neutral' : 'primary'}
              active={placingEyeStep !== 'idle'}
              onClick={() => onStartPlaceEyes()}
            />
            <div className="grid grid-cols-2 gap-1.5">
              <ActionButton label="眼睛缩小 5%" onClick={() => onScaleEyes(0.95)} />
              <ActionButton label="眼睛放大 5%" onClick={() => onScaleEyes(1.05)} />
            </div>
            <div className="grid grid-cols-2 gap-1.5">
              <ActionButton
                label={syncEyes ? '左右眼同步：已开启' : '左右眼同步：已关闭'}
                active={syncEyes}
                onClick={() => onToggleSyncBothEyes(!syncEyes, 'left')}
              />
              <ActionButton
                label="按住预览眨眼"
                desc="按住不放看眨眼效果"
                onPointerDown={() => onHoldPreviewBlink?.(true)}
                onPointerUp={() => onHoldPreviewBlink?.(false)}
                onPointerLeave={() => onHoldPreviewBlink?.(false)}
                onPointerCancel={() => onHoldPreviewBlink?.(false)}
              />
            </div>
            <ActionButton
              label="自动适配侧脸遮挡"
              desc="侧脸照片里，让远侧眼睛自然被遮住"
              onClick={() => onAutoAdaptEyeOcclusionFromPerspective()}
            />
            <ActionButton label="把画面放大到眼睛" onClick={() => onFocusEyesZoom()} />
          </>
        );
      case 'eyebrows':
        return (
          <>
            <div>
              <div className="mb-1.5 text-[11px] font-medium text-slate-400">
                先挑一个眉形（不知道就点「自然」）
              </div>
              <div className="grid grid-cols-3 gap-1.5 sm:grid-cols-5">
                {(
                  [
                    { id: 'natural', label: '自然' },
                    { id: 'arched', label: '挑眉' },
                    { id: 'straight', label: '平眉' },
                    { id: 'thick', label: '浓眉' },
                    { id: 'worried', label: '八字' },
                  ] as const
                ).map((preset) => (
                  <button
                    key={preset.id}
                    type="button"
                    onClick={() => onApplyEyebrowPreset(preset.id)}
                    className="min-h-[36px] sm:min-h-[44px] rounded-lg sm:rounded-xl border border-indigo-400/30 bg-indigo-500/15 px-2 text-[11.5px] font-semibold text-indigo-100 hover:bg-indigo-500/30 cursor-pointer touch-manipulation"
                  >
                    {preset.label}
                  </button>
                ))}
              </div>
            </div>
            <div className="rounded-xl border border-white/10 bg-white/5 p-2">
              <div className="mb-1 flex items-center justify-between text-[11.5px] text-slate-300">
                <span>整体眉毛高低</span>
                <span className="font-mono font-bold text-indigo-200">
                  {eyebrowRaise > 0 ? `+${eyebrowRaise}` : eyebrowRaise}
                </span>
              </div>
              <div className="grid grid-cols-3 gap-1.5">
                <ActionButton label="降低一点" onClick={() => onChangeEyebrowRaise(Math.max(-20, eyebrowRaise - 1))} />
                <ActionButton label="归零" onClick={() => onChangeEyebrowRaise(0)} />
                <ActionButton label="抬高一点" onClick={() => onChangeEyebrowRaise(Math.min(20, eyebrowRaise + 1))} />
              </div>
            </div>
            <ActionButton label="把画面放大到眉毛" onClick={() => onFocusBrowsZoom()} />
          </>
        );
      case 'face':
        return (
          <>
            <div className="grid grid-cols-2 gap-1.5">
              <ActionButton label="脸部缩小 5%" onClick={() => onScaleFace?.(0.95)} />
              <ActionButton label="脸部放大 5%" onClick={() => onScaleFace?.(1.05)} />
            </div>
            <ActionButton
              label="把画面对准脸部"
              desc="拉近看清脸部边缘点"
              onClick={() => onFocusActiveTarget()}
            />
            <ConfirmAction
              label="重置脸部轮廓点"
              desc="把太阳穴、脸颊边缘的额外点恢复默认"
              onConfirm={() => onResetFaceAnchors?.()}
            />
          </>
        );
      case 'hair':
        return (
          <>
            <div className="grid grid-cols-2 gap-1.5">
              <ActionButton label="加一个头发点" onClick={() => onAddHairAnchor?.()} />
              <ActionButton label="减一个头发点" onClick={() => onRemoveHairAnchor?.()} />
            </div>
            <ActionButton label="把画面对准头发" onClick={() => onFocusActiveTarget()} />
            <ConfirmAction
              label="重置头发锚点"
              desc="头顶、发际线和发梢的点恢复默认"
              onConfirm={() => onResetHairAnchors?.()}
            />
          </>
        );
      case 'chin':
        return (
          <>
            {onToggleEditingChinProtectMask && (
              editingChinProtectMask ? (
                <ActionButton
                  label="正在涂抹下巴保护区（点此完成）"
                  desc="橙色区域像素会被锁定，说话张嘴时不被拉扯扭曲"
                  active={true}
                  onClick={() => onToggleEditingChinProtectMask(false)}
                />
              ) : (
                <ActionButton
                  label={
                    throatCfg.chinProtectMaskDataUrl
                      ? '继续涂抹/修改下巴保护区'
                      : '涂抹定义下巴防扭曲保护区'
                  }
                  desc="用画笔把下巴下方/衣领涂上橙色保护区，说话时不会跟着扭曲"
                  tone="amber"
                  onClick={() => onToggleEditingChinProtectMask(true, 'brush')}
                />
              )
            )}
            {throatCfg.chinProtectMaskDataUrl && (
              <ActionButton
                label={
                  throatCfg.chinProtectMaskEnabled !== false
                    ? '下巴保护区：已开启'
                    : '下巴保护区：已暂停'
                }
                desc="开关自定义涂抹的下巴防扭曲保护"
                active={throatCfg.chinProtectMaskEnabled !== false}
                onClick={() =>
                  onUpdateThroatConfig?.({
                    chinProtectMaskEnabled: throatCfg.chinProtectMaskEnabled === false,
                  })
                }
              />
            )}
            <ActionButton
              label={throatCfg.enabled ? '喉咙微动：已开启' : '喉咙微动：已关闭'}
              desc="说话时喉咙轻微起伏，更自然"
              active={throatCfg.enabled}
              onClick={() => onUpdateThroatConfig?.({ enabled: !throatCfg.enabled })}
            />
            <ActionButton label="把画面对准下巴" onClick={() => onFocusActiveTarget()} />
            <div className="rounded-xl bg-white/5 px-3 py-2 text-[11px] leading-snug text-slate-400">
              下巴张合、喉咙幅度等细项在「专业模式」里。新手保持默认即可。
            </div>
          </>
        );
      case 'glasses':
        return (
          <>
            <ActionButton
              label={glassesSymmetric ? '左右对称调整：已开启' : '左右对称调整：已关闭'}
              desc="改一边，另一边跟着同步改"
              active={glassesSymmetric}
              onClick={() => onToggleGlassesSymmetric()}
            />
            <ActionButton
              label={isolateGlassesLayer ? '只看眼镜层：已开启' : '只看眼镜层：已关闭'}
              desc="检查眼镜保护范围时很有用"
              active={isolateGlassesLayer}
              onClick={() => onToggleIsolateGlassesLayer()}
            />
            <ActionButton label="把画面对准眼镜" onClick={() => onFocusActiveTarget()} />
          </>
        );
      case 'body': {
        const activeJointId = hoveredBodyAnchorId ?? selectedBodyAnchorId;
        const activeMuscleTarget = resolveBodyJointMuscleTarget(activeJointId);
        const legendEntries: Array<{
          bone: 'torso' | 'upper' | 'forearm' | 'hand';
          selectId: string;
          altSelectId?: string;
          shortTitle: string;
        }> = [
          { bone: 'torso', selectId: 'chest', shortTitle: '躯干锁定区' },
          { bone: 'upper', selectId: 'l-shoulder', altSelectId: 'r-shoulder', shortTitle: '肩·上臂肌群' },
          { bone: 'forearm', selectId: 'l-elbow', altSelectId: 'r-elbow', shortTitle: '肘·前臂肌群' },
          { bone: 'hand', selectId: 'ik-left', altSelectId: 'ik-right', shortTitle: '腕·手掌指群' },
        ];
        return (
          <>
            <div>
              <div className="mb-1.5 text-[11px] font-medium text-slate-400">拖动身体点的方式</div>
              <div className="grid grid-cols-1 gap-1.5">
                <ActionButton
                  label="拖关节实时预览动作"
                  desc="拖动肘、手腕或手掌，肉身肌肉跟着真实弯折（不改静态锚点）"
                  active={bodyDragMode === 'preview'}
                  onClick={() => onSetBodyDragMode('preview')}
                />
                <div className="grid grid-cols-2 gap-1.5">
                  <ActionButton
                    label="自动摆动作 (IK)"
                    desc="手腕目标带动整条手臂"
                    active={bodyDragMode === 'ik'}
                    onClick={() => onSetBodyDragMode('ik')}
                  />
                  <ActionButton
                    label="校准骨骼锚点"
                    desc="仅调整肩膀/肘腕静态点位"
                    active={bodyDragMode === 'setup'}
                    onClick={() => onSetBodyDragMode('setup')}
                  />
                </div>
              </div>
            </div>

            {onToggleBodyMuscleOverlay && (
              <ActionButton
                label={showBodyMuscleOverlay ? '关节绑定肌肉：已显示' : '关节绑定肌肉：已隐藏'}
                desc="用不同颜色标注每个关节直接带动的肌肉网格与躯干保护边界"
                active={showBodyMuscleOverlay}
                onClick={() => onToggleBodyMuscleOverlay()}
              />
            )}

            {showBodyMuscleOverlay && (
              <div className="rounded-xl border border-white/10 bg-slate-900/75 p-2.5 space-y-2">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-[11px] font-semibold text-slate-200">
                    绑定肌肉分区（点选高亮检查）
                  </span>
                  {selectedBodyAnchorId && (
                    <button
                      type="button"
                      onClick={() => onSelectBodyAnchorId?.(null)}
                      className="rounded-lg border border-white/15 bg-white/5 px-2.5 py-1 text-[10.5px] text-slate-200 min-h-[36px] cursor-pointer"
                    >
                      显示全部
                    </button>
                  )}
                </div>
                <div className="grid grid-cols-2 gap-1.5">
                  {legendEntries.map((item) => {
                    const pal = MUSCLE_BONE_PALETTE[item.bone];
                    const isFocused = activeMuscleTarget?.bone === item.bone;
                    return (
                      <button
                        key={item.bone}
                        type="button"
                        onClick={() => {
                          const nextId =
                            item.altSelectId && selectedBodyAnchorId === item.selectId
                              ? item.altSelectId
                              : item.selectId;
                          onSelectBodyAnchorId?.(nextId);
                        }}
                        aria-pressed={isFocused}
                        className={`min-h-[44px] sm:min-h-[38px] flex items-center gap-2 rounded-lg border px-2.5 py-1.5 text-left text-[11px] font-medium cursor-pointer touch-manipulation ${
                          isFocused
                            ? 'border-white/50 bg-white/15 text-white'
                            : 'border-white/10 bg-white/5 text-slate-300 hover:bg-white/10'
                        }`}
                      >
                        <span
                          className="h-3 w-3 shrink-0 rounded-sm"
                          style={{ backgroundColor: pal.hex }}
                        />
                        <span className="truncate">{item.shortTitle}</span>
                      </button>
                    );
                  })}
                </div>
                <div className="rounded-lg border border-white/10 bg-black/30 px-2.5 py-2 text-[11px] leading-snug text-slate-300">
                  {activeMuscleTarget ? (
                    <div className="flex items-start gap-2">
                      <span
                        className="mt-1 h-2.5 w-2.5 shrink-0 rounded-full"
                        style={{ backgroundColor: activeMuscleTarget.color }}
                      />
                      <div className="min-w-0">
                        <div className="font-semibold text-white">{activeMuscleTarget.labelZh}</div>
                        <div className="text-[10.5px] text-slate-300">{activeMuscleTarget.descZh}</div>
                      </div>
                    </div>
                  ) : (
                    '点击画布或下方任意关节点，就能看清这块关节直接拉动哪一片肌肉。'
                  )}
                </div>
              </div>
            )}

            <ActionButton
              label="打开手势工作室"
              desc="选 OK、握拳、点赞等手势"
              tone="primary"
              onClick={() => onOpenHandStudio()}
            />
            <ActionButton
              label="恢复默认手臂动作"
              desc="把预览姿态重新放回自然位置"
              onClick={() => onResetBodyIk()}
            />
            <ConfirmAction
              label="重置身体绑定"
              desc="肩膀、手臂等身体关节重新贴合脸和躯干"
              onConfirm={() => onResetBodyRigToFace()}
            />
          </>
        );
      }
      default:
        return (
          <div className="rounded-xl bg-white/5 px-3 py-3 text-[11.5px] leading-snug text-slate-300">
            这里显示所有点。新手建议先在上面点一个具体部位（嘴巴、眼睛、眉毛…），
            每个部位里都有独立的一键调整。
          </div>
        );
    }
  };

  return (
    <div className="space-y-2.5">
      {/* 3-step onboarding */}
      <section className="rounded-xl sm:rounded-2xl border border-sky-400/30 bg-gradient-to-br from-sky-500/15 via-slate-950/60 to-slate-950/60 p-2 sm:p-3 space-y-1.5 sm:space-y-2">
        <div className="flex items-center gap-2">
          <Sparkles className="h-4 w-4 shrink-0 text-sky-300" />
          <span className="text-[13px] font-bold text-white">不会调？按这 3 步做就行</span>
        </div>
        <ol className="space-y-1.5 text-[11.5px] leading-snug text-slate-200">
          <li>
            <span className="mr-1 font-mono font-bold text-sky-300">1.</span>
            点上面的「{info.name}」，表示你想改哪里。
          </li>
          <li>
            <span className="mr-1 font-mono font-bold text-sky-300">2.</span>
            选一个点：在画面上点小圆点，或点下面「常用位置」。
            <span className="text-slate-400"> {info.tip}</span>
          </li>
          <li>
            <span className="mr-1 font-mono font-bold text-sky-300">3.</span>
            轻轻挪动它，满意后点右上角「完成」；不满意点「撤销」就行。
          </li>
        </ol>
        <div className="rounded-xl bg-black/25 px-2.5 py-2 text-[11px] leading-snug text-slate-300">
          {info.intro}
        </div>
      </section>

      {/* Step 2: quick point picker */}
      <StepCard step={2} title="常用位置（点一下选中）">
        {isBody ? (
          <div className="grid grid-cols-3 gap-1 sm:gap-1.5">
            {BODY_QUICK_JOINTS.map((j) => (
              <button
                key={j.id}
                type="button"
                onClick={() => onSelectBodyAnchorId?.(j.id)}
                aria-pressed={selectedBodyAnchorId === j.id}
                className={`min-h-[30px] sm:min-h-[40px] rounded-md sm:rounded-lg border px-1.5 sm:px-2 text-[10.5px] sm:text-[11.5px] font-medium cursor-pointer touch-manipulation ${
                  selectedBodyAnchorId === j.id
                    ? 'border-sky-300/70 bg-sky-500 text-white font-bold'
                    : 'border-white/10 bg-white/5 text-slate-200 hover:bg-white/10'
                }`}
              >
                {j.label}
              </button>
            ))}
          </div>
        ) : quickAnchors.length > 0 ? (
          <div className="grid grid-cols-3 gap-1 sm:gap-1.5">
            {quickAnchors.map((item) => (
              <button
                key={item.key}
                type="button"
                onClick={() => onSelectAnchorKey(item.key)}
                aria-pressed={selectedAnchorKey === item.key}
                className={`min-h-[30px] sm:min-h-[40px] rounded-md sm:rounded-lg border px-1.5 sm:px-2 text-[10.5px] sm:text-[11.5px] font-medium cursor-pointer touch-manipulation ${
                  selectedAnchorKey === item.key
                    ? 'border-sky-300/70 bg-sky-500 text-white font-bold'
                    : 'border-white/10 bg-white/5 text-slate-200 hover:bg-white/10'
                }`}
              >
                {item.label}
              </button>
            ))}
          </div>
        ) : (
          <div className="flex items-start gap-2 rounded-xl border border-white/10 bg-white/5 px-3 py-2.5 text-[11.5px] leading-snug text-slate-300">
            <MousePointerClick className="mt-0.5 h-4 w-4 shrink-0 text-sky-300" />
            <span>
              {anchorOrganTab === 'glasses'
                ? '直接在画面上点眼镜框上的点。也可以用下面「只看眼镜层」来检查范围。'
                : '先在画面上点一个点，或者在下面方向键旁边点「聚焦」找它。'}
            </span>
          </div>
        )}
      </StepCard>

      {/* Step 3: selection + nudge */}
      {selectedCard}

      {/* One-tap region actions */}
      <StepCard step={4} title={`${info.name} · 一键调整`}>
        <div className="space-y-1.5">{renderRegionActions()}</div>
      </StepCard>

      {onUpdateHeadSphere &&
        (anchorOrganTab === 'face' || anchorOrganTab === 'hair' || anchorOrganTab === 'all') && (
          <section className="rounded-xl sm:rounded-2xl border border-cyan-400/25 bg-slate-950/55 p-2 sm:p-3 space-y-1.5 sm:space-y-2">
            <div className="space-y-0.5">
              <h3 className="text-[12.5px] font-bold text-slate-100">
                3D 头部转动驱动（可选 · 默认关闭）
              </h3>
              <p className="text-[11px] leading-snug text-slate-400">
                关闭时头部保持原图静态不变形。开启后推荐使用 MediaPipe 生成真实 468 点 3D 人脸凹凸网格与分层头发随动，也可切换刚性胶囊或球体。
              </p>
            </div>
            <div className="space-y-1.5">
              <ActionButton
                label={
                  landmarks.headSphere?.enabled
                    ? '已开启 3D 头部驱动（点击关闭）'
                    : '开启 3D 头部驱动'
                }
                desc="开启后可在画面上直接拖动覆盖整个头部、头发和耳朵"
                active={Boolean(landmarks.headSphere?.enabled)}
                onClick={() => {
                  const cur = landmarks.headSphere;
                  if (!cur) {
                    onUpdateHeadSphere(autoFitHeadSphereFromLandmarks(landmarks));
                  } else {
                    onUpdateHeadSphere({ ...cur, enabled: !cur.enabled });
                  }
                }}
              />
              {onAutoFitHeadCapsuleMediaPipe && (
                <ActionButton
                  label={
                    mediaPipeFitting
                      ? mediaPipeStatus || 'MediaPipe 正在检测...'
                      : 'MediaPipe 一键生成 3D 人脸网格（最逼真）'
                  }
                  desc={
                    !mediaPipeFitting && mediaPipeStatus
                      ? mediaPipeStatus
                      : '真实鼻梁/脸颊起伏 + 头发延迟随动，自动锁定衣领'
                  }
                  tone="primary"
                  disabled={mediaPipeFitting}
                  onClick={() => onAutoFitHeadCapsuleMediaPipe()}
                />
              )}
              {landmarks.headSphere?.enabled &&
                landmarks.headSphere?.meshData &&
                onToggleEditingHeadMask && (
                  editingHeadMask ? (
                    <ActionButton
                      label="正在微调 3D 网格覆盖（点此完成）"
                      desc="画笔补涂遗漏区域，橡皮擦排除多余覆盖"
                      active={true}
                      onClick={() => onToggleEditingHeadMask(false)}
                    />
                  ) : (
                    <div className="grid grid-cols-2 gap-1.5">
                      <ActionButton
                        label="补涂遗漏"
                        desc="把耳朵/发梢/帽子涂进来"
                        onClick={() => onToggleEditingHeadMask(true, 'brush')}
                      />
                      <ActionButton
                        label="擦除多余覆盖"
                        desc="排除衣领/背景/肩颈"
                        onClick={() => onToggleEditingHeadMask(true, 'eraser')}
                      />
                    </div>
                  )
                )}
              {landmarks.headSphere?.enabled && onToggleEditingChinProtectMask && (
                editingChinProtectMask ? (
                  <ActionButton
                    label="正在涂抹下巴保护区（点此完成）"
                    active={true}
                    onClick={() => onToggleEditingChinProtectMask(false)}
                  />
                ) : (
                  <ActionButton
                    label={
                      throatCfg.chinProtectMaskDataUrl
                        ? '调整下巴防扭曲保护区（已设置）'
                        : '涂抹下巴防扭曲保护区'
                    }
                    desc="防止说话微动拉扯下巴下方"
                    tone="amber"
                    onClick={() => onToggleEditingChinProtectMask(true, 'brush')}
                  />
                )
              )}
              <div className={landmarks.headSphere ? 'grid grid-cols-2 gap-1.5' : ''}>
                <ActionButton
                  label="按当前锚点贴合"
                  onClick={() => onUpdateHeadSphere(autoFitHeadSphereFromLandmarks(landmarks))}
                />
                {landmarks.headSphere ? (
                  <ActionButton
                    label="关闭并重置"
                    onClick={() => onUpdateHeadSphere(undefined)}
                  />
                ) : null}
              </div>
            </div>
            <p className="rounded-xl bg-white/5 px-2.5 py-2 text-[10.5px] leading-snug text-slate-400">
              拖动画面上的「头顶 / 下巴 / 左缘 / 右缘 / 中心」调整胶囊范围，拖动绿色菱形「颈轴」调整转头支点。
            </p>
          </section>
        )}

      {/* Universal safe reset + mode hint */}
      <section className="rounded-xl sm:rounded-2xl border border-white/10 bg-slate-950/55 p-2 sm:p-3 space-y-1.5 sm:space-y-2">
        <div className="flex items-center gap-2">
          <HelpCircle className="h-4 w-4 shrink-0 text-slate-400" />
          <span className="text-[11.5px] font-semibold text-slate-200">调乱了怎么办？</span>
        </div>
        <ConfirmAction
          label="全部恢复默认（可撤销）"
          desc="角色回到最开始的锚点和视角；点「撤销」也能恢复"
          confirmLabel="再点一次：确认恢复全部默认"
          onConfirm={() => (onResetToOrigin ?? onResetPresetAnchors)()}
        />
        <div className="flex items-start gap-1.5 text-[10.5px] leading-snug text-slate-400">
          <Move className="mt-0.5 h-3.5 w-3.5 shrink-0" />
          <span>
            想要更多参数（音素、透视、精细眼型…）？点上方「专业模式」，
            所有原有控件都还在。新手模式只是把常用的放到了最前面。
          </span>
        </div>
        <div className="flex items-center gap-1.5 rounded-lg bg-white/5 px-2.5 py-2 text-[10.5px] text-slate-400">
          <Undo2 className="h-3.5 w-3.5 shrink-0" />
          <span>做错了不要慌：任何时候都能点「撤销」回到上一步。</span>
        </div>
      </section>
    </div>
  );
};

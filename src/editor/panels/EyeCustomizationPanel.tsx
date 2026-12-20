// Eye shape mask, eyelid closure, pupil/iris, eyelash, eyebrow and glasses customization.
// Split from App.tsx (behaviour-preserving modularization); JSX moved verbatim,
// former App locals arrive as props.
import { type Dispatch, type SetStateAction } from 'react';
import {
  cloneLandmarks,
  DEFAULT_EYELASH_CONFIG,
  DEFAULT_PERSPECTIVE_OCCLUSION,
  deriveDefaultGlassesConfig,
  EYELASH_STYLE_PRESETS,
  getEyebrowConfig,
  getEyeCustomConfig,
  getEyeIrisScale,
  getGlassesConfig,
  MAX_IRIS_SCALE,
  MIN_IRIS_SCALE,
} from '../../core/anchorStorage';
import { type PreparedPortrait } from '../../player/api/lipSyncRenderer';
import {
  type EyebrowConfig,
  type EyebrowRenderMode,
  type EyebrowStylePreset,
  type EyeCustomConfig,
  type EyelashConfig,
  type EyelashStyle,
  type EyeMaskPreset,
  type EyeMaskShape,
  type EyePerspectiveOcclusion,
  type FaceLandmarks,
  type GlassesFrameConfig,
  type GlassesFrameShapePreset,
  type PupilSymmetryMode,
} from '../../core/types';
import { Glasses, Shield, Sparkles } from 'lucide-react';
import { CollapsibleSection } from '../ui/primitives';

export interface EyeCustomizationPanelProps {
  bufferRef: { current: PreparedPortrait | null | null };
  glassesSymmetric: boolean;
  handleApplyEyeMaskPreset: (preset: Exclude<EyeMaskPreset, 'custom'>, side?: 'both' | 'left' | 'right') => any;
  handleApplyEyebrowPreset: (presetId: EyebrowStylePreset) => any;
  handleApplyGlassesPreset: (presetId: GlassesFrameShapePreset) => any;
  handleAutoAdaptEyeOcclusionFromPerspective: () => any;
  handleChangePupilSymmetry: (nextMode: PupilSymmetryMode, referenceSide?: 'left' | 'right') => any;
  handleResetEyeCustomization: (side?: 'both' | 'left' | 'right') => any;
  handleResetEyebrowConfig: () => any;
  handleResetGlassesConfig: () => any;
  handleSetIrisScale: (nextScale: number, side?: 'both' | 'left' | 'right') => any;
  handleToggleSyncBothEyes: (nextSync: boolean, sourceSide?: 'left' | 'right') => any;
  handleUpdateEyeCustomConfig: (updater: (prev: EyeCustomConfig) => EyeCustomConfig, side?: 'both' | 'left' | 'right') => any;
  handleUpdateEyeMaskShape: (patch: Partial<EyeMaskShape>, side?: 'both' | 'left' | 'right') => any;
  handleUpdateEyePerspectiveOcclusion: (side: 'left' | 'right', patch: Partial<EyePerspectiveOcclusion>) => any;
  handleUpdateEyebrowConfig: (patch: Partial<EyebrowConfig>) => any;
  handleUpdateGlassesConfig: (patch: Partial<GlassesFrameConfig>) => any;
  handleUpdateSymmetricPupilPosition: (sourceSide: 'left' | 'right', offsetX: number, offsetY: number) => any;
  irisScaleTarget: 'both' | 'left' | 'right';
  isolateGlassesLayer: boolean;
  landmarks: FaceLandmarks;
  landmarksRef: { current: FaceLandmarks };
  occlusionEditSide: 'left' | 'right';
  previewEyeInEditor: boolean;
  previewMaxClosureRef: { current: boolean };
  pupilSymmetry: PupilSymmetryMode;
  setEditingAnchors: Dispatch<SetStateAction<boolean>>;
  setGlassesSymmetric: Dispatch<SetStateAction<boolean>>;
  setIrisScaleTarget: Dispatch<SetStateAction<'both' | 'left' | 'right'>>;
  setIsolateGlassesLayer: Dispatch<SetStateAction<boolean>>;
  setLandmarks: Dispatch<SetStateAction<FaceLandmarks>>;
  setOcclusionEditSide: Dispatch<SetStateAction<'left' | 'right'>>;
  setPreviewEyeInEditor: Dispatch<SetStateAction<boolean>>;
  setPreviewMaxClosure: Dispatch<SetStateAction<boolean>>;
  setStudioInspectorTab: Dispatch<SetStateAction<'voice' | 'cast' | 'oral' | 'performance' | 'export'>>;
  standbyOcularVersionRef: { current: number };
}

export function EyeCustomizationPanel(props: EyeCustomizationPanelProps) {
  const {
    bufferRef, glassesSymmetric, handleApplyEyeMaskPreset, handleApplyEyebrowPreset,
    handleApplyGlassesPreset, handleAutoAdaptEyeOcclusionFromPerspective, handleChangePupilSymmetry, handleResetEyeCustomization,
    handleResetEyebrowConfig, handleResetGlassesConfig, handleSetIrisScale, handleToggleSyncBothEyes,
    handleUpdateEyeCustomConfig, handleUpdateEyeMaskShape, handleUpdateEyePerspectiveOcclusion, handleUpdateEyebrowConfig,
    handleUpdateGlassesConfig, handleUpdateSymmetricPupilPosition, irisScaleTarget, isolateGlassesLayer,
    landmarks, landmarksRef, occlusionEditSide, previewEyeInEditor,
    previewMaxClosureRef, pupilSymmetry, setEditingAnchors, setGlassesSymmetric,
    setIrisScaleTarget, setIsolateGlassesLayer, setLandmarks, setOcclusionEditSide,
    setPreviewEyeInEditor, setPreviewMaxClosure, setStudioInspectorTab, standbyOcularVersionRef,
  } = props;
const syncBothEyes = landmarks.syncBothEyes !== false;
  const effectiveTarget: 'both' | 'left' | 'right' = syncBothEyes
    ? 'both'
    : irisScaleTarget;
  const leftEyeCfg = getEyeCustomConfig(landmarks, 'left');
  const rightEyeCfg = getEyeCustomConfig(landmarks, 'right');
  const activeCfg = effectiveTarget === 'right' ? rightEyeCfg : leftEyeCfg;
  const pupilRefSide: 'left' | 'right' =
    effectiveTarget === 'right' ? 'right' : 'left';
  const avgClosure =
    effectiveTarget === 'right'
      ? rightEyeCfg.eyelidClosure
      : effectiveTarget === 'left'
        ? leftEyeCfg.eyelidClosure
        : (leftEyeCfg.eyelidClosure + rightEyeCfg.eyelidClosure) * 0.5;
  const avgMaxClosure =
    effectiveTarget === 'right'
      ? rightEyeCfg.maxEyelidClosure
      : effectiveTarget === 'left'
        ? leftEyeCfg.maxEyelidClosure
        : (leftEyeCfg.maxEyelidClosure + rightEyeCfg.maxEyelidClosure) * 0.5;
  const displayPupilX =
    pupilRefSide === 'right'
      ? rightEyeCfg.pupilOffsetX
      : leftEyeCfg.pupilOffsetX;
  const displayPupilY =
    pupilRefSide === 'right'
      ? rightEyeCfg.pupilOffsetY
      : leftEyeCfg.pupilOffsetY;
  const activePreset: EyeMaskPreset =
    effectiveTarget === 'both'
      ? leftEyeCfg.maskPreset === rightEyeCfg.maskPreset
        ? leftEyeCfg.maskPreset
        : 'custom'
      : activeCfg.maskPreset;

  const cssToHex = (css?: string, fallback = '#d8b49e'): string => {
    if (!css) return fallback;
    const trim = css.trim();
    if (/^#[0-9a-fA-F]{6}$/.test(trim)) return trim.toLowerCase();
    const m = trim.match(/(\d+)\s*,\s*(\d+)\s*,\s*(\d+)/);
    if (!m) return fallback;
    const to2 = (n: number) =>
      Math.max(0, Math.min(255, Math.round(n)))
        .toString(16)
        .padStart(2, '0');
    return `#${to2(Number(m[1]))}${to2(Number(m[2]))}${to2(Number(m[3]))}`;
  };
  const autoSampledLidHex = cssToHex(
    effectiveTarget === 'right'
      ? bufferRef.current?.eyelidColorRight
      : bufferRef.current?.eyelidColorLeft,
    '#d8b49e'
  );
  const currentLidColorValue = activeCfg.eyelidColor ?? 'auto';
  const lidPickerHex =
    currentLidColorValue !== 'auto' && /^#[0-9a-fA-F]{6}$/.test(currentLidColorValue)
      ? currentLidColorValue
      : autoSampledLidHex;
  const currentIrisColorValue = activeCfg.irisColor ?? 'auto';
  const irisPickerHex =
    currentIrisColorValue !== 'auto' && /^#[0-9a-fA-F]{6}$/.test(currentIrisColorValue)
      ? currentIrisColorValue
      : '#3d2419';
  const currentLidShadow = activeCfg.eyelidShadow ?? 1.0;

  const applyPadPointer = (e: React.PointerEvent<HTMLDivElement>) => {
    const rect = e.currentTarget.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return;
    let nx = ((e.clientX - rect.left) / rect.width) * 2 - 1;
    let ny = -(((e.clientY - rect.top) / rect.height) * 2 - 1);
    const mag = Math.hypot(nx, ny);
    if (mag > 1) {
      nx /= mag;
      ny /= mag;
    }
    if (Math.hypot(nx, ny) < 0.06) {
      nx = 0;
      ny = 0;
    }
    handleUpdateSymmetricPupilPosition(
      pupilRefSide,
      Math.round(nx * 100) / 100,
      Math.round(ny * 100) / 100
    );
  };

  return (
    <div className="border-t border-slate-100 pt-4 space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h4 className="text-xs font-semibold text-slate-900">
            Eye Shape Mask, Eyelid Color &amp; Pupil Position
          </h4>
          <p className="text-[11px] text-slate-500">
            自定义眼帘颜色、瞳孔与眼型，可开启「保持双眼一致」避免左右色差或单眼变黑
          </p>
        </div>

        {/* Eye Rendering & Blink Mode Selection */}
        <div className="w-full flex flex-wrap items-center justify-between gap-2 rounded-lg border border-slate-200 bg-slate-50 p-2.5">
          <div>
            <span className="text-xs font-semibold text-slate-800">眼睛渲染模式</span>
            <p className="text-[10.5px] text-slate-500">
              {activeCfg.eyeRenderMode === 'native-lid'
                ? '当前：原眼直驱（保留原图眼睛，支持精准瞳孔锚定与上下左右视线移动）'
                : '当前：覆盖重绘眼球（合成虚拟巩膜与虹膜）'}
            </p>
          </div>
          <div className="inline-flex rounded-md border border-slate-300 bg-white p-0.5 text-[11px]">
            <button
              type="button"
              onClick={() =>
                handleUpdateEyeCustomConfig(
                  (cur) => ({ ...cur, eyeRenderMode: 'native-lid' }),
                  effectiveTarget
                )
              }
              className={`rounded px-2.5 py-1 font-semibold transition-colors min-h-[44px] sm:min-h-[36px] cursor-pointer ${
                activeCfg.eyeRenderMode === 'native-lid'
                  ? 'bg-emerald-600 text-white'
                  : 'text-slate-700 hover:bg-slate-100'
              }`}
            >
              原眼直驱 (保留原图)
            </button>
            <button
              type="button"
              onClick={() =>
                handleUpdateEyeCustomConfig(
                  (cur) => ({ ...cur, eyeRenderMode: 'overlay' }),
                  effectiveTarget
                )
              }
              className={`rounded px-2.5 py-1 font-semibold transition-colors min-h-[44px] sm:min-h-[36px] cursor-pointer ${
                activeCfg.eyeRenderMode !== 'native-lid'
                  ? 'bg-blue-600 text-white'
                  : 'text-slate-700 hover:bg-slate-100'
              }`}
            >
              覆盖重绘眼球
            </button>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          <button
            type="button"
            onClick={() =>
              handleToggleSyncBothEyes(
                !syncBothEyes,
                irisScaleTarget === 'right' ? 'right' : 'left'
              )
            }
            aria-pressed={syncBothEyes}
            className={`rounded-md border px-2 py-1 text-[10px] font-semibold transition-colors min-h-[44px] sm:min-h-[36px] cursor-pointer ${
              syncBothEyes
                ? 'border-blue-600 bg-blue-600 text-white'
                : 'border-amber-300 bg-amber-50 text-amber-800 hover:bg-amber-100'
            }`}
          >
            {syncBothEyes ? '双眼样式一致 · 已锁定' : '左右独立编辑中'}
          </button>
          {!syncBothEyes && (
            <button
              type="button"
              onClick={() =>
                handleToggleSyncBothEyes(
                  true,
                  irisScaleTarget === 'right' ? 'right' : 'left'
                )
              }
              className="rounded-md border border-blue-200 bg-blue-50 px-2 py-1 text-[10px] font-medium text-blue-700 hover:bg-blue-100 min-h-[44px] sm:min-h-[36px] cursor-pointer"
            >
              一键同步双眼
            </button>
          )}
          {!syncBothEyes && (
            <div className="inline-flex rounded-md border border-slate-200 bg-slate-50 p-0.5 text-[10px]">
              {(
                [
                  { id: 'both', label: 'Both' },
                  { id: 'left', label: 'Left' },
                  { id: 'right', label: 'Right' },
                ] as const
              ).map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => setIrisScaleTarget(opt.id)}
                  className={`rounded px-2 py-0.5 font-medium transition-colors min-h-[44px] sm:min-h-[36px] cursor-pointer ${
                    irisScaleTarget === opt.id
                      ? 'bg-blue-600 text-white'
                      : 'text-slate-600 hover:bg-white'
                  }`}
                >
                  {opt.label}
                </button>
              ))}
            </div>
          )}
          <button
            type="button"
            onClick={() => setPreviewEyeInEditor((v) => !v)}
            aria-pressed={previewEyeInEditor}
            className={`rounded-md border px-2 py-1 text-[10px] font-medium transition-colors min-h-[44px] sm:min-h-[36px] cursor-pointer ${
              previewEyeInEditor
                ? 'border-emerald-300 bg-emerald-50 text-emerald-700'
                : 'border-slate-200 bg-white text-slate-600 hover:bg-slate-50'
            }`}
          >
            Preview {previewEyeInEditor ? 'On' : 'Off'}
          </button>
          <button
            type="button"
            onClick={() => handleResetEyeCustomization(effectiveTarget)}
            className="rounded-md border border-slate-200 bg-white px-2 py-1 text-[10px] font-medium text-slate-600 hover:bg-slate-50 min-h-[44px] sm:min-h-[36px] cursor-pointer"
          >
            Reset
          </button>
        </div>
      </div>

      {/* 1) Initial & Max Eyelid Closure (0-100%) */}
      <div className="grid gap-x-4 gap-y-2.5 sm:grid-cols-2">
        <div>
          <div className="flex items-center justify-between text-xs">
            <label
              htmlFor="initial-eyelid-closure"
              className="font-medium text-slate-700"
            >
              Initial Eyelid Closure
            </label>
            <span className="font-mono tabular-nums text-slate-900">
              {effectiveTarget === 'left'
                ? `${Math.round(leftEyeCfg.eyelidClosure * 100)}%`
                : effectiveTarget === 'right'
                  ? `${Math.round(rightEyeCfg.eyelidClosure * 100)}%`
                  : Math.round(leftEyeCfg.eyelidClosure * 100) ===
                      Math.round(rightEyeCfg.eyelidClosure * 100)
                    ? `${Math.round(leftEyeCfg.eyelidClosure * 100)}%`
                    : `L ${Math.round(leftEyeCfg.eyelidClosure * 100)}% · R ${Math.round(rightEyeCfg.eyelidClosure * 100)}%`}
            </span>
          </div>
          <input
            id="initial-eyelid-closure"
            type="range"
            min={0}
            max={100}
            step={1}
            value={Math.round(avgClosure * 100)}
            onChange={(e) => {
              const nextCl = Number(e.target.value) / 100;
              handleUpdateEyeCustomConfig(
                (cur) => ({
                  ...cur,
                  eyelidClosure: nextCl,
                  maxEyelidClosure: Math.max(cur.maxEyelidClosure, nextCl),
                }),
                effectiveTarget
              );
            }}
            className="mt-1.5 h-1.5 w-full cursor-pointer accent-blue-600"
          />
        </div>

        <div>
          <div className="flex items-center justify-between text-xs">
            <label
              htmlFor="max-eyelid-closure"
              className="font-medium text-slate-700"
            >
              Max Eyelid Closure
            </label>
            <span className="font-mono tabular-nums text-slate-900">
              {effectiveTarget === 'left'
                ? `${Math.round(leftEyeCfg.maxEyelidClosure * 100)}%`
                : effectiveTarget === 'right'
                  ? `${Math.round(rightEyeCfg.maxEyelidClosure * 100)}%`
                  : Math.round(leftEyeCfg.maxEyelidClosure * 100) ===
                      Math.round(rightEyeCfg.maxEyelidClosure * 100)
                    ? `${Math.round(leftEyeCfg.maxEyelidClosure * 100)}%`
                    : `L ${Math.round(leftEyeCfg.maxEyelidClosure * 100)}% · R ${Math.round(rightEyeCfg.maxEyelidClosure * 100)}%`}
            </span>
          </div>
          <input
            id="max-eyelid-closure"
            type="range"
            min={0}
            max={100}
            step={1}
            value={Math.round(avgMaxClosure * 100)}
            onPointerDown={() => {
              previewMaxClosureRef.current = true;
              setPreviewMaxClosure(true);
            }}
            onPointerUp={() => {
              previewMaxClosureRef.current = false;
              setPreviewMaxClosure(false);
            }}
            onPointerCancel={() => {
              previewMaxClosureRef.current = false;
              setPreviewMaxClosure(false);
            }}
            onBlur={() => {
              previewMaxClosureRef.current = false;
              setPreviewMaxClosure(false);
            }}
            onChange={(e) => {
              const nextMax = Number(e.target.value) / 100;
              handleUpdateEyeCustomConfig(
                (cur) => ({
                  ...cur,
                  eyelidClosure: Math.min(cur.eyelidClosure, nextMax),
                  maxEyelidClosure: nextMax,
                }),
                effectiveTarget
              );
            }}
            className="mt-1.5 h-1.5 w-full cursor-pointer accent-blue-600"
          />
        </div>
      </div>

      {/* Animation Character Eye Style + Eyelid Color & Iris Customization */}
      <div className="rounded-lg border border-blue-200 bg-blue-50/40 p-3 space-y-3">
        <div className="flex items-center justify-between text-xs">
          <span className="font-semibold text-slate-800 flex items-center gap-1.5">
            <Sparkles className="h-3.5 w-3.5 text-blue-600" />
            Animation Eye Style &amp; Color (眼睛与眼帘样式自定义)
          </span>
          <span className="text-[11px] font-medium text-blue-700 capitalize">
            {activeCfg.eyeStyle ?? 'standard'}
          </span>
        </div>
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-1.5">
          {(
            [
              { id: 'standard', zh: '写实/自然' },
              { id: 'anime', zh: '动漫炫光' },
              { id: 'chibi', zh: 'Q版大眼' },
              { id: 'cartoon', zh: '美漫向量' },
            ] as const
          ).map((st) => (
            <button
              key={st.id}
              type="button"
              onClick={() => {
                handleUpdateEyeCustomConfig(
                  (cur) => ({ ...cur, eyeStyle: st.id }),
                  effectiveTarget
                );
              }}
              className={`rounded-md border px-2 py-1.5 text-[11px] font-medium transition-colors min-h-[44px] sm:min-h-[36px] cursor-pointer whitespace-nowrap ${
                (activeCfg.eyeStyle ?? 'standard') === st.id
                  ? 'border-blue-600 bg-blue-600 text-white shadow-xs'
                  : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
              }`}
            >
              {st.zh}
            </button>
          ))}
        </div>

        {/* Eyelid Color + Eyelid Crease Shadow */}
        <div className="border-t border-blue-200/70 pt-2.5 space-y-2">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="text-[11px] font-semibold text-slate-700">
              Eyelid Color (眼帘颜色 / 眼皮底色)
            </span>
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={() =>
                  handleUpdateEyeCustomConfig(
                    (cur) => ({ ...cur, eyelidColor: 'auto' }),
                    effectiveTarget
                  )
                }
                className={`rounded border px-2 py-0.5 text-[10.5px] font-medium min-h-[44px] sm:min-h-[36px] cursor-pointer ${
                  currentLidColorValue === 'auto'
                    ? 'border-blue-600 bg-blue-600 text-white'
                    : 'border-slate-200 bg-white text-slate-600 hover:bg-slate-50'
                }`}
              >
                自动肤色 (Auto)
              </button>
              <input
                type="color"
                aria-label="Custom eyelid color"
                value={lidPickerHex}
                onChange={(e) =>
                  handleUpdateEyeCustomConfig(
                    (cur) => ({ ...cur, eyelidColor: e.target.value }),
                    effectiveTarget
                  )
                }
                className="h-11 w-11 sm:h-8 sm:w-10 cursor-pointer rounded border border-slate-300 bg-white p-0.5"
              />
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-1.5">
            {[
              { hex: '#f1d4c4', label: '浅米肤 Porcelain' },
              { hex: '#e4b398', label: '暖蜜桃 Warm Peach' },
              { hex: '#cf9b7c', label: '自然小麦 Honey Tan' },
              { hex: '#d89ca6', label: '柔粉眼影 Rose Pink' },
              { hex: '#bfa9ce', label: '淡紫眼影 Lavender' },
              { hex: '#b86e5c', label: '赤陶棕 Terracotta' },
              { hex: '#754b3e', label: '深棕可可 Cocoa' },
            ].map((sw) => (
              <button
                key={sw.hex}
                type="button"
                title={sw.label}
                onClick={() =>
                  handleUpdateEyeCustomConfig(
                    (cur) => ({ ...cur, eyelidColor: sw.hex }),
                    effectiveTarget
                  )
                }
                className={`h-5 w-5 rounded-full border cursor-pointer transition-transform hover:scale-110 ${
                  currentLidColorValue.toLowerCase() === sw.hex
                    ? 'ring-2 ring-blue-600 ring-offset-1 border-white'
                    : 'border-slate-300'
                }`}
                style={{ backgroundColor: sw.hex }}
              />
            ))}
            <span className="ml-1 text-[10px] font-mono text-slate-500">
              {currentLidColorValue === 'auto'
                ? `Auto (${autoSampledLidHex})`
                : currentLidColorValue.toUpperCase()}
            </span>
          </div>

          <div>
            <div className="flex items-center justify-between text-[11px]">
              <label htmlFor="eyelid-shadow-depth" className="font-medium text-slate-700">
                Eyelid Crease Shadow (眼帘上缘阴影深浅)
              </label>
              <span className="font-mono tabular-nums text-slate-900">
                {Math.round(currentLidShadow * 100)}%
              </span>
            </div>
            <input
              id="eyelid-shadow-depth"
              type="range"
              min={0}
              max={1.5}
              step={0.05}
              value={currentLidShadow}
              onChange={(e) =>
                handleUpdateEyeCustomConfig(
                  (cur) => ({ ...cur, eyelidShadow: Number(e.target.value) }),
                  effectiveTarget
                )
              }
              className="mt-1 h-1.5 w-full cursor-pointer accent-blue-600"
            />
          </div>
        </div>

        {/* Sclera / Eyeball Base Color (眼球底色) */}
        <div className="border-t border-blue-200/70 pt-2.5 space-y-2">
          {(() => {
            const currentScleraColorValue = activeCfg.scleraColor ?? 'auto';
            const scleraPickerHex =
              currentScleraColorValue !== 'auto' &&
              /^#[0-9a-fA-F]{6}$/.test(currentScleraColorValue)
                ? currentScleraColorValue
                : '#faf7f2';
            return (
              <>
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="text-[11px] font-semibold text-slate-700">
                    Eyeball Base Color (眼球底色 / 眼白颜色)
                  </span>
                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() =>
                        handleUpdateEyeCustomConfig(
                          (cur) => ({ ...cur, scleraColor: 'auto' }),
                          effectiveTarget
                        )
                      }
                      className={`rounded border px-2 py-0.5 text-[10.5px] font-medium min-h-[44px] sm:min-h-[36px] cursor-pointer ${
                        currentScleraColorValue === 'auto'
                          ? 'border-blue-600 bg-blue-600 text-white'
                          : 'border-slate-200 bg-white text-slate-600 hover:bg-slate-50'
                      }`}
                    >
                      默认自然白 (Auto)
                    </button>
                    <input
                      type="color"
                      aria-label="Custom eyeball sclera base color"
                      value={scleraPickerHex}
                      onChange={(e) =>
                        handleUpdateEyeCustomConfig(
                          (cur) => ({ ...cur, scleraColor: e.target.value }),
                          effectiveTarget
                        )
                      }
                      className="h-11 w-11 sm:h-8 sm:w-10 cursor-pointer rounded border border-slate-300 bg-white p-0.5"
                    />
                  </div>
                </div>
                <div className="flex flex-wrap items-center gap-1.5">
                  {[
                    { hex: '#ffffff', label: '纯白 Pure' },
                    { hex: '#faf4ea', label: '暖象牙 Ivory' },
                    { hex: '#e6eef8', label: '冷蓝白 Cool' },
                    { hex: '#f8d7da', label: '微粉 Blush' },
                    { hex: '#fef08a', label: '金瞳 Gold' },
                    { hex: '#171923', label: '暗黑 Abyss' },
                  ].map((sw) => (
                    <button
                      key={sw.hex}
                      type="button"
                      title={sw.label}
                      onClick={() =>
                        handleUpdateEyeCustomConfig(
                          (cur) => ({ ...cur, scleraColor: sw.hex }),
                          effectiveTarget
                        )
                      }
                      className={`h-5 w-5 rounded-full border cursor-pointer transition-transform hover:scale-110 ${
                        currentScleraColorValue.toLowerCase() === sw.hex
                          ? 'ring-2 ring-blue-600 ring-offset-1 border-white'
                          : 'border-slate-300'
                      }`}
                      style={{ backgroundColor: sw.hex }}
                    />
                  ))}
                  <span className="ml-1 text-[10px] font-mono text-slate-500">
                    {currentScleraColorValue === 'auto'
                      ? 'Auto'
                      : currentScleraColorValue.toUpperCase()}
                  </span>
                </div>
              </>
            );
          })()}
        </div>

        {/* Iris / Pupil Color */}
        <div className="border-t border-blue-200/70 pt-2.5 space-y-2">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="text-[11px] font-semibold text-slate-700">
              Iris Color (虹膜/瞳孔颜色)
            </span>
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={() =>
                  handleUpdateEyeCustomConfig(
                    (cur) => ({ ...cur, irisColor: 'auto' }),
                    effectiveTarget
                  )
                }
                className={`rounded border px-2 py-0.5 text-[10.5px] font-medium min-h-[44px] sm:min-h-[36px] cursor-pointer ${
                  currentIrisColorValue === 'auto'
                    ? 'border-blue-600 bg-blue-600 text-white'
                    : 'border-slate-200 bg-white text-slate-600 hover:bg-slate-50'
                }`}
              >
                自动识别 (Auto)
              </button>
              <input
                type="color"
                aria-label="Custom iris color"
                value={irisPickerHex}
                onChange={(e) =>
                  handleUpdateEyeCustomConfig(
                    (cur) => ({ ...cur, irisColor: e.target.value }),
                    effectiveTarget
                  )
                }
                className="h-11 w-11 sm:h-8 sm:w-10 cursor-pointer rounded border border-slate-300 bg-white p-0.5"
              />
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-1.5">
            {[
              { hex: '#3d2419', label: '深咖 Espresso' },
              { hex: '#8b5a2b', label: '琥珀棕 Amber' },
              { hex: '#2c60a3', label: '海蓝 Sapphire' },
              { hex: '#2c7858', label: '翡翠绿 Jade' },
              { hex: '#6f489e', label: '紫罗兰 Violet' },
              { hex: '#9e2b3e', label: '绯红 Ruby' },
            ].map((sw) => (
              <button
                key={sw.hex}
                type="button"
                title={sw.label}
                onClick={() =>
                  handleUpdateEyeCustomConfig(
                    (cur) => ({ ...cur, irisColor: sw.hex }),
                    effectiveTarget
                  )
                }
                className={`h-5 w-5 rounded-full border cursor-pointer transition-transform hover:scale-110 ${
                  currentIrisColorValue.toLowerCase() === sw.hex
                    ? 'ring-2 ring-blue-600 ring-offset-1 border-white'
                    : 'border-slate-300'
                }`}
                style={{ backgroundColor: sw.hex }}
              />
            ))}
            <span className="ml-1 text-[10px] font-mono text-slate-500">
              {currentIrisColorValue === 'auto'
                ? 'Auto'
                : currentIrisColorValue.toUpperCase()}
            </span>
          </div>
        </div>
      </div>

      {/* 2) Editable Eye Shape Mask Presets */}
      <div>
        <div className="flex items-center justify-between text-xs mb-1.5">
          <span className="font-medium text-slate-700">
            Eye Shape Mask Preset
          </span>
          <span className="text-[11px] font-medium text-slate-500 capitalize">
            {activePreset}
          </span>
        </div>
        <div className="grid grid-cols-3 sm:grid-cols-6 gap-1.5">
          {(
            [
              { id: 'circle', label: 'Circle' },
              { id: 'almond', label: 'Almond' },
              { id: 'cat', label: 'Cat / Fox' },
              { id: 'droopy', label: 'Droopy' },
              { id: 'anime', label: 'Anime' },
              { id: 'narrow', label: 'Narrow' },
            ] as const
          ).map((preset) => (
            <button
              key={preset.id}
              type="button"
              onClick={() =>
                handleApplyEyeMaskPreset(preset.id, effectiveTarget)
              }
              className={`rounded-md border px-2 py-1.5 text-[11px] font-medium transition-colors min-h-[44px] sm:min-h-[36px] cursor-pointer whitespace-nowrap ${
                activePreset === preset.id
                  ? 'border-emerald-600 bg-emerald-600 text-white'
                  : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
              }`}
            >
              {preset.label}
            </button>
          ))}
        </div>
      </div>

      {/* 3) Initial Pupil / Iris Position (Symmetric L/R) & Eyeball Size */}
      <div className="space-y-2.5 pt-1">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <span className="text-xs font-medium text-slate-700">
            Initial Pupil / Iris Position (L/R Symmetric)
          </span>
          <div className="inline-flex rounded-md border border-slate-200 bg-slate-50 p-0.5 text-[10px]">
            {(
              [
                { id: 'parallel', label: 'Parallel Gaze' },
                { id: 'mirror', label: 'Mirror X' },
              ] as const
            ).map((mode) => (
              <button
                key={mode.id}
                type="button"
                onClick={() =>
                  handleChangePupilSymmetry(mode.id, pupilRefSide)
                }
                className={`rounded px-2 py-0.5 font-medium transition-colors min-h-[44px] sm:min-h-[36px] cursor-pointer ${
                  pupilSymmetry === mode.id
                    ? 'bg-blue-600 text-white'
                    : 'text-slate-600 hover:bg-white'
                }`}
              >
                {mode.label}
              </button>
            ))}
          </div>
        </div>
      <div className="grid gap-4 sm:grid-cols-[104px_1fr] items-center">
        <div className="flex flex-col items-center gap-1.5">
          <div
            role="slider"
            tabIndex={0}
            aria-label="Initial Pupil Position 2D Pad"
            aria-valuetext={`X ${Math.round(displayPupilX * 100)}%, Y ${Math.round(displayPupilY * 100)}%`}
            onPointerDown={(e) => {
              e.currentTarget.setPointerCapture(e.pointerId);
              applyPadPointer(e);
            }}
            onPointerMove={(e) => {
              if (e.buttons !== 1) return;
              applyPadPointer(e);
            }}
            className="relative h-24 w-24 rounded-full border border-slate-300 bg-slate-100/80 cursor-crosshair touch-none select-none overflow-hidden"
          >
            <div className="pointer-events-none absolute inset-x-0 top-1/2 h-px bg-slate-300/80" />
            <div className="pointer-events-none absolute inset-y-0 left-1/2 w-px bg-slate-300/80" />
            <div
              className="pointer-events-none absolute h-3.5 w-3.5 -translate-x-1/2 -translate-y-1/2 rounded-full border-2 border-white bg-blue-600 shadow-sm"
              style={{
                left: `${(displayPupilX * 0.42 + 0.5) * 100}%`,
                top: `${(-displayPupilY * 0.42 + 0.5) * 100}%`,
              }}
            />
          </div>
          <button
            type="button"
            onClick={() =>
              handleUpdateSymmetricPupilPosition(pupilRefSide, 0, 0)
            }
            className="rounded border border-slate-200 bg-white px-2 py-0.5 text-[10px] font-medium text-slate-600 hover:bg-slate-50 min-h-[44px] sm:min-h-[36px] cursor-pointer"
          >
            Center Pupil
          </button>
        </div>

        <div className="space-y-2.5">
          <div>
            <div className="flex items-center justify-between text-xs">
              <label
                htmlFor="pupil-pos-x"
                className="font-medium text-slate-700"
              >
                Pupil Horizontal Offset
              </label>
              <span className="font-mono tabular-nums text-slate-900">
                {Math.round(displayPupilX * 100)}%
              </span>
            </div>
            <input
              id="pupil-pos-x"
              type="range"
              min={-100}
              max={100}
              step={1}
              value={Math.round(displayPupilX * 100)}
              onChange={(e) => {
                const nextX = Number(e.target.value) / 100;
                handleUpdateSymmetricPupilPosition(
                  pupilRefSide,
                  nextX,
                  displayPupilY
                );
              }}
              className="mt-1 h-1.5 w-full cursor-pointer accent-blue-600"
            />
          </div>

          <div>
            <div className="flex items-center justify-between text-xs">
              <label
                htmlFor="pupil-pos-y"
                className="font-medium text-slate-700"
              >
                Pupil Vertical Offset
              </label>
              <span className="font-mono tabular-nums text-slate-900">
                {Math.round(displayPupilY * 100)}%
              </span>
            </div>
            <input
              id="pupil-pos-y"
              type="range"
              min={-100}
              max={100}
              step={1}
              value={Math.round(displayPupilY * 100)}
              onChange={(e) => {
                const nextY = Number(e.target.value) / 100;
                handleUpdateSymmetricPupilPosition(
                  pupilRefSide,
                  displayPupilX,
                  nextY
                );
              }}
              className="mt-1 h-1.5 w-full cursor-pointer accent-blue-600"
            />
          </div>

          <div>
            <div className="flex items-center justify-between text-xs">
              <label
                htmlFor="eyeball-iris-scale"
                className="font-medium text-slate-700"
              >
                Eyeball / Iris Size
              </label>
              <span className="font-mono tabular-nums text-slate-900">
                {effectiveTarget === 'left'
                  ? `${Math.round(getEyeIrisScale(landmarks, 'left') * 100)}%`
                  : effectiveTarget === 'right'
                    ? `${Math.round(getEyeIrisScale(landmarks, 'right') * 100)}%`
                    : Math.round(getEyeIrisScale(landmarks, 'left') * 100) ===
                        Math.round(getEyeIrisScale(landmarks, 'right') * 100)
                      ? `${Math.round(getEyeIrisScale(landmarks, 'left') * 100)}%`
                      : `L ${Math.round(getEyeIrisScale(landmarks, 'left') * 100)}% · R ${Math.round(getEyeIrisScale(landmarks, 'right') * 100)}%`}
              </span>
            </div>
            <input
              id="eyeball-iris-scale"
              type="range"
              min={MIN_IRIS_SCALE}
              max={MAX_IRIS_SCALE}
              step={0.01}
              value={
                effectiveTarget === 'right'
                  ? getEyeIrisScale(landmarks, 'right')
                  : effectiveTarget === 'left'
                    ? getEyeIrisScale(landmarks, 'left')
                    : (getEyeIrisScale(landmarks, 'left') +
                        getEyeIrisScale(landmarks, 'right')) *
                      0.5
              }
              onChange={(e) =>
                handleSetIrisScale(Number(e.target.value), effectiveTarget)
              }
              className="mt-1 h-1.5 w-full cursor-pointer accent-blue-600"
            />
          </div>
        </div>
      </div>
      </div>

      {/* 4) Mask Aperture & Natural Edge Softness Sliders */}
      <div className="grid gap-x-4 gap-y-2.5 sm:grid-cols-2 pt-1">
        <div>
          <div className="flex items-center justify-between text-xs">
            <label htmlFor="eye-mask-width" className="font-medium text-slate-700">
              Mask Width
            </label>
            <span className="font-mono tabular-nums text-slate-900">
              {Math.round(activeCfg.mask.widthScale * 100)}%
            </span>
          </div>
          <input
            id="eye-mask-width"
            type="range"
            min={0.55}
            max={1.25}
            step={0.01}
            value={activeCfg.mask.widthScale}
            onChange={(e) =>
              handleUpdateEyeMaskShape(
                { widthScale: Number(e.target.value) },
                effectiveTarget
              )
            }
            className="mt-1 h-1.5 w-full cursor-pointer accent-blue-600"
          />
        </div>

        <div>
          <div className="flex items-center justify-between text-xs">
            <label htmlFor="eye-mask-height" className="font-medium text-slate-700">
              Mask Height
            </label>
            <span className="font-mono tabular-nums text-slate-900">
              {Math.round(activeCfg.mask.heightScale * 100)}%
            </span>
          </div>
          <input
            id="eye-mask-height"
            type="range"
            min={0.18}
            max={1.15}
            step={0.01}
            value={activeCfg.mask.heightScale}
            onChange={(e) =>
              handleUpdateEyeMaskShape(
                { heightScale: Number(e.target.value) },
                effectiveTarget
              )
            }
            className="mt-1 h-1.5 w-full cursor-pointer accent-blue-600"
          />
        </div>

        <div>
          <div className="flex items-center justify-between text-xs">
            <label htmlFor="eye-mask-upper-arch" className="font-medium text-slate-700">
              Upper Lid Arch
            </label>
            <span className="font-mono tabular-nums text-slate-900">
              {Math.round(activeCfg.mask.upperArch * 100)}%
            </span>
          </div>
          <input
            id="eye-mask-upper-arch"
            type="range"
            min={-0.25}
            max={1.0}
            step={0.01}
            value={activeCfg.mask.upperArch}
            onChange={(e) =>
              handleUpdateEyeMaskShape(
                { upperArch: Number(e.target.value) },
                effectiveTarget
              )
            }
            className="mt-1 h-1.5 w-full cursor-pointer accent-blue-600"
          />
        </div>

        <div>
          <div className="flex items-center justify-between text-xs">
            <label htmlFor="eye-mask-lower-arch" className="font-medium text-slate-700">
              Lower Lid Arch
            </label>
            <span className="font-mono tabular-nums text-slate-900">
              {Math.round(activeCfg.mask.lowerArch * 100)}%
            </span>
          </div>
          <input
            id="eye-mask-lower-arch"
            type="range"
            min={-0.25}
            max={1.0}
            step={0.01}
            value={activeCfg.mask.lowerArch}
            onChange={(e) =>
              handleUpdateEyeMaskShape(
                { lowerArch: Number(e.target.value) },
                effectiveTarget
              )
            }
            className="mt-1 h-1.5 w-full cursor-pointer accent-blue-600"
          />
        </div>

        <div>
          <div className="flex items-center justify-between text-xs">
            <label htmlFor="eye-mask-upper-peak" className="font-medium text-slate-700">
              Upper Apex Skew
            </label>
            <span className="font-mono tabular-nums text-slate-900">
              {Math.round(activeCfg.mask.upperPeakX * 100)}%
            </span>
          </div>
          <input
            id="eye-mask-upper-peak"
            type="range"
            min={-0.45}
            max={0.45}
            step={0.01}
            value={activeCfg.mask.upperPeakX}
            onChange={(e) =>
              handleUpdateEyeMaskShape(
                { upperPeakX: Number(e.target.value) },
                effectiveTarget
              )
            }
            className="mt-1 h-1.5 w-full cursor-pointer accent-blue-600"
          />
        </div>

        <div>
          <div className="flex items-center justify-between text-xs">
            <label htmlFor="eye-mask-lower-peak" className="font-medium text-slate-700">
              Lower Trough Skew
            </label>
            <span className="font-mono tabular-nums text-slate-900">
              {Math.round(activeCfg.mask.lowerPeakX * 100)}%
            </span>
          </div>
          <input
            id="eye-mask-lower-peak"
            type="range"
            min={-0.45}
            max={0.45}
            step={0.01}
            value={activeCfg.mask.lowerPeakX}
            onChange={(e) =>
              handleUpdateEyeMaskShape(
                { lowerPeakX: Number(e.target.value) },
                effectiveTarget
              )
            }
            className="mt-1 h-1.5 w-full cursor-pointer accent-blue-600"
          />
        </div>

        <div>
          <div className="flex items-center justify-between text-xs">
            <label htmlFor="eye-mask-tilt" className="font-medium text-slate-700">
              Mask Slant Tilt
            </label>
            <span className="font-mono tabular-nums text-slate-900">
              {activeCfg.mask.tiltDeg > 0
                ? `+${activeCfg.mask.tiltDeg}°`
                : `${activeCfg.mask.tiltDeg}°`}
            </span>
          </div>
          <input
            id="eye-mask-tilt"
            type="range"
            min={-35}
            max={35}
            step={1}
            value={activeCfg.mask.tiltDeg}
            onChange={(e) =>
              handleUpdateEyeMaskShape(
                { tiltDeg: Number(e.target.value) },
                effectiveTarget
              )
            }
            className="mt-1 h-1.5 w-full cursor-pointer accent-blue-600"
          />
        </div>

        <div>
          <div className="flex items-center justify-between text-xs">
            <label htmlFor="eye-mask-inner-lift" className="font-medium text-slate-700">
              Inner Corner Lift
            </label>
            <span className="font-mono tabular-nums text-slate-900">
              {Math.round(activeCfg.mask.innerLift * 100)}%
            </span>
          </div>
          <input
            id="eye-mask-inner-lift"
            type="range"
            min={-0.45}
            max={0.45}
            step={0.01}
            value={activeCfg.mask.innerLift}
            onChange={(e) =>
              handleUpdateEyeMaskShape(
                { innerLift: Number(e.target.value) },
                effectiveTarget
              )
            }
            className="mt-1 h-1.5 w-full cursor-pointer accent-blue-600"
          />
        </div>

        <div>
          <div className="flex items-center justify-between text-xs">
            <label htmlFor="eye-mask-outer-lift" className="font-medium text-slate-700">
              Outer Corner Lift
            </label>
            <span className="font-mono tabular-nums text-slate-900">
              {Math.round(activeCfg.mask.outerLift * 100)}%
            </span>
          </div>
          <input
            id="eye-mask-outer-lift"
            type="range"
            min={-0.45}
            max={0.45}
            step={0.01}
            value={activeCfg.mask.outerLift}
            onChange={(e) =>
              handleUpdateEyeMaskShape(
                { outerLift: Number(e.target.value) },
                effectiveTarget
              )
            }
            className="mt-1 h-1.5 w-full cursor-pointer accent-blue-600"
          />
        </div>

        <div>
          <div className="flex items-center justify-between text-xs">
            <label htmlFor="eye-mask-feather" className="font-medium text-slate-700">
              Edge Feather Blend
            </label>
            <span className="font-mono tabular-nums text-slate-900">
              {Math.round(activeCfg.mask.feather * 100)}%
            </span>
          </div>
          <input
            id="eye-mask-feather"
            type="range"
            min={0}
            max={1}
            step={0.01}
            value={activeCfg.mask.feather}
            onChange={(e) =>
              handleUpdateEyeMaskShape(
                { feather: Number(e.target.value) },
                effectiveTarget
              )
            }
            className="mt-1 h-1.5 w-full cursor-pointer accent-blue-600"
          />
        </div>
      </div>

      <CollapsibleSection title="高级：侧颜眼睛透视遮罩 (3/4 Perspective Occlusion)">
      {/* 4b) 3/4 & Side-View Eye Perspective Occlusion Mask */}
      {(() => {
        const occSide: 'left' | 'right' =
          effectiveTarget === 'right' ? 'right' : occlusionEditSide;
        const targetOccCfg =
          occSide === 'left' ? leftEyeCfg : rightEyeCfg;
        const occ =
          targetOccCfg.perspectiveOcclusion ?? DEFAULT_PERSPECTIVE_OCCLUSION;
        return (
          <div className="border-t border-slate-100 pt-3 space-y-2.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <span className="text-xs font-medium text-slate-800">
                  3/4 Perspective Occlusion Mask (侧颜眼睛透视遮罩层)
                </span>
                <p className="text-[11px] text-slate-500">
                  Hide the nasal/outer eye portion occluded by the nose bridge or head contour in 3/4 views.
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-1.5">
                <button
                  type="button"
                  onClick={handleAutoAdaptEyeOcclusionFromPerspective}
                  className="rounded-md border border-blue-300 bg-blue-50 px-2 py-1 text-[10.5px] font-medium text-blue-800 hover:bg-blue-100 min-h-[44px] sm:min-h-[36px] cursor-pointer whitespace-nowrap"
                >
                  Auto-Fit from Yaw
                </button>
                <div className="inline-flex rounded-md border border-slate-200 bg-slate-50 p-0.5 text-[10px]">
                  {(['left', 'right'] as const).map((s) => (
                    <button
                      key={s}
                      type="button"
                      onClick={() => setOcclusionEditSide(s)}
                      className={`rounded px-2 py-0.5 font-medium min-h-[44px] sm:min-h-[36px] cursor-pointer ${
                        occSide === s
                          ? 'bg-rose-600 text-white'
                          : 'text-slate-600 hover:bg-white'
                      }`}
                    >
                      {s === 'left' ? 'Left 眼' : 'Right 眼'}
                    </button>
                  ))}
                </div>
                <button
                  type="button"
                  onClick={() =>
                    handleUpdateEyePerspectiveOcclusion(occSide, {
                      enabled: !occ.enabled,
                      inset: !occ.enabled && occ.inset < 0.08 ? 0.32 : occ.inset,
                    })
                  }
                  aria-pressed={occ.enabled}
                  className={`rounded-md border px-2.5 py-1 text-[11px] font-semibold transition-colors min-h-[44px] sm:min-h-[36px] cursor-pointer ${
                    occ.enabled
                      ? 'border-rose-600 bg-rose-600 text-white'
                      : 'border-slate-200 bg-white text-slate-600 hover:bg-slate-50'
                  }`}
                >
                  {occ.enabled ? 'Occluded · 已启用' : 'Off · 未遮挡'}
                </button>
              </div>
            </div>

            {occ.enabled && (
              <div className="rounded-lg border border-rose-200/80 bg-rose-50/40 p-2.5 space-y-2.5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="inline-flex rounded-md border border-slate-200 bg-white p-0.5 text-[10.5px]">
                    {(['inner', 'outer'] as const).map((sd) => (
                      <button
                        key={sd}
                        type="button"
                        onClick={() =>
                          handleUpdateEyePerspectiveOcclusion(occSide, { side: sd })
                        }
                        className={`rounded px-2 py-0.5 font-medium min-h-[44px] sm:min-h-[36px] cursor-pointer ${
                          (occ.side ?? 'inner') === sd
                            ? 'bg-rose-600 text-white'
                            : 'text-slate-600 hover:bg-slate-50'
                        }`}
                      >
                        {sd === 'inner' ? 'Inner / Nose Bridge (内眼角)' : 'Outer Rim (外眼角)'}
                      </button>
                    ))}
                  </div>
                  <span className="text-[10.5px] text-rose-700 font-medium">
                    Depth {Math.round(occ.inset * 100)}% · {occ.angleDeg}°
                  </span>
                </div>

                <div className="grid gap-x-4 gap-y-2 sm:grid-cols-2">
                  <div>
                    <div className="flex items-center justify-between text-[11px]">
                      <label htmlFor="eye-occ-inset" className="font-medium text-slate-700">
                        Occlusion Depth
                      </label>
                      <span className="font-mono tabular-nums text-slate-900">
                        {Math.round(occ.inset * 100)}%
                      </span>
                    </div>
                    <input
                      id="eye-occ-inset"
                      type="range"
                      min={0}
                      max={0.85}
                      step={0.01}
                      value={occ.inset}
                      onChange={(e) =>
                        handleUpdateEyePerspectiveOcclusion(occSide, {
                          inset: Number(e.target.value),
                        })
                      }
                      className="mt-1 h-1.5 w-full cursor-pointer accent-blue-600"
                    />
                  </div>

                  <div>
                    <div className="flex items-center justify-between text-[11px]">
                      <label htmlFor="eye-occ-angle" className="font-medium text-slate-700">
                        Contour Slant
                      </label>
                      <span className="font-mono tabular-nums text-slate-900">
                        {occ.angleDeg > 0 ? `+${occ.angleDeg}°` : `${occ.angleDeg}°`}
                      </span>
                    </div>
                    <input
                      id="eye-occ-angle"
                      type="range"
                      min={-45}
                      max={45}
                      step={1}
                      value={occ.angleDeg}
                      onChange={(e) =>
                        handleUpdateEyePerspectiveOcclusion(occSide, {
                          angleDeg: Number(e.target.value),
                        })
                      }
                      className="mt-1 h-1.5 w-full cursor-pointer accent-blue-600"
                    />
                  </div>

                  <div>
                    <div className="flex items-center justify-between text-[11px]">
                      <label htmlFor="eye-occ-curv" className="font-medium text-slate-700">
                        Bridge Curve
                      </label>
                      <span className="font-mono tabular-nums text-slate-900">
                        {Math.round(occ.curvature * 100)}%
                      </span>
                    </div>
                    <input
                      id="eye-occ-curv"
                      type="range"
                      min={-0.5}
                      max={0.5}
                      step={0.02}
                      value={occ.curvature}
                      onChange={(e) =>
                        handleUpdateEyePerspectiveOcclusion(occSide, {
                          curvature: Number(e.target.value),
                        })
                      }
                      className="mt-1 h-1.5 w-full cursor-pointer accent-blue-600"
                    />
                  </div>
                </div>
              </div>
            )}
          </div>
        );
      })()}

      </CollapsibleSection>
      <CollapsibleSection title="高级：睫毛定制 (Eyelash Customization)">
      {/* 5) Optional Eyelash Customization (Both / Left / Right) */}
      {(() => {
        const lashCfg: EyelashConfig =
          activeCfg.lashConfig ?? DEFAULT_EYELASH_CONFIG;
        const updateLash = (patch: Partial<EyelashConfig>) => {
          handleUpdateEyeCustomConfig(
            (cur) => ({
              ...cur,
              lashConfig: {
                ...(cur.lashConfig ?? DEFAULT_EYELASH_CONFIG),
                ...patch,
              },
            }),
            effectiveTarget
          );
        };
        const applyLashPreset = (style: EyelashStyle) => {
          const preset = EYELASH_STYLE_PRESETS[style];
          updateLash({
            ...preset,
            enabled: true,
            style,
          });
        };
        return (
          <div className="border-t border-slate-100 pt-3 space-y-2.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <span className="text-xs font-medium text-slate-800">
                  Optional Eyelashes (可选睫毛控制)
                </span>
                <p className="text-[11px] text-slate-500">
                  Add tapered anatomical or stylized lashes that follow eye mask &amp; blinks.
                </p>
              </div>
              <button
                type="button"
                onClick={() => updateLash({ enabled: !lashCfg.enabled })}
                aria-pressed={lashCfg.enabled}
                className={`rounded-md border px-2.5 py-1 text-[11px] font-semibold transition-colors min-h-[44px] sm:min-h-[36px] cursor-pointer ${
                  lashCfg.enabled
                    ? 'border-blue-600 bg-blue-600 text-white'
                    : 'border-slate-200 bg-white text-slate-600 hover:bg-slate-50'
                }`}
              >
                {lashCfg.enabled ? 'Lashes On · 已启用' : 'Lashes Off · 未启用'}
              </button>
            </div>

            {lashCfg.enabled && (
              <div className="space-y-2.5 rounded-lg border border-slate-200/80 bg-slate-50/70 p-2.5">
                {/* Style Presets */}
                <div className="grid grid-cols-3 sm:grid-cols-5 gap-1.5">
                  {(
                    [
                      { id: 'natural', label: 'Natural 自然' },
                      { id: 'wispy', label: 'Wispy 轻盈' },
                      { id: 'anime', label: 'Anime 二次元' },
                      { id: 'dramatic', label: 'Dramatic 浓密' },
                      { id: 'lower-accent', label: 'Accent 下睫' },
                    ] as const
                  ).map((st) => (
                    <button
                      key={st.id}
                      type="button"
                      onClick={() => applyLashPreset(st.id)}
                      className={`rounded-md border px-1.5 py-1 text-[10.5px] font-medium transition-colors min-h-[44px] sm:min-h-[36px] cursor-pointer whitespace-nowrap ${
                        lashCfg.style === st.id
                          ? 'border-blue-600 bg-blue-600 text-white'
                          : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-100'
                      }`}
                    >
                      {st.label}
                    </button>
                  ))}
                </div>

                <div className="grid gap-x-4 gap-y-2 sm:grid-cols-2">
                  <div>
                    <div className="flex items-center justify-between text-[11px]">
                      <label htmlFor="lash-length" className="font-medium text-slate-700">
                        Length (长度)
                      </label>
                      <span className="font-mono tabular-nums text-slate-900">
                        {Math.round(lashCfg.length * 100)}%
                      </span>
                    </div>
                    <input
                      id="lash-length"
                      type="range"
                      min={0.3}
                      max={2.0}
                      step={0.05}
                      value={lashCfg.length}
                      onChange={(e) => updateLash({ length: Number(e.target.value) })}
                      className="mt-1 h-1.5 w-full cursor-pointer accent-blue-600"
                    />
                  </div>

                  <div>
                    <div className="flex items-center justify-between text-[11px]">
                      <label htmlFor="lash-density" className="font-medium text-slate-700">
                        Density (根数密度)
                      </label>
                      <span className="font-mono tabular-nums text-slate-900">
                        {lashCfg.density}
                      </span>
                    </div>
                    <input
                      id="lash-density"
                      type="range"
                      min={4}
                      max={32}
                      step={1}
                      value={lashCfg.density}
                      onChange={(e) => updateLash({ density: Number(e.target.value) })}
                      className="mt-1 h-1.5 w-full cursor-pointer accent-blue-600"
                    />
                  </div>

                  <div>
                    <div className="flex items-center justify-between text-[11px]">
                      <label htmlFor="lash-thickness" className="font-medium text-slate-700">
                        Thickness (粗细)
                      </label>
                      <span className="font-mono tabular-nums text-slate-900">
                        {Math.round(lashCfg.thickness * 100)}%
                      </span>
                    </div>
                    <input
                      id="lash-thickness"
                      type="range"
                      min={0.4}
                      max={2.2}
                      step={0.05}
                      value={lashCfg.thickness}
                      onChange={(e) => updateLash({ thickness: Number(e.target.value) })}
                      className="mt-1 h-1.5 w-full cursor-pointer accent-blue-600"
                    />
                  </div>

                  <div>
                    <div className="flex items-center justify-between text-[11px]">
                      <label htmlFor="lash-curl" className="font-medium text-slate-700">
                        Curl Lift (卷翘弧度)
                      </label>
                      <span className="font-mono tabular-nums text-slate-900">
                        {Math.round(lashCfg.curl * 100)}%
                      </span>
                    </div>
                    <input
                      id="lash-curl"
                      type="range"
                      min={0}
                      max={1}
                      step={0.02}
                      value={lashCfg.curl}
                      onChange={(e) => updateLash({ curl: Number(e.target.value) })}
                      className="mt-1 h-1.5 w-full cursor-pointer accent-blue-600"
                    />
                  </div>

                  <div>
                    <div className="flex items-center justify-between text-[11px]">
                      <label htmlFor="lash-flare" className="font-medium text-slate-700">
                        Outer Wing Flare (眼尾飞翘)
                      </label>
                      <span className="font-mono tabular-nums text-slate-900">
                        {Math.round(lashCfg.outerFlare * 100)}%
                      </span>
                    </div>
                    <input
                      id="lash-flare"
                      type="range"
                      min={0}
                      max={1}
                      step={0.02}
                      value={lashCfg.outerFlare}
                      onChange={(e) => updateLash({ outerFlare: Number(e.target.value) })}
                      className="mt-1 h-1.5 w-full cursor-pointer accent-blue-600"
                    />
                  </div>

                  <div>
                    <div className="flex items-center justify-between text-[11px]">
                      <label htmlFor="lash-opacity" className="font-medium text-slate-700">
                        Opacity (浓密透明度)
                      </label>
                      <span className="font-mono tabular-nums text-slate-900">
                        {Math.round(lashCfg.opacity * 100)}%
                      </span>
                    </div>
                    <input
                      id="lash-opacity"
                      type="range"
                      min={0.15}
                      max={1}
                      step={0.02}
                      value={lashCfg.opacity}
                      onChange={(e) => updateLash({ opacity: Number(e.target.value) })}
                      className="mt-1 h-1.5 w-full cursor-pointer accent-blue-600"
                    />
                  </div>
                </div>

                {/* Color & Lower Lashes row */}
                <div className="flex flex-wrap items-center justify-between gap-2.5 border-t border-slate-200/70 pt-2">
                  <div className="flex items-center gap-1.5">
                    <span className="text-[11px] font-medium text-slate-700">Color</span>
                    <input
                      type="color"
                      aria-label="Eyelash color"
                      value={lashCfg.color}
                      onChange={(e) => updateLash({ color: e.target.value })}
                      className="h-11 w-11 sm:h-8 sm:w-10 cursor-pointer rounded border border-slate-300 bg-white p-0.5"
                    />
                    {[
                      { hex: '#181016', label: 'Ink Black' },
                      { hex: '#2d1b18', label: 'Espresso Brown' },
                      { hex: '#4a2518', label: 'Warm Auburn' },
                      { hex: '#1e2436', label: 'Deep Indigo' },
                    ].map((sw) => (
                      <button
                        key={sw.hex}
                        type="button"
                        title={sw.label}
                        onClick={() => updateLash({ color: sw.hex })}
                        className={`h-4 w-4 rounded-full border cursor-pointer ${
                          lashCfg.color.toLowerCase() === sw.hex
                            ? 'ring-2 ring-blue-500 ring-offset-1 border-white'
                            : 'border-slate-300'
                        }`}
                        style={{ backgroundColor: sw.hex }}
                      />
                    ))}
                  </div>

                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => updateLash({ lowerLashes: !lashCfg.lowerLashes })}
                      className={`rounded border px-2 py-0.5 text-[10.5px] font-medium min-h-[44px] sm:min-h-[36px] cursor-pointer ${
                        lashCfg.lowerLashes
                          ? 'border-blue-500 bg-blue-50 text-blue-700'
                          : 'border-slate-200 bg-white text-slate-600 hover:bg-slate-100'
                      }`}
                    >
                      Lower Lashes {lashCfg.lowerLashes ? 'On' : 'Off'}
                    </button>
                    {lashCfg.lowerLashes && (
                      <div className="flex items-center gap-1.5">
                        <input
                          type="range"
                          aria-label="Lower eyelash length"
                          min={0.2}
                          max={1.5}
                          step={0.05}
                          value={lashCfg.lowerLength}
                          onChange={(e) =>
                            updateLash({ lowerLength: Number(e.target.value) })
                          }
                          className="w-20 h-1.5 cursor-pointer accent-blue-600"
                        />
                        <span className="font-mono text-[10px] tabular-nums text-slate-700 w-8">
                          {Math.round(lashCfg.lowerLength * 100)}%
                        </span>
                      </div>
                    )}
                  </div>
                </div>
              </div>
            )}
          </div>
        );
      })()}

      </CollapsibleSection>
      <CollapsibleSection title="眉毛形状与样式 (Eyebrow Shape & Style)">
      {/* 5) Eyebrow Shape, Style, Sensitivity & Eyelid-Closure Linkage */}
      {(() => {
        const browCfg = getEyebrowConfig(landmarks);
        const updateBrow = (patch: Partial<EyebrowConfig>) => {
          handleUpdateEyebrowConfig(patch);
        };
        const browPresetList: Array<{
          id: EyebrowStylePreset;
          label: string;
          zh: string;
        }> = [
          { id: 'original', label: 'Original', zh: '原图' },
          { id: 'natural', label: 'Natural', zh: '自然' },
          { id: 'arched', label: 'Arched', zh: '挑峰' },
          { id: 'straight', label: 'Straight', zh: '一字' },
          { id: 'thick', label: 'Thick', zh: '浓密' },
          { id: 'slanted', label: 'Slanted', zh: '剑眉' },
          { id: 'worried', label: 'Worried', zh: '垂尾' },
          { id: 'thin', label: 'Thin', zh: '细弯' },
        ];
        return (
          <div className="space-y-3 rounded-lg border border-slate-200 bg-slate-50/60 p-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <span className="text-xs font-semibold text-slate-800">
                  Eyebrow Shape, Style &amp; Linkage (眉毛形状样式 · 敏感度与闭合联动)
                </span>
                <p className="text-[11px] text-slate-500">
                  Customize eyebrow preset, deformation sensitivity &amp; eyelid-closure follow-down
                </p>
              </div>
              <div className="flex items-center gap-1.5">
                <span className="text-[10.5px] font-medium text-slate-500 capitalize">
                  {browCfg.style} · {browCfg.overlayMode}
                </span>
                <button
                  type="button"
                  onClick={handleResetEyebrowConfig}
                  className="rounded border border-slate-200 bg-white px-2 py-0.5 text-[10.5px] font-medium text-slate-600 hover:bg-slate-100 min-h-[44px] sm:min-h-[36px] cursor-pointer"
                >
                  Reset Brow
                </button>
              </div>
            </div>

            {/* Render Mode & Presets */}
            <div className="space-y-2">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="text-[11px] font-medium text-slate-700">
                  Render Mode (渲染模式)
                </span>
                <div className="inline-flex rounded-md border border-slate-200 bg-white p-0.5 text-[10.5px]">
                  {(
                    [
                      { id: 'warp', label: 'Warp 原图变形' },
                      { id: 'blend', label: 'Blend 融合塑形' },
                      { id: 'draw', label: 'Draw 重绘眉形' },
                    ] as Array<{ id: EyebrowRenderMode; label: string }>
                  ).map((m) => (
                    <button
                      key={m.id}
                      type="button"
                      onClick={() => updateBrow({ overlayMode: m.id })}
                      className={`rounded px-2 py-0.5 font-medium transition-colors min-h-[44px] sm:min-h-[36px] cursor-pointer ${
                        browCfg.overlayMode === m.id
                          ? 'bg-blue-600 text-white'
                          : 'text-slate-600 hover:bg-slate-50'
                      }`}
                    >
                      {m.label}
                    </button>
                  ))}
                </div>
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-4 sm:grid-cols-8 gap-1.5">
                {browPresetList.map((preset) => (
                  <button
                    key={preset.id}
                    type="button"
                    onClick={() => handleApplyEyebrowPreset(preset.id)}
                    className={`rounded-md border px-1.5 py-1.5 text-[10.5px] font-medium leading-tight transition-colors min-h-[44px] sm:min-h-[36px] cursor-pointer ${
                      browCfg.style === preset.id
                        ? 'border-blue-600 bg-blue-600 text-white'
                        : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-100'
                    }`}
                  >
                    <span className="block truncate">{preset.zh}</span>
                    <span className="block truncate text-[9.5px] opacity-75">{preset.label}</span>
                  </button>
                ))}
              </div>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2 border-t border-slate-200/70 pt-2 text-[11px]">
              <span className="text-slate-500">
                Motion sensitivity, blink coupling &amp; forehead wrinkles
              </span>
              <button
                type="button"
                onClick={() => setStudioInspectorTab('performance')}
                className="font-semibold text-blue-700 hover:underline whitespace-nowrap cursor-pointer"
              >
                Tune in Performance →
              </button>
            </div>

            {/* 6 Geometry Sliders */}
            <div className="grid gap-x-4 gap-y-2.5 sm:grid-cols-2">
              <div>
                <div className="flex items-center justify-between text-[11px]">
                  <label htmlFor="brow-thickness" className="font-medium text-slate-700">
                    Thickness (粗细)
                  </label>
                  <span className="font-mono tabular-nums text-slate-900">
                    {Math.round(browCfg.thickness * 100)}%
                  </span>
                </div>
                <input
                  id="brow-thickness"
                  type="range"
                  min={0.4}
                  max={2.2}
                  step={0.05}
                  value={browCfg.thickness}
                  onChange={(e) => updateBrow({ thickness: Number(e.target.value) })}
                  className="mt-1 h-1.5 w-full cursor-pointer accent-blue-600"
                />
              </div>

              <div>
                <div className="flex items-center justify-between text-[11px]">
                  <label htmlFor="brow-arch" className="font-medium text-slate-700">
                    Arch Height (眉峰弧度)
                  </label>
                  <span className="font-mono tabular-nums text-slate-900">
                    {browCfg.archHeight > 0 ? '+' : ''}
                    {Math.round(browCfg.archHeight * 100)}%
                  </span>
                </div>
                <input
                  id="brow-arch"
                  type="range"
                  min={-0.6}
                  max={1.0}
                  step={0.02}
                  value={browCfg.archHeight}
                  onChange={(e) => updateBrow({ archHeight: Number(e.target.value) })}
                  className="mt-1 h-1.5 w-full cursor-pointer accent-blue-600"
                />
              </div>

              <div>
                <div className="flex items-center justify-between text-[11px]">
                  <label htmlFor="brow-tail-slope" className="font-medium text-slate-700">
                    Tail Slope (眉尾斜度)
                  </label>
                  <span className="font-mono tabular-nums text-slate-900">
                    {browCfg.tailSlope > 0 ? '+' : ''}
                    {Math.round(browCfg.tailSlope * 100)}%
                  </span>
                </div>
                <input
                  id="brow-tail-slope"
                  type="range"
                  min={-0.8}
                  max={0.8}
                  step={0.02}
                  value={browCfg.tailSlope}
                  onChange={(e) => updateBrow({ tailSlope: Number(e.target.value) })}
                  className="mt-1 h-1.5 w-full cursor-pointer accent-blue-600"
                />
              </div>

              <div>
                <div className="flex items-center justify-between text-[11px]">
                  <label htmlFor="brow-inner-tilt" className="font-medium text-slate-700">
                    Inner Tilt (眉头斜度)
                  </label>
                  <span className="font-mono tabular-nums text-slate-900">
                    {browCfg.innerTilt > 0 ? '+' : ''}
                    {Math.round(browCfg.innerTilt * 100)}%
                  </span>
                </div>
                <input
                  id="brow-inner-tilt"
                  type="range"
                  min={-0.6}
                  max={0.6}
                  step={0.02}
                  value={browCfg.innerTilt}
                  onChange={(e) => updateBrow({ innerTilt: Number(e.target.value) })}
                  className="mt-1 h-1.5 w-full cursor-pointer accent-blue-600"
                />
              </div>

              <div>
                <div className="flex items-center justify-between text-[11px]">
                  <label htmlFor="brow-length" className="font-medium text-slate-700">
                    Length (眉长)
                  </label>
                  <span className="font-mono tabular-nums text-slate-900">
                    {Math.round(browCfg.lengthScale * 100)}%
                  </span>
                </div>
                <input
                  id="brow-length"
                  type="range"
                  min={0.7}
                  max={1.35}
                  step={0.02}
                  value={browCfg.lengthScale}
                  onChange={(e) => updateBrow({ lengthScale: Number(e.target.value) })}
                  className="mt-1 h-1.5 w-full cursor-pointer accent-blue-600"
                />
              </div>

              <div>
                <div className="flex items-center justify-between text-[11px]">
                  <label htmlFor="brow-voffset" className="font-medium text-slate-700">
                    Base Height (基础高低)
                  </label>
                  <span className="font-mono tabular-nums text-slate-900">
                    {browCfg.verticalOffset > 0 ? '+' : ''}
                    {Math.round(browCfg.verticalOffset * 100)}%
                  </span>
                </div>
                <input
                  id="brow-voffset"
                  type="range"
                  min={-0.5}
                  max={0.5}
                  step={0.02}
                  value={browCfg.verticalOffset}
                  onChange={(e) => updateBrow({ verticalOffset: Number(e.target.value) })}
                  className="mt-1 h-1.5 w-full cursor-pointer accent-blue-600"
                />
              </div>
            </div>

            {/* Color & Opacity row */}
            <div className="flex flex-wrap items-center justify-between gap-2.5 border-t border-slate-200/70 pt-2">
              <div className="flex items-center gap-1.5">
                <span className="text-[11px] font-medium text-slate-700">Color</span>
                <input
                  type="color"
                  aria-label="Eyebrow color"
                  value={browCfg.color}
                  onChange={(e) => updateBrow({ color: e.target.value })}
                  className="h-11 w-11 sm:h-8 sm:w-10 cursor-pointer rounded border border-slate-300 bg-white p-0.5"
                />
                {[
                  { hex: '#2a1d1a', label: 'Espresso' },
                  { hex: '#141418', label: 'Charcoal Black' },
                  { hex: '#5c3b28', label: 'Chestnut Brown' },
                  { hex: '#8a6642', label: 'Warm Blonde' },
                  { hex: '#473642', label: 'Cool Ash' },
                ].map((sw) => (
                  <button
                    key={sw.hex}
                    type="button"
                    title={sw.label}
                    onClick={() => updateBrow({ color: sw.hex })}
                    className={`h-4 w-4 rounded-full border cursor-pointer ${
                      browCfg.color.toLowerCase() === sw.hex
                        ? 'ring-2 ring-blue-500 ring-offset-1 border-white'
                        : 'border-slate-300'
                    }`}
                    style={{ backgroundColor: sw.hex }}
                  />
                ))}
                {browCfg.overlayMode === 'warp' && (
                  <span className="ml-1 text-[10px] text-slate-400">
                    (Applies in Blend/Draw mode)
                  </span>
                )}
              </div>

              <div className="flex items-center gap-2 min-w-[160px]">
                <label htmlFor="brow-opacity" className="text-[11px] font-medium text-slate-700">
                  Opacity (浓淡)
                </label>
                <input
                  id="brow-opacity"
                  type="range"
                  min={0.15}
                  max={1.0}
                  step={0.02}
                  value={browCfg.opacity}
                  onChange={(e) => updateBrow({ opacity: Number(e.target.value) })}
                  className="w-24 h-1.5 cursor-pointer accent-blue-600"
                />
                <span className="font-mono text-[10.5px] tabular-nums text-slate-800 w-9 text-right">
                  {Math.round(browCfg.opacity * 100)}%
                </span>
              </div>
            </div>
          </div>
        );
      })()}

      </CollapsibleSection>
      <CollapsibleSection title="眼镜框锚定与防形变保护 (Glasses Frame)" forceOpen={getGlassesConfig(landmarks).enabled}>
      {/* 6) Glasses Frame Anchor & Protection (眼镜框锚定与防形变保护) */}
      {(() => {
        const glassesCfg = getGlassesConfig(landmarks);
        const updateGlasses = (patch: Partial<GlassesFrameConfig>) => {
          handleUpdateGlassesConfig(patch);
        };
        const glassesPresetList: Array<{
          id: GlassesFrameShapePreset;
          label: string;
          zh: string;
        }> = [
          { id: 'rectangular', label: 'Rect', zh: '方框' },
          { id: 'round', label: 'Round', zh: '圆框' },
          { id: 'oval', label: 'Oval', zh: '椭圆' },
          { id: 'square', label: 'Square', zh: '方形' },
          { id: 'cat-eye', label: 'Cat-eye', zh: '猫眼' },
          { id: 'half-rim', label: 'Half-rim', zh: '半框' },
        ];
        return (
          <div className="mt-3 space-y-3 rounded-lg border border-amber-200/90 bg-amber-50/30 p-3 shadow-xs">
            {/* Header & Isolation Toggle */}
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-amber-200/70 pb-2.5">
              <div>
                <div className="flex items-center gap-2">
                  <span className="text-xs font-semibold text-slate-800 flex items-center gap-1.5">
                    <Glasses className="h-3.5 w-3.5 text-amber-600" />
                    Glasses Frame Anchor &amp; Protection (眼镜框锚定与防形变保护)
                  </span>
                  <button
                    type="button"
                    onClick={() => updateGlasses({ enabled: !glassesCfg.enabled })}
                    className={`rounded px-2 py-0.5 text-[10.5px] font-semibold transition-colors min-h-[44px] sm:min-h-[36px] cursor-pointer ${
                      glassesCfg.enabled
                        ? 'bg-amber-600 text-white shadow-xs'
                        : 'border border-slate-300 bg-white text-slate-700 hover:bg-slate-100'
                    }`}
                  >
                    {glassesCfg.enabled ? 'Protection Active 开启保护' : 'Disabled 关闭'}
                  </button>
                </div>
                <p className="text-[11px] text-slate-500 mt-0.5">
                  Defines protected glasses frame rim, bridge &amp; temples to ignore eyebrow/eye deformation &amp; prevent warping
                </p>
              </div>
              <div className="flex items-center gap-1.5">
                {/* Visualization Mode: Isolate Glasses & Protection Mask */}
                <button
                  type="button"
                  onClick={() => {
                    const next = !isolateGlassesLayer;
                    setIsolateGlassesLayer(next);
                    if (next) {
                      setEditingAnchors(true);
                      updateGlasses({ enabled: true });
                    }
                  }}
                  className={`inline-flex items-center gap-1 rounded-md px-2.5 py-1 text-[11px] font-semibold transition-all min-h-[44px] sm:min-h-[36px] cursor-pointer ${
                    isolateGlassesLayer
                      ? 'bg-amber-600 text-white shadow-sm ring-2 ring-amber-400'
                      : 'border border-amber-300 bg-amber-100/70 text-amber-900 hover:bg-amber-200/80'
                  }`}
                  title="Isolate glasses frame layer and preview the deformation freeze protection mask"
                >
                  <Shield className="h-3.5 w-3.5" />
                  {isolateGlassesLayer ? 'Isolating Frame & Mask (隔离校准中)' : 'Isolate Glasses (仅看镜框与保护区)'}
                </button>
                <button
                  type="button"
                  onClick={handleResetGlassesConfig}
                  className="rounded border border-slate-200 bg-white px-2 py-1 text-[10.5px] font-medium text-slate-600 hover:bg-slate-100 min-h-[44px] sm:min-h-[36px] cursor-pointer"
                >
                  Reset
                </button>
              </div>
            </div>

            {glassesCfg.enabled && (
              <>
                {/* Shape Presets & Symmetry Controls */}
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <span className="text-[11px] font-medium text-slate-700">
                      Frame Preset (预设):
                    </span>
                    <div className="flex flex-wrap items-center gap-1">
                      {glassesPresetList.map((preset) => (
                        <button
                          key={preset.id}
                          type="button"
                          onClick={() => handleApplyGlassesPreset(preset.id)}
                          className={`rounded border px-2 py-0.5 text-[10.5px] font-medium transition-colors min-h-[44px] sm:min-h-[36px] cursor-pointer ${
                            glassesCfg.preset === preset.id
                              ? 'border-amber-600 bg-amber-600 text-white shadow-xs'
                              : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-100'
                          }`}
                        >
                          {preset.zh} {preset.label}
                        </button>
                      ))}
                    </div>
                  </div>

                  {/* Symmetry Toggle */}
                  <label className="flex items-center gap-1.5 min-h-[44px] sm:min-h-[36px] cursor-pointer text-[11px] font-medium text-slate-700 bg-white px-2 py-0.5 rounded border border-slate-200 select-none">
                    <input
                      type="checkbox"
                      checked={glassesSymmetric}
                      onChange={(e) => setGlassesSymmetric(e.target.checked)}
                      className="h-3.5 w-3.5 rounded border-slate-300 text-amber-600 focus:ring-amber-500 cursor-pointer"
                    />
                    <span>Symmetric L/R (左右长宽联动)</span>
                  </label>
                </div>

                {/* Primary Dimension Sliders (Width, Height, Protection Radius) */}
                <div className="grid gap-x-4 gap-y-2.5 sm:grid-cols-2 bg-white/70 rounded-md p-2.5 border border-amber-200/60">
                  {/* Lens Width Radius (rx) */}
                  <div>
                    <div className="flex items-center justify-between text-[11px]">
                      <label htmlFor="glasses-width-rx" className="font-medium text-slate-700 flex items-center gap-1">
                        <span className="inline-block h-2 w-2 rounded-xs bg-blue-500" />
                        Lens Width 半宽 (rx)
                      </label>
                      <span className="font-mono tabular-nums text-slate-900 font-semibold">
                        {Math.round(glassesCfg.left.rx)}px{' '}
                        <span className="text-[9.5px] font-normal text-slate-500">
                          (全宽 {Math.round(glassesCfg.left.rx * 2)})
                        </span>
                      </span>
                    </div>
                    <input
                      id="glasses-width-rx"
                      type="range"
                      min={20}
                      max={180}
                      step={1}
                      value={glassesCfg.left.rx}
                      onChange={(e) => {
                        const nextRx = Number(e.target.value);
                        if (glassesSymmetric) {
                          updateGlasses({
                            left: { ...glassesCfg.left, rx: nextRx },
                            right: { ...glassesCfg.right, rx: nextRx },
                          });
                        } else {
                          updateGlasses({
                            left: { ...glassesCfg.left, rx: nextRx },
                          });
                        }
                      }}
                      className="mt-1 h-1.5 w-full cursor-pointer accent-blue-600"
                    />
                  </div>

                  {/* Lens Height Radius (ry) */}
                  <div>
                    <div className="flex items-center justify-between text-[11px]">
                      <label htmlFor="glasses-height-ry" className="font-medium text-slate-700 flex items-center gap-1">
                        <span className="inline-block h-2 w-2 rounded-xs bg-emerald-500" />
                        Lens Height 半高 (ry)
                      </label>
                      <span className="font-mono tabular-nums text-slate-900 font-semibold">
                        {Math.round(glassesCfg.left.ry)}px{' '}
                        <span className="text-[9.5px] font-normal text-slate-500">
                          (全高 {Math.round(glassesCfg.left.ry * 2)})
                        </span>
                      </span>
                    </div>
                    <input
                      id="glasses-height-ry"
                      type="range"
                      min={15}
                      max={140}
                      step={1}
                      value={glassesCfg.left.ry}
                      onChange={(e) => {
                        const nextRy = Number(e.target.value);
                        if (glassesSymmetric) {
                          updateGlasses({
                            left: { ...glassesCfg.left, ry: nextRy },
                            right: { ...glassesCfg.right, ry: nextRy },
                          });
                        } else {
                          updateGlasses({
                            left: { ...glassesCfg.left, ry: nextRy },
                          });
                        }
                      }}
                      className="mt-1 h-1.5 w-full cursor-pointer accent-blue-600"
                    />
                  </div>

                  {/* Protection Rim Radius (rimThickness) */}
                  <div>
                    <div className="flex items-center justify-between text-[11px]">
                      <label htmlFor="glasses-rim" className="font-medium text-slate-700 flex items-center gap-1">
                        <span className="inline-block h-2 w-2 rounded-xs bg-amber-500" />
                        Protection Margin 保护半径
                      </label>
                      <span className="font-mono tabular-nums text-amber-800 font-bold">
                        +{Math.round(glassesCfg.rimThickness)}px
                      </span>
                    </div>
                    <input
                      id="glasses-rim"
                      type="range"
                      min={4}
                      max={44}
                      step={1}
                      value={glassesCfg.rimThickness}
                      onChange={(e) => updateGlasses({ rimThickness: Number(e.target.value) })}
                      className="mt-1 h-1.5 w-full cursor-pointer accent-blue-600"
                    />
                  </div>
                </div>

                {/* Secondary Frame Structure (Corner radius, Bridge, Temples, Half-Rim) */}
                <div className="grid gap-x-4 gap-y-2.5 sm:grid-cols-4 bg-white/50 rounded-md p-2.5 border border-slate-200">
                  <div>
                    <div className="flex items-center justify-between text-[11px]">
                      <label htmlFor="glasses-corner" className="font-medium text-slate-700">
                        Corner Rounding (圆角曲率)
                      </label>
                      <span className="font-mono tabular-nums text-slate-900">
                        {glassesCfg.left.cornerRadius.toFixed(2)}
                      </span>
                    </div>
                    <input
                      id="glasses-corner"
                      type="range"
                      min={0.15}
                      max={1.0}
                      step={0.05}
                      value={glassesCfg.left.cornerRadius}
                      onChange={(e) => {
                        const nextCr = Number(e.target.value);
                        updateGlasses({
                          left: { ...glassesCfg.left, cornerRadius: nextCr },
                          right: { ...glassesCfg.right, cornerRadius: nextCr },
                        });
                      }}
                      className="mt-1 h-1.5 w-full cursor-pointer accent-blue-600"
                    />
                  </div>

                  <div>
                    <div className="flex items-center justify-between text-[11px]">
                      <label htmlFor="glasses-bridge" className="font-medium text-slate-700">
                        Bridge Width (鼻梁条保护跨度)
                      </label>
                      <span className="font-mono tabular-nums text-slate-900">
                        {Math.round(glassesCfg.bridgeWidth)}px
                      </span>
                    </div>
                    <input
                      id="glasses-bridge"
                      type="range"
                      min={0}
                      max={28}
                      step={1}
                      value={glassesCfg.bridgeWidth}
                      onChange={(e) => updateGlasses({ bridgeWidth: Number(e.target.value) })}
                      className="mt-1 h-1.5 w-full cursor-pointer accent-blue-600"
                    />
                  </div>

                  <div>
                    <div className="flex items-center justify-between text-[11px]">
                      <label htmlFor="glasses-temple" className="font-medium text-slate-700">
                        Temples (镜腿外延保护)
                      </label>
                      <span className="font-mono tabular-nums text-slate-900">
                        {Math.round(glassesCfg.templeLength)}px
                      </span>
                    </div>
                    <input
                      id="glasses-temple"
                      type="range"
                      min={0}
                      max={70}
                      step={2}
                      value={glassesCfg.templeLength}
                      onChange={(e) => updateGlasses({ templeLength: Number(e.target.value) })}
                      className="mt-1 h-1.5 w-full cursor-pointer accent-blue-600"
                    />
                  </div>

                  <div className="flex flex-col justify-center">
                    <label className="flex items-center gap-1.5 cursor-pointer text-[11px] font-medium text-slate-700 select-none">
                      <input
                        type="checkbox"
                        checked={glassesCfg.halfRimTopOnly}
                        onChange={(e) => updateGlasses({ halfRimTopOnly: e.target.checked })}
                        className="h-3.5 w-3.5 rounded border-slate-300 text-amber-600 focus:ring-amber-500 cursor-pointer"
                      />
                      <span>Half-Rim Top-Only (仅保护上半框)</span>
                    </label>
                    <span className="text-[10px] text-slate-400 mt-0.5">
                      Protects browline rim only, allows lower lid motion
                    </span>
                  </div>
                </div>

                {/* Asymmetric Individual Lens Fine-Tuning Drawer */}
                {!glassesSymmetric && (
                  <div className="grid gap-3 sm:grid-cols-2 rounded-md border border-amber-200 bg-amber-50/50 p-2.5">
                    <div className="space-y-1.5">
                      <span className="text-[11px] font-bold text-amber-900">Left Lens (左侧镜片)</span>
                      <div className="grid grid-cols-2 gap-2 text-[10.5px]">
                        <div>
                          <span className="text-slate-600">Width rx: {glassesCfg.left.rx}px</span>
                          <input
                            type="range"
                            min={20}
                            max={180}
                            value={glassesCfg.left.rx}
                            onChange={(e) =>
                              updateGlasses({ left: { ...glassesCfg.left, rx: Number(e.target.value) } })
                            }
                            className="h-1 w-full accent-blue-600 cursor-pointer"
                          />
                        </div>
                        <div>
                          <span className="text-slate-600">Height ry: {glassesCfg.left.ry}px</span>
                          <input
                            type="range"
                            min={15}
                            max={140}
                            value={glassesCfg.left.ry}
                            onChange={(e) =>
                              updateGlasses({ left: { ...glassesCfg.left, ry: Number(e.target.value) } })
                            }
                            className="h-1 w-full accent-blue-600 cursor-pointer"
                          />
                        </div>
                      </div>
                    </div>

                    <div className="space-y-1.5">
                      <span className="text-[11px] font-bold text-amber-900">Right Lens (右侧镜片)</span>
                      <div className="grid grid-cols-2 gap-2 text-[10.5px]">
                        <div>
                          <span className="text-slate-600">Width rx: {glassesCfg.right.rx}px</span>
                          <input
                            type="range"
                            min={20}
                            max={180}
                            value={glassesCfg.right.rx}
                            onChange={(e) =>
                              updateGlasses({ right: { ...glassesCfg.right, rx: Number(e.target.value) } })
                            }
                            className="h-1 w-full accent-blue-600 cursor-pointer"
                          />
                        </div>
                        <div>
                          <span className="text-slate-600">Height ry: {glassesCfg.right.ry}px</span>
                          <input
                            type="range"
                            min={15}
                            max={140}
                            value={glassesCfg.right.ry}
                            onChange={(e) =>
                              updateGlasses({ right: { ...glassesCfg.right, ry: Number(e.target.value) } })
                            }
                            className="h-1 w-full accent-blue-600 cursor-pointer"
                          />
                        </div>
                      </div>
                    </div>
                  </div>
                )}

                {/* Quick Actions & Canvas Tooltips */}
                <div className="flex flex-wrap items-center justify-between gap-2 pt-1 border-t border-amber-200/60">
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => {
                        setLandmarks((prev) => {
                          const next = cloneLandmarks(prev);
                          next.glassesConfig = deriveDefaultGlassesConfig(next, true);
                          landmarksRef.current = next;
                          standbyOcularVersionRef.current += 1;
                          return next;
                        });
                      }}
                      className="rounded border border-amber-300 bg-amber-100/80 px-2.5 py-1 text-[11px] font-semibold text-amber-900 hover:bg-amber-200 min-h-[44px] sm:min-h-[36px] cursor-pointer"
                    >
                      Auto-Align to Eyes (自动对齐双眼)
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setIsolateGlassesLayer(true);
                        setEditingAnchors(true);
                      }}
                      className="rounded border border-slate-300 bg-white px-2 py-1 text-[11px] font-medium text-slate-700 hover:bg-slate-100 min-h-[44px] sm:min-h-[36px] cursor-pointer"
                    >
                      Enter Calibration Canvas (进入校准画布)
                    </button>
                  </div>
                  <span className="text-[10.5px] text-amber-800 font-medium">
                    💡 Canvas handles: Center (move) · W (width rx) · H (height ry) · Rim (protect radius)
                  </span>
                </div>
              </>
            )}
          </div>
        );
      })()}
      </CollapsibleSection>
    </div>
  );
}

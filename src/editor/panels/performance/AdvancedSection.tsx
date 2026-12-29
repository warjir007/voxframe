// 表演 · 高级: emotion->ocular mapping editor, body-rig parts/depth/
// binding weights, external motion drive. All collapsed by default —
// everyday performance controls live in the other sub-sections.
import { Code2, Download } from 'lucide-react';
import {
  buildDefaultBodyRigFromFace,
  deriveDefaultArmpitPoint,
  deriveDefaultUpperArmEdgePoint,
} from '../../../player/api/bodyRigEngine';
import { EmotionOcularPanel } from '../EmotionOcularPanel';
import { CollapsibleSection } from '../../ui/primitives';
import { chipCls } from './PickerSheet';
import { ParamRegistryPanel } from './ParamRegistryPanel';
import { EmotionDebugPanel } from './EmotionDebugPanel';
import { MicroExpressionPanel } from './MicroExpressionPanel';
import { BehaviorDebugPanel } from './BehaviorDebugPanel';
import { RigWizardPanel } from './RigWizardPanel';
import { PersonLayeringPanel } from './PersonLayeringPanel';
import type { PerformanceTabProps } from './types';

type Props = Pick<PerformanceTabProps,
  'analysis' | 'applyEmotionOcularJsonText' | 'avatarExpressionRef' | 'browLidCoupling' |
  'configEmotionId' | 'copiedRules' | 'emotionAiContext' | 'emotionAiRule' | 'emotionAiScope' |
  'emotionAiSummary' | 'emotionJsonError' | 'emotionJsonFileInputRef' | 'emotionJsonNotice' |
  'emotionJsonText' | 'emotionOcularMap' | 'emotionTransitionMs' | 'handleCopyPromptRules' |
  'handleEmotionOcularJsonFile' | 'handleExportEmotionOcularJson' |
  'handleGenerateEmotionOcularWithAi' | 'isGeneratingEmotionJson' | 'landmarks' |
  'previewEmotionMappingOnStage' | 'setAutoExpression' | 'setAvatarExpression' |
  'setConfigEmotionId' | 'setEmotionAiContext' | 'setEmotionAiRule' | 'setEmotionAiScope' |
  'setEmotionJsonError' | 'setEmotionJsonNotice' | 'setEmotionJsonText' | 'setEmotionOcularMap' |
  'setEmotionTransitionMs' | 'setPreviewEmotionMappingOnStage' | 'setShowEmotionJsonAiPanel' |
  'setShowEmotionRealismAdvanced' | 'setShowPromptPreview' | 'showEmotionJsonAiPanel' |
  'showEmotionRealismAdvanced' | 'showPromptPreview' | 'standbyOcularVersionRef' |
  'bodyRig' | 'setBodyRig' | 'showBodySkeleton' | 'setShowBodySkeleton' | 'portraitSrc' |
  'handleExportBodyRigJson' | 'showExternalDrivePanel' | 'setShowExternalDrivePanel' |
  'externalDriveFrame' | 'setExternalDriveFrame' | 'externalDriveJson' | 'setExternalDriveJson' |
  'externalDriveError' | 'handleApplyExternalDriveJson' | 'manualGestureOverride' | 'setManualGestureOverride' |
  'gesturesEnabled' | 'setGesturesEnabled' | 'characterAnimations' | 'activeAnimationId' |
  'setActiveAnimationId' | 'bodyMotionEnabled' | 'setBodyMotionEnabled' |
  'setEditingAnchors' | 'setAnchorEditTarget'>;

export function AdvancedSection(props: Props) {
  const { analysis, applyEmotionOcularJsonText, avatarExpressionRef, browLidCoupling,
    configEmotionId, copiedRules, emotionAiContext, emotionAiRule, emotionAiScope,
    emotionAiSummary, emotionJsonError, emotionJsonFileInputRef, emotionJsonNotice,
    emotionJsonText, emotionOcularMap, emotionTransitionMs, handleCopyPromptRules,
    handleEmotionOcularJsonFile, handleExportEmotionOcularJson,
    handleGenerateEmotionOcularWithAi, isGeneratingEmotionJson, landmarks,
    previewEmotionMappingOnStage, setAutoExpression, setAvatarExpression,
    setConfigEmotionId, setEmotionAiContext, setEmotionAiRule, setEmotionAiScope,
    setEmotionJsonError, setEmotionJsonNotice, setEmotionJsonText, setEmotionOcularMap,
    setEmotionTransitionMs, setPreviewEmotionMappingOnStage, setShowEmotionJsonAiPanel,
    setShowEmotionRealismAdvanced, setShowPromptPreview, showEmotionJsonAiPanel,
    showEmotionRealismAdvanced, showPromptPreview, standbyOcularVersionRef,
    bodyRig, setBodyRig, showBodySkeleton, setShowBodySkeleton, portraitSrc,
    handleExportBodyRigJson, showExternalDrivePanel, setShowExternalDrivePanel,
    externalDriveFrame, setExternalDriveFrame, externalDriveJson, setExternalDriveJson,
    externalDriveError, handleApplyExternalDriveJson, manualGestureOverride, setManualGestureOverride,
    gesturesEnabled, setGesturesEnabled, characterAnimations, activeAnimationId,
    setActiveAnimationId, bodyMotionEnabled, setBodyMotionEnabled,
    setEditingAnchors, setAnchorEditTarget } = props;

  return (
    <div className="space-y-3">
      <CollapsibleSection title="参数注册表（调参 · 全局/角色覆盖）">
        <ParamRegistryPanel />
      </CollapsibleSection>

      <CollapsibleSection title="情绪系统（V/A/D 轨迹 · 来源贡献）">
        <EmotionDebugPanel />
      </CollapsibleSection>

      <CollapsibleSection title="嘴角微表情 · 法令纹（左右独立调试）">
        <MicroExpressionPanel />
      </CollapsibleSection>

      <CollapsibleSection title="双工行为（倾听/让话 · 微动作）">
        <BehaviorDebugPanel />
      </CollapsibleSection>

      <CollapsibleSection title="情绪 → 眼部映射（瞳孔/眼睑/生理微动 · JSON/AI 规则）">
          <EmotionOcularPanel
    analysis={analysis}
    applyEmotionOcularJsonText={applyEmotionOcularJsonText}
    avatarExpressionRef={avatarExpressionRef}
    browLidCoupling={browLidCoupling}
    configEmotionId={configEmotionId}
    copiedRules={copiedRules}
    emotionAiContext={emotionAiContext}
    emotionAiRule={emotionAiRule}
    emotionAiScope={emotionAiScope}
    emotionAiSummary={emotionAiSummary}
    emotionJsonError={emotionJsonError}
    emotionJsonFileInputRef={emotionJsonFileInputRef}
    emotionJsonNotice={emotionJsonNotice}
    emotionJsonText={emotionJsonText}
    emotionOcularMap={emotionOcularMap}
    emotionTransitionMs={emotionTransitionMs}
    handleCopyPromptRules={handleCopyPromptRules}
    handleEmotionOcularJsonFile={handleEmotionOcularJsonFile}
    handleExportEmotionOcularJson={handleExportEmotionOcularJson}
    handleGenerateEmotionOcularWithAi={handleGenerateEmotionOcularWithAi}
    isGeneratingEmotionJson={isGeneratingEmotionJson}
    landmarks={landmarks}
    previewEmotionMappingOnStage={previewEmotionMappingOnStage}
    setAutoExpression={setAutoExpression}
    setAvatarExpression={setAvatarExpression}
    setConfigEmotionId={setConfigEmotionId}
    setEmotionAiContext={setEmotionAiContext}
    setEmotionAiRule={setEmotionAiRule}
    setEmotionAiScope={setEmotionAiScope}
    setEmotionJsonError={setEmotionJsonError}
    setEmotionJsonNotice={setEmotionJsonNotice}
    setEmotionJsonText={setEmotionJsonText}
    setEmotionOcularMap={setEmotionOcularMap}
    setEmotionTransitionMs={setEmotionTransitionMs}
    setPreviewEmotionMappingOnStage={setPreviewEmotionMappingOnStage}
    setShowEmotionJsonAiPanel={setShowEmotionJsonAiPanel}
    setShowEmotionRealismAdvanced={setShowEmotionRealismAdvanced}
    setShowPromptPreview={setShowPromptPreview}
    showEmotionJsonAiPanel={showEmotionJsonAiPanel}
    showEmotionRealismAdvanced={showEmotionRealismAdvanced}
    showPromptPreview={showPromptPreview}
    standbyOcularVersionRef={standbyOcularVersionRef}
    />
      </CollapsibleSection>

      <CollapsibleSection title="人物分层与骨骼部署（填格分层 · 一键部署锚点 · 直接测试动作）">
        <PersonLayeringPanel
          bodyRig={bodyRig}
          setBodyRig={setBodyRig}
          landmarks={landmarks}
          portraitSrc={portraitSrc}
          showBodySkeleton={showBodySkeleton}
          setShowBodySkeleton={setShowBodySkeleton}
          gesturesEnabled={gesturesEnabled}
          setGesturesEnabled={setGesturesEnabled}
          manualGestureOverride={manualGestureOverride}
          setManualGestureOverride={setManualGestureOverride}
          characterAnimations={characterAnimations}
          activeAnimationId={activeAnimationId}
          setActiveAnimationId={setActiveAnimationId}
          bodyMotionEnabled={bodyMotionEnabled}
          setBodyMotionEnabled={setBodyMotionEnabled}
          setEditingAnchors={setEditingAnchors}
          setAnchorEditTarget={setAnchorEditTarget}
        />
      </CollapsibleSection>

      <div>
        <CollapsibleSection title="身体骨骼高级（部位/深度/蒙皮权重/外部驱动）"
          forceOpen={showExternalDrivePanel}>
        <div className="space-y-3">
          <div className="flex flex-wrap gap-1.5">
            <button type="button" aria-pressed={showBodySkeleton}
              onClick={() => setShowBodySkeleton((v) => !v)} className={chipCls(showBodySkeleton)}>
              显示骨骼 {showBodySkeleton ? '开' : '关'}
            </button>
            <button type="button" onClick={handleExportBodyRigJson}
              className="inline-flex items-center gap-1 rounded-md border border-slate-200 bg-white px-2.5 py-1 text-[12px] font-medium text-slate-700 hover:bg-slate-100 min-h-[36px] cursor-pointer">
              <Download className="h-3 w-3" /> 导出骨骼 JSON
            </button>
          </div>
          <div className="flex flex-wrap items-center justify-between gap-2 text-[11px]">
            <div className="flex flex-wrap items-center gap-1.5">
              <span className="font-medium text-slate-500">Parts:</span>
              {(
                [
                  { key: 'leftArm', label: 'L Arm' },
                  { key: 'leftHand', label: 'L Hand' },
                  { key: 'rightArm', label: 'R Arm' },
                  { key: 'rightHand', label: 'R Hand' },
                ] as const
              ).map((p) => {
                const active = bodyRig.partVisibility[p.key];
                return (
                  <button
                    key={p.key}
                    type="button"
                    onClick={() =>
                      setBodyRig((prev) => ({
                        ...prev,
                        partVisibility: {
                          ...prev.partVisibility,
                          [p.key]: !active,
                        },
                      }))
                    }
                    className={`rounded-md px-2 py-0.5 font-medium transition-colors min-h-[36px] cursor-pointer ${
                      active
                        ? 'bg-slate-800 text-white'
                        : 'border border-slate-200 bg-white text-slate-400'
                    }`}
                  >
                    {p.label}
                  </button>
                );
              })}

              {(
                [
                  { key: 'leftLeg', label: 'L Leg' },
                  { key: 'rightLeg', label: 'R Leg' },
                ] as const
              ).map((legItem) => {
                const curLeg = bodyRig.anchors[legItem.key];
                const legActive = Boolean(curLeg?.visible);
                return (
                  <button
                    key={legItem.key}
                    type="button"
                    onClick={() =>
                      setBodyRig((prev) => {
                        const existing = prev.anchors[legItem.key];
                        const fbLeg =
                          existing ??
                          buildDefaultBodyRigFromFace(landmarks).anchors[legItem.key];
                        if (!fbLeg) return prev;
                        return {
                          ...prev,
                          anchors: {
                            ...prev.anchors,
                            [legItem.key]: {
                              ...fbLeg,
                              visible: !legActive,
                              confidence: Math.max(0.75, fbLeg.confidence),
                            },
                          },
                        };
                      })
                    }
                    className={`rounded-md px-2 py-0.5 font-medium transition-colors min-h-[36px] cursor-pointer ${
                      legActive
                        ? 'bg-emerald-700 text-white'
                        : 'border border-slate-200 bg-white text-slate-400'
                    }`}
                  >
                    {legItem.label}
                  </button>
                );
              })}

              <button
                type="button"
                onClick={() =>
                  setBodyRig((prev) => ({
                    ...prev,
                    anchors: {
                      ...prev.anchors,
                      leftArm: {
                        ...prev.anchors.leftArm,
                        zLayer:
                          prev.anchors.leftArm.zLayer === 'behind-torso'
                            ? 'front-of-torso'
                            : 'behind-torso',
                      },
                    },
                  }))
                }
                className="rounded-md border border-slate-200 bg-white px-2 py-0.5 font-medium text-slate-600 hover:bg-slate-100 min-h-[36px] cursor-pointer"
              >
                L Depth: {bodyRig.anchors.leftArm.zLayer === 'behind-torso' ? 'Back' : 'Front'}
              </button>

              <button
                type="button"
                onClick={() =>
                  setBodyRig((prev) => ({
                    ...prev,
                    anchors: {
                      ...prev.anchors,
                      rightArm: {
                        ...prev.anchors.rightArm,
                        zLayer:
                          prev.anchors.rightArm.zLayer === 'behind-torso'
                            ? 'front-of-torso'
                            : 'behind-torso',
                      },
                    },
                  }))
                }
                className="rounded-md border border-slate-200 bg-white px-2 py-0.5 font-medium text-slate-600 hover:bg-slate-100 min-h-[36px] cursor-pointer"
              >
                R Depth: {bodyRig.anchors.rightArm.zLayer === 'behind-torso' ? 'Back' : 'Front'}
              </button>
            </div>

            <button
              type="button"
              onClick={() => setShowExternalDrivePanel((v) => !v)}
              className={`inline-flex items-center gap-1 rounded-md px-2 py-0.5 font-medium transition-colors min-h-[36px] cursor-pointer ${
                externalDriveFrame || showExternalDrivePanel
                  ? 'bg-blue-600 text-white'
                  : 'border border-slate-200 bg-white text-slate-600 hover:bg-slate-100'
              }`}
            >
              <Code2 className="h-3 w-3" />
              External Motion JSON
            </button>
          </div>
          <RigWizardPanel bodyRig={bodyRig} setBodyRig={setBodyRig} />
          {/* Bone Binding Mode & Custom Skinning Weights */}
          <div className="rounded-lg border border-slate-200/80 bg-slate-50/80 p-2.5 space-y-2 text-[11px]">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-1.5">
                <span className="font-medium text-slate-600">Binding Mode:</span>
                {(
                  [
                    { id: 'unified-mesh', label: 'Unified Mesh (合并蒙皮)' },
                    { id: 'hierarchical-child-of', label: 'Child Of Spine (子级约束)' },
                  ] as const
                ).map((m) => {
                  const active = (bodyRig.bindingMode ?? 'unified-mesh') === m.id;
                  return (
                    <button
                      key={m.id}
                      type="button"
                      onClick={() =>
                        setBodyRig((prev) => ({
                          ...prev,
                          bindingMode: m.id,
                        }))
                      }
                      className={`rounded-md px-2 py-0.5 font-medium transition-colors min-h-[36px] cursor-pointer ${
                        active
                          ? 'bg-slate-900 text-white'
                          : 'border border-slate-200 bg-white text-slate-600 hover:bg-slate-100'
                      }`}
                    >
                      {m.label}
                    </button>
                  );
                })}
              </div>

              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={() =>
                    setBodyRig((prev) => ({
                      ...prev,
                      anchors: {
                        ...prev.anchors,
                        leftArm: {
                          ...prev.anchors.leftArm,
                          upperArmEdge: deriveDefaultUpperArmEdgePoint(
                            prev.anchors.leftArm,
                            prev.anchors.neck,
                            prev.anchors.chestCenter,
                            prev.anchors.rightArm.shoulder
                          ),
                          armpit: deriveDefaultArmpitPoint(
                            prev.anchors.leftArm,
                            prev.anchors.chestCenter,
                            prev.anchors.rightArm.shoulder
                          ),
                        },
                        rightArm: {
                          ...prev.anchors.rightArm,
                          upperArmEdge: deriveDefaultUpperArmEdgePoint(
                            prev.anchors.rightArm,
                            prev.anchors.neck,
                            prev.anchors.chestCenter,
                            prev.anchors.leftArm.shoulder
                          ),
                          armpit: deriveDefaultArmpitPoint(
                            prev.anchors.rightArm,
                            prev.anchors.chestCenter,
                            prev.anchors.leftArm.shoulder
                          ),
                        },
                      },
                    }))
                  }
                  className="rounded-md border border-slate-200 bg-white px-2 py-0.5 font-medium text-amber-700 hover:bg-amber-50 min-h-[36px] cursor-pointer"
                >
                  Reset Shoulder Edges
                </button>

                <button
                  type="button"
                  onClick={() =>
                    setBodyRig((prev) => ({
                      ...prev,
                      bindingMode: 'unified-mesh',
                      childOfSpineWeight: 1.0,
                      skinningBlendWidth: 0.28,
                      customSkinningWeights: {
                        shoulderAnchorFalloff: 0.22,
                        elbowFalloff: 0.28,
                        wristFalloff: 0.32,
                        torsoRootBlend: 0.65,
                      },
                    }))
                  }
                  className="rounded-md border border-slate-200 bg-white px-2 py-0.5 font-medium text-slate-500 hover:bg-slate-100 min-h-[36px] cursor-pointer"
                >
                  Reset Weights
                </button>
              </div>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-3 gap-x-3 gap-y-1.5">
              <label className="space-y-0.5">
                <div className="flex justify-between text-[10px] text-slate-600">
                  <span>Child-Of Spine</span>
                  <span className="font-mono">
                    {(bodyRig.childOfSpineWeight ?? 1.0).toFixed(2)}
                  </span>
                </div>
                <input
                  type="range"
                  min={0}
                  max={1}
                  step={0.05}
                  value={bodyRig.childOfSpineWeight ?? 1.0}
                  onChange={(e) =>
                    setBodyRig((prev) => ({
                      ...prev,
                      childOfSpineWeight: Number(e.target.value),
                    }))
                  }
                  className="h-1 w-full cursor-pointer"
                />
              </label>

              <label className="space-y-0.5">
                <div className="flex justify-between text-[10px] text-slate-600">
                  <span>Torso Root Blend</span>
                  <span className="font-mono">
                    {(bodyRig.customSkinningWeights?.torsoRootBlend ?? 0.65).toFixed(2)}
                  </span>
                </div>
                <input
                  type="range"
                  min={0}
                  max={1}
                  step={0.05}
                  value={bodyRig.customSkinningWeights?.torsoRootBlend ?? 0.65}
                  onChange={(e) => {
                    const val = Number(e.target.value);
                    setBodyRig((prev) => ({
                      ...prev,
                      customSkinningWeights: {
                        ...prev.customSkinningWeights,
                        torsoRootBlend: val,
                      },
                    }));
                  }}
                  className="h-1 w-full cursor-pointer"
                />
              </label>

              <label className="space-y-0.5">
                <div className="flex justify-between text-[10px] text-slate-600">
                  <span>Shoulder Falloff</span>
                  <span className="font-mono">
                    {(bodyRig.customSkinningWeights?.shoulderAnchorFalloff ?? 0.22).toFixed(2)}
                  </span>
                </div>
                <input
                  type="range"
                  min={0.05}
                  max={0.6}
                  step={0.02}
                  value={bodyRig.customSkinningWeights?.shoulderAnchorFalloff ?? 0.22}
                  onChange={(e) => {
                    const val = Number(e.target.value);
                    setBodyRig((prev) => ({
                      ...prev,
                      customSkinningWeights: {
                        ...prev.customSkinningWeights,
                        shoulderAnchorFalloff: val,
                      },
                    }));
                  }}
                  className="h-1 w-full cursor-pointer"
                />
              </label>

              <label className="space-y-0.5">
                <div className="flex justify-between text-[10px] text-slate-600">
                  <span>Elbow Falloff</span>
                  <span className="font-mono">
                    {(
                      bodyRig.customSkinningWeights?.elbowFalloff ??
                      bodyRig.skinningBlendWidth
                    ).toFixed(2)}
                  </span>
                </div>
                <input
                  type="range"
                  min={0.08}
                  max={0.7}
                  step={0.02}
                  value={
                    bodyRig.customSkinningWeights?.elbowFalloff ??
                    bodyRig.skinningBlendWidth
                  }
                  onChange={(e) => {
                    const val = Number(e.target.value);
                    setBodyRig((prev) => ({
                      ...prev,
                      skinningBlendWidth: Math.max(0.1, Math.min(0.5, val)),
                      customSkinningWeights: {
                        ...prev.customSkinningWeights,
                        elbowFalloff: val,
                      },
                    }));
                  }}
                  className="h-1 w-full cursor-pointer"
                />
              </label>

              <label className="space-y-0.5">
                <div className="flex justify-between text-[10px] text-slate-600">
                  <span>Wrist Falloff</span>
                  <span className="font-mono">
                    {(
                      bodyRig.customSkinningWeights?.wristFalloff ??
                      bodyRig.skinningBlendWidth * 1.15
                    ).toFixed(2)}
                  </span>
                </div>
                <input
                  type="range"
                  min={0.08}
                  max={0.7}
                  step={0.02}
                  value={
                    bodyRig.customSkinningWeights?.wristFalloff ??
                    bodyRig.skinningBlendWidth * 1.15
                  }
                  onChange={(e) => {
                    const val = Number(e.target.value);
                    setBodyRig((prev) => ({
                      ...prev,
                      customSkinningWeights: {
                        ...prev.customSkinningWeights,
                        wristFalloff: val,
                      },
                    }));
                  }}
                  className="h-1 w-full cursor-pointer"
                />
              </label>
            </div>
          </div>
          {showExternalDrivePanel && (
            <div className="rounded-lg bg-slate-50 p-3">
              <div className="mb-1.5 flex items-center justify-between gap-2">
                <span className="text-[11px] font-semibold text-slate-700">
                  外部驱动（高级 · 关键点/动作脚本，0..1000 坐标）
                </span>
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={handleApplyExternalDriveJson}
                    className="rounded-md bg-blue-600 px-2.5 py-0.5 text-[11px] font-medium text-white hover:bg-blue-700 min-h-[36px] cursor-pointer"
                  >
                    Apply Drive
                  </button>
                  {externalDriveFrame && (
                    <button
                      type="button"
                      onClick={() => {
                        setExternalDriveFrame(null);
                        setManualGestureOverride(null);
                      }}
                      className="rounded-md border border-slate-200 bg-white px-2 py-0.5 text-[11px] font-medium text-slate-600 hover:bg-slate-100 min-h-[36px] cursor-pointer"
                    >
                      Clear
                    </button>
                  )}
                </div>
              </div>
              <textarea
                value={externalDriveJson}
                onChange={(e) => setExternalDriveJson(e.target.value)}
                rows={4}
                className="w-full rounded-md border border-slate-200 bg-white p-2 font-mono text-[11px] text-slate-800 focus:border-blue-600 focus:outline-none"
              />
              {externalDriveError && (
                <p className="mt-1 text-[11px] text-red-600">{externalDriveError}</p>
              )}
            </div>
          )}
        </div>
        </CollapsibleSection>
      </div>
    </div>
  );
}

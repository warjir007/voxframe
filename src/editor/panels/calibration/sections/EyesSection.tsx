// 校准板块 · eyes 领域分区（自 CastTab 拆分，JSX 与行为保持不变；窄 props）。
import { EyeCustomizationPanel } from '../../EyeCustomizationPanel';
import type { CastTabProps } from '../types';

export type EyesSectionProps = Pick<
  CastTabProps,
  'bufferRef' |
  'glassesSymmetric' |
  'handleApplyEyeMaskPreset' |
  'handleApplyEyebrowPreset' |
  'handleApplyGlassesPreset' |
  'handleAutoAdaptEyeOcclusionFromPerspective' |
  'handleChangePupilSymmetry' |
  'handleResetEyeCustomization' |
  'handleResetEyebrowConfig' |
  'handleResetGlassesConfig' |
  'handleSetIrisScale' |
  'handleToggleSyncBothEyes' |
  'handleUpdateEyeCustomConfig' |
  'handleUpdateEyeMaskShape' |
  'handleUpdateEyePerspectiveOcclusion' |
  'handleUpdateEyebrowConfig' |
  'handleUpdateGlassesConfig' |
  'handleUpdateSymmetricPupilPosition' |
  'irisScaleTarget' |
  'isolateGlassesLayer' |
  'landmarks' |
  'landmarksRef' |
  'occlusionEditSide' |
  'previewEyeInEditor' |
  'previewMaxClosureRef' |
  'pupilSymmetry' |
  'setEditingAnchors' |
  'setGlassesSymmetric' |
  'setIrisScaleTarget' |
  'setIsolateGlassesLayer' |
  'setLandmarks' |
  'setOcclusionEditSide' |
  'setPreviewEyeInEditor' |
  'setPreviewMaxClosure' |
  'setStudioInspectorTab' |
  'standbyOcularVersionRef'
>;

export function EyesSection(props: EyesSectionProps) {
  const {
    bufferRef,
    glassesSymmetric,
    handleApplyEyeMaskPreset,
    handleApplyEyebrowPreset,
    handleApplyGlassesPreset,
    handleAutoAdaptEyeOcclusionFromPerspective,
    handleChangePupilSymmetry,
    handleResetEyeCustomization,
    handleResetEyebrowConfig,
    handleResetGlassesConfig,
    handleSetIrisScale,
    handleToggleSyncBothEyes,
    handleUpdateEyeCustomConfig,
    handleUpdateEyeMaskShape,
    handleUpdateEyePerspectiveOcclusion,
    handleUpdateEyebrowConfig,
    handleUpdateGlassesConfig,
    handleUpdateSymmetricPupilPosition,
    irisScaleTarget,
    isolateGlassesLayer,
    landmarks,
    landmarksRef,
    occlusionEditSide,
    previewEyeInEditor,
    previewMaxClosureRef,
    pupilSymmetry,
    setEditingAnchors,
    setGlassesSymmetric,
    setIrisScaleTarget,
    setIsolateGlassesLayer,
    setLandmarks,
    setOcclusionEditSide,
    setPreviewEyeInEditor,
    setPreviewMaxClosure,
    setStudioInspectorTab,
    standbyOcularVersionRef,
  } = props;
  return (
    <>
      {/* 眼眉镜: eye shape/eyelid/pupil, brows, glasses (own section;
          previously nested inside 口型动力学) */}
      <div className="py-5 space-y-4">
        <div>
          <h3 className="text-sm font-semibold text-slate-900">眼眉镜</h3>
          <p className="text-[11px] text-slate-500">眼型、眼睑、瞳孔、睫毛、眉毛与眼镜框保护的参数入口；轮廓锚点在锚点编辑器里拖</p>
        </div>
        <EyeCustomizationPanel
    bufferRef={bufferRef}
    glassesSymmetric={glassesSymmetric}
    handleApplyEyeMaskPreset={handleApplyEyeMaskPreset}
    handleApplyEyebrowPreset={handleApplyEyebrowPreset}
    handleApplyGlassesPreset={handleApplyGlassesPreset}
    handleAutoAdaptEyeOcclusionFromPerspective={handleAutoAdaptEyeOcclusionFromPerspective}
    handleChangePupilSymmetry={handleChangePupilSymmetry}
    handleResetEyeCustomization={handleResetEyeCustomization}
    handleResetEyebrowConfig={handleResetEyebrowConfig}
    handleResetGlassesConfig={handleResetGlassesConfig}
    handleSetIrisScale={handleSetIrisScale}
    handleToggleSyncBothEyes={handleToggleSyncBothEyes}
    handleUpdateEyeCustomConfig={handleUpdateEyeCustomConfig}
    handleUpdateEyeMaskShape={handleUpdateEyeMaskShape}
    handleUpdateEyePerspectiveOcclusion={handleUpdateEyePerspectiveOcclusion}
    handleUpdateEyebrowConfig={handleUpdateEyebrowConfig}
    handleUpdateGlassesConfig={handleUpdateGlassesConfig}
    handleUpdateSymmetricPupilPosition={handleUpdateSymmetricPupilPosition}
    irisScaleTarget={irisScaleTarget}
    isolateGlassesLayer={isolateGlassesLayer}
    landmarks={landmarks}
    landmarksRef={landmarksRef}
    occlusionEditSide={occlusionEditSide}
    previewEyeInEditor={previewEyeInEditor}
    previewMaxClosureRef={previewMaxClosureRef}
    pupilSymmetry={pupilSymmetry}
    setEditingAnchors={setEditingAnchors}
    setGlassesSymmetric={setGlassesSymmetric}
    setIrisScaleTarget={setIrisScaleTarget}
    setIsolateGlassesLayer={setIsolateGlassesLayer}
    setLandmarks={setLandmarks}
    setOcclusionEditSide={setOcclusionEditSide}
    setPreviewEyeInEditor={setPreviewEyeInEditor}
    setPreviewMaxClosure={setPreviewMaxClosure}
    setStudioInspectorTab={setStudioInspectorTab}
    standbyOcularVersionRef={standbyOcularVersionRef}
    />
      </div>

    </>
  );
}

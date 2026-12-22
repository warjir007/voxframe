import type { MouthExpressiveConfig, VisemeEdgeAnchors, VisemeTuningId } from '../../../../core/types';
import { clampVisemeEdgeAnchors, DEFAULT_VISEME_TUNING_ENTRY } from '../../../../core/anchorStorage';
import { updateSharedPhonemeEdgeAnchors, useSharedPhonemeLibrary, type MouthEdgeEditMode } from '../../../hooks/useSharedPhonemeLibrary';
import { MouthEdgeStageOverlay } from './MouthEdgeStageOverlay';

export interface StageMouthEdgeBridgeProps {
  zoom: number;
  mouthEdgeEditMode: MouthEdgeEditMode;
  mouthExpressiveConfig: MouthExpressiveConfig;
  selectedVisemeInEditor: VisemeTuningId;
  onChangeMouthExpressiveConfig: (
    updater:
      | MouthExpressiveConfig
      | ((prev: MouthExpressiveConfig) => MouthExpressiveConfig)
  ) => void;
  onBeforeEdit?: () => void;
  onDragStateChange?: (dragging: boolean) => void;
  suppressDrag: boolean;
  activePartOpacity: number;
  previewHold: boolean;
  onBackdropDoubleClick: (pt: { x: number; y: number }) => void;
}

/**
 * Isolated subscriber bridge so phoneme anchor / target updates only re-render
 * this overlay instead of the entire AppShell tree.
 */
export function StageMouthEdgeBridge({
  zoom,
  mouthEdgeEditMode,
  mouthExpressiveConfig,
  selectedVisemeInEditor,
  onChangeMouthExpressiveConfig,
  onBeforeEdit,
  onDragStateChange,
  suppressDrag,
  activePartOpacity,
  previewHold,
  onBackdropDoubleClick,
}: StageMouthEdgeBridgeProps) {
  const sharedPhoneme = useSharedPhonemeLibrary();

  return (
    <MouthEdgeStageOverlay
      zoom={zoom}
      edgeAnchors={
        mouthEdgeEditMode === 'phoneme'
          ? sharedPhoneme.selectedEntry?.edgeAnchors
          : mouthExpressiveConfig.visemeTuning?.[selectedVisemeInEditor]?.edgeAnchors
      }
      onChangeEdgeAnchors={(next: VisemeEdgeAnchors | undefined) => {
        if (mouthEdgeEditMode === 'phoneme') {
          if (sharedPhoneme.selectedEntry) {
            updateSharedPhonemeEdgeAnchors(
              sharedPhoneme.selectedEntry.id,
              next,
              false
            );
          }
          return;
        }
        onChangeMouthExpressiveConfig((prev) => ({
          ...prev,
          visemeTuning: {
            ...(prev.visemeTuning ?? {}),
            [selectedVisemeInEditor]: {
              ...DEFAULT_VISEME_TUNING_ENTRY,
              ...(prev.visemeTuning?.[selectedVisemeInEditor] ?? {}),
              edgeAnchors: next ? clampVisemeEdgeAnchors(next) : undefined,
            },
          },
        }));
      }}
      selectedTarget={sharedPhoneme.selectedEdgeTarget}
      onSelectTarget={sharedPhoneme.setSelectedEdgeTarget}
      symmetry={sharedPhoneme.edgeSymmetry}
      addMode={sharedPhoneme.edgeAddMode}
      onSetAddMode={sharedPhoneme.setEdgeAddMode}
      onBeforeEdit={onBeforeEdit}
      onDragStateChange={onDragStateChange}
      suppressDrag={suppressDrag}
      activePartOpacity={activePartOpacity}
      previewHold={previewHold}
      onBackdropDoubleClick={onBackdropDoubleClick}
    />
  );
}

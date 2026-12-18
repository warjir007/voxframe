/**
 * Motion choreography studio composition root.
 *
 * Wires the draft-state, derived-clip, preview-playback and action hooks
 * (in the original order, before the closed-modal early return) and
 * composes header, preview, timeline, tab and footer panels inside the
 * original modal/body/tab wrappers. DOM structure, classes and
 * mobile-first behaviour are unchanged.
 */
import React from 'react';
import { Copy } from 'lucide-react';
import type { MotionChoreographyStudioModalProps } from './types';

import { useMotionDraftState } from './hooks/useMotionDraftState';
import { useMotionDerivedClip } from './hooks/useMotionDerivedClip';
import { useMotionPreviewPlayback } from './hooks/useMotionPreviewPlayback';
import { useMotionClipActions } from './hooks/useMotionClipActions';
import { useMotionPromptImport } from './hooks/useMotionPromptImport';
import { useMotionStageActions } from './hooks/useMotionStageActions';
import { useMotionPoseActions } from './hooks/useMotionPoseActions';
import { MotionStudioHeader } from './panels/MotionStudioHeader';
import { PreviewCanvasPanel } from './panels/PreviewCanvasPanel';
import { TransportControls } from './panels/TransportControls';
import { TimelineStoryboard } from './panels/TimelineStoryboard';
import { StudioTabBar } from './panels/StudioTabBar';
import { AiPromptStepWrite } from './panels/AiPromptStepWrite';
import { AiPromptStepCopy } from './panels/AiPromptStepCopy';
import { AiPromptStepPaste } from './panels/AiPromptStepPaste';
import { InspectorPoseGuide } from './panels/InspectorPoseGuide';
import { KeyframeTimingControls } from './panels/KeyframeTimingControls';
import { BodyHeadSliders } from './panels/BodyHeadSliders';
import { ArmSliders } from './panels/ArmSliders';
import { LibraryClipList } from './panels/LibraryClipList';
import { LibraryExportPanel } from './panels/LibraryExportPanel';
import { MobileApplyFooter } from './panels/MobileApplyFooter';

export const MotionChoreographyStudioModal: React.FC<MotionChoreographyStudioModalProps> = ({
  isOpen,
  onClose,
  bodyRig,
  bodySegCache,
  sourceCanvas,
  sourcePixels,
  eyelidColorLeft = '#e5c2ad',
  eyelidColorRight = '#e5c2ad',
  skinLuminance = 0.65,
  armRig,
  landmarks,
  mouthStyle,
  dentalConfig = null,
  mouthExpressiveConfig = null,
  avatarScale = 1.0,
  avatarOffsetY = 0,
  backdropMode = 'ambient-blur',
  speciesOrLabel = 'Character',
  subjectType,
  animations,
  activeAnimationId,
  onUpdateAnimations,
  onSelectActiveAnimation,
  modalBorderTransparency,
}) => {
  const {
    draftClips,
    setDraftClips,
    selectedClipId,
    setSelectedClipId,
    selectedKfIdx,
    setSelectedKfIdx,
    activeTab,
    setActiveTab,
    isPlaying,
    setIsPlaying,
    playbackSpeed,
    setPlaybackSpeed,
    playheadSec,
    setPlayheadSec,
    showBones,
    setShowBones,
    showGuideLegend,
    setShowGuideLegend,
    dragWristSide,
    setDragWristSide,
    userSentence,
    setUserSentence,
    promptMode,
    setPromptMode,
    promptTargetDuration,
    setPromptTargetDuration,
    promptTargetLoop,
    setPromptTargetLoop,
    showRawPrompt,
    setShowRawPrompt,
    copiedPrompt,
    setCopiedPrompt,
    copiedClipJson,
    setCopiedClipJson,
    pasteJsonText,
    setPasteJsonText,
    parseFeedback,
    setParseFeedback,
    canvasRef,
    jsonFileInputRef,
    playheadRef,
    isPlayingRef,
    playbackSpeedRef,
    isPointerDraggingCanvasRef,
  } = useMotionDraftState({
    isOpen,
    animations,
    activeAnimationId,
  });

  const {
    currentClip,
    safeKfIdx,
    currentKf,
    generatedPrompt,
  } = useMotionDerivedClip({
    bodyRig,
    landmarks,
    mouthStyle,
    speciesOrLabel,
    subjectType,
    draftClips,
    selectedClipId,
    selectedKfIdx,
    userSentence,
    promptMode,
    promptTargetDuration,
    promptTargetLoop,
  });

  useMotionPreviewPlayback({
    isOpen,
    bodyRig,
    bodySegCache,
    sourceCanvas,
    sourcePixels,
    eyelidColorLeft,
    eyelidColorRight,
    skinLuminance,
    armRig,
    landmarks,
    mouthStyle,
    dentalConfig,
    mouthExpressiveConfig,
    avatarScale,
    avatarOffsetY,
    backdropMode,
    isPlaying,
    setIsPlaying,
    setPlayheadSec,
    showBones,
    canvasRef,
    playheadRef,
    isPlayingRef,
    playbackSpeedRef,
    currentClip,
  });

  const {
    commitDraftClips,
    updateCurrentClip,
    updateCurrentKeyframe,
    jumpToKeyframe,
    handleScrubSec,
    handleInsertKeyframeAtPlayhead,
    handleDuplicateKeyframe,
    handleDeleteKeyframe,
    handleCreateNewClip,
  } = useMotionClipActions({
    onUpdateAnimations,
    draftClips,
    setDraftClips,
    setSelectedClipId,
    setSelectedKfIdx,
    setActiveTab,
    setIsPlaying,
    setPlayheadSec,
    playheadRef,
    currentClip,
    safeKfIdx,
    currentKf,
  });

  const {
    handleCopyPrompt,
    handleParseAndImportJson,
    handleUploadJsonFile,
  } = useMotionPromptImport({
    draftClips,
    setSelectedClipId,
    setSelectedKfIdx,
    setIsPlaying,
    setPlayheadSec,
    promptMode,
    setCopiedPrompt,
    pasteJsonText,
    setPasteJsonText,
    setParseFeedback,
    playheadRef,
    currentClip,
    generatedPrompt,
    commitDraftClips,
  });

  const {
    handleCanvasPointer,
    handleApplyAndPlayOnStage,
    handleExportClipJson,
    handleCopyClipJson,
    handleMirrorArmsOnKeyframe,
  } = useMotionStageActions({
    onClose,
    bodyRig,
    onUpdateAnimations,
    onSelectActiveAnimation,
    draftClips,
    setIsPlaying,
    setPlayheadSec,
    dragWristSide,
    setCopiedClipJson,
    canvasRef,
    playheadRef,
    currentClip,
    currentKf,
    updateCurrentKeyframe,
  });

  const {
    handleApplyWholePosePreset,
    handleQuickWristSnap,
  } = useMotionPoseActions({
    bodyRig,
    setIsPlaying,
    updateCurrentKeyframe,
  });

  if (!isOpen) return null;

  const durationSec = Math.max(0.1, currentClip?.durationSec ?? 2.8);
  const playProgress01 = Math.max(0, Math.min(1, playheadSec / durationSec));

  return (
    <div
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-slate-950/60 sm:p-4 backdrop-blur-xs"
      role="dialog"
      aria-modal="true"
      aria-label="动作编排调试台"
    >
      {/* Fullscreen on mobile (< sm), crisp modal on tablet/desktop */}
      <div
        className="flex h-[100dvh] sm:h-[92vh] w-full sm:max-w-6xl flex-col overflow-hidden sm:rounded-xl bg-white shadow-2xl"
        style={{
          border: (modalBorderTransparency ?? 0.15) >= 0.95
            ? 'none'
            : `1px solid rgba(255, 255, 255, ${Math.max(0.02, 0.28 * (1 - (modalBorderTransparency ?? 0.15)))})`,
        }}
      >
        {/* Top Bar — Mobile Compact + Desktop Rich */}
        <MotionStudioHeader
          onClose={onClose}
          bodyRig={bodyRig}
          speciesOrLabel={speciesOrLabel}
          draftClips={draftClips}
          setSelectedClipId={setSelectedClipId}
          setSelectedKfIdx={setSelectedKfIdx}
          setPlayheadSec={setPlayheadSec}
          playheadRef={playheadRef}
          currentClip={currentClip}
          handleCreateNewClip={handleCreateNewClip}
          handleApplyAndPlayOnStage={handleApplyAndPlayOnStage}
        />

        {/* Responsive Body: single scroll container on mobile (< lg), split two-pane on desktop (lg+) */}
        <div className="flex min-h-0 flex-1 flex-col lg:flex-row overflow-y-auto lg:overflow-hidden divide-y lg:divide-y-0 lg:divide-x divide-slate-200">
          {/* Left / Top Preview Stage + Visual Timeline */}
          <section className="flex w-full lg:w-[45%] flex-col bg-slate-50/70 p-3 sm:p-4 lg:overflow-y-auto shrink-0">
            <div className="space-y-2.5 sm:space-y-3">
              {/* Preview Canvas */}
              <PreviewCanvasPanel
                sourceCanvas={sourceCanvas}
                dragWristSide={dragWristSide}
                canvasRef={canvasRef}
                isPointerDraggingCanvasRef={isPointerDraggingCanvasRef}
                safeKfIdx={safeKfIdx}
                handleCanvasPointer={handleCanvasPointer}
              />

              {/* Clean Transport Row */}
              <TransportControls
                isPlaying={isPlaying}
                setIsPlaying={setIsPlaying}
                playbackSpeed={playbackSpeed}
                setPlaybackSpeed={setPlaybackSpeed}
                setPlayheadSec={setPlayheadSec}
                showBones={showBones}
                setShowBones={setShowBones}
                showGuideLegend={showGuideLegend}
                setShowGuideLegend={setShowGuideLegend}
                playheadRef={playheadRef}
                currentClip={currentClip}
                updateCurrentClip={updateCurrentClip}
              />

              {/* Intuitive Timeline & Keyframe Storyboard */}
              <TimelineStoryboard
                setActiveTab={setActiveTab}
                playheadSec={playheadSec}
                dragWristSide={dragWristSide}
                setDragWristSide={setDragWristSide}
                currentClip={currentClip}
                safeKfIdx={safeKfIdx}
                jumpToKeyframe={jumpToKeyframe}
                handleScrubSec={handleScrubSec}
                handleInsertKeyframeAtPlayhead={handleInsertKeyframeAtPlayhead}
                durationSec={durationSec}
              />
            </div>
          </section>

          {/* Right / Bottom Creation & Debug Workspace */}
          <section className="flex flex-1 flex-col bg-white lg:min-h-0">
            {/* Beginner-Friendly Concise Tab Bar */}
            <StudioTabBar
              draftClips={draftClips}
              activeTab={activeTab}
              setActiveTab={setActiveTab}
            />

            {/* Tab Panels */}
            <div className="flex-1 lg:min-h-0 lg:overflow-y-auto p-3.5 sm:p-4">
              {activeTab === 'ai-prompt' && (
                <div className="space-y-4 divide-y divide-slate-200">
                  {/* Step 1: Write what you want */}
                  <AiPromptStepWrite
                    userSentence={userSentence}
                    setUserSentence={setUserSentence}
                    promptMode={promptMode}
                    setPromptMode={setPromptMode}
                    promptTargetDuration={promptTargetDuration}
                    setPromptTargetDuration={setPromptTargetDuration}
                    promptTargetLoop={promptTargetLoop}
                    setPromptTargetLoop={setPromptTargetLoop}
                    currentClip={currentClip}
                  />

                  {/* Step 2: Copy Prompt — clean button first, collapsible raw text */}
                  <AiPromptStepCopy
                    showRawPrompt={showRawPrompt}
                    setShowRawPrompt={setShowRawPrompt}
                    copiedPrompt={copiedPrompt}
                    generatedPrompt={generatedPrompt}
                    handleCopyPrompt={handleCopyPrompt}
                  />

                  {/* Step 3: Paste Result & Watch */}
                  <AiPromptStepPaste
                    pasteJsonText={pasteJsonText}
                    setPasteJsonText={setPasteJsonText}
                    parseFeedback={parseFeedback}
                    jsonFileInputRef={jsonFileInputRef}
                    handleParseAndImportJson={handleParseAndImportJson}
                    handleUploadJsonFile={handleUploadJsonFile}
                  />
                </div>
              )}

              {activeTab === 'inspector' && currentClip && currentKf && (
                <div className="space-y-4 divide-y divide-slate-200">
                  {/* Beginner Guide + One-Tap Whole Pose */}
                  <InspectorPoseGuide
                    currentClip={currentClip}
                    safeKfIdx={safeKfIdx}
                    updateCurrentClip={updateCurrentClip}
                    handleMirrorArmsOnKeyframe={handleMirrorArmsOnKeyframe}
                    handleApplyWholePosePreset={handleApplyWholePosePreset}
                  />

                  {/* Selected Keyframe Timing */}
                  <KeyframeTimingControls
                    setIsPlaying={setIsPlaying}
                    setPlayheadSec={setPlayheadSec}
                    playheadRef={playheadRef}
                    currentClip={currentClip}
                    safeKfIdx={safeKfIdx}
                    currentKf={currentKf}
                    updateCurrentKeyframe={updateCurrentKeyframe}
                    handleDuplicateKeyframe={handleDuplicateKeyframe}
                    handleDeleteKeyframe={handleDeleteKeyframe}
                  />

                  {/* Body & Head Plain-Chinese Sliders */}
                  <BodyHeadSliders
                    currentKf={currentKf}
                    updateCurrentKeyframe={updateCurrentKeyframe}
                  />

                  {/* Left & Right Arms */}
                  <ArmSliders
                    currentKf={currentKf}
                    updateCurrentKeyframe={updateCurrentKeyframe}
                    handleQuickWristSnap={handleQuickWristSnap}
                  />
                </div>
              )}

              {activeTab === 'library' && (
                <div className="space-y-4 divide-y divide-slate-200">
                  <LibraryClipList
                    mouthStyle={mouthStyle}
                    speciesOrLabel={speciesOrLabel}
                    draftClips={draftClips}
                    selectedClipId={selectedClipId}
                    setSelectedClipId={setSelectedClipId}
                    setSelectedKfIdx={setSelectedKfIdx}
                    setIsPlaying={setIsPlaying}
                    setPlayheadSec={setPlayheadSec}
                    playheadRef={playheadRef}
                    currentClip={currentClip}
                    commitDraftClips={commitDraftClips}
                  />

                  {/* Export / Backup */}
                  <LibraryExportPanel
                    copiedClipJson={copiedClipJson}
                    currentClip={currentClip}
                    handleExportClipJson={handleExportClipJson}
                    handleCopyClipJson={handleCopyClipJson}
                  />
                </div>
              )}
            </div>
          </section>
        </div>

        {/* Sticky Mobile Bottom CTA Bar so mobile users can apply & play effortlessly */}
        <MobileApplyFooter
          onClose={onClose}
          currentClip={currentClip}
          handleApplyAndPlayOnStage={handleApplyAndPlayOnStage}
        />
      </div>
    </div>
  );
};

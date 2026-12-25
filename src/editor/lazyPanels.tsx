// Lazy-loaded panel/modal component registry (code-splitting boundary).
// Split from App.tsx (behaviour-preserving modularization).

import { lazy } from 'react';

export const AnchorOverlay = lazy(() =>
  import('./components/AnchorOverlay').then((m) => ({ default: m.AnchorOverlay }))
);

export const AnchorEditorPanel = lazy(() =>
  import('./components/AnchorEditorPanel').then((m) => ({ default: m.AnchorEditorPanel }))
);

export const MeetPanel = lazy(() =>
  import('./components/MeetPanel').then((m) => ({ default: m.MeetPanel }))
);

export const AvatarProfileStudioModal = lazy(() =>
  import('./components/AvatarProfileStudioModal').then((m) => ({
    default: m.AvatarProfileStudioModal,
  }))
);

export const AvatarStageQuickSwitcherModal = lazy(() =>
  import('./components/AvatarStageQuickSwitcherModal').then((m) => ({
    default: m.AvatarStageQuickSwitcherModal,
  }))
);

export const HandAnchorStudioModal = lazy(() =>
  import('./components/HandAnchorStudioModal').then((m) => ({
    default: m.HandAnchorStudioModal,
  }))
);

export const MotionChoreographyStudioModal = lazy(() =>
  import('./components/MotionChoreographyStudioModal').then((m) => ({
    default: m.MotionChoreographyStudioModal,
  }))
);

export const OralDebugStudio = lazy(() =>
  import('./components/OralDebugStudio').then((m) => ({ default: m.OralDebugStudio }))
);

export const CastTab = lazy(() =>
  import('./panels/CastTab').then((m) => ({ default: m.CastTab }))
);

export const VoiceTab = lazy(() =>
  import('./panels/VoiceTab').then((m) => ({ default: m.VoiceTab }))
);

export const PerformanceTab = lazy(() =>
  import('./panels/PerformanceTab').then((m) => ({ default: m.PerformanceTab }))
);

export const ExportTab = lazy(() =>
  import('./panels/ExportTab').then((m) => ({ default: m.ExportTab }))
);

export const MeetSection = lazy(() =>
  import('./panels/MeetSection').then((m) => ({ default: m.MeetSection }))
);

export const StudioHeader = lazy(() =>
  import('./panels/StudioHeader').then((m) => ({ default: m.StudioHeader }))
);

export const MobileBottomNav = lazy(() =>
  import('./panels/MobileBottomNav').then((m) => ({ default: m.MobileBottomNav }))
);

export const MobileEditorHeader = lazy(() =>
  import('./panels/MobileEditorHeader').then((m) => ({ default: m.MobileEditorHeader }))
);

export const AnchorCanvasHud = lazy(() =>
  import('./panels/AnchorCanvasHud').then((m) => ({ default: m.AnchorCanvasHud }))
);

export const WorkbenchSwitcher = lazy(() =>
  import('./panels/WorkbenchSwitcher').then((m) => ({ default: m.WorkbenchSwitcher }))
);

export const SetupAuthModal = lazy(() =>
  import('./panels/SetupAuthModal').then((m) => ({ default: m.SetupAuthModal }))
);

export const StageTelemetry = lazy(() =>
  import('../player/components/StageTelemetry').then((m) => ({ default: m.StageTelemetry }))
);

export const StageTransport = lazy(() =>
  import('../player/components/StageTransport').then((m) => ({ default: m.StageTransport }))
);

export const GlobalSearchModal = lazy(() =>
  import('./components/GlobalSearchModal').then((m) => ({ default: m.GlobalSearchModal }))
);

export const StickyPreview = lazy(() => import('./components/StickyPreview'));

export const StageMouthEdgeBridge = lazy(() =>
  import('./components/anchor-editor/overlay/StageMouthEdgeBridge').then((m) => ({
    default: m.StageMouthEdgeBridge,
  }))
);

export const HeadMeshMaskPainter = lazy(() =>
  import('./components/HeadMeshMaskPainter').then((m) => ({
    default: m.HeadMeshMaskPainter,
  }))
);

export const ChinProtectMaskPainter = lazy(() =>
  import('./components/ChinProtectMaskPainter').then((m) => ({
    default: m.ChinProtectMaskPainter,
  }))
);

export const HairRegionMaskPainter = lazy(() =>
  import('./components/HairRegionMaskPainter').then((m) => ({
    default: m.HairRegionMaskPainter,
  }))
);

export const NeckRegionMaskPainter = lazy(() =>
  import('./components/NeckRegionMaskPainter').then((m) => ({
    default: m.NeckRegionMaskPainter,
  }))
);

export const ArmRegionMaskPainter = lazy(() =>
  import('./components/ArmRegionMaskPainter').then((m) => ({
    default: m.ArmRegionMaskPainter,
  }))
);

export const EyeIrisMaskPainter = lazy(() =>
  import('./components/EyeIrisMaskPainter').then((m) => ({
    default: m.EyeIrisMaskPainter,
  }))
);

let anchorWorkbenchPreload: Promise<unknown> | null = null;
/** Warm the anchor workbench chunks (panel + overlay) ahead of first open,
 *  e.g. when entering setup mode, so opening feels instant without paying the cost on clean stage launch. */
export function preloadAnchorWorkbench(): void {
  if (anchorWorkbenchPreload) return;
  anchorWorkbenchPreload = Promise.all([
    import('./components/AnchorEditorPanel'),
    import('./components/AnchorOverlay'),
  ]).catch(() => {
    anchorWorkbenchPreload = null;
  });
}

// Lazy-loaded panel/modal component registry (code-splitting boundary).
// Split from App.tsx (behaviour-preserving modularization).

import { lazy, type ComponentType, type LazyExoticComponent } from 'react';
import { SetupAuthModal } from './panels/SetupAuthModal';

/**
 * Resilient lazy loader that retries on transient network/chunk fetch failures
 * before propagating an unhandled dynamic import error to the ErrorBoundary.
 */
function safeLazy<T extends ComponentType<any>>(
  factory: () => Promise<{ default: T }>,
  retries = 3,
  interval = 400
): LazyExoticComponent<T> {
  return lazy(() =>
    new Promise<{ default: T }>((resolve, reject) => {
      const run = (remaining: number) => {
        factory()
          .then(resolve)
          .catch((error) => {
            if (remaining <= 0) {
              reject(error);
              return;
            }
            setTimeout(() => run(remaining - 1), interval);
          });
      };
      run(retries);
    })
  );
}

export const AnchorOverlay = safeLazy(() =>
  import('./components/AnchorOverlay').then((m) => ({ default: m.AnchorOverlay }))
);

export const AnchorEditorPanel = safeLazy(() =>
  import('./components/AnchorEditorPanel').then((m) => ({ default: m.AnchorEditorPanel }))
);

export const MeetPanel = safeLazy(() =>
  import('./components/MeetPanel').then((m) => ({ default: m.MeetPanel }))
);

export const AvatarProfileStudioModal = safeLazy(() =>
  import('./components/AvatarProfileStudioModal').then((m) => ({
    default: m.AvatarProfileStudioModal,
  }))
);

export const AvatarStageQuickSwitcherModal = safeLazy(() =>
  import('./components/AvatarStageQuickSwitcherModal').then((m) => ({
    default: m.AvatarStageQuickSwitcherModal,
  }))
);

export const HandAnchorStudioModal = safeLazy(() =>
  import('./components/HandAnchorStudioModal').then((m) => ({
    default: m.HandAnchorStudioModal,
  }))
);

export const MotionChoreographyStudioModal = safeLazy(() =>
  import('./components/MotionChoreographyStudioModal').then((m) => ({
    default: m.MotionChoreographyStudioModal,
  }))
);

export const OralDebugStudio = safeLazy(() =>
  import('./components/OralDebugStudio').then((m) => ({ default: m.OralDebugStudio }))
);

export const CastTab = safeLazy(() =>
  import('./panels/CastTab').then((m) => ({ default: m.CastTab }))
);

export const VoiceTab = safeLazy(() =>
  import('./panels/VoiceTab').then((m) => ({ default: m.VoiceTab }))
);

export const PerformanceTab = safeLazy(() =>
  import('./panels/PerformanceTab').then((m) => ({ default: m.PerformanceTab }))
);

export const ExportTab = safeLazy(() =>
  import('./panels/ExportTab').then((m) => ({ default: m.ExportTab }))
);

export const MeetSection = safeLazy(() =>
  import('./panels/MeetSection').then((m) => ({ default: m.MeetSection }))
);

export const StudioHeader = safeLazy(() =>
  import('./panels/StudioHeader').then((m) => ({ default: m.StudioHeader }))
);

export const MobileBottomNav = safeLazy(() =>
  import('./panels/MobileBottomNav').then((m) => ({ default: m.MobileBottomNav }))
);

export const MobileEditorHeader = safeLazy(() =>
  import('./panels/MobileEditorHeader').then((m) => ({ default: m.MobileEditorHeader }))
);

export const AnchorCanvasHud = safeLazy(() =>
  import('./panels/AnchorCanvasHud').then((m) => ({ default: m.AnchorCanvasHud }))
);

export const WorkbenchSwitcher = safeLazy(() =>
  import('./panels/WorkbenchSwitcher').then((m) => ({ default: m.WorkbenchSwitcher }))
);

// SetupAuthModal is lightweight (123 lines) and directly exported to eliminate
// any dynamic import fetch failures during setup mode access.
export { SetupAuthModal };

export const StageTelemetry = safeLazy(() =>
  import('../player/components/StageTelemetry').then((m) => ({ default: m.StageTelemetry }))
);

export const StageTransport = safeLazy(() =>
  import('../player/components/StageTransport').then((m) => ({ default: m.StageTransport }))
);

export const GlobalSearchModal = safeLazy(() =>
  import('./components/GlobalSearchModal').then((m) => ({ default: m.GlobalSearchModal }))
);

export const StickyPreview = safeLazy(() => import('./components/StickyPreview'));

export const StageMouthEdgeBridge = safeLazy(() =>
  import('./components/anchor-editor/overlay/StageMouthEdgeBridge').then((m) => ({
    default: m.StageMouthEdgeBridge,
  }))
);

export const HeadMeshMaskPainter = safeLazy(() =>
  import('./components/HeadMeshMaskPainter').then((m) => ({
    default: m.HeadMeshMaskPainter,
  }))
);

export const ChinProtectMaskPainter = safeLazy(() =>
  import('./components/ChinProtectMaskPainter').then((m) => ({
    default: m.ChinProtectMaskPainter,
  }))
);

export const HairRegionMaskPainter = safeLazy(() =>
  import('./components/HairRegionMaskPainter').then((m) => ({
    default: m.HairRegionMaskPainter,
  }))
);

export const NeckRegionMaskPainter = safeLazy(() =>
  import('./components/NeckRegionMaskPainter').then((m) => ({
    default: m.NeckRegionMaskPainter,
  }))
);

export const ArmRegionMaskPainter = safeLazy(() =>
  import('./components/ArmRegionMaskPainter').then((m) => ({
    default: m.ArmRegionMaskPainter,
  }))
);

export const EyeIrisMaskPainter = safeLazy(() =>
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

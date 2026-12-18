// Lazy-loaded panel/modal component registry (code-splitting boundary).
// Split from App.tsx (behaviour-preserving modularization).

import { lazy } from 'react';

export const AnchorOverlay = lazy(() =>
  import('../components/AnchorOverlay').then((m) => ({ default: m.AnchorOverlay }))
);

export const AnchorEditorPanel = lazy(() =>
  import('../components/AnchorEditorPanel').then((m) => ({ default: m.AnchorEditorPanel }))
);

export const MeetPanel = lazy(() =>
  import('../components/MeetPanel').then((m) => ({ default: m.MeetPanel }))
);

export const AvatarProfileStudioModal = lazy(() =>
  import('../components/AvatarProfileStudioModal').then((m) => ({
    default: m.AvatarProfileStudioModal,
  }))
);

export const AvatarStageQuickSwitcherModal = lazy(() =>
  import('../components/AvatarStageQuickSwitcherModal').then((m) => ({
    default: m.AvatarStageQuickSwitcherModal,
  }))
);

export const HandAnchorStudioModal = lazy(() =>
  import('../components/HandAnchorStudioModal').then((m) => ({
    default: m.HandAnchorStudioModal,
  }))
);

export const MotionChoreographyStudioModal = lazy(() =>
  import('../components/MotionChoreographyStudioModal').then((m) => ({
    default: m.MotionChoreographyStudioModal,
  }))
);

export const OralDebugStudio = lazy(() =>
  import('../components/OralDebugStudio').then((m) => ({ default: m.OralDebugStudio }))
);

let anchorWorkbenchPreload: Promise<unknown> | null = null;
/** Warm the anchor workbench chunks (panel + overlay) ahead of first open,
 *  e.g. on idle after first paint or on Edit-Anchors button intent, so
 *  opening feels instant without paying the cost in the initial bundle. */
export function preloadAnchorWorkbench(): void {
  if (anchorWorkbenchPreload) return;
  anchorWorkbenchPreload = Promise.all([
    import('../components/AnchorEditorPanel'),
    import('../components/AnchorOverlay'),
  ]).catch(() => {
    anchorWorkbenchPreload = null;
  });
}

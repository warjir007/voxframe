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

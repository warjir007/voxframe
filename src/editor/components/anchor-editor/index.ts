export type { AnchorEditorPanelProps, AnchorEditorDerived, AnchorEditorRegionProps } from './types';
export { AnchorChips } from './AnchorChips';
export { AnchorNudgePad } from './AnchorNudgePad';
export { AnchorFadeStrip } from './AnchorFadeStrip';
// Per-region modules are code-split: import them from './lazyRegions'
// (React.lazy) so opening the workbench loads only the active region.

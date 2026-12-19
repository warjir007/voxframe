// Single source of truth for studio workbench tabs.
// Previously WorkbenchSwitcher / StudioHeader / MobileBottomNav each kept
// their own copy with inconsistent labels (Cast & Calibration vs Cast &
// Rig vs Cast, 口型与齿舌 vs Oral & Teeth vs Oral, Performance & Rig vs
// Motion...). All three navs now render from this registry; labels are
// unified Chinese: 校准 (calibration) / 口齿舌头 (oral) / 表演 (performance).
import { AudioLines, Film, ImagePlus, SlidersHorizontal, Smile } from 'lucide-react';

export type StudioInspectorTab = 'voice' | 'cast' | 'oral' | 'performance' | 'export';

export interface StudioTabDef {
  id: StudioInspectorTab;
  /** Full label (desktop header / workbench switcher). */
  label: string;
  /** Short label (mobile bottom nav). */
  shortLabel: string;
  icon: typeof AudioLines;
}

export const STUDIO_TABS: StudioTabDef[] = [
  { id: 'voice', label: '声音', shortLabel: '声音', icon: AudioLines },
  { id: 'cast', label: '校准', shortLabel: '校准', icon: ImagePlus },
  { id: 'oral', label: '口齿舌头', shortLabel: '口齿', icon: SlidersHorizontal },
  { id: 'performance', label: '表演', shortLabel: '表演', icon: Smile },
  { id: 'export', label: '导出', shortLabel: '导出', icon: Film },
];

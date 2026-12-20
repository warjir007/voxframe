// Typed composition context. Each state/logic module takes the cumulative
// context of all modules before it (After<Module> types, chained in call
// order) and returns its own declarations; AppContext is the final
// intersection. App creates one ctx object per render, merges module
// returns in order, and passes it to AppShell. This is the transitional
// seam that replaces the former 11k-line App closure; modules can later
// narrow ctx to their own store interfaces without touching call sites.
import type { AfterPanelPointerHandlers } from '../editor/hooks/usePanelPointerHandlers';

export type AppContext = AfterPanelPointerHandlers;

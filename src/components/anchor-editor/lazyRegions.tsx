// Per-region code-splitting for the anchor editor: each body-part module is
// its own chunk, loaded only when its tab is first activated (or preloaded
// on tab hover/touch intent). Opening the workbench therefore downloads the
// shell + core controls + ONE region instead of all nine regions at once.

import { lazy } from 'react';
import type { AnchorOrganTab } from '../../lib/anchorTransforms';

const loadMouth = () => import('./MouthRegion').then((m) => ({ default: m.MouthRegion }));
const loadEyes = () => import('./EyesRegion').then((m) => ({ default: m.EyesRegion }));
const loadBrows = () => import('./BrowsRegion').then((m) => ({ default: m.BrowsRegion }));
const loadFace = () =>
  import('./FaceContourRegion').then((m) => ({ default: m.FaceContourRegion }));
const loadHair = () => import('./HairRegion').then((m) => ({ default: m.HairRegion }));
const loadChin = () => import('./ChinRegion').then((m) => ({ default: m.ChinRegion }));
const loadGlasses = () =>
  import('./GlassesRegion').then((m) => ({ default: m.GlassesRegion }));
const loadBody = () => import('./BodyRegion').then((m) => ({ default: m.BodyRegion }));
const loadHeadTurn = () =>
  import('./HeadTurnRegion').then((m) => ({ default: m.HeadTurnRegion }));

export const MouthRegion = lazy(loadMouth);
export const EyesRegion = lazy(loadEyes);
export const BrowsRegion = lazy(loadBrows);
export const FaceContourRegion = lazy(loadFace);
export const HairRegion = lazy(loadHair);
export const ChinRegion = lazy(loadChin);
export const GlassesRegion = lazy(loadGlasses);
export const BodyRegion = lazy(loadBody);
export const HeadTurnRegion = lazy(loadHeadTurn);

const loaders: Partial<Record<AnchorOrganTab, () => Promise<unknown>>> = {
  mouth: loadMouth,
  eyes: loadEyes,
  eyebrows: loadBrows,
  face: loadFace,
  hair: loadHair,
  chin: loadChin,
  glasses: loadGlasses,
  body: loadBody,
};

const preloaded = new Set<string>();

/** Warm a region chunk on hover/touch intent so tab switches feel instant. */
export function preloadAnchorRegion(tab: AnchorOrganTab): void {
  if (tab === 'all') {
    // 'all' shows mouth/eyes/brows/face/hair; warm those five.
    (['mouth', 'eyes', 'eyebrows', 'face', 'hair'] as AnchorOrganTab[]).forEach(
      preloadAnchorRegion
    );
    return;
  }
  if (preloaded.has(tab)) return;
  preloaded.add(tab);
  loaders[tab]?.().catch(() => preloaded.delete(tab));
}

/** Lightweight skeleton shown while a region chunk loads (mobile-first). */
export function RegionSkeleton() {
  return (
    <div aria-busy="true" aria-label="正在加载" className="space-y-2.5">
      {[0, 1, 2].map((i) => (
        <div
          key={i}
          className="h-11 animate-pulse rounded-xl bg-white/5 motion-reduce:animate-none"
        />
      ))}
    </div>
  );
}

// Shared mutable state (explicit R object, replaces module-level lets).
import type { DecodedMaskCache } from './types';

export const R = {
  _cachedMaskRaster: null as DecodedMaskCache | null,
  _pendingMaskDataUrl: null as string | null,
  _paintedMaskVersion: 0,
};

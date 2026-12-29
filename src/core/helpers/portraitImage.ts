// Load a portrait image element with proper CORS policy (anonymous only for cross-origin HTTP URLs) or null on failure.

export function isCrossOriginHttpUrl(src: string): boolean {
  if (!src) return false;
  const trimmed = src.trim();
  if (!trimmed || trimmed.startsWith('data:') || trimmed.startsWith('blob:')) {
    return false;
  }
  if (typeof window === 'undefined') {
    return /^https?:\/\//i.test(trimmed);
  }
  try {
    const resolved = new URL(trimmed, window.location.href);
    return (
      (resolved.protocol === 'http:' || resolved.protocol === 'https:') &&
      resolved.origin !== window.location.origin
    );
  } catch {
    return false;
  }
}

export function applyImageCorsPolicy(img: HTMLImageElement, src: string): boolean {
  const crossOrigin = isCrossOriginHttpUrl(src);
  if (crossOrigin) {
    img.crossOrigin = 'anonymous';
  } else {
    img.removeAttribute('crossorigin');
  }
  return crossOrigin;
}

export const loadHighResPortraitImage = async (
  src: string
): Promise<HTMLImageElement | null> => {
  if (!src) return null;
  return await new Promise((resolve) => {
    const img = new Image();
    const usedCors = applyImageCorsPolicy(img, src);
    let retriedWithoutCors = false;
    img.onload = () =>
      resolve(img.naturalWidth > 0 && img.naturalHeight > 0 ? img : null);
    img.onerror = () => {
      if (usedCors && !retriedWithoutCors) {
        retriedWithoutCors = true;
        img.removeAttribute('crossorigin');
        img.src = src;
        return;
      }
      resolve(null);
    };
    img.src = src;
  });
};

// Load a portrait image element (CORS-anonymous) or null on failure.
// Split from App.tsx (behaviour-preserving modularization); moved verbatim.

export const loadHighResPortraitImage = async (
    src: string
  ): Promise<HTMLImageElement | null> => {
    if (!src) return null;
    return await new Promise((resolve) => {
      const img = new Image();
      img.crossOrigin = 'anonymous';
      img.onload = () =>
        resolve(img.naturalWidth > 0 && img.naturalHeight > 0 ? img : null);
      img.onerror = () => resolve(null);
      img.src = src;
    });
  };

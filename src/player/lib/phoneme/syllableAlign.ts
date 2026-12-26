/**
 * Splits an audio aperture envelope into exactly `count` syllables, so each
 * Mandarin character can be pinned to its own stretch of sound.
 */
export interface Segment {
  start: number;
  end: number; // exclusive
}

export function findSyllableSegments(env: ArrayLike<number>, fps: number, count: number): Segment[] | null {
  const n = env.length;
  if (count < 1 || n === 0) return null;
  const minLen = Math.max(3, Math.round(fps * 0.07));
  const segs: Segment[] = [];
  for (let i = 0; i < n; ) {
    if (env[i] < 0.06) {
      i++;
      continue;
    }
    let j = i;
    while (j < n && env[j] >= 0.06) j++;
    if (j - i >= 3) segs.push({ start: i, end: j });
    i = j;
  }
  if (segs.length === 0 || segs.length > count) return null;

  // Split at the deepest valley until there is one segment per syllable.
  while (segs.length < count) {
    let best: { seg: number; at: number; score: number } | null = null;
    for (let s = 0; s < segs.length; s++) {
      const { start, end } = segs[s];
      for (let k = start + minLen; k < end - minLen; k++) {
        let left = 0;
        let right = 0;
        for (let a = start; a < k; a++) left = Math.max(left, env[a]);
        for (let b = k + 1; b < end; b++) right = Math.max(right, env[b]);
        const depth = 1 - env[k] / Math.max(1e-6, Math.min(left, right));
        // Prefer deep valleys; among flat stretches prefer splitting long runs.
        const score = depth + 0.0005 * (end - start);
        if (depth > 0.12 && (!best || score > best.score)) best = { seg: s, at: k, score };
      }
    }
    if (!best) return null; // no believable boundary: keep the old estimate
    const { start, end } = segs[best.seg];
    segs.splice(best.seg, 1, { start, end: best.at }, { start: best.at, end });
  }
  return segs;
}

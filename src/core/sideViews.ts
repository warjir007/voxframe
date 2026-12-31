/** Extra-angle photos of the same person, blended onto the sides of the 3D head. */
export type SideSlot = 'left45' | 'right45' | 'left90' | 'right90';

export interface SideView {
  slot: SideSlot;
  dataUrl: string;
  /** MediaPipe 468 points as x,y pairs, normalized 0..1 in that photo. */
  points: number[];
  /** Photo width / height. */
  aspect?: number;
  yawDeg: number;
  aiGenerated: boolean;
}

export const SIDE_SLOTS: { slot: SideSlot; label: string; angle: string }[] = [
  { slot: 'left45', label: '左 45°', angle: '人物向画面左侧转头 45 度' },
  { slot: 'right45', label: '右 45°', angle: '人物向画面右侧转头 45 度' },
  { slot: 'left90', label: '左 90°', angle: '人物向画面左侧转头 90 度（纯侧脸）' },
  { slot: 'right90', label: '右 90°', angle: '人物向画面右侧转头 90 度（纯侧脸）' },
];

export const sidePrompt = (angle: string): string =>
  `基于我上传的这张照片，生成同一个人的另一个角度：${angle}。\n` +
  '只改变头部朝向，保持脸型、五官比例、发型、肤色、妆容、服装、光线一致，表情自然、嘴巴闭合。\n' +
  '相机高度和焦距不变，纯色背景，头部完整不裁切，不美化，不添加任何饰品或文字。';

/** True when the photo mainly shows the cheek on the image's left side. */
export function showsImageLeft(points: number[]): boolean {
  const x = (i: number) => points[i * 2];
  return x(1) > (x(234) + x(454)) / 2;
}

/**
 * Checks an uploaded view. `front` is the portrait's mesh as x,y,z triplets.
 * Only vertical proportions are compared because they survive a head turn.
 */
export function checkSideView(slot: SideSlot, points: number[], yawDeg: number, front: ArrayLike<number>): string[] {
  const problems: string[] = [];
  const want = slot.endsWith('90') ? [65, 110] : [25, 65];
  if (Math.abs(yawDeg) < want[0] || Math.abs(yawDeg) > want[1]) {
    problems.push(`角度约 ${Math.round(Math.abs(yawDeg))}°，需要 ${want[0]}–${want[1]}°`);
  }
  if (showsImageLeft(points) !== slot.startsWith('right')) {
    problems.push('朝向和这个槽位相反');
  }
  const ratio = (y: (i: number) => number) => {
    const eyes = (y(33) + y(263)) / 2;
    return (y(13) - eyes) / Math.max(1e-6, y(152) - eyes);
  };
  if (Math.abs(ratio((i) => points[i * 2 + 1]) - ratio((i) => front[i * 3 + 1])) > 0.08) {
    problems.push('五官比例与原图差异较大，可能不像同一个人');
  }
  return problems;
}

/** One photo per side of the face, preferring the smaller turn (45° over 90°). */
export function pickSideViews(views: SideView[] | undefined): { left?: SideView; right?: SideView } {
  const out: { left?: SideView; right?: SideView } = {};
  for (const v of [...(views ?? [])].sort((a, b) => Math.abs(a.yawDeg) - Math.abs(b.yawDeg))) {
    if (v.points.length < 936) continue;
    const side = showsImageLeft(v.points) ? 'left' : 'right';
    out[side] ??= v;
  }
  return out;
}

/** Drops malformed entries from saved or imported avatar data. */
export function cleanSideViews(value: unknown): SideView[] {
  if (!Array.isArray(value)) return [];
  return value.filter(
    (v): v is SideView =>
      Boolean(v) &&
      SIDE_SLOTS.some((s) => s.slot === v.slot) &&
      typeof v.dataUrl === 'string' &&
      v.dataUrl.startsWith('data:image/') &&
      Array.isArray(v.points) &&
      v.points.length === 936 &&
      v.points.every((n: unknown) => Number.isFinite(n)) &&
      Number.isFinite(v.yawDeg)
  );
}

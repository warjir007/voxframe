/**
 * User-selectable way to put the 2D portrait face onto the 3D head.
 *
 * - `projection`: landmark texture projection — the live portrait is painted
 *   into the model's own head materials (projectFace), patch mesh hidden.
 * - `anchor-mesh`: direct reuse of the anchor editor's head renderer
 *   (renderHeadFaceMesh3D) — same full-head dome geometry incl. hair/ears,
 *   same mask/pivot/pose budget, shown as a head plate on the 3D body.
 *   Front view is pixel-consistent with the anchor editor; it is 2.5D, so
 *   orbiting to the side/back reveals the flat plate.
 */
export type FaceFitMode = 'projection' | 'anchor-mesh';

export const FACE_FIT_MODE_STORAGE_KEY = 'voxframe.avatar3d.faceFitMode';

export function parseFaceFitMode(raw: string | null | undefined): FaceFitMode {
  return raw === 'anchor-mesh' ? 'anchor-mesh' : 'projection';
}

export function loadFaceFitMode(): FaceFitMode {
  try {
    return parseFaceFitMode(window.localStorage.getItem(FACE_FIT_MODE_STORAGE_KEY));
  } catch {
    return 'projection';
  }
}

export function saveFaceFitMode(mode: FaceFitMode): void {
  try {
    window.localStorage.setItem(FACE_FIT_MODE_STORAGE_KEY, mode);
  } catch { /* private mode: choice just won't persist */ }
}

/** Anchor-mesh needs the autofit 468-point mesh saved by the anchor editor. */
export function hasAnchorMesh(verts: number[] | undefined | null): boolean {
  return Array.isArray(verts) && verts.length === 468 * 3
    && verts.every((n) => Number.isFinite(n));
}

/** Mode actually rendered: anchor-mesh falls back to projection without a mesh. */
export function effectiveFaceFitMode(
  chosen: FaceFitMode,
  verts: number[] | undefined | null,
): FaceFitMode {
  return chosen === 'anchor-mesh' && !hasAnchorMesh(verts) ? 'projection' : chosen;
}

export function faceFitModeNote(mode: FaceFitMode, verts: number[] | undefined | null): string {
  if (!hasAnchorMesh(verts)) {
    return '还没有锚点 3D 网格：先到编辑锚点 → 转头/3D 头部运行 MediaPipe 自动拟合（facemesh），再回来选「锚点编辑渲染器」。';
  }
  return mode === 'anchor-mesh'
    ? '锚点编辑渲染器：直接复用锚点编辑的 3D 网格渲染（整头含头发耳朵、转头效果与锚点里一致），眨眼/口型/表情与主图同步。2.5D：拖到侧面/背面会看到平面头牌。'
    : '地标投影：把实时人像按地标对齐投进模型头部材质，眨眼/口型/表情与主图同步。';
}

/**
 * User-selectable way to put the 2D portrait face onto the 3D head.
 *
 * - `projection`: landmark texture projection — the live portrait is painted
 *   into the model's own head materials (projectFace), patch mesh hidden.
 * - `anchor-mesh`: direct reuse of the anchor editor's head renderer
 *   (renderHeadFaceMesh3D) — same full-head dome geometry incl. hair/ears,
 *   same mask/pivot/pose budget, as a real 3D mesh on the body (default).
 */
export type FaceFitMode = 'projection' | 'anchor-mesh';

export const FACE_FIT_MODE_STORAGE_KEY = 'voxframe.avatar3d.faceFitMode';

export function parseFaceFitMode(raw: string | null | undefined): FaceFitMode {
  return raw === 'projection' ? 'projection' : 'anchor-mesh';
}

export function loadFaceFitMode(): FaceFitMode {
  try {
    return parseFaceFitMode(window.localStorage.getItem(FACE_FIT_MODE_STORAGE_KEY));
  } catch {
    return 'anchor-mesh';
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
    ? '锚点编辑网格：和锚点编辑里转头同一套 468 点 3D 网格、支点和旋转，眨眼/口型/表情与主图同步。单张正面照没有后脑贴图，后脑用纯色补齐。'
    : '地标投影：把实时人像按地标对齐投进模型头部材质，眨眼/口型/表情与主图同步。';
}

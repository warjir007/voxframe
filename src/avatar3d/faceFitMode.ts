/**
 * User-selectable way to put the 2D portrait face onto the 3D head.
 *
 * - `projection`: landmark texture projection — the live portrait is painted
 *   into the model's own head materials (projectFace), patch mesh hidden.
 * - `anchor-mesh`: the anchor editor's 3D mesh routine — the saved 468-point
 *   facemesh (headSphere.meshData.verts + FACE_MESH_TRIANGLES, 4x subdivided,
 *   feather skirt, relief from the mesh Z / meshDepthScale, jaw Z-recession)
 *   is shown as its own shell on the head, textured by the same live portrait
 *   canvas, so blink / mouth / expression mirror the main image identically.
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
    return '还没有锚点 3D 网格：先到编辑锚点 → 转头/3D 头部运行 MediaPipe 自动拟合（facemesh），再回来选「锚点3D网格」。';
  }
  return mode === 'anchor-mesh'
    ? '锚点3D网格：用锚点编辑里保存的 468 点网格套路贴脸（网格浮雕+羽化裙边），眨眼/口型/表情与主图同步。'
    : '地标投影：把实时人像按地标对齐投进模型头部材质，眨眼/口型/表情与主图同步。';
}

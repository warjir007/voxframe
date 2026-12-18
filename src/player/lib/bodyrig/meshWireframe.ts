// Body mesh wireframe debug overlay.
// Split verbatim from mesh.ts (behaviour-preserving modularization).
import { BodyRigState } from '../../../core/types';
import { BodySegRigCache, SolvedArmPose } from './types';

export function renderBodyMeshWireframeOverlay(
  ctx: CanvasRenderingContext2D,
  bodyRig: BodyRigState,
  solvedBody: { left: SolvedArmPose; right: SolvedArmPose },
  cache: BodySegRigCache,
  canAnimateBody: boolean
): void {
  const drawSide = (side: 'left' | 'right') => {
    const sideCache = side === 'left' ? cache.leftArm : cache.rightArm;
    if (!sideCache) return;
    const armVis =
      side === 'left' ? bodyRig.partVisibility.leftArm : bodyRig.partVisibility.rightArm;
    if (!armVis) return;
    const handVis =
      side === 'left' ? bodyRig.partVisibility.leftHand : bodyRig.partVisibility.rightHand;
    const solved = side === 'left' ? solvedBody.left : solvedBody.right;
    const useDeformed = canAnimateBody && solved.displacementMag > 0.2;

    if (cache.bindingMode === 'unified-mesh' && sideCache.meshGrid) {
      const mg = sideCache.meshGrid;
      const coords = useDeformed ? mg.deformedCoords : mg.restCoords;
      const indices = mg.indices;
      const activeTris = mg.activeTriangles;
      ctx.save();
      ctx.strokeStyle = 'rgba(251, 113, 133, 0.56)';
      ctx.lineWidth = 0.85;
      ctx.beginPath();
      for (let t = 0; t < activeTris.length; t++) {
        const triIdx = activeTris[t];
        const i0 = indices[triIdx * 3];
        const i1 = indices[triIdx * 3 + 1];
        const i2 = indices[triIdx * 3 + 2];
        const x0 = coords[i0 * 2];
        const y0 = coords[i0 * 2 + 1];
        const x1 = coords[i1 * 2];
        const y1 = coords[i1 * 2 + 1];
        const x2 = coords[i2 * 2];
        const y2 = coords[i2 * 2 + 1];
        ctx.moveTo(x0, y0);
        ctx.lineTo(x1, y1);
        ctx.lineTo(x2, y2);
        ctx.lineTo(x0, y0);
      }
      ctx.stroke();
      ctx.restore();
    }

    if (handVis && sideCache.handSubMesh && sideCache.handSubMesh.fingerStrips.length > 0) {
      const strips = sideCache.handSubMesh.fingerStrips;
      ctx.save();
      ctx.strokeStyle = 'rgba(56, 189, 248, 0.68)';
      ctx.lineWidth = 0.85;
      ctx.beginPath();
      for (let si = 0; si < strips.length; si++) {
        const strip = strips[si];
        const coords = useDeformed ? strip.deformedCoords : strip.restCoords;
        const indices = strip.indices;
        const activeTris = strip.activeTriangles;
        for (let t = 0; t < activeTris.length; t++) {
          const triIdx = activeTris[t];
          const i0 = indices[triIdx * 3];
          const i1 = indices[triIdx * 3 + 1];
          const i2 = indices[triIdx * 3 + 2];
          const x0 = coords[i0 * 2];
          const y0 = coords[i0 * 2 + 1];
          const x1 = coords[i1 * 2];
          const y1 = coords[i1 * 2 + 1];
          const x2 = coords[i2 * 2];
          const y2 = coords[i2 * 2 + 1];
          ctx.moveTo(x0, y0);
          ctx.lineTo(x1, y1);
          ctx.lineTo(x2, y2);
          ctx.lineTo(x0, y0);
        }
      }
      ctx.stroke();
      ctx.restore();
    }
  };

  drawSide('left');
  drawSide('right');
}

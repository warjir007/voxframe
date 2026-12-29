// Body mesh wireframe debug overlay.
// Split verbatim from mesh.ts (behaviour-preserving modularization).
import { BodyRigState } from '../../../core/types';
import { SCALE } from './core';
import { BodySegRigCache, SolvedArmPose } from './types';

export type MuscleBoneGroup = 'torso' | 'upper' | 'forearm' | 'hand' | 'all';

export interface BodyJointMuscleTarget {
  side: 'left' | 'right' | 'both' | null;
  bone: MuscleBoneGroup;
  labelZh: string;
  color: string;
  descZh: string;
}

export const MUSCLE_BONE_PALETTE: Record<
  'torso' | 'upper' | 'forearm' | 'hand',
  { hex: string; fill: string; softFill: string; stroke: string; labelZh: string }
> = {
  torso: {
    hex: '#818cf8',
    fill: 'rgba(129, 140, 248, 0.28)',
    softFill: 'rgba(129, 140, 248, 0.44)',
    stroke: 'rgba(129, 140, 248, 0.72)',
    labelZh: '躯干锁定区',
  },
  upper: {
    hex: '#06b6d4',
    fill: 'rgba(6, 182, 212, 0.26)',
    softFill: 'rgba(6, 182, 212, 0.44)',
    stroke: 'rgba(34, 211, 238, 0.78)',
    labelZh: '上臂肌群',
  },
  forearm: {
    hex: '#10b981',
    fill: 'rgba(16, 185, 129, 0.26)',
    softFill: 'rgba(16, 185, 129, 0.44)',
    stroke: 'rgba(52, 211, 153, 0.80)',
    labelZh: '前臂肌群',
  },
  hand: {
    hex: '#f59e0b',
    fill: 'rgba(245, 158, 11, 0.28)',
    softFill: 'rgba(245, 158, 11, 0.46)',
    stroke: 'rgba(251, 191, 36, 0.85)',
    labelZh: '手腕手掌指群',
  },
};

function hasValidDeformedCoords(coords: Float32Array, vertexCount: number): boolean {
  if (!coords || coords.length < vertexCount * 2 || vertexCount <= 0) return false;
  const probeCount = Math.min(vertexCount, 12);
  for (let i = 0; i < probeCount; i++) {
    const idx = Math.floor((i * vertexCount) / probeCount);
    if (coords[idx * 2] !== 0 || coords[idx * 2 + 1] !== 0) return true;
  }
  return false;
}

export function resolveBodyJointMuscleTarget(
  jointId: string | null | undefined
): BodyJointMuscleTarget | null {
  if (!jointId) return null;
  const isLeft =
    jointId.startsWith('l-') || jointId === 'ik-left' || jointId.startsWith('leftArm-');
  const isRight =
    jointId.startsWith('r-') || jointId === 'ik-right' || jointId.startsWith('rightArm-');
  const side: 'left' | 'right' | 'both' | null = isLeft ? 'left' : isRight ? 'right' : 'both';
  const sideText = isLeft ? '左侧' : isRight ? '右侧' : '躯干';

  if (jointId === 'neck' || jointId === 'chest' || jointId === 'pelvis') {
    return {
      side: 'both',
      bone: 'torso',
      labelZh: '躯干锁定保护区',
      color: MUSCLE_BONE_PALETTE.torso.hex,
      descZh: '紫靛色区域为躯干锁定骨骼与权重，抬手/弯肘时衣领和躯干保持静止防拉扯',
    };
  }
  if (
    jointId === 'l-armpit' ||
    jointId === 'r-armpit' ||
    jointId === 'l-shoulder-top' ||
    jointId === 'r-shoulder-top'
  ) {
    return {
      side,
      bone: 'torso',
      labelZh: `${sideText}肩腋过渡保护区`,
      color: MUSCLE_BONE_PALETTE.torso.hex,
      descZh: '紫靛色区域界定手臂与躯干的分界保护带，避免抬手时腋下或肩袖撕裂',
    };
  }
  if (jointId === 'l-shoulder' || jointId === 'r-shoulder') {
    return {
      side,
      bone: 'upper',
      labelZh: `${sideText}肩关节 → 驱动上臂肌群`,
      color: MUSCLE_BONE_PALETTE.upper.hex,
      descZh: '青色高亮区域为肩关节直接驱动旋转的大臂/三角肌区域，带动整条手臂摆动',
    };
  }
  if (jointId === 'l-elbow' || jointId === 'r-elbow') {
    return {
      side,
      bone: 'forearm',
      labelZh: `${sideText}肘关节 → 驱动前臂肌群`,
      color: MUSCLE_BONE_PALETTE.forearm.hex,
      descZh: '翠绿色高亮区域为肘关节屈伸带动的前臂肌肉群，拖动肘部可测试自然弯折',
    };
  }
  if (
    jointId === 'l-wrist' ||
    jointId === 'r-wrist' ||
    jointId === 'l-palm' ||
    jointId === 'r-palm' ||
    jointId === 'ik-left' ||
    jointId === 'ik-right' ||
    jointId.startsWith('leftArm-') ||
    jointId.startsWith('rightArm-')
  ) {
    return {
      side,
      bone: 'hand',
      labelZh: `${sideText}腕/手掌 → 驱动手掌与手指`,
      color: MUSCLE_BONE_PALETTE.hand.hex,
      descZh: '琥珀色高亮区域为腕关节及手指子网格带动的掌指肌群，支持拖拽联动全臂姿态',
    };
  }
  if (
    jointId.endsWith('-hip') ||
    jointId.endsWith('-knee') ||
    jointId.endsWith('-ankle') ||
    jointId.endsWith('-foot')
  ) {
    return {
      side,
      bone: 'torso',
      labelZh: `${sideText}下肢参考关节`,
      color: '#34d399',
      descZh: '下肢定位参考节点（用于全身姿态对齐与重心参考）',
    };
  }
  return null;
}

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

    if (
      (cache.bindingMode === 'unified-mesh' || cache.bindingMode === 'rig-v2') &&
      sideCache.meshGrid
    ) {
      const mg = sideCache.meshGrid;
      const coords =
        useDeformed && hasValidDeformedCoords(mg.deformedCoords, mg.vertexCount)
          ? mg.deformedCoords
          : mg.restCoords;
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
        const coords =
          useDeformed && hasValidDeformedCoords(strip.deformedCoords, strip.vertexCount)
            ? strip.deformedCoords
            : strip.restCoords;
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

function strokeCapsuleEnvelope(
  ctx: CanvasRenderingContext2D,
  ax: number,
  ay: number,
  bx: number,
  by: number,
  radius: number,
  fillStyle: string,
  strokeStyle: string,
  lineWidth: number
): void {
  const dx = bx - ax;
  const dy = by - ay;
  const len = Math.hypot(dx, dy);
  const r = Math.max(8, radius);
  ctx.save();
  ctx.fillStyle = fillStyle;
  ctx.strokeStyle = strokeStyle;
  ctx.lineWidth = lineWidth;
  ctx.beginPath();
  if (len < 1e-3) {
    ctx.arc(ax, ay, r, 0, Math.PI * 2);
  } else {
    const ang = Math.atan2(dy, dx);
    ctx.arc(ax, ay, r, ang + Math.PI * 0.5, ang - Math.PI * 0.5);
    ctx.arc(bx, by, r, ang - Math.PI * 0.5, ang + Math.PI * 0.5);
    ctx.closePath();
  }
  ctx.fill();
  ctx.stroke();
  ctx.restore();
}

/**
 * Visualize per-joint bound skinning muscles directly on the stage canvas
 * while editing body anchors (0 overhead during live lip-sync).
 */
export function renderBodyMuscleBindingOverlay(
  ctx: CanvasRenderingContext2D,
  bodyRig: BodyRigState,
  solvedBody: { left: SolvedArmPose; right: SolvedArmPose },
  cache: BodySegRigCache,
  canAnimateBody: boolean,
  activeJointId: string | null = null
): void {
  const size = cache.size;
  const target = resolveBodyJointMuscleTarget(activeJointId);
  const boneKeys: Array<'torso' | 'upper' | 'forearm' | 'hand'> = [
    'torso',
    'upper',
    'forearm',
    'hand',
  ];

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
    const sideFocused =
      !target || !target.side || target.side === 'both' || target.side === side;

    if (sideCache.torsoPolyPx && sideCache.torsoPolyPx.length >= 3) {
      const torsoFocused = sideFocused && (!target || target.bone === 'torso' || target.bone === 'all');
      ctx.save();
      ctx.beginPath();
      ctx.moveTo(sideCache.torsoPolyPx[0].x, sideCache.torsoPolyPx[0].y);
      for (let i = 1; i < sideCache.torsoPolyPx.length; i++) {
        ctx.lineTo(sideCache.torsoPolyPx[i].x, sideCache.torsoPolyPx[i].y);
      }
      ctx.closePath();
      ctx.fillStyle = torsoFocused
        ? target?.bone === 'torso'
          ? 'rgba(129, 140, 248, 0.24)'
          : 'rgba(129, 140, 248, 0.10)'
        : 'rgba(129, 140, 248, 0.04)';
      ctx.fill();
      ctx.setLineDash([6, 4]);
      ctx.strokeStyle = torsoFocused
        ? target?.bone === 'torso'
          ? 'rgba(165, 180, 252, 0.92)'
          : 'rgba(129, 140, 248, 0.52)'
        : 'rgba(129, 140, 248, 0.18)';
      ctx.lineWidth = target?.bone === 'torso' && torsoFocused ? 1.8 : 1.1;
      ctx.stroke();
      ctx.restore();
    }

    if (
      (cache.bindingMode === 'unified-mesh' || cache.bindingMode === 'rig-v2') &&
      sideCache.meshGrid
    ) {
      const mg = sideCache.meshGrid;
      const coords =
        useDeformed && hasValidDeformedCoords(mg.deformedCoords, mg.vertexCount)
          ? mg.deformedCoords
          : mg.restCoords;
      const indices = mg.indices;
      const wts = mg.weights;
      const activeTris = mg.activeTriangles;
      const triBins: [number[], number[], number[], number[]] = [[], [], [], []];
      const featherTris: number[] = [];
      const targetBoneIdx =
        target && target.bone !== 'all' ? boneKeys.indexOf(target.bone) : -1;

      for (let t = 0; t < activeTris.length; t++) {
        const triIdx = activeTris[t];
        const i0 = indices[triIdx * 3];
        const i1 = indices[triIdx * 3 + 1];
        const i2 = indices[triIdx * 3 + 2];
        const w0 = (wts[i0 * 4] + wts[i1 * 4] + wts[i2 * 4]) / 3;
        const w1 = (wts[i0 * 4 + 1] + wts[i1 * 4 + 1] + wts[i2 * 4 + 1]) / 3;
        const w2 = (wts[i0 * 4 + 2] + wts[i1 * 4 + 2] + wts[i2 * 4 + 2]) / 3;
        const w3 = (wts[i0 * 4 + 3] + wts[i1 * 4 + 3] + wts[i2 * 4 + 3]) / 3;

        let dom = 0;
        let maxW = w0;
        if (w1 > maxW) {
          maxW = w1;
          dom = 1;
        }
        if (w2 > maxW) {
          maxW = w2;
          dom = 2;
        }
        if (w3 > maxW) {
          dom = 3;
        }
        triBins[dom].push(triIdx);

        if (sideFocused && targetBoneIdx >= 0 && dom !== targetBoneIdx) {
          const targetW =
            targetBoneIdx === 0 ? w0 : targetBoneIdx === 1 ? w1 : targetBoneIdx === 2 ? w2 : w3;
          if (targetW >= 0.14) {
            featherTris.push(triIdx);
          }
        }
      }

      const traceTriangles = (triList: number[]) => {
        ctx.beginPath();
        for (let k = 0; k < triList.length; k++) {
          const triIdx = triList[k];
          const i0 = indices[triIdx * 3];
          const i1 = indices[triIdx * 3 + 1];
          const i2 = indices[triIdx * 3 + 2];
          ctx.moveTo(coords[i0 * 2], coords[i0 * 2 + 1]);
          ctx.lineTo(coords[i1 * 2], coords[i1 * 2 + 1]);
          ctx.lineTo(coords[i2 * 2], coords[i2 * 2 + 1]);
          ctx.closePath();
        }
      };

      // Draw dimmed buckets first, focused bucket last so highlight borders stay crisp
      const drawOrder =
        targetBoneIdx >= 0
          ? [...[0, 1, 2, 3].filter((b) => b !== targetBoneIdx), targetBoneIdx]
          : [0, 1, 2, 3];

      for (const bIdx of drawOrder) {
        const list = triBins[bIdx];
        if (list.length === 0) continue;
        const pal = MUSCLE_BONE_PALETTE[boneKeys[bIdx]];
        const isHighlighted = sideFocused && (targetBoneIdx === -1 || targetBoneIdx === bIdx);
        const isExactTarget = sideFocused && targetBoneIdx === bIdx;

        ctx.save();
        traceTriangles(list);
        ctx.globalAlpha = !sideFocused ? 0.2 : isExactTarget ? 1.0 : isHighlighted ? 0.72 : 0.26;
        ctx.fillStyle = isExactTarget ? pal.softFill : pal.fill;
        ctx.fill();
        ctx.strokeStyle = pal.stroke;
        ctx.lineWidth = isExactTarget ? 1.15 : 0.65;
        ctx.stroke();
        ctx.restore();
      }

      if (featherTris.length > 0 && targetBoneIdx >= 0) {
        const pal = MUSCLE_BONE_PALETTE[boneKeys[targetBoneIdx]];
        ctx.save();
        traceTriangles(featherTris);
        ctx.globalAlpha = 0.55;
        ctx.fillStyle = pal.fill;
        ctx.fill();
        ctx.restore();
      }
    } else {
      // Fallback capsule envelopes for layered-rigid or unbuilt mesh
      const restArm = side === 'left' ? bodyRig.anchors.leftArm : bodyRig.anchors.rightArm;
      const toCanvas = (pt: { x: number; y: number }) => ({
        x: (pt.x / SCALE) * size,
        y: (pt.y / SCALE) * size,
      });
      const sPt = useDeformed ? toCanvas(solved.shoulder) : toCanvas(restArm.shoulder);
      const ePt = useDeformed ? toCanvas(solved.elbow) : toCanvas(restArm.elbow);
      const wPt = useDeformed ? toCanvas(solved.wrist) : toCanvas(restArm.wrist);
      const pPt = useDeformed
        ? toCanvas(solved.palmCenter)
        : toCanvas(restArm.palmCenter ?? restArm.wrist);
      const rUpper = Math.max(14, ((restArm.upperArmWidth ?? 34) / SCALE) * size * 0.72);
      const rFore = Math.max(12, ((restArm.forearmWidth ?? 28) / SCALE) * size * 0.72);
      const rHand = Math.max(14, ((restArm.handRadius ?? 28) / SCALE) * size * 0.75);

      const drawCap = (
        boneKey: 'upper' | 'forearm' | 'hand',
        ax: number,
        ay: number,
        bx: number,
        by: number,
        r: number
      ) => {
        const pal = MUSCLE_BONE_PALETTE[boneKey];
        const exact = sideFocused && target?.bone === boneKey;
        const active = sideFocused && (!target || target.bone === 'all' || target.bone === boneKey);
        ctx.save();
        ctx.globalAlpha = !sideFocused ? 0.18 : exact ? 1.0 : active ? 0.75 : 0.25;
        strokeCapsuleEnvelope(
          ctx,
          ax,
          ay,
          bx,
          by,
          r,
          exact ? pal.softFill : pal.fill,
          pal.stroke,
          exact ? 2.0 : 1.2
        );
        ctx.restore();
      };

      drawCap('upper', sPt.x, sPt.y, ePt.x, ePt.y, rUpper);
      drawCap('forearm', ePt.x, ePt.y, wPt.x, wPt.y, rFore);
      if (handVis) {
        drawCap('hand', wPt.x, wPt.y, pPt.x, pPt.y, rHand);
      }
    }

    if (handVis && sideCache.handSubMesh && sideCache.handSubMesh.fingerStrips.length > 0) {
      const strips = sideCache.handSubMesh.fingerStrips;
      const handFocused = sideFocused && (!target || target.bone === 'hand' || target.bone === 'all');
      const exactHand = sideFocused && target?.bone === 'hand';
      const pal = MUSCLE_BONE_PALETTE.hand;
      ctx.save();
      ctx.globalAlpha = !sideFocused ? 0.18 : exactHand ? 1.0 : handFocused ? 0.78 : 0.22;
      ctx.fillStyle = exactHand ? pal.softFill : pal.fill;
      ctx.strokeStyle = pal.stroke;
      ctx.lineWidth = exactHand ? 1.15 : 0.75;
      ctx.beginPath();
      for (let si = 0; si < strips.length; si++) {
        const strip = strips[si];
        const coords =
          useDeformed && hasValidDeformedCoords(strip.deformedCoords, strip.vertexCount)
            ? strip.deformedCoords
            : strip.restCoords;
        const indices = strip.indices;
        const activeTris = strip.activeTriangles;
        for (let t = 0; t < activeTris.length; t++) {
          const triIdx = activeTris[t];
          const i0 = indices[triIdx * 3];
          const i1 = indices[triIdx * 3 + 1];
          const i2 = indices[triIdx * 3 + 2];
          ctx.moveTo(coords[i0 * 2], coords[i0 * 2 + 1]);
          ctx.lineTo(coords[i1 * 2], coords[i1 * 2 + 1]);
          ctx.lineTo(coords[i2 * 2], coords[i2 * 2 + 1]);
          ctx.closePath();
        }
      }
      ctx.fill();
      ctx.stroke();
      ctx.restore();
    }
  };

  drawSide('left');
  drawSide('right');
}

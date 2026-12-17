import React, { useMemo, useState } from 'react';
import {
  ArrowLeft,
  ArrowRight,
  CopyCheck,
  Eye,
  EyeOff,
  Play,
  Plus,
  RotateCcw,
  Square,
  Trash2,
} from 'lucide-react';
import type {
  DentalArchConfig,
  GumStyle,
  MouthExpressiveConfig,
  MouthStyle,
  OralCavityStyle,
  TongueMotionPresetId,
  TongueShapeConfig,
  TongueStyle,
  ToothSpec,
  ToothType,
  VisemeTuningEntry,
  VisemeTuningId,
} from '../types';
import {
  DEFAULT_BIG_LAUGH_CONFIG,
  DEFAULT_O_PUCKER_CONFIG,
  DEFAULT_VISEME_TUNING_ENTRY,
  VISEME_TUNING_IDS,
} from '../lib/anchorStorage';
import {
  createDefaultTongueShapeConfig,
  createDentalPreset,
  getBaseToothWeights,
  getTongueShapeConfigFast,
  makeDefaultTooth,
  ORAL_APPEARANCE_PRESETS,
  resolveOralPaletteFast,
  TONGUE_MOTION_PRESETS,
  type DentalPresetId,
} from '../lib/dentalConfig';

import {
  DEFAULT_ORAL_DEBUG_POSE,
  MOUTH_STYLE_OPTIONS,
  ORAL_VISEME_PRESETS,
  type OralDebugPoseParams,
} from '../lib/oralPresets';
export {
  DEFAULT_ORAL_DEBUG_POSE,
  MOUTH_STYLE_OPTIONS,
  ORAL_VISEME_PRESETS,
  type OralDebugPoseParams,
};

const DENTAL_PRESET_BUTTONS: ReadonlyArray<{ id: DentalPresetId; label: string }> = [
  { id: 'standard', label: '标准齐齿' },
  { id: 'vampire', label: '吸血鬼双尖牙' },
  { id: 'anime-fang', label: '俏皮单虎牙' },
  { id: 'predator', label: '猛兽全尖牙' },
  { id: 'bunny', label: '萌系兔牙' },
  { id: 'gap', label: '搞怪缺牙' },
  { id: 'gold', label: '潮酷镶金牙' },
];

const GUM_STYLE_OPTIONS: ReadonlyArray<{ id: GumStyle; label: string }> = [
  { id: 'natural', label: '自然立体' },
  { id: 'plump', label: '饱满圆润' },
  { id: 'minimal', label: '极简细龈' },
  { id: 'dark-anime', label: '暗黑二次元' },
  { id: 'cartoon', label: '卡通扁平' },
];

const CAVITY_STYLE_OPTIONS: ReadonlyArray<{ id: OralCavityStyle; label: string }> = [
  { id: 'natural-depth', label: '自然深邃' },
  { id: 'anime-cel', label: '赛璐璐' },
  { id: 'shadowed', label: '暗影深腔' },
  { id: 'warm-glow', label: '柔光透红' },
];

const TONGUE_STYLE_OPTIONS: ReadonlyArray<{ id: TongueStyle; label: string }> = [
  { id: 'anatomical', label: '仿真三维' },
  { id: 'anime-flat', label: '二次元平涂' },
  { id: 'cute-round', label: 'Q萌圆润' },
  { id: 'pointed', label: '魅惑尖舌' },
  { id: 'heart', label: '萌系心形' },
  { id: 'forked', label: '魅影分叉' },
  { id: 'cat-rough', label: '猫咪倒刺' },
];

const GUM_SWATCHES = ['#9e3545', '#d46b7e', '#6e1e2c', '#4b2848', '#2d6b5e', '#c9384b'];
const CAVITY_SWATCHES = ['#26080d', '#45151e', '#5c1a2c', '#14080e', '#2c123c', '#112b25'];
const TONGUE_SWATCHES = ['#d6747e', '#ef8396', '#b83f5b', '#8f4898', '#489678', '#6998c9'];


const TOOTH_TYPE_OPTIONS: ReadonlyArray<{
  id: ToothType;
  label: string;
  shortLabel: string;
}> = [
  { id: 'normal', label: '普通牙', shortLabel: '普通' },
  { id: 'fang', label: '长尖牙', shortLabel: '尖牙' },
  { id: 'snaggle', label: '虎牙/斜尖', shortLabel: '虎牙' },
  { id: 'round', label: '圆润兔牙', shortLabel: '圆牙' },
  { id: 'flat', label: '齐平方牙', shortLabel: '方牙' },
  { id: 'gold', label: '镶金牙', shortLabel: '金牙' },
  { id: 'missing', label: '缺牙/空位', shortLabel: '缺牙' },
];

function buildToothSvgPath(
  cx: number,
  gumY: number,
  w: number,
  h: number,
  isUpper: boolean,
  tooth: ToothSpec
): string {
  const dir = isUpper ? 1 : -1;
  const hw = w * 0.48;
  const tipY = gumY + dir * h;
  const point = Math.max(0, Math.min(1, tooth.pointiness));

  if (tooth.type === 'fang' || tooth.type === 'snaggle' || point > 0.6) {
    const neckY = gumY + dir * h * 0.24;
    const shoulder = hw * (0.94 - point * 0.2);
    const tipX = cx + (tooth.type === 'snaggle' ? (tooth.tiltDeg >= 0 ? hw * 0.16 : -hw * 0.16) : 0);
    return [
      `M ${(cx - hw).toFixed(1)} ${gumY.toFixed(1)}`,
      `L ${(cx - shoulder).toFixed(1)} ${neckY.toFixed(1)}`,
      `Q ${(cx - hw * 0.35).toFixed(1)} ${(gumY + dir * h * 0.72).toFixed(1)} ${tipX.toFixed(1)} ${tipY.toFixed(1)}`,
      `Q ${(cx + hw * 0.35).toFixed(1)} ${(gumY + dir * h * 0.72).toFixed(1)} ${(cx + shoulder).toFixed(1)} ${neckY.toFixed(1)}`,
      `L ${(cx + hw).toFixed(1)} ${gumY.toFixed(1)} Z`,
    ].join(' ');
  }

  if (tooth.type === 'round') {
    const ctrlY = tipY + dir * h * 0.14;
    return [
      `M ${(cx - hw).toFixed(1)} ${gumY.toFixed(1)}`,
      `L ${(cx - hw * 0.94).toFixed(1)} ${(gumY + dir * h * 0.56).toFixed(1)}`,
      `Q ${(cx - hw * 0.88).toFixed(1)} ${ctrlY.toFixed(1)} ${cx.toFixed(1)} ${tipY.toFixed(1)}`,
      `Q ${(cx + hw * 0.88).toFixed(1)} ${ctrlY.toFixed(1)} ${(cx + hw * 0.94).toFixed(1)} ${(gumY + dir * h * 0.56).toFixed(1)}`,
      `L ${(cx + hw).toFixed(1)} ${gumY.toFixed(1)} Z`,
    ].join(' ');
  }

  if (tooth.type === 'flat') {
    const r = Math.min(hw * 0.22, h * 0.18);
    const bodyEnd = tipY - dir * r;
    return [
      `M ${(cx - hw).toFixed(1)} ${gumY.toFixed(1)}`,
      `L ${(cx - hw).toFixed(1)} ${bodyEnd.toFixed(1)}`,
      `Q ${(cx - hw).toFixed(1)} ${tipY.toFixed(1)} ${(cx - hw + r).toFixed(1)} ${tipY.toFixed(1)}`,
      `L ${(cx + hw - r).toFixed(1)} ${tipY.toFixed(1)}`,
      `Q ${(cx + hw).toFixed(1)} ${tipY.toFixed(1)} ${(cx + hw).toFixed(1)} ${bodyEnd.toFixed(1)}`,
      `L ${(cx + hw).toFixed(1)} ${gumY.toFixed(1)} Z`,
    ].join(' ');
  }

  // Normal tooth with customizable subtle cusp pointiness
  const cornerY = tipY - dir * h * (0.14 + point * 0.28);
  return [
    `M ${(cx - hw).toFixed(1)} ${gumY.toFixed(1)}`,
    `L ${(cx - hw * 0.94).toFixed(1)} ${cornerY.toFixed(1)}`,
    `Q ${(cx - hw * 0.45).toFixed(1)} ${tipY.toFixed(1)} ${cx.toFixed(1)} ${tipY.toFixed(1)}`,
    `Q ${(cx + hw * 0.45).toFixed(1)} ${tipY.toFixed(1)} ${(cx + hw * 0.94).toFixed(1)} ${cornerY.toFixed(1)}`,
    `L ${(cx + hw).toFixed(1)} ${gumY.toFixed(1)} Z`,
  ].join(' ');
}

const VF_STUDIO_CSS = `/* Mobile-first studio touch layer (duplicated in HandAnchorStudioModal by design:
   the two surfaces share no stylesheet in this file set). Desktop keeps the
   compact density; coarse pointers / small screens get 44px targets,
   finger-sized slider thumbs, 16px inputs (no iOS focus zoom), visible
   focus rings, thin scrollbars and safe-area padding. */
.vf-studio{-webkit-tap-highlight-color:transparent}
.vf-studio button{touch-action:manipulation}
.vf-studio button:focus-visible,.vf-studio select:focus-visible,.vf-studio input:focus-visible,.vf-studio [tabindex]:focus-visible{outline:2px solid #2563eb;outline-offset:2px}
.vf-studio .vf-scroll{overscroll-behavior:contain;-webkit-overflow-scrolling:touch;scrollbar-width:thin;scrollbar-color:rgba(100,116,139,.55) transparent}
.vf-studio .vf-scroll::-webkit-scrollbar{width:6px;height:6px}
.vf-studio .vf-scroll::-webkit-scrollbar-thumb{background:rgba(100,116,139,.55);border-radius:999px}
@media (max-width:1023px){
.vf-studio .vf-safe-t{padding-top:max(.625rem,env(safe-area-inset-top))}
.vf-studio .vf-safe-b{padding-bottom:max(.75rem,env(safe-area-inset-bottom))}
.vf-studio .vf-safe-x{padding-left:max(.875rem,env(safe-area-inset-left));padding-right:max(.875rem,env(safe-area-inset-right))}
.vf-studio .vf-chiprow{-webkit-mask-image:linear-gradient(to right,#000 calc(100% - 30px),transparent);mask-image:linear-gradient(to right,#000 calc(100% - 30px),transparent)}
}
@media (max-width:767px),(pointer:coarse){
.vf-studio button,.vf-studio select{min-height:44px;min-width:44px}
.vf-studio input[type=number],.vf-studio input[type=text]{min-height:44px;font-size:16px}
.vf-studio select{font-size:16px}
.vf-studio input[type=color]{min-height:44px;min-width:44px}
.vf-studio input[type=range]{height:44px;touch-action:pan-y;-webkit-appearance:none;appearance:none;background:transparent}
.vf-studio input[type=range]::-webkit-slider-runnable-track{height:6px;border-radius:999px;background:rgba(100,116,139,.4)}
.vf-studio input[type=range]::-webkit-slider-thumb{-webkit-appearance:none;width:28px;height:28px;margin-top:-11px;border-radius:50%;background:#fff;border:2px solid #2563eb;box-shadow:0 1px 4px rgba(15,23,42,.35)}
.vf-studio input[type=range]::-moz-range-track{height:6px;border-radius:999px;background:rgba(100,116,139,.4)}
.vf-studio input[type=range]::-moz-range-thumb{width:26px;height:26px;border-radius:50%;background:#fff;border:2px solid #2563eb;box-shadow:0 1px 4px rgba(15,23,42,.35)}
}`;

interface OralDebugStudioProps {
  mouthStyle: MouthStyle;
  onChangeMouthStyle: (style: MouthStyle) => void;
  teethBalance: number;
  onChangeTeethBalance: (val: number) => void;
  teethGap: number;
  onChangeTeethGap: (val: number) => void;
  sensitivity: number;
  onChangeSensitivity: (val: number) => void;
  verticalSensitivity: number;
  onChangeVerticalSensitivity: (val: number) => void;
  horizontalSensitivity: number;
  onChangeHorizontalSensitivity: (val: number) => void;
  mouthResponse: number;
  onChangeMouthResponse: (val: number) => void;
  mouthDamping: number;
  onChangeMouthDamping: (val: number) => void;
  smoothing: number;
  onChangeSmoothing: (val: number) => void;
  dentalConfig: DentalArchConfig;
  onChangeDentalConfig: (next: DentalArchConfig) => void;
  mouthExpressiveConfig: MouthExpressiveConfig;
  onChangeMouthExpressiveConfig: (next: MouthExpressiveConfig) => void;
  oralDebugActive: boolean;
  onToggleOralDebugActive: (active: boolean) => void;
  oralDebugAutoCycle: boolean;
  onToggleOralDebugAutoCycle: (auto: boolean) => void;
  oralParams: OralDebugPoseParams;
  onChangeOralParams: (next: OralDebugPoseParams) => void;
  isLive: boolean;
}

export const OralDebugStudio: React.FC<OralDebugStudioProps> = ({
  mouthStyle,
  onChangeMouthStyle,
  teethBalance,
  onChangeTeethBalance,
  teethGap,
  onChangeTeethGap,
  sensitivity,
  onChangeSensitivity,
  verticalSensitivity,
  onChangeVerticalSensitivity,
  horizontalSensitivity,
  onChangeHorizontalSensitivity,
  dentalConfig,
  onChangeDentalConfig,
  mouthExpressiveConfig,
  onChangeMouthExpressiveConfig,
  oralDebugActive,
  onToggleOralDebugActive,
  oralDebugAutoCycle,
  onToggleOralDebugAutoCycle,
  oralParams,
  onChangeOralParams,
  isLive,
}) => {
  const [activeArch, setActiveArch] = useState<'upper' | 'lower'>('upper');
  const [selectedIndex, setSelectedIndex] = useState<number>(2);
  const [selectedVisemeTune, setSelectedVisemeTune] = useState<VisemeTuningId>('oh');

  const activeRow = activeArch === 'upper' ? dentalConfig.upper : dentalConfig.lower;
  const safeIndex = Math.max(0, Math.min(activeRow.length - 1, selectedIndex));
  const selectedTooth = activeRow[safeIndex] ?? activeRow[0];

  const updateRow = (arch: 'upper' | 'lower', nextRow: ToothSpec[]) => {
    onChangeDentalConfig({
      ...dentalConfig,
      [arch]: nextRow,
    });
  };

  const updateSelectedTooth = (updater: (t: ToothSpec) => ToothSpec) => {
    const nextRow = activeRow.map((t, idx) => (idx === safeIndex ? updater(t) : t));
    updateRow(activeArch, nextRow);
  };

  const handleSelectToothType = (type: ToothType) => {
    updateSelectedTooth((cur) => {
      if (type === 'missing') {
        return { ...cur, type, enabled: false };
      }
      if (type === 'fang') {
        return {
          ...cur,
          type,
          enabled: true,
          widthScale: cur.type === 'fang' ? cur.widthScale : 0.96,
          heightScale: cur.type === 'fang' ? cur.heightScale : 1.8,
          offsetY: cur.type === 'fang' ? cur.offsetY : 0.26,
          pointiness: cur.type === 'fang' ? cur.pointiness : 0.94,
        };
      }
      if (type === 'snaggle') {
        return {
          ...cur,
          type,
          enabled: true,
          heightScale: cur.type === 'snaggle' ? cur.heightScale : 1.54,
          offsetY: cur.type === 'snaggle' ? cur.offsetY : 0.2,
          tiltDeg: cur.tiltDeg !== 0 ? cur.tiltDeg : safeIndex < activeRow.length / 2 ? -7 : 7,
          pointiness: cur.type === 'snaggle' ? cur.pointiness : 0.88,
        };
      }
      if (type === 'round') {
        return {
          ...cur,
          type,
          enabled: true,
          widthScale: 1.18,
          heightScale: 1.32,
          offsetY: 0.1,
          pointiness: 0,
        };
      }
      if (type === 'flat') {
        return {
          ...cur,
          type,
          enabled: true,
          widthScale: 1.04,
          heightScale: 1.0,
          offsetY: 0,
          pointiness: 0,
        };
      }
      if (type === 'gold') {
        return {
          ...cur,
          type,
          enabled: true,
        };
      }
      // normal
      return {
        ...cur,
        type: 'normal',
        enabled: true,
        widthScale: 1.0,
        heightScale: 1.0,
        offsetX: 0,
        offsetY: 0,
        tiltDeg: 0,
        pointiness: 0.08,
      };
    });
  };

  const handleMoveTooth = (dir: -1 | 1) => {
    const targetIdx = safeIndex + dir;
    if (targetIdx < 0 || targetIdx >= activeRow.length) return;
    const copy = [...activeRow];
    const tmp = copy[safeIndex];
    copy[safeIndex] = copy[targetIdx];
    copy[targetIdx] = tmp;
    updateRow(activeArch, copy);
    setSelectedIndex(targetIdx);
  };

  const handleAddTooth = () => {
    if (activeRow.length >= 16) return;
    const insertAt = safeIndex + 1;
    const added = makeDefaultTooth(activeArch, insertAt, activeRow.length + 1, mouthStyle);
    const nextRow = [
      ...activeRow.slice(0, insertAt),
      added,
      ...activeRow.slice(insertAt),
    ];
    updateRow(activeArch, nextRow);
    setSelectedIndex(insertAt);
  };

  const handleRemoveTooth = () => {
    if (activeRow.length <= 2) return;
    const nextRow = activeRow.filter((_, idx) => idx !== safeIndex);
    updateRow(activeArch, nextRow);
    setSelectedIndex(Math.max(0, Math.min(nextRow.length - 1, safeIndex)));
  };

  const handleMirrorToPair = () => {
    if (!selectedTooth) return;
    const mirrorIdx = activeRow.length - 1 - safeIndex;
    if (mirrorIdx === safeIndex) return;
    const nextRow = activeRow.map((t, idx) =>
      idx === mirrorIdx
        ? {
            ...selectedTooth,
            id: t.id,
            offsetX: -selectedTooth.offsetX,
            tiltDeg: -selectedTooth.tiltDeg,
          }
        : t
    );
    updateRow(activeArch, nextRow);
  };

  const handleApplyTypeToArch = () => {
    if (!selectedTooth) return;
    const nextRow = activeRow.map((t) => ({
      ...selectedTooth,
      id: t.id,
      offsetX: 0,
      tiltDeg: 0,
    }));
    updateRow(activeArch, nextRow);
  };

  const oralPal = useMemo(() => resolveOralPaletteFast(dentalConfig), [dentalConfig]);

  // Precompute interactive schematic SVG geometry
  const schematic = useMemo(() => {
    const svgW = 360;
    const svgH = 190;
    const cx = svgW * 0.5;
    const cy = svgH * 0.5;

    const laughCfg = mouthExpressiveConfig.bigLaugh;
    const puckerCfg = mouthExpressiveConfig.oPucker;
    const effOpen = Math.min(1, Math.max(oralParams.openness, laughCfg.idleAmount * 0.35));
    const effSpread = Math.max(
      -0.55,
      Math.min(0.85, oralParams.spread + laughCfg.idleAmount * 0.45 - puckerCfg.idleAmount * 0.35)
    );
    const effRound = Math.min(1, Math.max(oralParams.roundness, puckerCfg.idleAmount * 0.8));

    const laughRatio = Math.max(0, Math.min(1, (effSpread - 0.16) / 0.58)) * (1 - effRound * 0.72);
    const puckerRatio = Math.max(0, effRound * 0.75 + Math.max(0, -effSpread) * 0.55);

    const spreadScaleRaw =
      1 +
      effSpread * (0.36 + laughRatio * (laughCfg.widthBoost - 1) * 0.28) -
      effRound * (0.28 + (puckerCfg.pinchStrength - 1) * 0.24);
    const spreadScale = Math.max(0.24, Math.min(1.52, spreadScaleRaw));
    const mouthHalfW = 114 * spreadScale;
    const rawOpenPx =
      Math.max(0, effOpen - oralParams.lipPress * 0.45) * 62 +
      oralParams.tongueProtrusion * 8;
    const openHalfH = Math.max(2.5, Math.min(68, rawOpenPx));

    const cornerLiftPx = laughRatio * laughCfg.cornerLift * 15;
    const cornerY = cy - cornerLiftPx;
    const upperLipY = cy - openHalfH * (0.44 + oralParams.labiodental * 0.08);
    const lowerLipY =
      cy + openHalfH * (0.56 - oralParams.labiodental * 0.26) + oralParams.labiodental * 4;
    const cupidDip = 6 * (1 - effRound * 0.65);

    const upperGumY = upperLipY - 2 - laughRatio * (laughCfg.upperTeethReveal - 1) * 2.0;
    const lowerGumY = lowerLipY + 2;

    const layoutRow = (arch: 'upper' | 'lower', row: ToothSpec[]) => {
      const baseW = getBaseToothWeights(arch, mouthStyle);
      const weights: number[] = [];
      let totalW = 0;
      for (let i = 0; i < row.length; i++) {
        const bw = baseW[Math.min(i, baseW.length - 1)] ?? 0.9;
        const w = bw * Math.max(0.45, Math.min(1.8, row[i].widthScale));
        weights.push(w);
        totalW += w;
      }
      const archHalfW = mouthHalfW * (0.9 + laughRatio * 0.05) * (arch === 'lower' ? 0.92 : 1.0);
      const maxPhi = arch === 'upper' ? 1.28 : 1.24;
      const archRx = archHalfW * 1.46;
      const archRz = archRx * 1.14;
      const camDist = archRx * 1.86;
      const projectPt = (phi: number) => {
        const z = archRz * (1 - Math.cos(phi));
        const persp = camDist / (camDist + z);
        return {
          x: cx + archRx * Math.sin(phi) * persp,
          zNorm: z / Math.max(1, archRz),
          persp,
        };
      };

      const items: Array<{
        index: number;
        tooth: ToothSpec;
        cx: number;
        gumY: number;
        widthPx: number;
        heightPx: number;
        curveY: number;
        archTiltDeg: number;
        depthShade: number;
      }> = [];
      let acc = 0;
      const toothBias = (teethBalance - 1.0) * 10;
      const gapOffset = (teethGap - 1.0) * 3.5;

      for (let i = 0; i < row.length; i++) {
        const t = row[i];
        const s0 = acc / Math.max(0.01, totalW);
        const s1 = (acc + weights[i]) / Math.max(0.01, totalW);
        const sMid = 0.5 * (s0 + s1);
        acc += weights[i];
        const phi0 = (s0 * 2 - 1) * maxPhi;
        const phi1 = (s1 * 2 - 1) * maxPhi;
        const phiMid = (sMid * 2 - 1) * maxPhi;
        const p0 = projectPt(phi0);
        const p1 = projectPt(phi1);
        const pMid = projectPt(phiMid);

        const slotW = Math.max(4.5, p1.x - p0.x);
        const phiFrac = phiMid / maxPhi;
        const archCurve =
          arch === 'upper'
            ? -(pMid.zNorm * 13.5 + phiFrac * phiFrac * 3.5)
            : -(pMid.zNorm * 11.5 + phiFrac * phiFrac * 3.0);
        const laughUpperBoost = arch === 'upper' ? laughRatio * (laughCfg.upperTeethReveal - 1) * 5 : 0;
        const baseToothH =
          (arch === 'upper' ? 22 : 18) +
          (arch === 'upper' ? toothBias : -toothBias * 0.7) +
          laughUpperBoost -
          gapOffset * 0.3;
        const hPx = Math.max(5.5, baseToothH * pMid.persp * (1 - pMid.zNorm * 0.12) * t.heightScale);
        const dir = arch === 'upper' ? 1 : -1;
        const gumY =
          (arch === 'upper' ? upperGumY : lowerGumY) +
          archCurve +
          dir * (t.offsetY * baseToothH * 0.48);
        const tx = pMid.x + t.offsetX * slotW;
        const archTiltDeg = arch === 'upper' ? -phiMid * 9.5 : phiMid * 8.5;
        const depthShade = Math.max(
          0.44,
          (0.28 + 0.72 * Math.pow(Math.max(0.1, Math.cos(phiMid)), 1.2)) * (0.4 + 0.6 * pMid.persp)
        );
        items.push({
          index: i,
          tooth: t,
          cx: tx,
          gumY,
          widthPx: Math.max(4.5, slotW * 0.94),
          heightPx: hPx,
          curveY: archCurve,
          archTiltDeg,
          depthShade,
        });
      }
      return items;
    };

    const upperTeeth = layoutRow('upper', dentalConfig.upper);
    const lowerTeeth = layoutRow('lower', dentalConfig.lower);
    const gumLeftX = cx - mouthHalfW - 10;
    const gumRightX = cx + mouthHalfW + 10;
    const upperGumDrop =
      oralPal.gumStyle === 'plump' ? 10 : oralPal.gumStyle === 'minimal' ? 3 : 6;
    const lowerGumRise =
      oralPal.gumStyle === 'plump' ? 10 : oralPal.gumStyle === 'minimal' ? 3 : 6;
    const upperGumPath = [
      `M ${gumLeftX.toFixed(1)} 0`,
      `L ${gumRightX.toFixed(1)} 0`,
      `L ${gumRightX.toFixed(1)} ${(upperGumY - 11 + upperGumDrop).toFixed(1)}`,
      `Q ${cx.toFixed(1)} ${(upperGumY + 4 + upperGumDrop).toFixed(1)} ${gumLeftX.toFixed(1)} ${(upperGumY - 11 + upperGumDrop).toFixed(1)} Z`,
    ].join(' ');
    const lowerGumPath = [
      `M ${gumLeftX.toFixed(1)} ${svgH}`,
      `L ${gumRightX.toFixed(1)} ${svgH}`,
      `L ${gumRightX.toFixed(1)} ${(lowerGumY - 12 - lowerGumRise).toFixed(1)}`,
      `Q ${cx.toFixed(1)} ${(lowerGumY + 3 - lowerGumRise).toFixed(1)} ${gumLeftX.toFixed(1)} ${(lowerGumY - 12 - lowerGumRise).toFixed(1)} Z`,
    ].join(' ');

    // Dynamic lip-ring thickness: thicker & protruding on pout, thinner on smile/press; 0 thickness at corners
    const lipThickScale = Math.max(
      0.55,
      Math.min(
        1.85,
        (1 + puckerRatio * 0.48 * puckerCfg.lipProtrusion) *
          (1 - laughRatio * 0.34 - oralParams.lipPress * 0.25)
      )
    );
    const upThickPx = 10.5 * lipThickScale;
    const lowThickPx = 12.5 * lipThickScale;
    const ringCtrl = 0.48 + puckerRatio * puckerCfg.ringRoundness * 0.32;
    const laughArchCtrl = Math.max(0.32, 0.48 - laughRatio * 0.14);

    let lipOuterPath: string;
    let innerCavityPath: string;

    if (mouthStyle === 'cat') {
      const notchY = upperLipY + Math.min(13, Math.max(4, openHalfH * 0.28 + 5));
      const lobePeakY = upperLipY - 3;
      const jawTipY = lowerLipY + Math.min(8, openHalfH * 0.12);
      lipOuterPath = [
        `M ${(cx - mouthHalfW).toFixed(1)} ${(cornerY - 2).toFixed(1)}`,
        `Q ${(cx - mouthHalfW * 0.56).toFixed(1)} ${(lobePeakY - upThickPx * 1.1).toFixed(1)} ${cx.toFixed(1)} ${(notchY - upThickPx * 0.65).toFixed(1)}`,
        `Q ${(cx + mouthHalfW * 0.56).toFixed(1)} ${(lobePeakY - upThickPx * 1.1).toFixed(1)} ${(cx + mouthHalfW).toFixed(1)} ${(cornerY - 2).toFixed(1)}`,
        `Q ${(cx + mouthHalfW * 0.46).toFixed(1)} ${(jawTipY + lowThickPx).toFixed(1)} ${cx.toFixed(1)} ${(jawTipY + lowThickPx * 1.15).toFixed(1)}`,
        `Q ${(cx - mouthHalfW * 0.46).toFixed(1)} ${(jawTipY + lowThickPx).toFixed(1)} ${(cx - mouthHalfW).toFixed(1)} ${(cornerY - 2).toFixed(1)} Z`,
      ].join(' ');
      innerCavityPath = [
        `M ${(cx - mouthHalfW).toFixed(1)} ${(cornerY - 2).toFixed(1)}`,
        `Q ${(cx - mouthHalfW * 0.52).toFixed(1)} ${lobePeakY.toFixed(1)} ${cx.toFixed(1)} ${notchY.toFixed(1)}`,
        `Q ${(cx + mouthHalfW * 0.52).toFixed(1)} ${lobePeakY.toFixed(1)} ${(cx + mouthHalfW).toFixed(1)} ${(cornerY - 2).toFixed(1)}`,
        `Q ${(cx + mouthHalfW * 0.36).toFixed(1)} ${jawTipY.toFixed(1)} ${cx.toFixed(1)} ${jawTipY.toFixed(1)}`,
        `Q ${(cx - mouthHalfW * 0.36).toFixed(1)} ${jawTipY.toFixed(1)} ${(cx - mouthHalfW).toFixed(1)} ${(cornerY - 2).toFixed(1)} Z`,
      ].join(' ');
    } else if (mouthStyle === 'bunny') {
      const notchY = upperLipY + Math.min(15, Math.max(5, openHalfH * 0.32 + 6));
      const lobePeakY = upperLipY - 4;
      const bunnyCupW = mouthHalfW * 0.72;
      lipOuterPath = [
        `M ${(cx - mouthHalfW).toFixed(1)} ${cornerY.toFixed(1)}`,
        `Q ${(cx - mouthHalfW * 0.46).toFixed(1)} ${(lobePeakY - upThickPx).toFixed(1)} ${cx.toFixed(1)} ${(notchY - upThickPx * 0.6).toFixed(1)}`,
        `Q ${(cx + mouthHalfW * 0.46).toFixed(1)} ${(lobePeakY - upThickPx).toFixed(1)} ${(cx + mouthHalfW).toFixed(1)} ${cornerY.toFixed(1)}`,
        `Q ${(cx + bunnyCupW * 0.65).toFixed(1)} ${(lowerLipY + lowThickPx).toFixed(1)} ${cx.toFixed(1)} ${(lowerLipY + lowThickPx * 1.15).toFixed(1)}`,
        `Q ${(cx - bunnyCupW * 0.65).toFixed(1)} ${(lowerLipY + lowThickPx).toFixed(1)} ${(cx - mouthHalfW).toFixed(1)} ${cornerY.toFixed(1)} Z`,
      ].join(' ');
      innerCavityPath = [
        `M ${(cx - mouthHalfW).toFixed(1)} ${cornerY.toFixed(1)}`,
        `Q ${(cx - mouthHalfW * 0.42).toFixed(1)} ${lobePeakY.toFixed(1)} ${cx.toFixed(1)} ${notchY.toFixed(1)}`,
        `Q ${(cx + mouthHalfW * 0.42).toFixed(1)} ${lobePeakY.toFixed(1)} ${(cx + mouthHalfW).toFixed(1)} ${cornerY.toFixed(1)}`,
        `Q ${(cx + bunnyCupW * 0.48).toFixed(1)} ${lowerLipY.toFixed(1)} ${cx.toFixed(1)} ${lowerLipY.toFixed(1)}`,
        `Q ${(cx - bunnyCupW * 0.48).toFixed(1)} ${lowerLipY.toFixed(1)} ${(cx - mouthHalfW).toFixed(1)} ${cornerY.toFixed(1)} Z`,
      ].join(' ');
    } else if (mouthStyle === 'beak') {
      const beakTopY = upperLipY - 3;
      const beakBotY = lowerLipY + 4;
      lipOuterPath = [
        `M ${(cx - mouthHalfW).toFixed(1)} ${cornerY.toFixed(1)}`,
        `L ${cx.toFixed(1)} ${(beakTopY - upThickPx * 0.85).toFixed(1)}`,
        `L ${(cx + mouthHalfW).toFixed(1)} ${cornerY.toFixed(1)}`,
        `L ${cx.toFixed(1)} ${(beakBotY + lowThickPx * 0.95).toFixed(1)} Z`,
      ].join(' ');
      innerCavityPath = [
        `M ${(cx - mouthHalfW).toFixed(1)} ${cornerY.toFixed(1)}`,
        `L ${cx.toFixed(1)} ${beakTopY.toFixed(1)}`,
        `L ${(cx + mouthHalfW).toFixed(1)} ${cornerY.toFixed(1)}`,
        `L ${cx.toFixed(1)} ${beakBotY.toFixed(1)} Z`,
      ].join(' ');
    } else {
      const innerUpperCtrlX = puckerRatio > 0.25 ? ringCtrl : laughArchCtrl;
      const innerLowerCtrlX = puckerRatio > 0.25 ? ringCtrl : 0.54;
      lipOuterPath = [
        `M ${(cx - mouthHalfW).toFixed(1)} ${cornerY.toFixed(1)}`,
        `Q ${(cx - mouthHalfW * (puckerRatio > 0.25 ? ringCtrl : 0.48)).toFixed(1)} ${(upperLipY - upThickPx * 1.15).toFixed(1)} ${cx.toFixed(1)} ${(upperLipY - upThickPx * 0.68 + cupidDip * 0.35).toFixed(1)}`,
        `Q ${(cx + mouthHalfW * (puckerRatio > 0.25 ? ringCtrl : 0.48)).toFixed(1)} ${(upperLipY - upThickPx * 1.15).toFixed(1)} ${(cx + mouthHalfW).toFixed(1)} ${cornerY.toFixed(1)}`,
        `Q ${(cx + mouthHalfW * (puckerRatio > 0.25 ? ringCtrl : 0.52)).toFixed(1)} ${(lowerLipY + lowThickPx * 1.12).toFixed(1)} ${cx.toFixed(1)} ${(lowerLipY + lowThickPx * 1.24).toFixed(1)}`,
        `Q ${(cx - mouthHalfW * (puckerRatio > 0.25 ? ringCtrl : 0.52)).toFixed(1)} ${(lowerLipY + lowThickPx * 1.12).toFixed(1)} ${(cx - mouthHalfW).toFixed(1)} ${cornerY.toFixed(1)} Z`,
      ].join(' ');
      innerCavityPath = [
        `M ${(cx - mouthHalfW).toFixed(1)} ${cornerY.toFixed(1)}`,
        `Q ${(cx - mouthHalfW * innerUpperCtrlX).toFixed(1)} ${(upperLipY - puckerRatio * 4).toFixed(1)} ${cx.toFixed(1)} ${(upperLipY + cupidDip * 0.2).toFixed(1)}`,
        `Q ${(cx + mouthHalfW * innerUpperCtrlX).toFixed(1)} ${(upperLipY - puckerRatio * 4).toFixed(1)} ${(cx + mouthHalfW).toFixed(1)} ${cornerY.toFixed(1)}`,
        `Q ${(cx + mouthHalfW * innerLowerCtrlX).toFixed(1)} ${(lowerLipY + puckerRatio * 4).toFixed(1)} ${cx.toFixed(1)} ${lowerLipY.toFixed(1)}`,
        `Q ${(cx - mouthHalfW * innerLowerCtrlX).toFixed(1)} ${(lowerLipY + puckerRatio * 4).toFixed(1)} ${(cx - mouthHalfW).toFixed(1)} ${cornerY.toFixed(1)} Z`,
      ].join(' ');
    }

    const tc = getTongueShapeConfigFast(dentalConfig);
    const effLift = Math.max(0, Math.min(1, oralParams.tongueLift * tc.liftGain));
    const effCurl = Math.max(-1, Math.min(1, oralParams.tongueCurl * tc.curlGain));
    const curlUp = Math.max(0, effCurl);
    const curlDown = Math.max(0, -effCurl);
    const effBlade = Math.max(0, Math.min(1, oralParams.tongueBlade * tc.bladeGain));
    const effProt = Math.max(0, Math.min(1, oralParams.tongueProtrusion * tc.protrusionGain));
    const effArchSlope = Math.max(0, Math.min(2, tc.archSlopeGain ?? 1.0));
    const effThicknessGain = Math.max(0, Math.min(2, tc.thicknessGain ?? 1.0));

    // Staged depth reveal & gravity slope when mouth opens wide
    const openAmt = Math.max(0, Math.min(1, oralParams.openness));
    const depthReveal = Math.max(0, Math.min(1, (openAmt - 0.08) / 0.18));
    const jawAutoArch = Math.max(0, (openAmt - 0.25) / 0.75) * effArchSlope;
    const gravityTipDrop =
      Math.max(0, (openAmt - 0.42) / 0.58) *
      (1 - effLift * 0.72) *
      (1 - curlUp * 0.78) *
      0.34;
    const slopeDown = Math.min(1, curlDown + gravityTipDrop);
    const uGroovePinch = Math.min(0.24, jawAutoArch * 0.14 + effBlade * 0.08);

    // Independent tongue positioning driven by "舌位" (tc.restHeight) inside oral cavity chamber
    const tWidth = Math.max(
      18,
      Math.max(24, mouthHalfW * (0.62 - curlUp * 0.14 - uGroovePinch * 0.28)) * tc.widthScale
    );
    const oFlattenDrop =
      Math.max(0, Math.min(1, oralParams.roundness * tc.flattenInRound)) *
      (1 - effLift * 0.65) *
      7;
    const chamberTopY = Math.min(cy - 12, upperLipY + 2);
    const chamberBotY = Math.max(cy + 16, lowerLipY + 6);
    const chamberH = Math.max(12, chamberBotY - chamberTopY);
    const heightNorm01 = Math.max(0.06, Math.min(0.94, 0.64 - tc.restHeight * 0.68));
    const neutralTongueY = chamberTopY + chamberH * heightNorm01;
    const archLift = jawAutoArch * 8.5 + effBlade * 4.5;
    const adjTopY =
      neutralTongueY -
      effLift * chamberH * 0.42 -
      curlUp * 8 -
      archLift * 0.48 -
      (tc.lengthScale - 1) * 10 +
      oFlattenDrop;
    const adjShiftY = -curlUp * 8 + slopeDown * 7.5 + effProt * 6;
    const safeTopBound = upperLipY + (effProt > 0.18 ? 1 : dentalConfig.upperShow ? 8 : 2);
    const safeBotBound = lowerLipY + (effProt > 0.18 ? 12 : dentalConfig.lowerShow ? 2 : 9);
    const rawTopY = adjTopY + adjShiftY + (1 - depthReveal) * 7;
    const tTopY = Math.max(safeTopBound, Math.min(safeBotBound, rawTopY));
    const tBaseY = Math.min(svgH - 6, Math.max(tTopY + 18, lowerLipY + 20 + effProt * 8));

    const forkRatio =
      tc.forkDepth > 0.02
        ? tc.forkDepth
        : oralPal.tongueStyle === 'forked'
          ? 0.45
          : oralPal.tongueStyle === 'heart'
            ? 0.24
            : 0;
    const tipSharp =
      oralPal.tongueStyle === 'pointed'
        ? Math.max(tc.tipSharpness, 0.55)
        : tc.tipSharpness;
    const tipSpreadW = tWidth * (0.24 + tc.tipWidthScale * 0.22) * (1 - tipSharp * 0.52);

    let tonguePath: string;
    let tongueThicknessSkirtPath = '';
    const dorsumCrestY = Math.max(safeTopBound - 1, adjTopY - effBlade * 4 - jawAutoArch * 6.5);
    const tipRaised = effLift > 0.34 || curlUp > 0.24;
    if (forkRatio > 0.03) {
      const notchDepth = 4 + forkRatio * (oralPal.tongueStyle === 'heart' ? 20 : 26);
      const lobeTipX = tWidth * (0.22 + tc.tipWidthScale * 0.12) * (1 - tipSharp * 0.25);
      const lobeCtrlX = tWidth * (oralPal.tongueStyle === 'heart' ? 0.88 : 0.62) * (1 - uGroovePinch * 0.45);
      tonguePath =
        oralPal.tongueStyle === 'heart'
          ? [
              `M ${(cx - tWidth * 0.96).toFixed(1)} ${tBaseY.toFixed(1)}`,
              `Q ${(cx - lobeCtrlX).toFixed(1)} ${(dorsumCrestY - 2).toFixed(1)} ${(cx - lobeTipX).toFixed(1)} ${(tTopY + 1).toFixed(1)}`,
              `Q ${(cx - lobeTipX * 0.35).toFixed(1)} ${(tTopY - 2).toFixed(1)} ${cx.toFixed(1)} ${(tTopY + notchDepth).toFixed(1)}`,
              `Q ${(cx + lobeTipX * 0.35).toFixed(1)} ${(tTopY - 2).toFixed(1)} ${(cx + lobeTipX).toFixed(1)} ${(tTopY + 1).toFixed(1)}`,
              `Q ${(cx + lobeCtrlX).toFixed(1)} ${(dorsumCrestY - 2).toFixed(1)} ${(cx + tWidth * 0.96).toFixed(1)} ${tBaseY.toFixed(1)} Z`,
            ].join(' ')
          : [
              `M ${(cx - tWidth * 0.92).toFixed(1)} ${tBaseY.toFixed(1)}`,
              `Q ${(cx - lobeCtrlX).toFixed(1)} ${dorsumCrestY.toFixed(1)} ${(cx - lobeTipX).toFixed(1)} ${(tTopY - 2).toFixed(1)}`,
              `L ${cx.toFixed(1)} ${(tTopY + notchDepth).toFixed(1)}`,
              `L ${(cx + lobeTipX).toFixed(1)} ${(tTopY - 2).toFixed(1)}`,
              `Q ${(cx + lobeCtrlX).toFixed(1)} ${dorsumCrestY.toFixed(1)} ${(cx + tWidth * 0.92).toFixed(1)} ${tBaseY.toFixed(1)} Z`,
            ].join(' ');
    } else {
      const shoulderFactor =
        (oralPal.tongueStyle === 'cute-round'
          ? 0.86
          : tipSharp > 0.55
            ? 0.54
            : 0.72) * (1 - uGroovePinch * 0.42);
      tonguePath = [
        `M ${(cx - tWidth).toFixed(1)} ${tBaseY.toFixed(1)}`,
        `Q ${(cx - tWidth * shoulderFactor).toFixed(1)} ${dorsumCrestY.toFixed(1)} ${(cx - tipSpreadW * 0.45).toFixed(1)} ${(tTopY + tipSharp * 1.5).toFixed(1)}`,
        `Q ${cx.toFixed(1)} ${(tTopY - (1 - tipSharp) * 3.5).toFixed(1)} ${(cx + tipSpreadW * 0.45).toFixed(1)} ${(tTopY + tipSharp * 1.5).toFixed(1)}`,
        `Q ${(cx + tWidth * shoulderFactor).toFixed(1)} ${dorsumCrestY.toFixed(1)} ${(cx + tWidth).toFixed(1)} ${tBaseY.toFixed(1)} Z`,
      ].join(' ');

      if (!tipRaised && effThicknessGain > 0.08 && openAmt > 0.24) {
        const thickRim = (3.5 + openAmt * 6.5 + slopeDown * 5.0) * Math.min(1.6, effThicknessGain);
        const skirtBotY = Math.min(lowerLipY + 12, tTopY + thickRim);
        tongueThicknessSkirtPath = [
          `M ${(cx - tWidth * 0.86).toFixed(1)} ${Math.min(tBaseY, dorsumCrestY + 6).toFixed(1)}`,
          `Q ${(cx - tWidth * shoulderFactor * 0.72).toFixed(1)} ${(tTopY + thickRim * 0.52).toFixed(1)} ${cx.toFixed(1)} ${skirtBotY.toFixed(1)}`,
          `Q ${(cx + tWidth * shoulderFactor * 0.72).toFixed(1)} ${(tTopY + thickRim * 0.52).toFixed(1)} ${(cx + tWidth * 0.86).toFixed(1)} ${Math.min(tBaseY, dorsumCrestY + 6).toFixed(1)}`,
          `Q ${(cx + tipSpreadW * 0.45).toFixed(1)} ${(tTopY + tipSharp * 1.5).toFixed(1)} ${cx.toFixed(1)} ${(tTopY - (1 - tipSharp) * 3.5).toFixed(1)}`,
          `Q ${(cx - tipSpreadW * 0.45).toFixed(1)} ${(tTopY + tipSharp * 1.5).toFixed(1)} ${(cx - tWidth * 0.86).toFixed(1)} ${Math.min(tBaseY, dorsumCrestY + 6).toFixed(1)} Z`,
        ].join(' ');
      }
    }

    const teethRecessOpacity = Math.max(0.18, 1 - puckerRatio * puckerCfg.teethRecession * 0.78);

    return {
      svgW,
      svgH,
      cx,
      cy,
      upperLipY,
      lowerLipY,
      mouthHalfW,
      lipOuterPath,
      innerCavityPath,
      tonguePath,
      tongueThicknessSkirtPath,
      tongueDepthOpacity: 0.55 + 0.45 * depthReveal,
      tongueVisible: tc.visible,
      tongueTopY: tTopY,
      tongueBaseY: tBaseY,
      tongueTipShiftY: adjShiftY,
      tongueForkOffset: forkRatio > 0.03 ? 6 + forkRatio * 20 : 4,
      tongueSulcusDepth: tc.sulcusDepth * (1 + uGroovePinch * 0.9),
      tongueSheenIntensity: tc.sheenIntensity,
      tongueWidth: tWidth,
      tongueEffLift: effLift,
      tongueEffCurl: curlUp,
      tongueEffBlade: effBlade,
      tongueTipRaised: tipRaised,
      upperTeeth,
      lowerTeeth,
      upperGumPath,
      lowerGumPath,
      teethRecessOpacity,
      enamelBright: dentalConfig.enamelBright ?? 1.0,
    };
  }, [dentalConfig, mouthExpressiveConfig, mouthStyle, oralPal, oralParams, teethBalance, teethGap]);

  const enamelHex = useMemo(() => {
    const b = Math.max(0.65, Math.min(1.25, dentalConfig.enamelBright ?? 1));
    const r = Math.min(255, Math.round(244 * b));
    const g = Math.min(255, Math.round(241 * b));
    const bl = Math.min(255, Math.round(234 * b));
    return `rgb(${r}, ${g}, ${bl})`;
  }, [dentalConfig.enamelBright]);

  return (
    <div className="vf-studio vf-safe-b divide-y divide-slate-100 p-3.5 sm:p-5 space-y-5">
      <style>{VF_STUDIO_CSS}</style>
      {/* 1. Live Stage Oral Debug Bar + Interactive SVG + Viseme Chips */}
      <div className="space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="text-sm font-semibold text-slate-900">
              口型 · 牙齿 · 舌头 专属调试台
            </h2>
            <p className="text-[11px] text-slate-500">
              定义每颗牙齿类型与口腔材质，并在左侧画布实时调试张合、音素口型及舌位
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-1.5">
            <button
              type="button"
              onClick={() => onToggleOralDebugActive(!oralDebugActive)}
              aria-pressed={oralDebugActive}
              className={`inline-flex min-h-11 sm:min-h-[34px] items-center gap-1.5 rounded-lg border px-2.5 py-1.5 text-xs font-medium transition-colors whitespace-nowrap cursor-pointer ${
                oralDebugActive
                  ? 'border-blue-600 bg-blue-600 text-white'
                  : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
              }`}
            >
              {oralDebugActive ? <Eye className="h-3.5 w-3.5" /> : <EyeOff className="h-3.5 w-3.5" />}
              画布预览 {oralDebugActive ? '开' : '关'}
            </button>
            <button
              type="button"
              onClick={() => {
                if (!oralDebugActive) onToggleOralDebugActive(true);
                onToggleOralDebugAutoCycle(!oralDebugAutoCycle);
              }}
              aria-pressed={oralDebugAutoCycle}
              className={`inline-flex min-h-11 sm:min-h-[34px] items-center gap-1.5 rounded-lg border px-2.5 py-1.5 text-xs font-medium transition-colors whitespace-nowrap cursor-pointer ${
                oralDebugAutoCycle
                  ? 'border-emerald-600 bg-emerald-600 text-white'
                  : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
              }`}
            >
              {oralDebugAutoCycle ? <Square className="h-3 w-3" /> : <Play className="h-3 w-3" />}
              音素演示
            </button>
            <button
              type="button"
              onClick={() => {
                onToggleOralDebugAutoCycle(false);
                onChangeOralParams(ORAL_VISEME_PRESETS[0].pose);
              }}
              className="inline-flex min-h-11 sm:min-h-[34px] items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-600 hover:bg-slate-50 whitespace-nowrap cursor-pointer"
            >
              <RotateCcw className="h-3.5 w-3.5" />
              闭口归位
            </button>
          </div>
        </div>

        {isLive && (
          <div className="rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-[11px] text-amber-800">
            实时语音驱动中：牙齿与嘴型切换立即生效；测试静态口型请先暂停语音。
          </div>
        )}

        {/* Prominent Mouth Shape / Species Selector (Human, Cat :3, Muzzle, Bunny, Beak, Anime) */}
        <div className="rounded-lg border border-slate-200 bg-slate-50/70 px-3 py-2.5 space-y-1.5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="text-xs font-semibold text-slate-800">
              嘴型结构模式（人像 / 动物嘴型 / 二次元）
            </span>
            <span className="hidden sm:inline text-[11px] text-slate-500">
              切换「猫咪嘴 :3 / 犬狐吻部 / 兔兔瓣嘴 / 鸟喙」将自动适配张合轮廓与牙舌配置
            </span>
          </div>
          <div className="vf-chiprow flex flex-nowrap sm:flex-wrap gap-1.5 overflow-x-auto no-scrollbar pb-0.5 sm:pb-0">
            {MOUTH_STYLE_OPTIONS.map((opt) => {
              const active = mouthStyle === opt.id;
              const isAnimal = opt.group === '动物';
              return (
                <button
                  key={opt.id}
                  type="button"
                  aria-pressed={active}
                  title={`切换为${opt.zh}嘴型结构`}
                  onClick={() => onChangeMouthStyle(opt.id)}
                  className={`inline-flex items-center gap-1 rounded-md border px-2.5 py-1 text-[11px] font-medium transition-colors cursor-pointer whitespace-nowrap ${
                    active
                      ? 'border-blue-600 bg-blue-600 text-white'
                      : isAnimal
                        ? 'border-amber-200 bg-amber-50/60 text-amber-900 hover:border-amber-300 hover:bg-amber-100/70'
                        : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-100'
                  }`}
                >
                  <span>{opt.zh}</span>
                  <span className={`text-[10px] ${active ? 'text-blue-100' : 'text-slate-400'}`}>
                    {opt.label}
                  </span>
                </button>
              );
            })}
          </div>
        </div>

        {/* Interactive Schematic Viewer */}
        <div className="grid gap-3 md:grid-cols-[1.05fr_1fr] items-start">
          <div className="sticky top-2 z-20 rounded-lg border border-slate-200 bg-slate-950 p-2.5 shadow-lg md:static md:shadow-none">
            <div className="mb-1.5 flex items-center justify-between text-[11px] text-slate-400">
              <span>口腔实时结构视图（点击任意牙齿即可选中编辑）</span>
              <span className="font-mono tabular-nums text-slate-300">
                张口 {Math.round(oralParams.openness * 100)}% · 展唇{' '}
                {oralParams.spread >= 0 ? '+' : ''}
                {Math.round(oralParams.spread * 100)}%
              </span>
            </div>
            <svg
              viewBox={`0 0 ${schematic.svgW} ${schematic.svgH}`}
              className="w-full h-auto max-h-[36dvh] md:max-h-none rounded border border-slate-800 bg-[#17090d]"
            >
              <defs>
                <clipPath id="oral-debug-cavity-clip">
                  <path d={schematic.innerCavityPath} />
                </clipPath>
                <linearGradient id="oral-debug-gold" x1="0" y1="0" x2="1" y2="1">
                  <stop offset="0%" stopColor="#fde68a" />
                  <stop offset="45%" stopColor="#f59e0b" />
                  <stop offset="100%" stopColor="#b45309" />
                </linearGradient>
                <linearGradient id="oral-debug-cavity" x1="0" y1="0" x2="0" y2="1">
                  <stop
                    offset="0%"
                    stopColor={`rgb(${oralPal.cavityTop[0]}, ${oralPal.cavityTop[1]}, ${oralPal.cavityTop[2]})`}
                  />
                  <stop
                    offset="48%"
                    stopColor={`rgb(${oralPal.cavityMid[0]}, ${oralPal.cavityMid[1]}, ${oralPal.cavityMid[2]})`}
                  />
                  <stop
                    offset="100%"
                    stopColor={`rgb(${oralPal.cavityBot[0]}, ${oralPal.cavityBot[1]}, ${oralPal.cavityBot[2]})`}
                  />
                </linearGradient>
                <linearGradient id="oral-debug-tongue" x1="0" y1="0" x2="0" y2="1">
                  <stop
                    offset="0%"
                    stopColor={`rgb(${oralPal.tongueTip[0]}, ${oralPal.tongueTip[1]}, ${oralPal.tongueTip[2]})`}
                  />
                  <stop
                    offset="55%"
                    stopColor={`rgb(${oralPal.tongueBody[0]}, ${oralPal.tongueBody[1]}, ${oralPal.tongueBody[2]})`}
                  />
                  <stop
                    offset="100%"
                    stopColor={`rgb(${oralPal.tongueRoot[0]}, ${oralPal.tongueRoot[1]}, ${oralPal.tongueRoot[2]})`}
                  />
                </linearGradient>
              </defs>

              {/* Layer 1 (Bottom): Customizable oral cavity interior */}
              <path
                d={schematic.innerCavityPath}
                fill={
                  oralPal.cavityStyle === 'anime-cel'
                    ? `rgb(${oralPal.cavityMid[0]}, ${oralPal.cavityMid[1]}, ${oralPal.cavityMid[2]})`
                    : 'url(#oral-debug-cavity)'
                }
              />

              {/* Layer 2 & 3 clipped inside oral aperture: Tongue -> Teeth (fixed z-order) */}
              <g clipPath="url(#oral-debug-cavity-clip)">
                {/* Layer 2: Tongue (Anatomical Sublingual Underside + 3D Thickness Skirt + Continuous Dorsum & Specular Sheen) */}
                {schematic.tongueVisible && (
                  <g opacity={schematic.tongueDepthOpacity}>
                    {/* Sublingual pocket + lingual frenulum when tip elevates (d/t/n/l) or curls (zh/ch/sh/r) */}
                    {schematic.tongueTipRaised && oralPal.tongueStyle !== 'anime-flat' && (
                      <g
                        opacity={Math.min(
                          0.95,
                          Math.max(schematic.tongueEffLift, schematic.tongueEffCurl) * 1.05
                        )}
                      >
                        <ellipse
                          cx={schematic.cx}
                          cy={Math.min(schematic.svgH - 8, schematic.tongueBaseY - 12)}
                          rx={Math.max(12, schematic.tongueWidth * 0.72)}
                          ry={16}
                          fill="rgba(34, 6, 12, 0.75)"
                        />
                        <path
                          d={`M ${schematic.cx} ${(schematic.tongueTopY + 12).toFixed(1)} L ${schematic.cx} ${Math.min(schematic.svgH - 6, schematic.tongueBaseY - 6).toFixed(1)}`}
                          stroke={`rgb(${Math.min(242, Math.round(oralPal.tongueBody[0] * 0.96))}, ${Math.min(200, Math.round(oralPal.tongueBody[1] * 0.72))}, ${Math.min(208, Math.round(oralPal.tongueBody[2] * 0.76))})`}
                          strokeWidth={2.4}
                          strokeLinecap="round"
                          opacity={0.78}
                        />
                      </g>
                    )}
                    {schematic.tongueThicknessSkirtPath && (
                      <path
                        d={schematic.tongueThicknessSkirtPath}
                        fill={`rgb(${Math.round(oralPal.tongueRoot[0] * 0.88)}, ${Math.round(oralPal.tongueRoot[1] * 0.84)}, ${Math.round(oralPal.tongueRoot[2] * 0.86)})`}
                        opacity={0.94}
                      />
                    )}
                    <path
                      d={schematic.tonguePath}
                      fill={
                        oralPal.tongueStyle === 'anime-flat'
                          ? `rgb(${oralPal.tongueTip[0]}, ${oralPal.tongueTip[1]}, ${oralPal.tongueTip[2]})`
                          : 'url(#oral-debug-tongue)'
                      }
                      stroke={
                        oralPal.tongueStyle === 'anime-flat'
                          ? `rgb(${oralPal.tongueSulcus[0]}, ${oralPal.tongueSulcus[1]}, ${oralPal.tongueSulcus[2]})`
                          : `rgba(${oralPal.tongueSulcus[0]}, ${oralPal.tongueSulcus[1]}, ${oralPal.tongueSulcus[2]}, 0.35)`
                      }
                      strokeWidth={oralPal.tongueStyle === 'anime-flat' ? 1.6 : 1.0}
                    />
                    {/* Ventral deep lingual veins + upturned curled rim meniscus */}
                    {schematic.tongueEffCurl > 0.22 && oralPal.tongueStyle !== 'anime-flat' && (
                      <g opacity={Math.min(0.85, (schematic.tongueEffCurl - 0.2) * 1.2)}>
                        <path
                          d={`M ${(schematic.cx - schematic.tongueWidth * 0.22).toFixed(1)} ${(schematic.tongueTopY + 34).toFixed(1)} Q ${(schematic.cx - schematic.tongueWidth * 0.28).toFixed(1)} ${(schematic.tongueTopY + 20).toFixed(1)} ${(schematic.cx - schematic.tongueWidth * 0.12).toFixed(1)} ${(schematic.tongueTopY + 10).toFixed(1)} M ${(schematic.cx + schematic.tongueWidth * 0.22).toFixed(1)} ${(schematic.tongueTopY + 34).toFixed(1)} Q ${(schematic.cx + schematic.tongueWidth * 0.28).toFixed(1)} ${(schematic.tongueTopY + 20).toFixed(1)} ${(schematic.cx + schematic.tongueWidth * 0.12).toFixed(1)} ${(schematic.tongueTopY + 10).toFixed(1)}`}
                          stroke="rgba(116, 72, 118, 0.45)"
                          strokeWidth={2.0}
                          strokeLinecap="round"
                          fill="none"
                        />
                        <path
                          d={`M ${(schematic.cx - schematic.tongueWidth * 0.38).toFixed(1)} ${(schematic.tongueTopY + 8).toFixed(1)} Q ${schematic.cx.toFixed(1)} ${(schematic.tongueTopY + 1).toFixed(1)} ${(schematic.cx + schematic.tongueWidth * 0.38).toFixed(1)} ${(schematic.tongueTopY + 8).toFixed(1)}`}
                          stroke={`rgb(${oralPal.tongueHighlight[0]}, ${oralPal.tongueHighlight[1]}, ${oralPal.tongueHighlight[2]})`}
                          strokeWidth={2.2}
                          strokeLinecap="round"
                          fill="none"
                          opacity={Math.min(0.65, 0.38 * schematic.tongueSheenIntensity)}
                        />
                      </g>
                    )}
                    {/* Curvature-tracking bilateral salivary sheen or anime highlight */}
                    {schematic.tongueSheenIntensity > 0.08 && !schematic.tongueTipRaised && (
                      oralPal.tongueStyle === 'anime-flat' || oralPal.tongueStyle === 'cute-round' ? (
                        <ellipse
                          cx={schematic.cx - schematic.tongueWidth * 0.22}
                          cy={schematic.tongueTopY + schematic.tongueForkOffset + 10}
                          rx={Math.max(4, schematic.tongueWidth * 0.22)}
                          ry={4.2}
                          fill="#ffffff"
                          opacity={Math.min(0.45, 0.22 * schematic.tongueSheenIntensity)}
                        />
                      ) : (
                        <path
                          d={`M ${(schematic.cx - schematic.tongueWidth * 0.32).toFixed(1)} ${(schematic.tongueTopY + schematic.tongueForkOffset + 22).toFixed(1)} Q ${(schematic.cx - schematic.tongueWidth * 0.28).toFixed(1)} ${(schematic.tongueTopY + schematic.tongueForkOffset + 10).toFixed(1)} ${(schematic.cx - schematic.tongueWidth * 0.14).toFixed(1)} ${(schematic.tongueTopY + schematic.tongueForkOffset + 4).toFixed(1)} M ${(schematic.cx + schematic.tongueWidth * 0.32).toFixed(1)} ${(schematic.tongueTopY + schematic.tongueForkOffset + 22).toFixed(1)} Q ${(schematic.cx + schematic.tongueWidth * 0.28).toFixed(1)} ${(schematic.tongueTopY + schematic.tongueForkOffset + 10).toFixed(1)} ${(schematic.cx + schematic.tongueWidth * 0.14).toFixed(1)} ${(schematic.tongueTopY + schematic.tongueForkOffset + 4).toFixed(1)}`}
                          stroke={`rgb(${oralPal.tongueHighlight[0]}, ${oralPal.tongueHighlight[1]}, ${oralPal.tongueHighlight[2]})`}
                          strokeWidth={3.2}
                          strokeLinecap="round"
                          fill="none"
                          opacity={Math.min(0.45, 0.20 * schematic.tongueSheenIntensity)}
                        />
                      )
                    )}
                    {schematic.tongueSulcusDepth > 0.04 && !schematic.tongueTipRaised && (
                      <path
                        d={`M ${schematic.cx} ${(schematic.tongueTopY + schematic.tongueForkOffset).toFixed(1)} Q ${(schematic.cx + 1).toFixed(1)} ${(schematic.tongueTopY + 26).toFixed(1)} ${schematic.cx} ${(schematic.svgH - 6).toFixed(1)}`}
                        stroke={`rgb(${oralPal.tongueSulcus[0]}, ${oralPal.tongueSulcus[1]}, ${oralPal.tongueSulcus[2]})`}
                        strokeWidth={Math.min(3.4, 1.8 * Math.max(0.5, schematic.tongueSulcusDepth))}
                        strokeLinecap="round"
                        fill="none"
                        opacity={Math.min(
                          0.9,
                          (oralPal.tongueStyle === 'anime-flat' ? 0.35 : 0.52) *
                            schematic.tongueSulcusDepth
                        )}
                      />
                    )}
                    {oralPal.tongueStyle === 'cat-rough' && (
                      <g
                        fill={`rgb(${oralPal.tongueSulcus[0]}, ${oralPal.tongueSulcus[1]}, ${oralPal.tongueSulcus[2]})`}
                        opacity={0.45}
                      >
                        {[-14, 14, -22, 0, 22].map((dx, i) => (
                          <circle
                            key={i}
                            cx={schematic.cx + dx}
                            cy={schematic.tongueTopY + (i < 2 ? 14 : 24)}
                            r={1.8}
                          />
                        ))}
                      </g>
                    )}
                  </g>
                )}

                {/* Layer 3: Gums + Upper & Lower Teeth (above tongue, below lips) */}
                {dentalConfig.upperShow && (
                  <path
                    d={schematic.upperGumPath}
                    fill={`rgb(${oralPal.gumUpperMid[0]}, ${oralPal.gumUpperMid[1]}, ${oralPal.gumUpperMid[2]})`}
                    opacity={oralPal.gumStyle === 'minimal' ? 0.6 : 0.92}
                  />
                )}
                {dentalConfig.lowerShow && (
                  <path
                    d={schematic.lowerGumPath}
                    fill={`rgb(${oralPal.gumLowerMid[0]}, ${oralPal.gumLowerMid[1]}, ${oralPal.gumLowerMid[2]})`}
                    opacity={oralPal.gumStyle === 'minimal' ? 0.6 : 0.92}
                  />
                )}

                <g opacity={schematic.teethRecessOpacity}>
                {dentalConfig.upperShow &&
                  schematic.upperTeeth.map((item) => {
                    const isSelected =
                      activeArch === 'upper' && item.index === safeIndex;
                    const path = buildToothSvgPath(
                      item.cx,
                      item.gumY,
                      item.widthPx,
                      item.heightPx,
                      true,
                      item.tooth
                    );
                    const isMissing = !item.tooth.enabled || item.tooth.type === 'missing';
                    return (
                      <g
                        key={`u-${item.tooth.id}-${item.index}`}
                        transform={`rotate(${(item.tooth.tiltDeg + item.archTiltDeg).toFixed(2)} ${item.cx} ${item.gumY})`}
                        opacity={item.depthShade}
                        onClick={() => {
                          setActiveArch('upper');
                          setSelectedIndex(item.index);
                        }}
                        className="cursor-pointer"
                      >
                        {isMissing ? (
                          <path
                            d={path}
                            fill="transparent"
                            stroke={isSelected ? '#38bdf8' : 'rgba(255,255,255,0.22)'}
                            strokeDasharray="3 2"
                            strokeWidth={isSelected ? 2 : 1}
                          />
                        ) : (
                          <path
                            d={path}
                            fill={
                              item.tooth.type === 'gold'
                                ? 'url(#oral-debug-gold)'
                                : enamelHex
                            }
                            stroke={isSelected ? '#2563eb' : 'rgba(71,52,48,0.45)'}
                            strokeWidth={isSelected ? 2.2 : 0.9}
                          />
                        )}
                      </g>
                    );
                  })}

                {dentalConfig.lowerShow &&
                  schematic.lowerTeeth.map((item) => {
                    const isSelected =
                      activeArch === 'lower' && item.index === safeIndex;
                    const path = buildToothSvgPath(
                      item.cx,
                      item.gumY,
                      item.widthPx,
                      item.heightPx,
                      false,
                      item.tooth
                    );
                    const isMissing = !item.tooth.enabled || item.tooth.type === 'missing';
                    return (
                      <g
                        key={`l-${item.tooth.id}-${item.index}`}
                        transform={`rotate(${(item.tooth.tiltDeg + item.archTiltDeg).toFixed(2)} ${item.cx} ${item.gumY})`}
                        opacity={item.depthShade}
                        onClick={() => {
                          setActiveArch('lower');
                          setSelectedIndex(item.index);
                        }}
                        className="cursor-pointer"
                      >
                        {isMissing ? (
                          <path
                            d={path}
                            fill="transparent"
                            stroke={isSelected ? '#38bdf8' : 'rgba(255,255,255,0.22)'}
                            strokeDasharray="3 2"
                            strokeWidth={isSelected ? 2 : 1}
                          />
                        ) : (
                          <path
                            d={path}
                            fill={
                              item.tooth.type === 'gold'
                                ? 'url(#oral-debug-gold)'
                                : enamelHex
                            }
                            stroke={isSelected ? '#2563eb' : 'rgba(71,52,48,0.45)'}
                            strokeWidth={isSelected ? 2.2 : 0.9}
                          />
                        )}
                      </g>
                    );
                  })}
                </g>
              </g>

              {/* Layer 4 (Top): Lip Ring Mesh (outer border to inner opening rim, 0 thickness at corners) */}
              <path
                d={`${schematic.lipOuterPath} ${schematic.innerCavityPath}`}
                fill="#7f3243"
                fillRule="evenodd"
                opacity={0.72}
              />
              <path
                d={schematic.lipOuterPath}
                fill="none"
                stroke="#9f4256"
                strokeWidth={1.1}
                opacity={0.65}
              />
              <path
                d={schematic.innerCavityPath}
                fill="none"
                stroke="#d67887"
                strokeWidth={2.0}
                opacity={0.9}
              />
            </svg>
          </div>

          {/* Right column: 12 Viseme Quick Presets */}
          <div className="space-y-2">
            <div className="flex items-center justify-between text-xs">
              <span className="font-semibold text-slate-800">快速音素与口型预设</span>
              <span className="text-[11px] text-slate-400">点击立即应用到画布</span>
            </div>
            <div className="grid grid-cols-2 sm:grid-cols-3 gap-1.5">
              {ORAL_VISEME_PRESETS.map((vp) => {
                const isMatch =
                  Math.abs(oralParams.openness - vp.pose.openness) < 0.03 &&
                  Math.abs(oralParams.spread - vp.pose.spread) < 0.04 &&
                  Math.abs(oralParams.roundness - vp.pose.roundness) < 0.04 &&
                  Math.abs(oralParams.tongueProtrusion - vp.pose.tongueProtrusion) < 0.05 &&
                  Math.abs(oralParams.labiodental - vp.pose.labiodental) < 0.05;
                return (
                  <button
                    key={vp.id}
                    type="button"
                    aria-pressed={isMatch}
                    title={`应用音素预设：${vp.label} ${vp.zh}`}
                    onClick={() => {
                      if (!oralDebugActive) onToggleOralDebugActive(true);
                      if (oralDebugAutoCycle) onToggleOralDebugAutoCycle(false);
                      onChangeOralParams({ ...vp.pose });
                    }}
                    className={`rounded-md border px-2 py-1.5 text-left transition-colors cursor-pointer ${
                      isMatch
                        ? 'border-blue-600 bg-blue-50 text-blue-800'
                        : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
                    }`}
                  >
                    <div className="text-[11px] font-semibold leading-tight whitespace-nowrap truncate">
                      {vp.label}
                    </div>
                    <div className="text-[10px] text-slate-500 leading-tight whitespace-nowrap truncate">
                      {vp.zh}
                    </div>
                  </button>
                );
              })}
            </div>
          </div>
        </div>
      </div>

      {/* 2. Per-Tooth Arch Arranger & Type Editor */}
      <div className="pt-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h3 className="text-xs font-semibold text-slate-900">
              单颗牙齿排布与类型自定义（Per-Tooth Arranger）
            </h3>
            <p className="text-[11px] text-slate-500">
              为上下牙列的每一颗牙齿指定类型（普通牙、长尖牙、虎牙、圆牙、方牙、金牙或缺失），支持拖拽式排布顺序、单独伸长与倾斜
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-1.5">
            <button
              type="button"
              onClick={() =>
                onChangeDentalConfig({
                  ...dentalConfig,
                  upperShow: !dentalConfig.upperShow,
                })
              }
              className={`rounded-md border px-2 py-1 text-[11px] font-medium whitespace-nowrap cursor-pointer ${
                dentalConfig.upperShow
                  ? 'border-blue-200 bg-blue-50 text-blue-700'
                  : 'border-slate-200 bg-white text-slate-500'
              }`}
            >
              上牙列: {dentalConfig.upperShow ? '显示' : '隐藏'}
            </button>
            <button
              type="button"
              onClick={() =>
                onChangeDentalConfig({
                  ...dentalConfig,
                  lowerShow: !dentalConfig.lowerShow,
                })
              }
              className={`rounded-md border px-2 py-1 text-[11px] font-medium whitespace-nowrap cursor-pointer ${
                dentalConfig.lowerShow
                  ? 'border-blue-200 bg-blue-50 text-blue-700'
                  : 'border-slate-200 bg-white text-slate-500'
              }`}
            >
              下牙列: {dentalConfig.lowerShow ? '显示' : '隐藏'}
            </button>
          </div>
        </div>

        {/* Dental Style Presets */}
        <div className="flex flex-wrap items-center gap-1.5">
          {DENTAL_PRESET_BUTTONS.map((p) => (
            <button
              key={p.id}
              type="button"
              onClick={() => {
                onChangeDentalConfig(createDentalPreset(p.id, mouthStyle));
              }}
              className="rounded-md border border-slate-200 bg-slate-50/70 px-2.5 py-1 text-[11px] font-medium text-slate-700 hover:border-blue-300 hover:bg-blue-50 hover:text-blue-700 transition-colors whitespace-nowrap cursor-pointer"
            >
              {p.label}
            </button>
          ))}
        </div>

        {/* Arch Switcher + Row Controls */}
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-slate-200 bg-slate-50/60 px-3 py-2">
          <div className="inline-flex rounded-md border border-slate-200 bg-white p-0.5 text-xs">
            <button
              type="button"
              onClick={() => {
                setActiveArch('upper');
                setSelectedIndex((i) => Math.min(dentalConfig.upper.length - 1, i));
              }}
              className={`rounded px-2.5 py-1 font-medium transition-colors whitespace-nowrap cursor-pointer ${
                activeArch === 'upper'
                  ? 'bg-slate-900 text-white'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              上排牙列 ({dentalConfig.upper.length})
            </button>
            <button
              type="button"
              onClick={() => {
                setActiveArch('lower');
                setSelectedIndex((i) => Math.min(dentalConfig.lower.length - 1, i));
              }}
              className={`rounded px-2.5 py-1 font-medium transition-colors whitespace-nowrap cursor-pointer ${
                activeArch === 'lower'
                  ? 'bg-slate-900 text-white'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              下排牙列 ({dentalConfig.lower.length})
            </button>
          </div>

          <div className="flex flex-wrap items-center gap-1.5">
            <button
              type="button"
              onClick={() => handleMoveTooth(-1)}
              disabled={safeIndex <= 0}
              className="inline-flex items-center gap-1 rounded border border-slate-200 bg-white px-2 py-1 text-[11px] font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-40 cursor-pointer whitespace-nowrap"
              title="向左移动当前牙齿排布顺位"
            >
              <ArrowLeft className="h-3 w-3" />
              左移
            </button>
            <button
              type="button"
              onClick={() => handleMoveTooth(1)}
              disabled={safeIndex >= activeRow.length - 1}
              className="inline-flex items-center gap-1 rounded border border-slate-200 bg-white px-2 py-1 text-[11px] font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-40 cursor-pointer whitespace-nowrap"
              title="向右移动当前牙齿排布顺位"
            >
              右移
              <ArrowRight className="h-3 w-3" />
            </button>
            <button
              type="button"
              onClick={handleAddTooth}
              disabled={activeRow.length >= 16}
              className="inline-flex items-center gap-1 rounded border border-slate-200 bg-white px-2 py-1 text-[11px] font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-40 cursor-pointer whitespace-nowrap"
            >
              <Plus className="h-3 w-3" />
              加一颗
            </button>
            <button
              type="button"
              onClick={handleRemoveTooth}
              disabled={activeRow.length <= 2}
              className="inline-flex items-center gap-1 rounded border border-slate-200 bg-white px-2 py-1 text-[11px] font-medium text-rose-600 hover:bg-rose-50 disabled:opacity-40 cursor-pointer whitespace-nowrap"
            >
              <Trash2 className="h-3 w-3" />
              删除
            </button>
          </div>
        </div>

        {/* Clickable Tooth Row Strip */}
        <div className="grid grid-cols-4 sm:grid-cols-10 gap-1.5">
          {activeRow.map((tooth, idx) => {
            const isSel = idx === safeIndex;
            const typeMeta =
              TOOTH_TYPE_OPTIONS.find((o) => o.id === tooth.type) ??
              TOOTH_TYPE_OPTIONS[0];
            const isMissing = !tooth.enabled || tooth.type === 'missing';
            return (
              <button
                key={`${tooth.id}-${idx}`}
                type="button"
                aria-pressed={isSel}
                aria-label={`第 ${idx + 1} 颗牙：${typeMeta.label}${isMissing ? '（缺牙）' : ''}`}
                title={`选中第 ${idx + 1} 颗牙进行编辑`}
                onClick={() => setSelectedIndex(idx)}
                className={`flex flex-col items-center justify-between rounded-lg border px-1 py-1.5 transition-colors cursor-pointer ${
                  isSel
                    ? 'border-blue-600 bg-blue-50/90 text-blue-900'
                    : isMissing
                      ? 'border-dashed border-slate-300 bg-slate-50 text-slate-400 hover:border-slate-400'
                      : 'border-slate-200 bg-white text-slate-700 hover:border-slate-300'
                }`}
              >
                <span className="font-mono text-[10px] tabular-nums text-slate-400">
                  #{idx + 1}
                </span>
                <svg viewBox="0 0 28 32" className="my-0.5 h-6 w-5 overflow-visible">
                  {isMissing ? (
                    <rect
                      x={6}
                      y={5}
                      width={16}
                      height={18}
                      rx={3}
                      fill="none"
                      stroke="currentColor"
                      strokeDasharray="2 2"
                      strokeWidth={1.4}
                    />
                  ) : (
                    <path
                      d={buildToothSvgPath(
                        14,
                        activeArch === 'upper' ? 3 : 29,
                        Math.min(20, 14 * tooth.widthScale),
                        Math.min(27, 13 * tooth.heightScale),
                        activeArch === 'upper',
                        tooth
                      )}
                      fill={tooth.type === 'gold' ? '#f59e0b' : '#f8fafc'}
                      stroke={isSel ? '#2563eb' : '#475569'}
                      strokeWidth={1.4}
                    />
                  )}
                </svg>
                <span className="text-[10px] font-medium whitespace-nowrap truncate max-w-full">
                  {typeMeta.shortLabel}
                </span>
              </button>
            );
          })}
        </div>

        {/* Selected Tooth Detailed Inspector */}
        {!selectedTooth && (
          <p className="rounded-lg border border-dashed border-slate-300 bg-slate-50 px-3 py-4 text-center text-[11px] text-slate-500">
            当前牙排暂无牙齿，点击上方「加一颗」后即可逐颗编辑形态与材质。
          </p>
        )}
        {selectedTooth && (
          <div className="rounded-lg border border-slate-200 bg-slate-50/40 p-4 space-y-3.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2 text-xs">
                <span className="font-semibold text-slate-900">
                  当前编辑：{activeArch === 'upper' ? '上排' : '下排'}第 {safeIndex + 1} 颗
                </span>
                <span className="text-slate-400">·</span>
                <span className="font-mono text-[11px] tabular-nums text-slate-600">
                  宽 {selectedTooth.widthScale.toFixed(2)}x · 长 {selectedTooth.heightScale.toFixed(2)}x
                </span>
              </div>
              <div className="flex flex-wrap items-center gap-1.5">
                <button
                  type="button"
                  onClick={handleMirrorToPair}
                  className="inline-flex items-center gap-1 rounded border border-slate-200 bg-white px-2 py-1 text-[11px] font-medium text-slate-700 hover:bg-slate-50 cursor-pointer whitespace-nowrap"
                  title="将当前牙齿的类型与对称几何复制到另一侧对应牙位"
                >
                  <CopyCheck className="h-3 w-3 text-blue-600" />
                  同步对称牙 (#{activeRow.length - safeIndex})
                </button>
                <button
                  type="button"
                  onClick={handleApplyTypeToArch}
                  className="rounded border border-slate-200 bg-white px-2 py-1 text-[11px] font-medium text-slate-700 hover:bg-slate-50 cursor-pointer whitespace-nowrap"
                >
                  应用到整排
                </button>
                <button
                  type="button"
                  onClick={() =>
                    updateSelectedTooth(() =>
                      makeDefaultTooth(activeArch, safeIndex, activeRow.length, mouthStyle)
                    )
                  }
                  className="rounded border border-slate-200 bg-white px-2 py-1 text-[11px] font-medium text-slate-600 hover:bg-slate-50 cursor-pointer whitespace-nowrap"
                >
                  重置此颗
                </button>
              </div>
            </div>

            {/* 7 Tooth Types */}
            <div>
              <div className="mb-1.5 text-[11px] font-medium text-slate-600">
                牙齿形态与材质类型
              </div>
              <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-7 gap-1.5">
                {TOOTH_TYPE_OPTIONS.map((opt) => {
                  const active = selectedTooth.type === opt.id;
                  return (
                    <button
                      key={opt.id}
                      type="button"
                      aria-pressed={active}
                      onClick={() => handleSelectToothType(opt.id)}
                      className={`rounded-md border px-2 py-1.5 text-[11px] font-medium transition-colors whitespace-nowrap cursor-pointer ${
                        active
                          ? 'border-blue-600 bg-blue-600 text-white'
                          : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
                      }`}
                    >
                      {opt.label}
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Individual Tooth Sliders */}
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-x-4 gap-y-3">
              <div>
                <div className="flex items-center justify-between text-xs">
                  <label htmlFor="tooth-width" className="font-medium text-slate-700">
                    宽度 Width
                  </label>
                  <span className="font-mono tabular-nums text-slate-900">
                    {selectedTooth.widthScale.toFixed(2)}x
                  </span>
                </div>
                <input
                  id="tooth-width"
                  type="range"
                  min={0.45}
                  max={1.8}
                  step={0.02}
                  value={selectedTooth.widthScale}
                  onChange={(e) =>
                    updateSelectedTooth((t) => ({
                      ...t,
                      widthScale: Number(e.target.value),
                    }))
                  }
                  className="mt-1.5 h-1.5 w-full cursor-pointer"
                />
              </div>

              <div>
                <div className="flex items-center justify-between text-xs">
                  <label htmlFor="tooth-height" className="font-medium text-slate-700">
                    长度 / 尖牙伸长
                  </label>
                  <span className="font-mono tabular-nums text-slate-900">
                    {selectedTooth.heightScale.toFixed(2)}x
                  </span>
                </div>
                <input
                  id="tooth-height"
                  type="range"
                  min={0.45}
                  max={2.3}
                  step={0.02}
                  value={selectedTooth.heightScale}
                  onChange={(e) =>
                    updateSelectedTooth((t) => ({
                      ...t,
                      heightScale: Number(e.target.value),
                    }))
                  }
                  className="mt-1.5 h-1.5 w-full cursor-pointer"
                />
              </div>

              <div>
                <div className="flex items-center justify-between text-xs">
                  <label htmlFor="tooth-pointiness" className="font-medium text-slate-700">
                    尖锐度 Pointiness
                  </label>
                  <span className="font-mono tabular-nums text-slate-900">
                    {Math.round(selectedTooth.pointiness * 100)}%
                  </span>
                </div>
                <input
                  id="tooth-pointiness"
                  type="range"
                  min={0}
                  max={1}
                  step={0.02}
                  value={selectedTooth.pointiness}
                  onChange={(e) =>
                    updateSelectedTooth((t) => ({
                      ...t,
                      pointiness: Number(e.target.value),
                    }))
                  }
                  className="mt-1.5 h-1.5 w-full cursor-pointer"
                />
              </div>

              <div>
                <div className="flex items-center justify-between text-xs">
                  <label htmlFor="tooth-offset-x" className="font-medium text-slate-700">
                    横向偏移 Offset X
                  </label>
                  <span className="font-mono tabular-nums text-slate-900">
                    {selectedTooth.offsetX >= 0 ? '+' : ''}
                    {selectedTooth.offsetX.toFixed(2)}
                  </span>
                </div>
                <input
                  id="tooth-offset-x"
                  type="range"
                  min={-0.45}
                  max={0.45}
                  step={0.02}
                  value={selectedTooth.offsetX}
                  onChange={(e) =>
                    updateSelectedTooth((t) => ({
                      ...t,
                      offsetX: Number(e.target.value),
                    }))
                  }
                  className="mt-1.5 h-1.5 w-full cursor-pointer"
                />
              </div>

              <div>
                <div className="flex items-center justify-between text-xs">
                  <label htmlFor="tooth-offset-y" className="font-medium text-slate-700">
                    牙尖探出 Offset Y
                  </label>
                  <span className="font-mono tabular-nums text-slate-900">
                    {selectedTooth.offsetY >= 0 ? '+' : ''}
                    {selectedTooth.offsetY.toFixed(2)}
                  </span>
                </div>
                <input
                  id="tooth-offset-y"
                  type="range"
                  min={-0.45}
                  max={0.55}
                  step={0.02}
                  value={selectedTooth.offsetY}
                  onChange={(e) =>
                    updateSelectedTooth((t) => ({
                      ...t,
                      offsetY: Number(e.target.value),
                    }))
                  }
                  className="mt-1.5 h-1.5 w-full cursor-pointer"
                />
              </div>

              <div>
                <div className="flex items-center justify-between text-xs">
                  <label htmlFor="tooth-tilt" className="font-medium text-slate-700">
                    倾斜角 Tilt
                  </label>
                  <span className="font-mono tabular-nums text-slate-900">
                    {selectedTooth.tiltDeg > 0 ? '+' : ''}
                    {selectedTooth.tiltDeg.toFixed(1)}°
                  </span>
                </div>
                <input
                  id="tooth-tilt"
                  type="range"
                  min={-28}
                  max={28}
                  step={0.5}
                  value={selectedTooth.tiltDeg}
                  onChange={(e) =>
                    updateSelectedTooth((t) => ({
                      ...t,
                      tiltDeg: Number(e.target.value),
                    }))
                  }
                  className="mt-1.5 h-1.5 w-full cursor-pointer"
                />
              </div>
            </div>
          </div>
        )}
      </div>

      {/* 2.5 Oral Cavity, Gums & Tongue Color/Style Customization */}
      <div className="pt-5 space-y-3.5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h3 className="text-xs font-semibold text-slate-900">
              口腔内腔 · 牙肉 · 舌头 颜色与样式（Cavity, Gums &amp; Tongue）
            </h3>
            <p className="text-[11px] text-slate-500">
              自定义张口可见的口腔内部底色、牙龈（牙肉）形态与颜色、以及舌头形状与色泽，实时同步至画布且不影响唇音性能
            </p>
          </div>
          <div className="vf-chiprow flex flex-nowrap sm:flex-wrap items-center gap-1 overflow-x-auto no-scrollbar pb-0.5 sm:pb-0">
            {ORAL_APPEARANCE_PRESETS.map((preset) => {
              const isMatch =
                (dentalConfig.gumColor || 'auto') === preset.gumColor &&
                (dentalConfig.gumStyle || 'natural') === preset.gumStyle &&
                (dentalConfig.cavityColor || 'auto') === preset.cavityColor &&
                (dentalConfig.cavityStyle || 'natural-depth') === preset.cavityStyle &&
                (dentalConfig.tongueColor || 'auto') === preset.tongueColor &&
                (dentalConfig.tongueStyle || 'anatomical') === preset.tongueStyle;
              return (
                <button
                  key={preset.id}
                  type="button"
                  onClick={() => {
                    const curTc = getTongueShapeConfigFast(dentalConfig);
                    const styleDefaults = createDefaultTongueShapeConfig(preset.tongueStyle);
                    onChangeDentalConfig({
                      ...dentalConfig,
                      gumColor: preset.gumColor,
                      gumStyle: preset.gumStyle,
                      cavityColor: preset.cavityColor,
                      cavityStyle: preset.cavityStyle,
                      tongueColor: preset.tongueColor,
                      tongueStyle: preset.tongueStyle,
                      tongueConfig: {
                        ...curTc,
                        widthScale: styleDefaults.widthScale,
                        tipSharpness: styleDefaults.tipSharpness,
                        forkDepth: styleDefaults.forkDepth,
                        sulcusDepth: styleDefaults.sulcusDepth,
                        sheenIntensity: styleDefaults.sheenIntensity,
                      },
                    });
                  }}
                  className={`rounded-md border px-2 py-1 text-[11px] font-medium transition-colors whitespace-nowrap cursor-pointer ${
                    isMatch
                      ? 'border-rose-500 bg-rose-50 text-rose-700 font-semibold'
                      : 'border-slate-200 bg-slate-50/70 text-slate-700 hover:border-slate-300 hover:bg-slate-100'
                  }`}
                >
                  {preset.label}
                </button>
              );
            })}
          </div>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-3 gap-3">
          {/* Gums Card */}
          <div className="rounded-xl border border-rose-200/80 bg-rose-50/30 p-3 space-y-2.5">
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-semibold text-rose-950">牙肉 / 牙龈（Gums）</span>
              <button
                type="button"
                onClick={() =>
                  onChangeDentalConfig({
                    ...dentalConfig,
                    gumColor: 'auto',
                    gumStyle: 'natural',
                  })
                }
                className="rounded border border-slate-200 bg-white px-1.5 py-0.5 text-[10px] text-slate-600 hover:bg-slate-50 cursor-pointer"
              >
                默认
              </button>
            </div>
            <div>
              <div className="mb-1 text-[10.5px] font-medium text-slate-600">牙肉样式 Style</div>
              <div className="flex flex-wrap gap-1">
                {GUM_STYLE_OPTIONS.map((opt) => {
                  const active = (dentalConfig.gumStyle || 'natural') === opt.id;
                  return (
                    <button
                      key={opt.id}
                      type="button"
                      aria-pressed={active}
                      onClick={() =>
                        onChangeDentalConfig({ ...dentalConfig, gumStyle: opt.id })
                      }
                      className={`rounded px-2 py-0.5 text-[10.5px] font-medium border transition-colors cursor-pointer whitespace-nowrap ${
                        active
                          ? 'border-rose-600 bg-rose-600 text-white'
                          : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
                      }`}
                    >
                      {opt.label}
                    </button>
                  );
                })}
              </div>
            </div>
            <div>
              <div className="mb-1 flex items-center justify-between text-[10.5px] font-medium text-slate-600">
                <span>牙肉颜色 Color</span>
                <span className="font-mono text-[10px] text-slate-500">
                  {dentalConfig.gumColor && dentalConfig.gumColor !== 'auto'
                    ? dentalConfig.gumColor
                    : '自动'}
                </span>
              </div>
              <div className="flex flex-wrap items-center gap-1.5">
                <button
                  type="button"
                  onClick={() =>
                    onChangeDentalConfig({ ...dentalConfig, gumColor: 'auto' })
                  }
                  className={`rounded border px-1.5 py-0.5 text-[10px] font-medium cursor-pointer ${
                    !dentalConfig.gumColor || dentalConfig.gumColor === 'auto'
                      ? 'border-rose-600 bg-rose-100 text-rose-800 font-semibold'
                      : 'border-slate-200 bg-white text-slate-600 hover:bg-slate-50'
                  }`}
                >
                  自动
                </button>
                {GUM_SWATCHES.map((hex) => (
                  <button
                    key={hex}
                    type="button"
                    aria-label={`牙肉颜色 ${hex}`}
                    onClick={() =>
                      onChangeDentalConfig({ ...dentalConfig, gumColor: hex })
                    }
                    className={`h-11 w-11 sm:h-6 sm:w-6 rounded-full border transition-transform cursor-pointer ${
                      dentalConfig.gumColor === hex
                        ? 'scale-110 border-slate-900 ring-2 ring-rose-400'
                        : 'border-white shadow-sm hover:scale-105'
                    }`}
                    style={{ backgroundColor: hex }}
                  />
                ))}
                <label
                  className="inline-flex items-center gap-1 rounded border border-slate-200 bg-white px-1.5 py-0.5 text-[10px] text-slate-700 cursor-pointer hover:bg-slate-50"
                  title="自定义牙肉取色"
                >
                  <input
                    type="color"
                    value={
                      dentalConfig.gumColor && dentalConfig.gumColor !== 'auto'
                        ? dentalConfig.gumColor
                        : '#9e3545'
                    }
                    onChange={(e) =>
                      onChangeDentalConfig({ ...dentalConfig, gumColor: e.target.value })
                    }
                    className="h-3.5 w-3.5 cursor-pointer border-0 bg-transparent p-0"
                  />
                  <span>取色</span>
                </label>
              </div>
            </div>
          </div>

          {/* Oral Cavity Card */}
          <div className="rounded-xl border border-slate-200 bg-slate-50/60 p-3 space-y-2.5">
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-semibold text-slate-900">口腔内腔（Oral Cavity）</span>
              <button
                type="button"
                onClick={() =>
                  onChangeDentalConfig({
                    ...dentalConfig,
                    cavityColor: 'auto',
                    cavityStyle: 'natural-depth',
                  })
                }
                className="rounded border border-slate-200 bg-white px-1.5 py-0.5 text-[10px] text-slate-600 hover:bg-slate-50 cursor-pointer"
              >
                默认
              </button>
            </div>
            <div>
              <div className="mb-1 text-[10.5px] font-medium text-slate-600">内腔质感 Style</div>
              <div className="flex flex-wrap gap-1">
                {CAVITY_STYLE_OPTIONS.map((opt) => {
                  const active = (dentalConfig.cavityStyle || 'natural-depth') === opt.id;
                  return (
                    <button
                      key={opt.id}
                      type="button"
                      aria-pressed={active}
                      onClick={() =>
                        onChangeDentalConfig({ ...dentalConfig, cavityStyle: opt.id })
                      }
                      className={`rounded px-2 py-0.5 text-[10.5px] font-medium border transition-colors cursor-pointer whitespace-nowrap ${
                        active
                          ? 'border-slate-900 bg-slate-900 text-white'
                          : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
                      }`}
                    >
                      {opt.label}
                    </button>
                  );
                })}
              </div>
            </div>
            <div>
              <div className="mb-1 flex items-center justify-between text-[10.5px] font-medium text-slate-600">
                <span>口腔底色 Color</span>
                <span className="font-mono text-[10px] text-slate-500">
                  {dentalConfig.cavityColor && dentalConfig.cavityColor !== 'auto'
                    ? dentalConfig.cavityColor
                    : '自动'}
                </span>
              </div>
              <div className="flex flex-wrap items-center gap-1.5">
                <button
                  type="button"
                  onClick={() =>
                    onChangeDentalConfig({ ...dentalConfig, cavityColor: 'auto' })
                  }
                  className={`rounded border px-1.5 py-0.5 text-[10px] font-medium cursor-pointer ${
                    !dentalConfig.cavityColor || dentalConfig.cavityColor === 'auto'
                      ? 'border-slate-800 bg-slate-200 text-slate-900 font-semibold'
                      : 'border-slate-200 bg-white text-slate-600 hover:bg-slate-50'
                  }`}
                >
                  自动
                </button>
                {CAVITY_SWATCHES.map((hex) => (
                  <button
                    key={hex}
                    type="button"
                    aria-label={`口腔底色 ${hex}`}
                    onClick={() =>
                      onChangeDentalConfig({ ...dentalConfig, cavityColor: hex })
                    }
                    className={`h-11 w-11 sm:h-6 sm:w-6 rounded-full border transition-transform cursor-pointer ${
                      dentalConfig.cavityColor === hex
                        ? 'scale-110 border-slate-900 ring-2 ring-slate-400'
                        : 'border-white shadow-sm hover:scale-105'
                    }`}
                    style={{ backgroundColor: hex }}
                  />
                ))}
                <label
                  className="inline-flex items-center gap-1 rounded border border-slate-200 bg-white px-1.5 py-0.5 text-[10px] text-slate-700 cursor-pointer hover:bg-slate-50"
                  title="自定义口腔底色"
                >
                  <input
                    type="color"
                    value={
                      dentalConfig.cavityColor && dentalConfig.cavityColor !== 'auto'
                        ? dentalConfig.cavityColor
                        : '#26080d'
                    }
                    onChange={(e) =>
                      onChangeDentalConfig({ ...dentalConfig, cavityColor: e.target.value })
                    }
                    className="h-3.5 w-3.5 cursor-pointer border-0 bg-transparent p-0"
                  />
                  <span>取色</span>
                </label>
              </div>
            </div>
          </div>

          {/* Tongue Card */}
          <div className="rounded-xl border border-pink-200/80 bg-pink-50/35 p-3 space-y-2.5">
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-semibold text-pink-950">舌头样式与色泽（Tongue）</span>
              <div className="flex items-center gap-1">
                {(() => {
                  const tc = getTongueShapeConfigFast(dentalConfig);
                  return (
                    <button
                      type="button"
                      onClick={() =>
                        onChangeDentalConfig({
                          ...dentalConfig,
                          tongueConfig: { ...tc, visible: !tc.visible },
                        })
                      }
                      aria-pressed={tc.visible}
                      className={`rounded border px-1.5 py-0.5 text-[10px] font-medium cursor-pointer ${
                        tc.visible
                          ? 'border-pink-500 bg-pink-100 text-pink-800'
                          : 'border-slate-300 bg-slate-100 text-slate-500'
                      }`}
                    >
                      {tc.visible ? '显示中' : '已隐藏'}
                    </button>
                  );
                })()}
                <button
                  type="button"
                  onClick={() =>
                    onChangeDentalConfig({
                      ...dentalConfig,
                      tongueColor: 'auto',
                      tongueStyle: 'anatomical',
                      tongueConfig: createDefaultTongueShapeConfig('anatomical'),
                    })
                  }
                  className="rounded border border-slate-200 bg-white px-1.5 py-0.5 text-[10px] text-slate-600 hover:bg-slate-50 cursor-pointer"
                >
                  默认
                </button>
              </div>
            </div>
            <div>
              <div className="mb-1 text-[10.5px] font-medium text-slate-600">舌头样式 Style</div>
              <div className="flex flex-wrap gap-1">
                {TONGUE_STYLE_OPTIONS.map((opt) => {
                  const active = (dentalConfig.tongueStyle || 'anatomical') === opt.id;
                  return (
                    <button
                      key={opt.id}
                      type="button"
                      aria-pressed={active}
                      onClick={() => {
                        const curTc = getTongueShapeConfigFast(dentalConfig);
                        const styleDefaults = createDefaultTongueShapeConfig(opt.id);
                        onChangeDentalConfig({
                          ...dentalConfig,
                          tongueStyle: opt.id,
                          tongueConfig: {
                            ...curTc,
                            widthScale: styleDefaults.widthScale,
                            tipSharpness: styleDefaults.tipSharpness,
                            forkDepth: styleDefaults.forkDepth,
                            sulcusDepth: styleDefaults.sulcusDepth,
                            sheenIntensity: styleDefaults.sheenIntensity,
                          },
                        });
                      }}
                      className={`rounded px-2 py-0.5 text-[10.5px] font-medium border transition-colors cursor-pointer whitespace-nowrap ${
                        active
                          ? 'border-pink-600 bg-pink-600 text-white'
                          : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
                      }`}
                    >
                      {opt.label}
                    </button>
                  );
                })}
              </div>
            </div>
            <div>
              <div className="mb-1 flex items-center justify-between text-[10.5px] font-medium text-slate-600">
                <span>舌头颜色 Color</span>
                <span className="font-mono text-[10px] text-slate-500">
                  {dentalConfig.tongueColor && dentalConfig.tongueColor !== 'auto'
                    ? dentalConfig.tongueColor
                    : '自动'}
                </span>
              </div>
              <div className="flex flex-wrap items-center gap-1.5">
                <button
                  type="button"
                  onClick={() =>
                    onChangeDentalConfig({ ...dentalConfig, tongueColor: 'auto' })
                  }
                  className={`rounded border px-1.5 py-0.5 text-[10px] font-medium cursor-pointer ${
                    !dentalConfig.tongueColor || dentalConfig.tongueColor === 'auto'
                      ? 'border-pink-600 bg-pink-100 text-pink-800 font-semibold'
                      : 'border-slate-200 bg-white text-slate-600 hover:bg-slate-50'
                  }`}
                >
                  自动
                </button>
                {TONGUE_SWATCHES.map((hex) => (
                  <button
                    key={hex}
                    type="button"
                    aria-label={`舌头颜色 ${hex}`}
                    onClick={() =>
                      onChangeDentalConfig({ ...dentalConfig, tongueColor: hex })
                    }
                    className={`h-11 w-11 sm:h-6 sm:w-6 rounded-full border transition-transform cursor-pointer ${
                      dentalConfig.tongueColor === hex
                        ? 'scale-110 border-slate-900 ring-2 ring-pink-400'
                        : 'border-white shadow-sm hover:scale-105'
                    }`}
                    style={{ backgroundColor: hex }}
                  />
                ))}
                <label
                  className="inline-flex items-center gap-1 rounded border border-slate-200 bg-white px-1.5 py-0.5 text-[10px] text-slate-700 cursor-pointer hover:bg-slate-50"
                  title="自定义舌头取色"
                >
                  <input
                    type="color"
                    value={
                      dentalConfig.tongueColor && dentalConfig.tongueColor !== 'auto'
                        ? dentalConfig.tongueColor
                        : '#d6747e'
                    }
                    onChange={(e) =>
                      onChangeDentalConfig({ ...dentalConfig, tongueColor: e.target.value })
                    }
                    className="h-3.5 w-3.5 cursor-pointer border-0 bg-transparent p-0"
                  />
                  <span>取色</span>
                </label>
              </div>
            </div>
          </div>
        </div>

        {/* Dedicated Tongue Size, Shape & Phoneme-Coupled Motion Config */}
        {(() => {
          const tc = getTongueShapeConfigFast(dentalConfig);
          const curStyle = (dentalConfig.tongueStyle || 'anatomical') as TongueStyle;
          const updateTc = (patch: Partial<TongueShapeConfig>) => {
            onChangeDentalConfig({
              ...dentalConfig,
              tongueConfig: { ...tc, ...patch },
            });
          };
          const activeMotionDesc =
            TONGUE_MOTION_PRESETS.find((p) => p.id === tc.motionPreset)?.desc ??
            '独立控制舌头对音素的响应幅度与平滑阻尼，不影响唇动同步节奏';
          return (
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-3.5">
              {/* Left: Tongue Size & Geometry */}
              <div className="rounded-xl border border-pink-200/80 bg-pink-50/25 p-3.5 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <div className="text-xs font-semibold text-pink-950">
                      舌头尺寸与几何形状（Size &amp; Shape）
                    </div>
                    <div className="text-[10.5px] text-pink-800/75">
                      调节舌体宽窄、伸展长度、舌尖锐度、分叉/心形凹槽及湿润高光
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      const shapeDefaults = createDefaultTongueShapeConfig(curStyle);
                      updateTc({
                        visible: true,
                        widthScale: shapeDefaults.widthScale,
                        lengthScale: shapeDefaults.lengthScale,
                        tipWidthScale: shapeDefaults.tipWidthScale,
                        tipSharpness: shapeDefaults.tipSharpness,
                        forkDepth: shapeDefaults.forkDepth,
                        sulcusDepth: shapeDefaults.sulcusDepth,
                        sheenIntensity: shapeDefaults.sheenIntensity,
                        restHeight: shapeDefaults.restHeight,
                        archSlopeGain: shapeDefaults.archSlopeGain ?? 1.0,
                        thicknessGain: shapeDefaults.thicknessGain ?? 1.0,
                      });
                    }}
                    className="rounded border border-slate-200 bg-white px-2 py-0.5 text-[10.5px] font-medium text-slate-600 hover:bg-slate-50 cursor-pointer whitespace-nowrap"
                  >
                    重置形状
                  </button>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-x-4 gap-y-2.5">
                  {(
                    [
                      {
                        key: 'widthScale',
                        label: '舌体宽度 Width',
                        min: 0.5,
                        max: 1.55,
                        step: 0.02,
                        fmt: (v: number) => `${Math.round(v * 100)}%`,
                      },
                      {
                        key: 'lengthScale',
                        label: '舌体长度 Length',
                        min: 0.55,
                        max: 1.5,
                        step: 0.02,
                        fmt: (v: number) => `${Math.round(v * 100)}%`,
                      },
                      {
                        key: 'tipWidthScale',
                        label: '舌尖宽窄 Tip Width',
                        min: 0.45,
                        max: 1.55,
                        step: 0.02,
                        fmt: (v: number) => `${Math.round(v * 100)}%`,
                      },
                      {
                        key: 'tipSharpness',
                        label: '舌尖锐度 Tip Sharpness',
                        min: 0,
                        max: 1,
                        step: 0.02,
                        fmt: (v: number) => `${Math.round(v * 100)}%`,
                      },
                      {
                        key: 'forkDepth',
                        label: '分叉/心凹 Fork Depth',
                        min: 0,
                        max: 1,
                        step: 0.02,
                        fmt: (v: number) => `${Math.round(v * 100)}%`,
                      },
                      {
                        key: 'restHeight',
                        label: '基础舌位 Rest Height',
                        min: -0.65,
                        max: 0.65,
                        step: 0.02,
                        fmt: (v: number) => `${v >= 0 ? '+' : ''}${Math.round(v * 100)}%`,
                      },
                      {
                        key: 'sulcusDepth',
                        label: '舌中沟深 Sulcus',
                        min: 0,
                        max: 2,
                        step: 0.05,
                        fmt: (v: number) => `${Math.round(v * 100)}%`,
                      },
                      {
                        key: 'sheenIntensity',
                        label: '湿润高光 Sheen',
                        min: 0,
                        max: 2,
                        step: 0.05,
                        fmt: (v: number) => `${Math.round(v * 100)}%`,
                      },
                    ] as const
                  ).map((ctrl) => {
                    const val = tc[ctrl.key];
                    return (
                      <div key={ctrl.key}>
                        <div className="flex items-center justify-between text-[11px]">
                          <label htmlFor={`tongue-shape-${ctrl.key}`} className="font-medium text-slate-700">
                            {ctrl.label}
                          </label>
                          <span className="font-mono tabular-nums text-slate-900">
                            {ctrl.fmt(val)}
                          </span>
                        </div>
                        <input
                          id={`tongue-shape-${ctrl.key}`}
                          type="range"
                          min={ctrl.min}
                          max={ctrl.max}
                          step={ctrl.step}
                          value={val}
                          onChange={(e) => updateTc({ [ctrl.key]: Number(e.target.value) })}
                          className="mt-1 h-1.5 w-full accent-pink-600 cursor-pointer"
                        />
                      </div>
                    );
                  })}
                </div>
              </div>

              {/* Right: Phoneme-Coupled Tongue Motion Rules */}
              <div className="rounded-xl border border-violet-200/80 bg-violet-50/30 p-3.5 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <div className="text-xs font-semibold text-violet-950">
                      音素联动舌头运动规律（Phoneme Motion Rules）
                    </div>
                    <div className="text-[10.5px] text-violet-800/80">
                      {activeMotionDesc}
                    </div>
                  </div>
                </div>

                <div className="flex flex-wrap gap-1.5">
                  {TONGUE_MOTION_PRESETS.map((preset) => {
                    const active = tc.motionPreset === preset.id;
                    return (
                      <button
                        key={preset.id}
                        type="button"
                        title={preset.desc}
                        onClick={() => updateTc({ ...preset.patch })}
                        className={`rounded-md border px-2 py-1 text-[10.5px] font-medium transition-colors cursor-pointer whitespace-nowrap ${
                          active
                            ? 'border-violet-600 bg-violet-600 text-white'
                            : 'border-slate-200 bg-white text-slate-700 hover:bg-violet-50'
                        }`}
                      >
                        {preset.label}
                      </button>
                    );
                  })}
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-x-4 gap-y-2.5">
                  {(
                    [
                      {
                        key: 'liftGain',
                        label: '齿龈抬升 (D/T/N/L)',
                        min: 0,
                        max: 2,
                        step: 0.02,
                        fmt: (v: number) => `${Math.round(v * 100)}%`,
                      },
                      {
                        key: 'curlGain',
                        label: '翘舌卷曲 (ZH/SH/R)',
                        min: 0,
                        max: 2,
                        step: 0.02,
                        fmt: (v: number) => `${Math.round(v * 100)}%`,
                      },
                      {
                        key: 'bladeGain',
                        label: '舌面贴腭 (I/E/J/Q)',
                        min: 0,
                        max: 2,
                        step: 0.02,
                        fmt: (v: number) => `${Math.round(v * 100)}%`,
                      },
                      {
                        key: 'protrusionGain',
                        label: '齿间吐舌 (TH)',
                        min: 0,
                        max: 2,
                        step: 0.02,
                        fmt: (v: number) => `${Math.round(v * 100)}%`,
                      },
                      {
                        key: 'flattenInRound',
                        label: '圆唇放平 (O/U)',
                        min: 0,
                        max: 2,
                        step: 0.02,
                        fmt: (v: number) => `${Math.round(v * 100)}%`,
                      },
                      {
                        key: 'motionSmoothness',
                        label: '舌动顺滑度 Smoothness',
                        min: 0,
                        max: 1,
                        step: 0.02,
                        fmt: (v: number) => `${Math.round(v * 100)}%`,
                      },
                      {
                        key: 'microDrift',
                        label: '微颤生物感 Micro-Drift',
                        min: 0,
                        max: 2,
                        step: 0.05,
                        fmt: (v: number) => `${Math.round(v * 100)}%`,
                      },
                      {
                        key: 'archSlopeGain',
                        label: '张口拱起坡度 Arch Slope',
                        min: 0,
                        max: 2,
                        step: 0.02,
                        fmt: (v: number) => `${Math.round(v * 100)}%`,
                      },
                      {
                        key: 'thicknessGain',
                        label: '舌体立体厚度 Thickness',
                        min: 0,
                        max: 2,
                        step: 0.02,
                        fmt: (v: number) => `${Math.round(v * 100)}%`,
                      },
                    ] as const
                  ).map((ctrl) => {
                    const val = tc[ctrl.key] ?? 1.0;
                    return (
                      <div key={ctrl.key}>
                        <div className="flex items-center justify-between text-[11px]">
                          <label htmlFor={`tongue-motion-${ctrl.key}`} className="font-medium text-slate-700">
                            {ctrl.label}
                          </label>
                          <span className="font-mono tabular-nums text-slate-900">
                            {ctrl.fmt(val)}
                          </span>
                        </div>
                        <input
                          id={`tongue-motion-${ctrl.key}`}
                          type="range"
                          min={ctrl.min}
                          max={ctrl.max}
                          step={ctrl.step}
                          value={val}
                          onChange={(e) => updateTc({ [ctrl.key]: Number(e.target.value) })}
                          className="mt-1 h-1.5 w-full accent-violet-600 cursor-pointer"
                        />
                      </div>
                    );
                  })}
                </div>
              </div>
            </div>
          );
        })()}
      </div>

      {/* 3. Mouth Pose & 3-Part Tongue Articulation Debugger */}
      <div className="pt-5 space-y-4">
        <div className="flex items-center justify-between">
          <div>
            <h3 className="text-xs font-semibold text-slate-900">
              口型张合与三维舌位调试（Mouth &amp; 3-Part Tongue Debugger）
            </h3>
            <p className="text-[11px] text-slate-500">
              直接拖动参数调试张口、圆唇、咬唇以及舌体升降、卷曲、贴腭与吐舌
            </p>
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-x-4 gap-y-3">
          {(
            [
              {
                key: 'openness',
                label: '张口幅度 Openness',
                min: 0,
                max: 1,
                step: 0.01,
                fmt: (v: number) => `${Math.round(v * 100)}%`,
              },
              {
                key: 'spread',
                label: '嘴角展收 Spread',
                min: -0.55,
                max: 0.85,
                step: 0.01,
                fmt: (v: number) => `${v >= 0 ? '+' : ''}${Math.round(v * 100)}%`,
              },
              {
                key: 'roundness',
                label: '圆唇嘟嘴 Roundness',
                min: 0,
                max: 1,
                step: 0.01,
                fmt: (v: number) => `${Math.round(v * 100)}%`,
              },
              {
                key: 'lipPress',
                label: '双唇抿紧 Lip Press',
                min: 0,
                max: 1,
                step: 0.01,
                fmt: (v: number) => `${Math.round(v * 100)}%`,
              },
              {
                key: 'labiodental',
                label: '上齿咬唇 Labiodental',
                min: 0,
                max: 1,
                step: 0.01,
                fmt: (v: number) => `${Math.round(v * 100)}%`,
              },
              {
                key: 'tongueLift',
                label: '舌体抬升 Tongue Lift',
                min: 0,
                max: 1,
                step: 0.01,
                fmt: (v: number) => `${Math.round(v * 100)}%`,
              },
              {
                key: 'tongueCurl',
                label: '舌尖卷曲/外倾 Tongue Curl',
                min: -1,
                max: 1,
                step: 0.01,
                fmt: (v: number) => `${v >= 0 ? '+' : ''}${Math.round(v * 100)}%`,
              },
              {
                key: 'tongueBlade',
                label: '舌面贴腭 Tongue Blade',
                min: 0,
                max: 1,
                step: 0.01,
                fmt: (v: number) => `${Math.round(v * 100)}%`,
              },
              {
                key: 'tongueProtrusion',
                label: '吐舌伸出 Protrusion',
                min: 0,
                max: 1,
                step: 0.01,
                fmt: (v: number) => `${Math.round(v * 100)}%`,
              },
            ] as const
          ).map((ctrl) => {
            const val = oralParams[ctrl.key];
            return (
              <div key={ctrl.key}>
                <div className="flex items-center justify-between text-xs">
                  <label
                    htmlFor={`oral-dbg-${ctrl.key}`}
                    className="font-medium text-slate-700"
                  >
                    {ctrl.label}
                  </label>
                  <span className="font-mono tabular-nums text-slate-900">
                    {ctrl.fmt(val)}
                  </span>
                </div>
                <input
                  id={`oral-dbg-${ctrl.key}`}
                  type="range"
                  min={ctrl.min}
                  max={ctrl.max}
                  step={ctrl.step}
                  value={val}
                  onChange={(e) => {
                    if (!oralDebugActive) onToggleOralDebugActive(true);
                    if (oralDebugAutoCycle) onToggleOralDebugAutoCycle(false);
                    onChangeOralParams({
                      ...oralParams,
                      [ctrl.key]: Number(e.target.value),
                    });
                  }}
                  className="mt-1.5 h-1.5 w-full cursor-pointer"
                />
              </div>
            );
          })}
        </div>

        {/* Directional Lip-Sync Sensitivity Controls */}
        <div className="rounded-lg border border-slate-200 bg-slate-50/75 p-3 space-y-2.5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="text-[11.5px] font-semibold text-slate-800">
              对口型敏锐度分向调节（Lip-Sync Sensitivity · 纵向 / 横向独立控制）
            </span>
            <button
              type="button"
              onClick={() => {
                onChangeSensitivity(1.25);
                onChangeVerticalSensitivity(1.0);
                onChangeHorizontalSensitivity(1.0);
              }}
              className="rounded border border-slate-200 bg-white px-2 py-0.5 text-[10.5px] font-medium text-slate-600 hover:bg-slate-100 cursor-pointer whitespace-nowrap"
            >
              恢复默认 (1.25 / 1.00 / 1.00)
            </button>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-x-4 gap-y-2.5">
            <div>
              <div className="flex items-center justify-between text-[11px]">
                <label htmlFor="oral-sens-master" className="font-medium text-slate-700">
                  总体敏锐度 Master
                </label>
                <span className="font-mono tabular-nums text-slate-900">{sensitivity.toFixed(2)}x</span>
              </div>
              <input
                id="oral-sens-master"
                type="range"
                min={0}
                max={2.2}
                step={0.05}
                value={sensitivity}
                onChange={(e) => onChangeSensitivity(Number(e.target.value))}
                className="mt-1 h-1.5 w-full cursor-pointer"
              />
            </div>
            <div>
              <div className="flex items-center justify-between text-[11px]">
                <label htmlFor="oral-sens-vertical" className="font-medium text-slate-700">
                  纵向敏锐度 Vertical (张口幅)
                </label>
                <span className="font-mono tabular-nums text-slate-900">
                  {verticalSensitivity.toFixed(2)}x
                </span>
              </div>
              <input
                id="oral-sens-vertical"
                type="range"
                min={0}
                max={2.5}
                step={0.05}
                value={verticalSensitivity}
                onChange={(e) => onChangeVerticalSensitivity(Number(e.target.value))}
                className="mt-1 h-1.5 w-full accent-indigo-600 cursor-pointer"
              />
            </div>
            <div>
              <div className="flex items-center justify-between text-[11px]">
                <label htmlFor="oral-sens-horizontal" className="font-medium text-slate-700">
                  横向敏锐度 Horizontal (展唇/嘟嘴)
                </label>
                <span className="font-mono tabular-nums text-slate-900">
                  {horizontalSensitivity.toFixed(2)}x
                </span>
              </div>
              <input
                id="oral-sens-horizontal"
                type="range"
                min={0}
                max={2.5}
                step={0.05}
                value={horizontalSensitivity}
                onChange={(e) => onChangeHorizontalSensitivity(Number(e.target.value))}
                className="mt-1 h-1.5 w-full accent-indigo-600 cursor-pointer"
              />
            </div>
          </div>
        </div>
      </div>

      {/* 3.5 Big Laugh & O-Pucker Expressive Mouth Config */}
      <div className="pt-5 space-y-3.5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h3 className="text-xs font-semibold text-slate-900">
              大笑与 O 型嘟嘴专项配置（Big Laugh &amp; O-Pucker Config）
            </h3>
            <p className="text-[11px] text-slate-500">
              强化大笑时的横向拉伸、上扬嘴角、上排亮齿与提肌笑纹，以及 O 型嘟嘴时的紧缩圆孔、唇缘前凸高光与牙齿内隐
            </p>
          </div>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
          {/* Big Laugh Card */}
          <div className="rounded-xl border border-amber-200/80 bg-amber-50/40 p-3.5 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <div className="text-xs font-semibold text-amber-950">大笑配置（Big Laugh）</div>
                <div className="text-[10.5px] text-amber-800/80">
                  控制开心/欢呼及高展唇口型的横向张力、嘴角上挑弧度与露齿亮度
                </div>
              </div>
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => {
                    const preset = ORAL_VISEME_PRESETS.find((p) => p.id === 'big-laugh');
                    if (preset) {
                      onToggleOralDebugActive(true);
                      onToggleOralDebugAutoCycle(false);
                      onChangeOralParams(preset.pose);
                    }
                  }}
                  className="rounded-md border border-amber-300 bg-amber-100 px-2 py-1 text-[11px] font-semibold text-amber-900 hover:bg-amber-200 cursor-pointer whitespace-nowrap"
                >
                  预览大笑口型
                </button>
                <button
                  type="button"
                  onClick={() =>
                    onChangeMouthExpressiveConfig({
                      ...mouthExpressiveConfig,
                      bigLaugh: { ...DEFAULT_BIG_LAUGH_CONFIG },
                    })
                  }
                  className="rounded-md border border-slate-200 bg-white px-2 py-1 text-[11px] font-medium text-slate-600 hover:bg-slate-50 cursor-pointer whitespace-nowrap"
                >
                  重置
                </button>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-x-4 gap-y-2.5">
              {(
                [
                  {
                    key: 'widthBoost',
                    label: '大笑展宽 Width Boost',
                    min: 0.7,
                    max: 2.2,
                    step: 0.05,
                    fmt: (v: number) => `${v.toFixed(2)}x`,
                  },
                  {
                    key: 'cornerLift',
                    label: '嘴角上扬 Corner Lift',
                    min: 0,
                    max: 2.5,
                    step: 0.05,
                    fmt: (v: number) => `${v.toFixed(2)}x`,
                  },
                  {
                    key: 'upperTeethReveal',
                    label: '上齿外露 Teeth Reveal',
                    min: 0,
                    max: 2.2,
                    step: 0.05,
                    fmt: (v: number) => `${v.toFixed(2)}x`,
                  },
                  {
                    key: 'cheekLift',
                    label: '苹果肌笑纹 Cheek Lift',
                    min: 0,
                    max: 2.2,
                    step: 0.05,
                    fmt: (v: number) => `${v.toFixed(2)}x`,
                  },
                  {
                    key: 'emotionCoupling',
                    label: '情绪联动 Emotion Link',
                    min: 0,
                    max: 1.5,
                    step: 0.05,
                    fmt: (v: number) => `${Math.round(v * 100)}%`,
                  },
                  {
                    key: 'idleAmount',
                    label: '待机大笑幅度 Idle Laugh',
                    min: 0,
                    max: 1,
                    step: 0.02,
                    fmt: (v: number) => `${Math.round(v * 100)}%`,
                  },
                ] as const
              ).map((ctrl) => {
                const val = mouthExpressiveConfig.bigLaugh[ctrl.key];
                return (
                  <div key={ctrl.key}>
                    <div className="flex items-center justify-between text-[11.5px]">
                      <label htmlFor={`expr-laugh-${ctrl.key}`} className="font-medium text-slate-700">
                        {ctrl.label}
                      </label>
                      <span className="font-mono tabular-nums text-slate-900">{ctrl.fmt(val)}</span>
                    </div>
                    <input
                      id={`expr-laugh-${ctrl.key}`}
                      type="range"
                      min={ctrl.min}
                      max={ctrl.max}
                      step={ctrl.step}
                      value={val}
                      onChange={(e) =>
                        onChangeMouthExpressiveConfig({
                          ...mouthExpressiveConfig,
                          bigLaugh: {
                            ...mouthExpressiveConfig.bigLaugh,
                            [ctrl.key]: Number(e.target.value),
                          },
                        })
                      }
                      className="mt-1 h-1.5 w-full accent-amber-600 cursor-pointer"
                    />
                  </div>
                );
              })}
            </div>
          </div>

          {/* O-Pucker Card */}
          <div className="rounded-xl border border-rose-200/80 bg-rose-50/40 p-3.5 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <div className="text-xs font-semibold text-rose-950">O 型嘟嘴配置（O-Pucker）</div>
                <div className="text-[10.5px] text-rose-800/80">
                  突破横向最小限制实现紧缩圆孔，增强唇瓣前凸高光圈、收角褶皱与齿列内退
                </div>
              </div>
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => {
                    const preset = ORAL_VISEME_PRESETS.find((p) => p.id === 'o-pucker');
                    if (preset) {
                      onToggleOralDebugActive(true);
                      onToggleOralDebugAutoCycle(false);
                      onChangeOralParams(preset.pose);
                    }
                  }}
                  className="rounded-md border border-rose-300 bg-rose-100 px-2 py-1 text-[11px] font-semibold text-rose-900 hover:bg-rose-200 cursor-pointer whitespace-nowrap"
                >
                  预览 O 型嘟嘴
                </button>
                <button
                  type="button"
                  onClick={() => {
                    const preset = ORAL_VISEME_PRESETS.find((p) => p.id === 'kiss-pout');
                    if (preset) {
                      onToggleOralDebugActive(true);
                      onToggleOralDebugAutoCycle(false);
                      onChangeOralParams(preset.pose);
                    }
                  }}
                  className="rounded-md border border-rose-200 bg-white px-2 py-1 text-[11px] font-medium text-rose-800 hover:bg-rose-100 cursor-pointer whitespace-nowrap"
                >
                  紧缩嘟嘴
                </button>
                <button
                  type="button"
                  onClick={() =>
                    onChangeMouthExpressiveConfig({
                      ...mouthExpressiveConfig,
                      oPucker: { ...DEFAULT_O_PUCKER_CONFIG },
                    })
                  }
                  className="rounded-md border border-slate-200 bg-white px-2 py-1 text-[11px] font-medium text-slate-600 hover:bg-slate-50 cursor-pointer whitespace-nowrap"
                >
                  重置
                </button>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-x-4 gap-y-2.5">
              {(
                [
                  {
                    key: 'pinchStrength',
                    label: '聚拢收窄 Pinch Width',
                    min: 0.4,
                    max: 2.2,
                    step: 0.05,
                    fmt: (v: number) => `${v.toFixed(2)}x`,
                  },
                  {
                    key: 'ringRoundness',
                    label: '圆孔弧度 O-Ring Shape',
                    min: 0.4,
                    max: 2.2,
                    step: 0.05,
                    fmt: (v: number) => `${v.toFixed(2)}x`,
                  },
                  {
                    key: 'lipProtrusion',
                    label: '嘟唇外凸 Lip Cushion',
                    min: 0,
                    max: 2.2,
                    step: 0.05,
                    fmt: (v: number) => `${v.toFixed(2)}x`,
                  },
                  {
                    key: 'teethRecession',
                    label: '牙齿内隐 Teeth Hide',
                    min: 0,
                    max: 1,
                    step: 0.02,
                    fmt: (v: number) => `${Math.round(v * 100)}%`,
                  },
                  {
                    key: 'emotionCoupling',
                    label: '惊讶/害羞联动 Emotion',
                    min: 0,
                    max: 1.5,
                    step: 0.05,
                    fmt: (v: number) => `${Math.round(v * 100)}%`,
                  },
                  {
                    key: 'idleAmount',
                    label: '待机嘟嘴幅度 Idle Pout',
                    min: 0,
                    max: 1,
                    step: 0.02,
                    fmt: (v: number) => `${Math.round(v * 100)}%`,
                  },
                ] as const
              ).map((ctrl) => {
                const val = mouthExpressiveConfig.oPucker[ctrl.key];
                return (
                  <div key={ctrl.key}>
                    <div className="flex items-center justify-between text-[11.5px]">
                      <label htmlFor={`expr-pucker-${ctrl.key}`} className="font-medium text-slate-700">
                        {ctrl.label}
                      </label>
                      <span className="font-mono tabular-nums text-slate-900">{ctrl.fmt(val)}</span>
                    </div>
                    <input
                      id={`expr-pucker-${ctrl.key}`}
                      type="range"
                      min={ctrl.min}
                      max={ctrl.max}
                      step={ctrl.step}
                      value={val}
                      onChange={(e) =>
                        onChangeMouthExpressiveConfig({
                          ...mouthExpressiveConfig,
                          oPucker: {
                            ...mouthExpressiveConfig.oPucker,
                            [ctrl.key]: Number(e.target.value),
                          },
                        })
                      }
                      className="mt-1 h-1.5 w-full accent-rose-600 cursor-pointer"
                    />
                  </div>
                );
              })}
            </div>
          </div>
        </div>

        {/* 3b. Per-Viseme Fine-Tuning (各音素口型微调) */}
        {(() => {
          const curEntry: VisemeTuningEntry = {
            ...DEFAULT_VISEME_TUNING_ENTRY,
            ...(mouthExpressiveConfig.visemeTuning?.[selectedVisemeTune] ?? {}),
          };
          const updateVisemeEntry = (patch: Partial<VisemeTuningEntry>) => {
            onChangeMouthExpressiveConfig({
              ...mouthExpressiveConfig,
              visemeTuning: {
                ...(mouthExpressiveConfig.visemeTuning ?? {}),
                [selectedVisemeTune]: {
                  ...curEntry,
                  ...patch,
                },
              },
            });
          };
          const resetVisemeEntry = () => {
            const nextMap = { ...(mouthExpressiveConfig.visemeTuning ?? {}) };
            delete nextMap[selectedVisemeTune];
            onChangeMouthExpressiveConfig({
              ...mouthExpressiveConfig,
              visemeTuning: Object.keys(nextMap).length > 0 ? nextMap : undefined,
            });
          };
          const previewThisViseme = () => {
            const matched = ORAL_VISEME_PRESETS.find((p) => p.id === selectedVisemeTune);
            if (matched) {
              if (!oralDebugActive) onToggleOralDebugActive(true);
              if (oralDebugAutoCycle) onToggleOralDebugAutoCycle(false);
              onChangeOralParams({ ...matched.pose });
            }
          };
          const isEntryDirty = (e?: VisemeTuningEntry) =>
            Boolean(
              e &&
                (Math.abs(e.opennessScale - 1) > 0.005 ||
                  Math.abs(e.widthScale - 1) > 0.005 ||
                  Math.abs(e.roundnessOffset) > 0.005 ||
                  Math.abs(e.tongueLiftOffset) > 0.005 ||
                  Math.abs(e.tongueCurlOffset ?? 0) > 0.005 ||
                  Math.abs(e.tongueBladeOffset ?? 0) > 0.005 ||
                  Math.abs(e.tongueProtrusionOffset ?? 0) > 0.005)
            );
          const tunedCount = VISEME_TUNING_IDS.filter((id) =>
            isEntryDirty(mouthExpressiveConfig.visemeTuning?.[id])
          ).length;

          return (
            <div className="rounded-xl border border-indigo-200/80 bg-indigo-50/40 p-3.5 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <div className="text-xs font-semibold text-slate-900">
                    各音素口型微调（Per-Viseme Fine-Tuning）
                    {tunedCount > 0 && (
                      <span className="ml-1.5 font-mono text-[10px] font-semibold text-indigo-700">
                        · {tunedCount} 个已调整
                      </span>
                    )}
                  </div>
                  <p className="text-[11px] text-slate-500">
                    针对单个音素微调张口、唇宽、圆拢以及舌体抬升、卷曲、贴腭与吐舌运动规律，实时平滑融合生效
                  </p>
                </div>
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={previewThisViseme}
                    className="inline-flex items-center gap-1 rounded border border-indigo-300 bg-white px-2 py-1 text-[10.5px] font-medium text-indigo-700 hover:bg-indigo-50 cursor-pointer whitespace-nowrap"
                  >
                    <Eye className="h-3 w-3" />
                    画布预览此音素
                  </button>
                  <button
                    type="button"
                    onClick={resetVisemeEntry}
                    className="rounded border border-slate-200 bg-white px-2 py-1 text-[10.5px] font-medium text-slate-600 hover:bg-slate-50 cursor-pointer whitespace-nowrap"
                  >
                    重置此音素
                  </button>
                </div>
              </div>

              <div className="flex flex-wrap gap-1.5">
                {VISEME_TUNING_IDS.map((vid) => {
                  const presetMeta = ORAL_VISEME_PRESETS.find((p) => p.id === vid);
                  const isDirty = isEntryDirty(mouthExpressiveConfig.visemeTuning?.[vid]);
                  const isSel = selectedVisemeTune === vid;
                  return (
                    <button
                      key={vid}
                      type="button"
                      onClick={() => {
                        setSelectedVisemeTune(vid);
                        const matched = ORAL_VISEME_PRESETS.find((p) => p.id === vid);
                        if (matched && oralDebugActive) {
                          if (oralDebugAutoCycle) onToggleOralDebugAutoCycle(false);
                          onChangeOralParams({ ...matched.pose });
                        }
                      }}
                      className={`rounded-md border px-2 py-1 text-[11px] font-medium transition-colors cursor-pointer whitespace-nowrap ${
                        isSel
                          ? 'border-indigo-600 bg-indigo-600 text-white'
                          : isDirty
                            ? 'border-indigo-300 bg-indigo-100/70 text-indigo-900 hover:bg-indigo-100'
                            : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
                      }`}
                    >
                      {presetMeta?.label ?? vid.toUpperCase()}
                      {isDirty ? ' *' : ''}
                    </button>
                  );
                })}
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 pt-1">
                <div>
                  <div className="flex items-center justify-between text-[11.5px]">
                    <label htmlFor="vt-open-scale" className="font-medium text-slate-700">
                      张口幅度 Openness
                    </label>
                    <span className="font-mono tabular-nums text-slate-900">
                      {Math.round(curEntry.opennessScale * 100)}%
                    </span>
                  </div>
                  <input
                    id="vt-open-scale"
                    type="range"
                    min={0.5}
                    max={1.75}
                    step={0.02}
                    value={curEntry.opennessScale}
                    onChange={(e) => updateVisemeEntry({ opennessScale: Number(e.target.value) })}
                    className="mt-1 h-1.5 w-full accent-indigo-600 cursor-pointer"
                  />
                </div>

                <div>
                  <div className="flex items-center justify-between text-[11.5px]">
                    <label htmlFor="vt-width-scale" className="font-medium text-slate-700">
                      唇宽展合 Width
                    </label>
                    <span className="font-mono tabular-nums text-slate-900">
                      {Math.round(curEntry.widthScale * 100)}%
                    </span>
                  </div>
                  <input
                    id="vt-width-scale"
                    type="range"
                    min={0.55}
                    max={1.65}
                    step={0.02}
                    value={curEntry.widthScale}
                    onChange={(e) => updateVisemeEntry({ widthScale: Number(e.target.value) })}
                    className="mt-1 h-1.5 w-full accent-indigo-600 cursor-pointer"
                  />
                </div>

                <div>
                  <div className="flex items-center justify-between text-[11.5px]">
                    <label htmlFor="vt-round-offset" className="font-medium text-slate-700">
                      圆拢偏移 Roundness
                    </label>
                    <span className="font-mono tabular-nums text-slate-900">
                      {curEntry.roundnessOffset >= 0 ? '+' : ''}
                      {Math.round(curEntry.roundnessOffset * 100)}%
                    </span>
                  </div>
                  <input
                    id="vt-round-offset"
                    type="range"
                    min={-0.45}
                    max={0.55}
                    step={0.02}
                    value={curEntry.roundnessOffset}
                    onChange={(e) => updateVisemeEntry({ roundnessOffset: Number(e.target.value) })}
                    className="mt-1 h-1.5 w-full accent-indigo-600 cursor-pointer"
                  />
                </div>

                <div>
                  <div className="flex items-center justify-between text-[11.5px]">
                    <label htmlFor="vt-tongue-offset" className="font-medium text-slate-700">
                      舌尖抬升 Tongue Lift
                    </label>
                    <span className="font-mono tabular-nums text-slate-900">
                      {curEntry.tongueLiftOffset >= 0 ? '+' : ''}
                      {Math.round(curEntry.tongueLiftOffset * 100)}%
                    </span>
                  </div>
                  <input
                    id="vt-tongue-offset"
                    type="range"
                    min={-0.6}
                    max={0.75}
                    step={0.02}
                    value={curEntry.tongueLiftOffset}
                    onChange={(e) => updateVisemeEntry({ tongueLiftOffset: Number(e.target.value) })}
                    className="mt-1 h-1.5 w-full accent-indigo-600 cursor-pointer"
                  />
                </div>

                <div>
                  <div className="flex items-center justify-between text-[11.5px]">
                    <label htmlFor="vt-tongue-curl" className="font-medium text-slate-700">
                      卷舌曲度 Tongue Curl
                    </label>
                    <span className="font-mono tabular-nums text-slate-900">
                      {(curEntry.tongueCurlOffset ?? 0) >= 0 ? '+' : ''}
                      {Math.round((curEntry.tongueCurlOffset ?? 0) * 100)}%
                    </span>
                  </div>
                  <input
                    id="vt-tongue-curl"
                    type="range"
                    min={-0.6}
                    max={0.75}
                    step={0.02}
                    value={curEntry.tongueCurlOffset ?? 0}
                    onChange={(e) => updateVisemeEntry({ tongueCurlOffset: Number(e.target.value) })}
                    className="mt-1 h-1.5 w-full accent-indigo-600 cursor-pointer"
                  />
                </div>

                <div>
                  <div className="flex items-center justify-between text-[11.5px]">
                    <label htmlFor="vt-tongue-blade" className="font-medium text-slate-700">
                      舌面贴腭 Tongue Blade
                    </label>
                    <span className="font-mono tabular-nums text-slate-900">
                      {(curEntry.tongueBladeOffset ?? 0) >= 0 ? '+' : ''}
                      {Math.round((curEntry.tongueBladeOffset ?? 0) * 100)}%
                    </span>
                  </div>
                  <input
                    id="vt-tongue-blade"
                    type="range"
                    min={-0.6}
                    max={0.75}
                    step={0.02}
                    value={curEntry.tongueBladeOffset ?? 0}
                    onChange={(e) => updateVisemeEntry({ tongueBladeOffset: Number(e.target.value) })}
                    className="mt-1 h-1.5 w-full accent-indigo-600 cursor-pointer"
                  />
                </div>

                <div>
                  <div className="flex items-center justify-between text-[11.5px]">
                    <label htmlFor="vt-tongue-protrusion" className="font-medium text-slate-700">
                      吐舌伸出 Protrusion
                    </label>
                    <span className="font-mono tabular-nums text-slate-900">
                      {(curEntry.tongueProtrusionOffset ?? 0) >= 0 ? '+' : ''}
                      {Math.round((curEntry.tongueProtrusionOffset ?? 0) * 100)}%
                    </span>
                  </div>
                  <input
                    id="vt-tongue-protrusion"
                    type="range"
                    min={-0.6}
                    max={0.75}
                    step={0.02}
                    value={curEntry.tongueProtrusionOffset ?? 0}
                    onChange={(e) =>
                      updateVisemeEntry({ tongueProtrusionOffset: Number(e.target.value) })
                    }
                    className="mt-1 h-1.5 w-full accent-indigo-600 cursor-pointer"
                  />
                </div>
              </div>
            </div>
          );
        })()}
      </div>

      {/* 4. Global Oral Rig & Enamel Mechanics */}
      <div className="pt-5 space-y-3.5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h3 className="text-xs font-semibold text-slate-900">
            牙釉亮度与牙列比例（Enamel &amp; Teeth Balance）
          </h3>
          <span className="text-[11px] text-slate-400">
            唇动灵敏度与阻尼请前往 Cast · 嘴唇动力学
          </span>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-x-4 gap-y-3">
          <div>
            <div className="flex items-center justify-between text-xs">
              <label htmlFor="oral-enamel-bright" className="font-medium text-slate-700">
                牙釉亮度 Enamel
              </label>
              <span className="font-mono tabular-nums text-slate-900">
                {Math.round((dentalConfig.enamelBright ?? 1) * 100)}%
              </span>
            </div>
            <input
              id="oral-enamel-bright"
              type="range"
              min={0.65}
              max={1.25}
              step={0.02}
              value={dentalConfig.enamelBright ?? 1.0}
              onChange={(e) =>
                onChangeDentalConfig({
                  ...dentalConfig,
                  enamelBright: Number(e.target.value),
                })
              }
              className="mt-1.5 h-1.5 w-full cursor-pointer"
            />
          </div>

          <div>
            <div className="flex items-center justify-between text-xs">
              <label htmlFor="oral-teeth-balance" className="font-medium text-slate-700">
                上下牙露齿比 Teeth Balance
              </label>
              <span className="font-mono tabular-nums text-slate-900">
                {teethBalance.toFixed(2)}x
              </span>
            </div>
            <input
              id="oral-teeth-balance"
              type="range"
              min={0.7}
              max={1.3}
              step={0.05}
              value={teethBalance}
              onChange={(e) => onChangeTeethBalance(Number(e.target.value))}
              className="mt-1.5 h-1.5 w-full cursor-pointer"
            />
          </div>

          <div>
            <div className="flex items-center justify-between text-xs">
              <label htmlFor="oral-teeth-gap" className="font-medium text-slate-700">
                牙列间距 Teeth Gap
              </label>
              <span className="font-mono tabular-nums text-slate-900">
                {teethGap.toFixed(2)}x
              </span>
            </div>
            <input
              id="oral-teeth-gap"
              type="range"
              min={-2}
              max={3}
              step={0.05}
              value={teethGap}
              onChange={(e) => onChangeTeethGap(Number(e.target.value))}
              className="mt-1.5 h-1.5 w-full cursor-pointer"
            />
          </div>
        </div>
      </div>
    </div>
  );
};

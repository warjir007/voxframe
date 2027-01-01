/** 牙弓选择状态与单颗牙齿编辑动作（只管牙齿，不再混入口型选择状态）。 */
import React, { useState } from 'react';
import { alignAndSymmetrizeDentalArches, makeDefaultTooth, symmetrizeToothRow } from '../../../../core/dentalConfig';
import type { ToothSpec, ToothType } from '../../../../core/types';
import type { OralStudioViewModel } from '../types';

export function useToothArchEditing(input: Pick<OralStudioViewModel, 'mouthStyle' | 'dentalConfig' | 'onChangeDentalConfig'>) {
  const { mouthStyle, dentalConfig, onChangeDentalConfig } = input;
  const [activeArch, setActiveArch] = useState<'upper' | 'lower'>('upper');
  const [selectedIndex, setSelectedIndex] = useState<number>(2);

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

  const handleMirrorArchSymmetry = () => {
    updateRow(activeArch, symmetrizeToothRow(activeRow));
  };

  const handleAlignUpperLowerSymmetry = () => {
    onChangeDentalConfig(alignAndSymmetrizeDentalArches(dentalConfig, activeArch, mouthStyle));
  };

  return { activeArch, setActiveArch, setSelectedIndex, activeRow, safeIndex, selectedTooth, updateSelectedTooth, handleSelectToothType, handleMoveTooth, handleAddTooth, handleRemoveTooth, handleMirrorToPair, handleMirrorArchSymmetry, handleAlignUpperLowerSymmetry, handleApplyTypeToArch };
}

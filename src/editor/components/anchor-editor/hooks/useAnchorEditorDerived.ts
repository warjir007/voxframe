import { useMemo, useState } from 'react';
import {
  getBrowAnchorCount,
  getCoincidentLipPairsSummary,
  getEyeContourAnchorCount,
  getEyeCustomConfig,
  getEyeIrisScale,
  getEyeNormalizedRadius,
  getHiddenLidAnchorCount,
  resolveFullLandmarks,
} from '../../../../core/anchorStorage';
import { ANCHOR_META } from '../../../lib/anchorTransforms';
import { resolveAnySelectedAnchorPoint, resolveBodyJointPoint, useDragScroll } from '../shared';
import type { AnchorEditorDerived, AnchorEditorPanelProps } from '../types';

/**
 * 派生状态层：面板壳只计算一次、只读共享给各部位 region。
 * 输入收窄为实际用到的 props 子集，region 不再各自重复计算。
 */
export type AnchorDerivedInput = Pick<
  AnchorEditorPanelProps,
  'landmarks' | 'anchorOrganTab' | 'anchorNudgeTarget' | 'selectedAnchorKey' | 'bodyRig' | 'selectedBodyAnchorId'
>;

export function useAnchorEditorDerived(input: AnchorDerivedInput): AnchorEditorDerived {
  const { landmarks, anchorOrganTab, anchorNudgeTarget, selectedAnchorKey, bodyRig } = input;
  const selectedBodyAnchorId = input.selectedBodyAnchorId ?? null;
  const [eyeEditSide, setEyeEditSide] = useState<'left' | 'right'>('left');
  const [browEditSide, setBrowEditSide] = useState<'left' | 'right'>('left');

  const fullLm = useMemo(() => resolveFullLandmarks(landmarks), [landmarks]);
  const lipPairSummary = useMemo(() => getCoincidentLipPairsSummary(fullLm), [fullLm]);
  const effectiveEyeSide: 'both' | 'left' | 'right' =
    landmarks.syncBothEyes !== false
      ? 'both'
      : anchorNudgeTarget === 'leftEye'
        ? 'left'
        : anchorNudgeTarget === 'rightEye'
          ? 'right'
          : 'both';
  const activeEyeCfg = getEyeCustomConfig(landmarks, effectiveEyeSide === 'right' ? 'right' : 'left');
  const isNativeLid = (activeEyeCfg.eyeRenderMode ?? 'overlay') === 'native-lid';

  const selectedPt = selectedAnchorKey
    ? resolveAnySelectedAnchorPoint(landmarks, selectedAnchorKey)
    : undefined;
  const selectedMeta = selectedAnchorKey
    ? ANCHOR_META.find((m) => m.key === selectedAnchorKey)
    : undefined;
  const selectedBodyPt =
    anchorOrganTab === 'body' && selectedBodyAnchorId
      ? resolveBodyJointPoint(bodyRig, selectedBodyAnchorId)
      : undefined;

  const scleraHex = activeEyeCfg.scleraColor ?? 'auto';
  const lidHex = activeEyeCfg.eyelidColor ?? 'auto';
  const irisHex = activeEyeCfg.irisColor ?? 'auto';
  const scleraPickerVal =
    scleraHex !== 'auto' && /^#[0-9a-fA-F]{6}$/.test(scleraHex) ? scleraHex : '#ffffff';
  const lidPickerVal =
    lidHex !== 'auto' && /^#[0-9a-fA-F]{6}$/.test(lidHex) ? lidHex : '#e4b398';
  const irisPickerVal =
    irisHex !== 'auto' && /^#[0-9a-fA-F]{6}$/.test(irisHex) ? irisHex : '#3d2419';

  const leftEyeCnt = getEyeContourAnchorCount(landmarks, 'left');
  const rightEyeCnt = getEyeContourAnchorCount(landmarks, 'right');
  const leftHiddenLidCnt = getHiddenLidAnchorCount(landmarks, 'left');
  const rightHiddenLidCnt = getHiddenLidAnchorCount(landmarks, 'right');
  const leftBrowCnt = getBrowAnchorCount(landmarks, 'left');
  const rightBrowCnt = getBrowAnchorCount(landmarks, 'right');

  const eyeSizeSide: 'both' | 'left' | 'right' = effectiveEyeSide;
  const eyeRadiusNorm =
    anchorNudgeTarget === 'leftEye'
      ? getEyeNormalizedRadius(landmarks, 'left')
      : anchorNudgeTarget === 'rightEye'
        ? getEyeNormalizedRadius(landmarks, 'right')
        : (getEyeNormalizedRadius(landmarks, 'left') + getEyeNormalizedRadius(landmarks, 'right')) * 0.5;
  const irisScaleVal =
    anchorNudgeTarget === 'leftEye'
      ? getEyeIrisScale(landmarks, 'left')
      : anchorNudgeTarget === 'rightEye'
        ? getEyeIrisScale(landmarks, 'right')
        : (getEyeIrisScale(landmarks, 'left') + getEyeIrisScale(landmarks, 'right')) * 0.5;

  const subAnchorChipsDrag = useDragScroll<HTMLDivElement>();

  return {
    fullLm,
    lipPairSummary,
    effectiveEyeSide,
    activeEyeCfg,
    isNativeLid,
    selectedPt,
    selectedMeta,
    selectedBodyPt,
    scleraHex,
    lidHex,
    irisHex,
    scleraPickerVal,
    lidPickerVal,
    irisPickerVal,
    leftEyeCnt,
    rightEyeCnt,
    leftHiddenLidCnt,
    rightHiddenLidCnt,
    leftBrowCnt,
    rightBrowCnt,
    eyeSizeSide,
    eyeRadiusNorm,
    irisScaleVal,
    eyeEditSide,
    setEyeEditSide,
    browEditSide,
    setBrowEditSide,
    subAnchorChipsDrag,
  };
}

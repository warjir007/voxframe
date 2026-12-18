/** Selection, filter, viewport and finger-placement UI state. */
import React, { useState } from 'react';
import type { FingerGroup, Point2D } from '../../../../core/types';
import { FINGER_META } from '../constants';
import type { HandPointId } from '../types';

export function useHandSelectionState() {
  const [selectedPoint, setSelectedPoint] = useState<HandPointId>('palmCenter');
  const [fingerFilter, setFingerFilter] = useState<'all' | FingerGroup>('all');
  const [jointAngleFilter, setJointAngleFilter] = useState<'all' | FingerGroup>('all');
  const [rigidHandMove, setRigidHandMove] = useState<boolean>(true);
  const [wristSoloMove, setWristSoloMove] = useState<boolean>(true);
  const [chainFollow, setChainFollow] = useState<boolean>(true);
  const [showCapsulePreview, setShowCapsulePreview] = useState<boolean>(true);
  const [showJointLabels, setShowJointLabels] = useState<boolean>(false);
  const [nudgeStep, setNudgeStep] = useState<1 | 5>(1);
  const [zoom, setZoom] = useState<number>(3.2);
  const [pan, setPan] = useState<Point2D>({ x: 0, y: 0 });
  const [squareSizePx, setSquareSizePx] = useState<number>(480);
  const [placingStep, setPlacingStep] = useState<
    'idle' | 'wrist' | 'tip' | 'fingerMcp' | 'fingerTip' | 'pinkyMcp' | 'pinkyTip'
  >('idle');
  const [placingFinger, setPlacingFinger] = useState<FingerGroup>('pinky');
  const [placingWristPt, setPlacingWristPt] = useState<Point2D | null>(null);
  const [isAiRefining, setIsAiRefining] = useState<boolean>(false);
  const [actionNotice, setActionNotice] = useState<string | null>(null);

  const activePlacingFingerId: FingerGroup =
    placingStep === 'pinkyMcp' || placingStep === 'pinkyTip' ? 'pinky' : placingFinger;
  const currentPlacingFingerMeta =
    FINGER_META.find((f) => f.id === activePlacingFingerId) || FINGER_META[4];
  const isPlacingFinger =
    placingStep === 'fingerMcp' ||
    placingStep === 'fingerTip' ||
    placingStep === 'pinkyMcp' ||
    placingStep === 'pinkyTip';

  return { selectedPoint, setSelectedPoint, fingerFilter, setFingerFilter, jointAngleFilter, setJointAngleFilter, rigidHandMove, setRigidHandMove, wristSoloMove, setWristSoloMove, chainFollow, setChainFollow, showCapsulePreview, setShowCapsulePreview, showJointLabels, setShowJointLabels, nudgeStep, setNudgeStep, zoom, setZoom, pan, setPan, squareSizePx, setSquareSizePx, placingStep, setPlacingStep, placingFinger, setPlacingFinger, placingWristPt, setPlacingWristPt, isAiRefining, setIsAiRefining, actionNotice, setActionNotice, activePlacingFingerId, currentPlacingFingerMeta, isPlacingFinger };
}

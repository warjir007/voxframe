/** Subject/anchor fade mode and opacity, controlled or local. */
import React, { useState } from 'react';
import type { HandStudioViewModel } from '../types';

export function useHandFadeControls(input: Pick<
    HandStudioViewModel,
    'fadeModeProp' |
    'fadeProtagonistProp' |
    'protagonistOpacityProp' |
    'anchorOpacityProp' |
    'onSetFadeMode' |
    'onToggleFadeProtagonist' |
    'onChangeProtagonistOpacity' |
    'onChangeAnchorOpacity'
  >) {
  const {
    fadeModeProp,
    fadeProtagonistProp,
    protagonistOpacityProp,
    anchorOpacityProp,
    onSetFadeMode,
    onToggleFadeProtagonist,
    onChangeProtagonistOpacity,
    onChangeAnchorOpacity,
  } = input;
  const [localFadeMode, setLocalFadeMode] = useState<'off' | 'subject' | 'anchors'>('off');
  const [localProtagonistOpacity, setLocalProtagonistOpacity] = useState<number>(0.35);
  const [localAnchorOpacity, setLocalAnchorOpacity] = useState<number>(0.25);

  const currentFadeMode: 'off' | 'subject' | 'anchors' =
    fadeModeProp !== undefined
      ? fadeModeProp
      : fadeProtagonistProp !== undefined
        ? fadeProtagonistProp
          ? 'subject'
          : 'off'
        : localFadeMode;
  const isFadedSubject = currentFadeMode === 'subject';
  const isFadedAnchors = currentFadeMode === 'anchors';
  const currentOpacity =
    protagonistOpacityProp !== undefined ? protagonistOpacityProp : localProtagonistOpacity;
  const currentAnchorOpacity =
    anchorOpacityProp !== undefined ? anchorOpacityProp : localAnchorOpacity;

  const setMode = (next: 'off' | 'subject' | 'anchors') => {
    if (onSetFadeMode) {
      onSetFadeMode(next);
    } else if (onToggleFadeProtagonist) {
      if ((next === 'subject') !== Boolean(fadeProtagonistProp)) {
        onToggleFadeProtagonist();
      }
    } else {
      setLocalFadeMode(next);
    }
  };

  const handleCycleFade = () => {
    const next =
      currentFadeMode === 'off'
        ? 'subject'
        : currentFadeMode === 'subject'
          ? 'anchors'
          : 'off';
    setMode(next);
  };

  const handleOpacityChange = (val: number) => {
    if (onChangeProtagonistOpacity) {
      onChangeProtagonistOpacity(val);
    } else {
      setLocalProtagonistOpacity(val);
    }
  };

  const handleAnchorOpacityChange = (val: number) => {
    if (onChangeAnchorOpacity) {
      onChangeAnchorOpacity(val);
    } else {
      setLocalAnchorOpacity(val);
    }
  };

  return { isFadedSubject, isFadedAnchors, currentOpacity, currentAnchorOpacity, setMode, handleCycleFade, handleOpacityChange, handleAnchorOpacityChange };
}

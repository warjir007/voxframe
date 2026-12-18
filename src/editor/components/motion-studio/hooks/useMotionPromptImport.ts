/** Copy-prompt, paste-JSON import and JSON file upload actions. */
import React, { useCallback } from 'react';
import { parseExternalMotionClipJson } from '../../../lib/motionChoreographyPrompt';
import type { MotionStudioViewModel } from '../types';

export function useMotionPromptImport(input: Pick<
    MotionStudioViewModel,
    'draftClips' |
    'setSelectedClipId' |
    'setSelectedKfIdx' |
    'setIsPlaying' |
    'setPlayheadSec' |
    'promptMode' |
    'setCopiedPrompt' |
    'pasteJsonText' |
    'setPasteJsonText' |
    'setParseFeedback' |
    'playheadRef' |
    'currentClip' |
    'generatedPrompt' |
    'commitDraftClips'
  >) {
  const {
    draftClips,
    setSelectedClipId,
    setSelectedKfIdx,
    setIsPlaying,
    setPlayheadSec,
    promptMode,
    setCopiedPrompt,
    pasteJsonText,
    setPasteJsonText,
    setParseFeedback,
    playheadRef,
    currentClip,
    generatedPrompt,
    commitDraftClips,
  } = input;
  const handleCopyPrompt = useCallback(async () => {
    try {
      await navigator.clipboard.writeText(generatedPrompt);
      setCopiedPrompt(true);
      setTimeout(() => setCopiedPrompt(false), 1800);
    } catch {
      setCopiedPrompt(false);
    }
  }, [generatedPrompt]);

  const handleParseAndImportJson = useCallback(() => {
    const res = parseExternalMotionClipJson(pasteJsonText);
    if (!res.ok) {
      setParseFeedback({ kind: 'error', message: res.error });
      return;
    }

    const incomingAll = [res.clip, ...res.additionalClips];
    const nextClips = [...draftClips];
    const importedIds: string[] = [];

    for (const incoming of incomingAll) {
      let targetId = incoming.id;
      const existingIdx = nextClips.findIndex((c) => c.id === targetId);
      if (existingIdx >= 0) {
        if (promptMode === 'refine-clip' && currentClip && currentClip.id === targetId) {
          nextClips[existingIdx] = incoming;
        } else {
          targetId = `${incoming.id}-${Date.now().toString().slice(-4)}`;
          nextClips.push({ ...incoming, id: targetId });
        }
      } else {
        nextClips.push(incoming);
      }
      importedIds.push(targetId);
    }

    commitDraftClips(nextClips);
    const primaryId = importedIds[0];
    setSelectedClipId(primaryId);
    setSelectedKfIdx(0);
    playheadRef.current = 0;
    setPlayheadSec(0);
    setIsPlaying(true);
    setParseFeedback({
      kind: 'success',
      message:
        incomingAll.length > 1
          ? `已导入 ${incomingAll.length} 段动作并开始播放预览：${incomingAll.map((c) => c.name).join('、')}`
          : `已成功导入「${res.clip.name}」（共 ${res.clip.keyframes.length} 个姿势点，时长 ${res.clip.durationSec.toFixed(1)} 秒），正在上方/左侧播放预览。`,
      warnings: res.warnings.length > 0 ? res.warnings : undefined,
    });
  }, [pasteJsonText, draftClips, promptMode, currentClip, commitDraftClips]);

  const handleUploadJsonFile = useCallback((e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        setPasteJsonText(reader.result);
      }
    };
    reader.readAsText(file);
    e.target.value = '';
  }, []);

  return { handleCopyPrompt, handleParseAndImportJson, handleUploadJsonFile };
}

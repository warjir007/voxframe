import React from 'react';
import { buildCharacterDefaultAnimations } from '../../../../player/api/bodyRigEngine';
import type { RigAnimationClip } from '../../../../core/types';
import { RotateCcw } from 'lucide-react';
import { cloneClip } from '../helpers';
import type { MotionStudioViewModel } from '../types';

export const LibraryClipList: React.FC<Pick<
    MotionStudioViewModel,
    'mouthStyle' |
    'speciesOrLabel' |
    'draftClips' |
    'selectedClipId' |
    'setSelectedClipId' |
    'setSelectedKfIdx' |
    'setIsPlaying' |
    'setPlayheadSec' |
    'playheadRef' |
    'currentClip' |
    'commitDraftClips'
  >> = ({
  mouthStyle,
  speciesOrLabel,
  draftClips,
  selectedClipId,
  setSelectedClipId,
  setSelectedKfIdx,
  setIsPlaying,
  setPlayheadSec,
  playheadRef,
  currentClip,
  commitDraftClips,
}) => {
  return (
    <>
                  <div className="space-y-2.5">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <h3 className="text-xs font-semibold text-slate-900">
                        全部已保存动作
                      </h3>
                      <button
                        type="button"
                        onClick={() => {
                          const defaults = buildCharacterDefaultAnimations(
                            'stylized',
                            speciesOrLabel,
                            mouthStyle
                          );
                          commitDraftClips(defaults);
                          setSelectedClipId(defaults[0]?.id ?? '');
                          setSelectedKfIdx(0);
                          playheadRef.current = 0;
                          setPlayheadSec(0);
                        }}
                        className="inline-flex h-8 items-center gap-1 rounded-md border border-slate-200 bg-white px-2.5 text-xs font-medium text-slate-700 hover:bg-slate-50 cursor-pointer whitespace-nowrap"
                      >
                        <RotateCcw className="h-3.5 w-3.5" />
                        恢复默认动作
                      </button>
                    </div>

                    <div className="divide-y divide-slate-200 rounded-lg border border-slate-200">
                      {draftClips.map((clip) => {
                        const isSel = clip.id === currentClip?.id;
                        return (
                          <div
                            key={clip.id}
                            className={`flex flex-wrap sm:flex-nowrap items-center justify-between gap-2 px-3 py-2.5 text-xs ${
                              isSel ? 'bg-blue-50/70' : 'bg-white'
                            }`}
                          >
                            <button
                              type="button"
                              onClick={() => {
                                setSelectedClipId(clip.id);
                                setSelectedKfIdx(0);
                                playheadRef.current = 0;
                                setPlayheadSec(0);
                                setIsPlaying(true);
                              }}
                              className="min-w-0 flex-1 text-left cursor-pointer"
                            >
                              <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5">
                                <span className="truncate font-semibold text-slate-900">
                                  {clip.name}
                                </span>
                                <span className="font-mono text-[11px] tabular-nums text-slate-500">
                                  {clip.durationSec.toFixed(1)}s · {clip.keyframes.length}个姿势 ·{' '}
                                  {clip.loop ? '循环' : '单次'}
                                </span>
                              </div>
                              {clip.description && (
                                <p className="truncate text-[11px] text-slate-500">
                                  {clip.description}
                                </p>
                              )}
                            </button>

                            <div className="flex items-center gap-1.5 shrink-0">
                              <button
                                type="button"
                                onClick={() => {
                                  const dup: RigAnimationClip = {
                                    ...cloneClip(clip),
                                    id: `${clip.id}-copy-${Date.now().toString().slice(-4)}`,
                                    name: `${clip.name} 副本`,
                                  };
                                  commitDraftClips([...draftClips, dup]);
                                  setSelectedClipId(dup.id);
                                }}
                                className="h-7 rounded-md border border-slate-200 bg-white px-2.5 text-xs text-slate-700 hover:bg-slate-50 cursor-pointer whitespace-nowrap"
                              >
                                复制
                              </button>
                              <button
                                type="button"
                                disabled={draftClips.length <= 1}
                                onClick={() => {
                                  const remaining = draftClips.filter((c) => c.id !== clip.id);
                                  commitDraftClips(remaining);
                                  if (selectedClipId === clip.id && remaining[0]) {
                                    setSelectedClipId(remaining[0].id);
                                  }
                                }}
                                className="h-7 rounded-md border border-red-200 bg-red-50 px-2.5 text-xs text-red-600 hover:bg-red-100 disabled:opacity-40 cursor-pointer whitespace-nowrap"
                              >
                                删除
                              </button>
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  </div>
    </>
  );
};

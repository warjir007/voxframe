import React from 'react';
import type { RigAnimationKeyframe } from '../../../../core/types';
import { CompactSlider } from '../controls/CompactSlider';
import type { MotionStudioViewModel } from '../types';

export const BodyHeadSliders: React.FC<Omit<Pick<MotionStudioViewModel, 'currentKf' | 'updateCurrentKeyframe'>, 'currentKf'> & { currentKf: RigAnimationKeyframe }> = ({ currentKf, updateCurrentKeyframe }) => {
  return (
    <>
                  <div className="pt-3.5 space-y-3">
                    <h4 className="text-xs font-semibold text-slate-900">身体与头部姿态</h4>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-x-4 gap-y-2.5">
                      <CompactSlider
                        label="身体左右摆动"
                        hint="左滑向左移，右滑向右移"
                        value={currentKf.spine?.leanX ?? 0}
                        min={-40}
                        max={40}
                        step={0.5}
                        unit="px"
                        onChange={(v) =>
                          updateCurrentKeyframe((kf) => ({
                            ...kf,
                            spine: { ...kf.spine, leanX: v },
                          }))
                        }
                      />
                      <CompactSlider
                        label="身体上下起伏"
                        hint="左滑起身，右滑下蹲/鞠躬"
                        value={currentKf.spine?.leanY ?? 0}
                        min={-40}
                        max={40}
                        step={0.5}
                        unit="px"
                        onChange={(v) =>
                          updateCurrentKeyframe((kf) => ({
                            ...kf,
                            spine: { ...kf.spine, leanY: v },
                          }))
                        }
                      />
                      <CompactSlider
                        label="身体倾斜角度"
                        value={currentKf.spine?.tiltDeg ?? 0}
                        min={-18}
                        max={18}
                        step={0.5}
                        unit="°"
                        onChange={(v) =>
                          updateCurrentKeyframe((kf) => ({
                            ...kf,
                            spine: { ...kf.spine, tiltDeg: v },
                          }))
                        }
                      />
                      <CompactSlider
                        label="呼吸 / 靠前缩放"
                        value={currentKf.spine?.scale ?? 1.0}
                        min={0.92}
                        max={1.1}
                        step={0.005}
                        onChange={(v) =>
                          updateCurrentKeyframe((kf) => ({
                            ...kf,
                            spine: { ...kf.spine, scale: v },
                          }))
                        }
                      />
                      <CompactSlider
                        label="转头看左右"
                        value={currentKf.head?.yaw ?? 0}
                        min={-0.65}
                        max={0.65}
                        step={0.02}
                        onChange={(v) =>
                          updateCurrentKeyframe((kf) => ({
                            ...kf,
                            head: { ...kf.head, yaw: v },
                          }))
                        }
                      />
                      <CompactSlider
                        label="低头 / 抬头"
                        hint="左滑低头，右滑抬头"
                        value={currentKf.head?.pitch ?? 0}
                        min={-0.65}
                        max={0.65}
                        step={0.02}
                        onChange={(v) =>
                          updateCurrentKeyframe((kf) => ({
                            ...kf,
                            head: { ...kf.head, pitch: v },
                          }))
                        }
                      />
                      <CompactSlider
                        label="卖萌歪头角度"
                        value={currentKf.head?.rollDeg ?? 0}
                        min={-16}
                        max={16}
                        step={0.5}
                        unit="°"
                        onChange={(v) =>
                          updateCurrentKeyframe((kf) => ({
                            ...kf,
                            head: { ...kf.head, rollDeg: v },
                          }))
                        }
                      />
                      <CompactSlider
                        label="眉毛挑起幅度"
                        value={currentKf.browLift ?? 0}
                        min={-0.5}
                        max={1.0}
                        step={0.05}
                        onChange={(v) =>
                          updateCurrentKeyframe((kf) => ({ ...kf, browLift: v }))
                        }
                      />
                    </div>
                  </div>
    </>
  );
};

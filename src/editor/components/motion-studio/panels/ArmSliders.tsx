import React from 'react';
import { VALID_HAND_POSES } from '../../../lib/motionChoreographyPrompt';
import type { HandPoseClass, RigAnimationKeyframe } from '../../../../core/types';
import { HAND_POSE_LABELS } from '../constants';
import { CompactSlider } from '../controls/CompactSlider';
import type { MotionStudioViewModel } from '../types';

export const ArmSliders: React.FC<Omit<Pick<
    MotionStudioViewModel,
    'currentKf' |
    'updateCurrentKeyframe' |
    'handleQuickWristSnap'
  >, 'currentKf'> & { currentKf: RigAnimationKeyframe }> = ({ currentKf, updateCurrentKeyframe, handleQuickWristSnap }) => {
  return (
    <>
                  {(['left', 'right'] as const).map((side) => {
                    const key = side === 'left' ? 'leftArm' : 'rightArm';
                    const arm = currentKf[key] ?? {};
                    const label = side === 'left' ? '左手臂与手势' : '右手臂与手势';
                    return (
                      <div key={side} className="pt-3.5 space-y-3">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <h4 className="text-xs font-semibold text-slate-900">{label}</h4>
                          <div className="flex flex-wrap items-center gap-1">
                            {(
                              [
                                { id: 'rest', text: '放下' },
                                { id: 'chest', text: '放到胸前' },
                                { id: 'chin', text: '托腮' },
                                { id: 'wave', text: '举手挥舞' },
                                { id: 'hip', text: '叉腰' },
                              ] as const
                            ).map((snap) => (
                              <button
                                key={snap.id}
                                type="button"
                                onClick={() => handleQuickWristSnap(side, snap.id)}
                                className="h-7 rounded-md border border-slate-200 bg-slate-50 px-2 text-[11px] font-medium text-slate-700 hover:bg-slate-100 cursor-pointer whitespace-nowrap"
                              >
                                {snap.text}
                              </button>
                            ))}
                          </div>
                        </div>

                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-x-4 gap-y-2.5">
                          <CompactSlider
                            label="手左右移动"
                            value={arm.wristOffset?.x ?? 0}
                            min={-260}
                            max={260}
                            step={2}
                            unit="px"
                            onChange={(v) =>
                              updateCurrentKeyframe((kf) => ({
                                ...kf,
                                [key]: {
                                  ...kf[key],
                                  wristPos: undefined,
                                  wristOffset: {
                                    x: v,
                                    y: kf[key]?.wristOffset?.y ?? 0,
                                  },
                                },
                              }))
                            }
                          />
                          <CompactSlider
                            label="手抬高 / 放下"
                            hint="向左拉把手抬高，向右拉把手放下"
                            value={arm.wristOffset?.y ?? 0}
                            min={-280}
                            max={200}
                            step={2}
                            unit="px"
                            onChange={(v) =>
                              updateCurrentKeyframe((kf) => ({
                                ...kf,
                                [key]: {
                                  ...kf[key],
                                  wristPos: undefined,
                                  wristOffset: {
                                    x: kf[key]?.wristOffset?.x ?? 0,
                                    y: v,
                                  },
                                },
                              }))
                            }
                          />
                          <CompactSlider
                            label="肩膀上下耸动"
                            value={arm.shoulderLift ?? 0}
                            min={-25}
                            max={45}
                            step={1}
                            onChange={(v) =>
                              updateCurrentKeyframe((kf) => ({
                                ...kf,
                                [key]: { ...kf[key], shoulderLift: v },
                              }))
                            }
                          />
                          <CompactSlider
                            label="手腕摇摆角度"
                            value={arm.wristWaveDeg ?? 0}
                            min={-55}
                            max={55}
                            step={1}
                            unit="°"
                            onChange={(v) =>
                              updateCurrentKeyframe((kf) => ({
                                ...kf,
                                [key]: { ...kf[key], wristWaveDeg: v },
                              }))
                            }
                          />
                        </div>

                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-0.5">
                          <label className="flex flex-col gap-1">
                            <span className="text-[11px] font-medium text-slate-600">比什么手势</span>
                            <select
                              value={arm.poseClass ?? 'neutral'}
                              onChange={(e) =>
                                updateCurrentKeyframe((kf) => ({
                                  ...kf,
                                  [key]: {
                                    ...kf[key],
                                    poseClass: e.target.value as HandPoseClass,
                                  },
                                }))
                              }
                              className="h-8 rounded-md border border-slate-200 bg-white px-2 text-xs text-slate-800"
                            >
                              {VALID_HAND_POSES.map((p) => (
                                <option key={p} value={p}>
                                  {HAND_POSE_LABELS[p]}
                                </option>
                              ))}
                            </select>
                          </label>

                          <label className="flex flex-col gap-1">
                            <span className="text-[11px] font-medium text-slate-600">手在身体哪一侧</span>
                            <select
                              value={arm.zLayer ?? 'front-of-torso'}
                              onChange={(e) =>
                                updateCurrentKeyframe((kf) => ({
                                  ...kf,
                                  [key]: {
                                    ...kf[key],
                                    zLayer: e.target.value as 'front-of-torso' | 'behind-torso',
                                  },
                                }))
                              }
                              className="h-8 rounded-md border border-slate-200 bg-white px-2 text-xs text-slate-800"
                            >
                              <option value="front-of-torso">在身体前面（常用）</option>
                              <option value="behind-torso">背在身体后面</option>
                            </select>
                          </label>
                        </div>
                      </div>
                    );
                  })}
    </>
  );
};

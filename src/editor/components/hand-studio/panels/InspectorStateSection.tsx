import React from 'react';
import type { ArmSkeletonState } from '../../../../core/types';
import { Eye, EyeOff, FlipHorizontal2, Hand, Loader2, RotateCcw, Sparkles } from 'lucide-react';
import type { HandStudioViewModel } from '../types';

export const InspectorStateSection: React.FC<Pick<
    HandStudioViewModel,
    'bodyRig' |
    'onChangeBodyRig' |
    'isAiRefining' |
    'actionNotice' |
    'armKey' |
    'handVisKey' |
    'arm' |
    'isLeft' |
    'isViewerLeft' |
    'updateArm' |
    'isHandVisible' |
    'handleAiZoomRefineHand' |
    'handleAutoFit21Pts' |
    'handleFlipThumbSide' |
    'handleMirrorToOppositeHand' |
    'handleResetCurrentHand'
  >> = ({
  bodyRig,
  onChangeBodyRig,
  isAiRefining,
  actionNotice,
  armKey,
  handVisKey,
  arm,
  isLeft,
  isViewerLeft,
  updateArm,
  isHandVisible,
  handleAiZoomRefineHand,
  handleAutoFit21Pts,
  handleFlipThumbSide,
  handleMirrorToOppositeHand,
  handleResetCurrentHand,
}) => {
  return (
    <>
              <section className="p-3.5 sm:p-4 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="text-xs font-semibold text-slate-900">
                    {isLeft ? 'Left Arm 状态与精定位' : 'Right Arm 状态与精定位'} ·{' '}
                    {isViewerLeft ? '画面左侧' : '画面右侧'}
                  </span>
                  <div className="flex flex-wrap items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => {
                        const nextVis = !isHandVisible;
                        onChangeBodyRig({
                          ...bodyRig,
                          source: 'manual',
                          partVisibility: {
                            ...bodyRig.partVisibility,
                            [handVisKey]: nextVis,
                          },
                          anchors: {
                            ...bodyRig.anchors,
                            [armKey]: {
                              ...arm,
                              visible: nextVis ? true : arm.visible,
                            },
                          },
                        });
                      }}
                      className={`inline-flex items-center gap-1 rounded-md px-2.5 py-1 text-[11px] font-medium whitespace-nowrap cursor-pointer ${
                        isHandVisible
                          ? 'bg-slate-900 text-white'
                          : 'border border-slate-200 bg-white text-slate-500'
                      }`}
                    >
                      {isHandVisible ? <Eye className="h-3 w-3" /> : <EyeOff className="h-3 w-3" />}
                      {isHandVisible ? 'Visible 显示' : 'Hidden 隐藏'}
                    </button>

                    <button
                      type="button"
                      onClick={() =>
                        updateArm((prev) => ({
                          ...prev,
                          zLayer:
                            prev.zLayer === 'behind-torso' ? 'front-of-torso' : 'behind-torso',
                        }))
                      }
                      className="rounded-md border border-slate-200 bg-white px-2.5 py-1 text-[11px] font-medium text-slate-700 hover:bg-slate-50 whitespace-nowrap cursor-pointer"
                    >
                      层深: {arm.zLayer === 'behind-torso' ? '躯干后方' : '躯干前方'}
                    </button>
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-1.5">
                  <button
                    type="button"
                    onClick={handleAiZoomRefineHand}
                    disabled={isAiRefining}
                    className="inline-flex items-center gap-1 rounded-md bg-blue-600 px-2.5 py-1.5 text-[11px] font-medium text-white hover:bg-blue-700 disabled:opacity-50 whitespace-nowrap cursor-pointer"
                  >
                    {isAiRefining ? (
                      <Loader2 className="h-3 w-3 animate-spin" />
                    ) : (
                      <Sparkles className="h-3 w-3" />
                    )}
                    {isAiRefining ? 'AI 放大识别中...' : 'AI 放大精识别此手'}
                  </button>
                  <button
                    type="button"
                    onClick={handleAutoFit21Pts}
                    className="inline-flex items-center gap-1 rounded-md bg-blue-50 px-2.5 py-1.5 text-[11px] font-medium text-blue-700 hover:bg-blue-100 whitespace-nowrap cursor-pointer"
                  >
                    Auto-Fit 21 Pts 沿掌贴合
                  </button>
                  <button
                    type="button"
                    onClick={handleFlipThumbSide}
                    className="inline-flex items-center gap-1 rounded-md border border-slate-200 bg-white px-2.5 py-1.5 text-[11px] font-medium text-slate-700 hover:bg-slate-50 whitespace-nowrap cursor-pointer"
                  >
                    Flip Thumb 翻转拇指侧
                  </button>
                  <button
                    type="button"
                    onClick={handleMirrorToOppositeHand}
                    className="inline-flex items-center gap-1 rounded-md border border-slate-200 bg-white px-2.5 py-1.5 text-[11px] font-medium text-slate-700 hover:bg-slate-50 whitespace-nowrap cursor-pointer"
                  >
                    <FlipHorizontal2 className="h-3 w-3" />
                    Mirror 镜像另一侧
                  </button>
                  <button
                    type="button"
                    onClick={handleResetCurrentHand}
                    className="inline-flex items-center gap-1 rounded-md border border-slate-200 bg-white px-2.5 py-1.5 text-[11px] font-medium text-slate-600 hover:bg-slate-50 whitespace-nowrap cursor-pointer"
                  >
                    <RotateCcw className="h-3 w-3" />
                    Reset 重置
                  </button>
                </div>

                <div className="flex items-center justify-between gap-2 text-xs">
                  <label htmlFor="hand-occlusion-select" className="text-slate-600">
                    Occlusion 遮挡模式
                  </label>
                  <select
                    id="hand-occlusion-select"
                    value={arm.occludedBy ?? 'none'}
                    onChange={(e) =>
                      updateArm((prev) => ({
                        ...prev,
                        occludedBy: e.target.value as ArmSkeletonState['occludedBy'],
                      }))
                    }
                    className="rounded-md border border-slate-200 bg-white px-2.5 py-1 text-xs text-slate-800 focus:border-blue-500 focus:outline-none"
                  >
                    <option value="none">None · 无遮挡</option>
                    <option value="torso">Torso · 躯干遮挡</option>
                    <option value="desk">Desk · 桌面遮挡</option>
                    <option value="clothing">Clothing · 衣袖/衣物</option>
                    <option value="crossed-hand">Crossed Hand · 双手交叉</option>
                  </select>
                </div>

                {actionNotice && (
                  <p className="text-[11px] font-medium text-blue-700">{actionNotice}</p>
                )}
              </section>
    </>
  );
};

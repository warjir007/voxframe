import React from 'react';
import type { OralStudioViewModel } from '../types';

export const EnamelBalanceSection: React.FC<Pick<
    OralStudioViewModel,
    'teethBalance' |
    'onChangeTeethBalance' |
    'teethGap' |
    'onChangeTeethGap' |
    'dentalConfig' |
    'onChangeDentalConfig'
  >> = ({
  teethBalance,
  onChangeTeethBalance,
  teethGap,
  onChangeTeethGap,
  dentalConfig,
  onChangeDentalConfig,
}) => {
  return (
    <>
      <div className="pt-5 space-y-3.5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h3 className="text-xs font-semibold text-slate-900">
            牙釉亮度与牙列比例
          </h3>
          <span className="text-[11px] text-slate-400">
            灵敏度与阻尼在「校准 · 口型动力学」
          </span>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-x-4 gap-y-3">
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
              <label htmlFor="oral-tooth-relief" className="font-medium text-slate-700">
                单牙立体感 3D Relief
              </label>
              <span className="font-mono tabular-nums text-slate-900">
                {Math.round((dentalConfig.toothRelief ?? 1) * 100)}%
              </span>
            </div>
            <input
              id="oral-tooth-relief"
              type="range"
              min={0}
              max={1.8}
              step={0.05}
              value={dentalConfig.toothRelief ?? 1.0}
              onChange={(e) =>
                onChangeDentalConfig({
                  ...dentalConfig,
                  toothRelief: Number(e.target.value),
                })
              }
              className="mt-1.5 h-1.5 w-full cursor-pointer"
            />
          </div>

          <div>
            <div className="flex items-center justify-between text-xs">
              <label htmlFor="oral-teeth-offset-z" className="font-medium text-slate-700">
                牙齿内缩 Offset-Z
              </label>
              <span className="font-mono tabular-nums text-slate-900">
                {(dentalConfig.teethOffsetZ ?? 0) >= 0 ? '+' : ''}
                {(dentalConfig.teethOffsetZ ?? 0).toFixed(2)}
              </span>
            </div>
            <input
              id="oral-teeth-offset-z"
              type="range"
              min={-0.2}
              max={1.2}
              step={0.02}
              value={dentalConfig.teethOffsetZ ?? 0}
              onChange={(e) =>
                onChangeDentalConfig({
                  ...dentalConfig,
                  teethOffsetZ: Number(e.target.value),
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
    </>
  );
};

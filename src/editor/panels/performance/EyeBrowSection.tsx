// 表演 · 眼神与眉: brow height/coupling sliders + brow/eye motion panel.
import { BrowEyeMotionPanel } from '../BrowEyeMotionPanel';
import { SliderRow } from '../../ui/primitives';
import type { PerformanceTabProps } from './types';

type Props = Pick<PerformanceTabProps,
  'eyebrowRaise' | 'setEyebrowRaise' | 'browLidCoupling' | 'setBrowLidCoupling' |
  'handleApplyEyeMotionPreset' | 'handleResetEyeMotionConfig' |
  'handleUpdateEyeMotionConfig' | 'handleUpdateEyebrowConfig' | 'landmarks'>;

export function EyeBrowSection(props: Props) {
  const { eyebrowRaise, setEyebrowRaise, browLidCoupling, setBrowLidCoupling,
    handleApplyEyeMotionPreset, handleResetEyeMotionConfig,
    handleUpdateEyeMotionConfig, handleUpdateEyebrowConfig, landmarks } = props;
  return (
          <div className="space-y-4">
            <div className="grid grid-cols-1 gap-x-5 gap-y-3 sm:grid-cols-2">
              <SliderRow
                label="眉毛高低"
                hint="-100% furrow ↔ Auto ↔ +100% lift · coupled with upper eyelid"
                value={eyebrowRaise}
                min={-1}
                max={1}
                step={0.05}
                onChange={setEyebrowRaise}
                format={(v) =>
                  Math.abs(v) <= 0.005 ? 'Auto' : `${v > 0 ? '+' : ''}${Math.round(v * 100)}%`
                }
                onReset={Math.abs(eyebrowRaise) > 0.005 ? () => setEyebrowRaise(0) : undefined}
                resetTitle="Return brow height to automatic emotion control"
              />
              <SliderRow
                label="眉眼肌肉联动"
                hint="Supraorbital & upper eyelid linkage intensity"
                value={browLidCoupling}
                min={0}
                max={2}
                step={0.05}
                onChange={setBrowLidCoupling}
                format={(v) => `${Math.round(v * 100)}%`}
                onReset={
                  Math.abs(browLidCoupling - 1.0) > 0.02 ? () => setBrowLidCoupling(1.0) : undefined
                }
                resetTitle="Reset brow-eyelid linkage strength to natural 100%"
              />
            </div>

            <BrowEyeMotionPanel
    handleApplyEyeMotionPreset={handleApplyEyeMotionPreset}
    handleResetEyeMotionConfig={handleResetEyeMotionConfig}
    handleUpdateEyeMotionConfig={handleUpdateEyeMotionConfig}
    handleUpdateEyebrowConfig={handleUpdateEyebrowConfig}
    landmarks={landmarks}
    />
          </div>
  );
}

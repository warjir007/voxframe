// 表演 · 高级 / DebugPanelsSection（从 AdvancedSection 拆出，JSX 原样搬移）。
import { CollapsibleSection } from '../../../ui/primitives';
import { ParamRegistryPanel } from '../ParamRegistryPanel';
import { EmotionDebugPanel } from '../EmotionDebugPanel';
import { MicroExpressionPanel } from '../MicroExpressionPanel';
import { BehaviorDebugPanel } from '../BehaviorDebugPanel';
import { performanceFocusDomId } from '../catalog';

type Props = { focusId?: string | null };

export function DebugPanelsSection(props: Props) {
  const { focusId } = props;
  return (
    <>
      <div id={performanceFocusDomId('registry')} className="scroll-mt-36"><CollapsibleSection forceOpen={focusId==='registry'} title="参数注册表（调参 · 全局/角色覆盖）">
        <ParamRegistryPanel />
      </CollapsibleSection></div>

      <div id={performanceFocusDomId('emotion-system')} className="scroll-mt-36"><CollapsibleSection forceOpen={focusId==='emotion-system'} title="情绪系统（V/A/D 轨迹 · 来源贡献）">
        <EmotionDebugPanel />
      </CollapsibleSection></div>

      <div id={performanceFocusDomId('micro')} className="scroll-mt-36"><CollapsibleSection forceOpen={focusId==='micro'} title="嘴角微表情 · 法令纹（左右独立调试）">
        <MicroExpressionPanel />
      </CollapsibleSection></div>

      <div id={performanceFocusDomId('behavior')} className="scroll-mt-36"><CollapsibleSection forceOpen={focusId==='behavior'} title="双工行为（倾听/让话 · 微动作）">
        <BehaviorDebugPanel />
      </CollapsibleSection></div>

    </>
  );
}

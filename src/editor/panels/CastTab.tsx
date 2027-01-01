// 校准 tab 组装层：只做组装，不持有配置状态。
// 领域分区在 calibration/sections/（素材/样例/舞台/动力学/眼眉镜/档案），
// 目录单一数据源 calibration/catalog.ts 驱动粘性导航+中文搜索+快捷 chip，
// 导航状态 calibration/hooks/useCalibrationNav，各分区只 Pick 自己领域的窄 props。
// 配置值与持久化格式不变；重复入口已在早前整理中去除（嘴型 chips 在口齿舌头、
// 侧脸透视在锚点编辑器嘴巴部位）。
import { calibrationSectionDomId } from './calibration/catalog';
import { useCalibrationNav } from './calibration/hooks/useCalibrationNav';
import { CalibrationNav } from './calibration/shell/CalibrationNav';
import { PortraitSection } from './calibration/sections/PortraitSection';
import { SamplesSection } from './calibration/sections/SamplesSection';
import { StageSection } from './calibration/sections/StageSection';
import { KinematicsSection } from './calibration/sections/KinematicsSection';
import { EyesSection } from './calibration/sections/EyesSection';
import { ProfilesSection } from './calibration/sections/ProfilesSection';
import type { CastTabProps } from './calibration/types';

export type { CastTabProps } from './calibration/types';

export function CastTab(props: CastTabProps) {
  const { activeSectionId, jumpToSection } = useCalibrationNav();
  return (
    <div id="presets" className="p-5">
      <CalibrationNav activeSectionId={activeSectionId} onJumpToSection={jumpToSection} />
      <div className="divide-y divide-slate-100">
        <div id={calibrationSectionDomId('portrait')} className="scroll-mt-28">
          <PortraitSection {...props} />
        </div>
        <div id={calibrationSectionDomId('samples')} className="scroll-mt-28">
          <SamplesSection {...props} />
        </div>
        <div id={calibrationSectionDomId('stage')} className="scroll-mt-28">
          <StageSection {...props} />
        </div>
        <div id={calibrationSectionDomId('kinematics')} className="scroll-mt-28">
          <KinematicsSection {...props} />
        </div>
        <div id={calibrationSectionDomId('eyes')} className="scroll-mt-28">
          <EyesSection {...props} />
        </div>
        <div id={calibrationSectionDomId('profiles')} className="scroll-mt-28">
          <ProfilesSection {...props} />
        </div>
      </div>
    </div>
  );
}

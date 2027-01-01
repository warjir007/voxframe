/**
 * 校准板块导航状态层：只管当前分区与滚动跳转，不持有任何配置值
 * （配置值仍由 App 持有、经窄 props 下发到各分区）。
 */
import { useCallback, useState } from 'react';
import { calibrationSectionDomId, type CalibrationSection } from '../catalog';

export function useCalibrationNav() {
  const [activeSectionId, setActiveSectionId] = useState<string>('portrait');

  const jumpToSection = useCallback((section: CalibrationSection) => {
    setActiveSectionId(section.id);
    const el = document.getElementById(calibrationSectionDomId(section.id));
    el?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  }, []);

  return { activeSectionId, jumpToSection };
}

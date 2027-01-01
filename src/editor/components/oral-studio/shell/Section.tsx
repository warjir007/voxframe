/** 配置区分段锚点：搜索/快捷跳转的滚动落点（预留粘性导航高度）。 */
import React from 'react';
import { oralSectionDomId } from '../catalog';

export const Section: React.FC<{ id: string; children: React.ReactNode }> = ({ id, children }) => (
  <div id={oralSectionDomId(id)} className="scroll-mt-[150px] min-w-0">{children}</div>
);

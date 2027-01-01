/**
 * 表演配置目录：单一数据源驱动分区导航、中文搜索与快捷入口。
 * 每个配置区只登记一次（标题/中文关键词/所属分区/高级子区），导航与
 * 搜索都从这里生成，新增配置只登记一处（同 oral-studio/calibration 模式）。
 */
export type PerformanceSectionId = 'expression' | 'eyes' | 'motion' | 'vfx' | 'advanced';

export interface PerformanceCatalogEntry {
  id: string;
  title: string;
  section: PerformanceSectionId;
  /** 高级区内的折叠子区 id，搜索命中时自动展开并滚动定位 */
  focusId?: string;
  keywords: string[];
  shortcut?: boolean;
}

export const PERFORMANCE_SECTIONS: { id: PerformanceSectionId; label: string }[] = [
  { id: 'expression', label: '表情' },
  { id: 'eyes', label: '眼神' },
  { id: 'motion', label: '动作' },
  { id: 'vfx', label: '特效' },
  { id: 'advanced', label: '高级' },
];

export const PERFORMANCE_CATALOG: PerformanceCatalogEntry[] = [
  { id: 'expression', title: '表情', section: 'expression', keywords: ['表情', '情绪', '开心', '难过', '惊讶', '自动表情', '强度', 'expression', 'emotion'], shortcut: true },
  { id: 'eyes', title: '眼神与眉毛', section: 'eyes', keywords: ['眼神', '眼睛', '眉毛', '抬眉', '眨眼', '视线', 'eye', 'brow'], shortcut: true },
  { id: 'motion', title: '动作与手势', section: 'motion', keywords: ['动作', '手势', '身体', '心跳', '呼吸', '动画', 'gesture', 'motion'], shortcut: true },
  { id: 'vfx', title: '特效', section: 'vfx', keywords: ['特效', '氛围', '粒子', 'vfx', 'effect'] },
  { id: 'registry', title: '参数注册表', section: 'advanced', focusId: 'registry', keywords: ['参数', '调参', '注册表', '覆盖', 'registry'] },
  { id: 'emotion-system', title: '情绪系统', section: 'advanced', focusId: 'emotion-system', keywords: ['情绪系统', 'VAD', '轨迹', '心情', 'emotion system'] },
  { id: 'micro', title: '嘴角微表情 · 法令纹', section: 'advanced', focusId: 'micro', keywords: ['微表情', '法令纹', '嘴角', 'micro'] },
  { id: 'behavior', title: '双工行为', section: 'advanced', focusId: 'behavior', keywords: ['双工', '倾听', '让话', '微动作', 'behavior'] },
  { id: 'emotion-ocular', title: '情绪 → 眼部映射', section: 'advanced', focusId: 'emotion-ocular', keywords: ['眼部映射', '瞳孔', '眼睑', 'JSON', 'AI 规则', 'ocular'], shortcut: true },
  { id: 'layering', title: '人物分层与骨骼部署', section: 'advanced', focusId: 'layering', keywords: ['分层', '填格', '骨骼部署', '锚点', 'layering', 'rigging'], shortcut: true },
  { id: 'body-rig', title: '身体骨骼高级', section: 'advanced', focusId: 'body-rig', keywords: ['骨骼', '部位', '深度', '蒙皮', '权重', '外部驱动', 'rig', 'binding'] },
];

/** 中文模糊搜索：标题/关键词包含即命中，标题命中优先。 */
export function searchPerformanceCatalog(query: string): PerformanceCatalogEntry[] {
  const q = query.trim().toLowerCase();
  if (!q) return [];
  const scored = PERFORMANCE_CATALOG.map((s) => {
    const titleHit = s.title.toLowerCase().includes(q);
    const kwHit = s.keywords.some((k) => k.toLowerCase().includes(q) || q.includes(k.toLowerCase()));
    return { s, score: titleHit ? 2 : kwHit ? 1 : 0 };
  }).filter((x) => x.score > 0);
  scored.sort((a, b) => b.score - a.score);
  return scored.map((x) => x.s);
}

export const performanceFocusDomId = (focusId: string) => `performance-focus-${focusId}`;

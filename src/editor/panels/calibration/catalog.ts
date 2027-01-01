/**
 * 校准配置目录：单一数据源驱动分区导航、中文搜索与快捷入口。
 * 每个配置区只登记一次（标题/中文关键词/快捷），导航与搜索都从这里生成，
 * 新增配置只登记一处，避免多处手写标签漂移（同 oral-studio/catalog 模式）。
 */
export interface CalibrationSection {
  id: string;
  title: string;
  /** 中文别名/英文，供搜索命中 */
  keywords: string[];
  shortcut?: boolean;
}

export const CALIBRATION_SECTIONS: CalibrationSection[] = [
  { id: 'portrait', title: '素材与人像', keywords: ['上传', '照片', '人像', '闭眼', '眨眼', '检测嘴部', '完整人物', '适配', 'upload', 'photo'], shortcut: true },
  { id: 'samples', title: '样例与已存照片', keywords: ['样例', '示例', '已保存照片', 'preset', 'sample'] },
  { id: 'stage', title: '舞台高度与背景', keywords: ['舞台', '站立高度', '身材缩放', '背景', 'backdrop', 'scale'] },
  { id: 'kinematics', title: '口型动力学', keywords: ['口型', '动力学', '敏感度', '横向', '纵向', '响应', '阻尼', '平滑', '音频提前', 'sensitivity', 'damping'], shortcut: true },
  { id: 'eyes', title: '眼眉镜', keywords: ['眼睛', '眼睑', '瞳孔', '睫毛', '眉毛', '眼镜', 'eye', 'brow', 'glasses'], shortcut: true },
  { id: 'profiles', title: '角色档案', keywords: ['档案', '保存', '导入', '导出', '默认', 'avatar.json', 'profile'], shortcut: true },
];

/** 中文模糊搜索：标题/关键词包含即命中，标题命中优先。 */
export function searchCalibrationSections(query: string): CalibrationSection[] {
  const q = query.trim().toLowerCase();
  if (!q) return [];
  const scored = CALIBRATION_SECTIONS.map((s) => {
    const titleHit = s.title.toLowerCase().includes(q);
    const kwHit = s.keywords.some((k) => k.toLowerCase().includes(q) || q.includes(k.toLowerCase()));
    return { s, score: titleHit ? 2 : kwHit ? 1 : 0 };
  }).filter((x) => x.score > 0);
  scored.sort((a, b) => b.score - a.score);
  return scored.map((x) => x.s);
}

export const calibrationSectionDomId = (id: string) => `calibration-section-${id}`;

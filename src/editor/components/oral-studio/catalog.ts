/**
 * 口齿配置目录：单一数据源驱动分区导航、中文搜索与快捷入口。
 * 每个配置区只登记一次（标题/关键词/所属页签/需展开的折叠区/预览模式），
 * 导航与搜索都从这里生成，避免多处手写标签漂移。
 */
import type { OralWorkbenchTab } from './types';

export type OralPreviewMode = 'real' | 'schematic' | 'xray' | 'tongue3d';

export interface OralSection {
  id: string;
  tab: OralWorkbenchTab;
  title: string;
  /** 中文别名/拼音首字母/英文，供搜索命中 */
  keywords: string[];
  /** 跳转前需展开的折叠区 */
  expand?: 'expression' | 'pose';
  /** 跳转时切换的预览模式 */
  preview?: OralPreviewMode;
  /** 快捷入口行展示 */
  shortcut?: boolean;
}

export const ORAL_SECTIONS: OralSection[] = [
  { id: 'mouth-style', tab: 'visemes', title: '嘴型样式', keywords: ['嘴型', '样式', 'lips', 'style'] },
  { id: 'viseme-tuning', tab: 'visemes', title: '口型微调', keywords: ['口型', '微调', 'viseme', '圆拢', '展唇', '开口'] },
  { id: 'viseme-presets', tab: 'visemes', title: '口型预设', keywords: ['预设', 'preset', '姿态'] },
  { id: 'pose-debugger', tab: 'visemes', title: '临时姿态滑块', keywords: ['姿态', '滑块', '调试', 'pose'], expand: 'pose' },
  { id: 'emotion-mouth', tab: 'emotionMouth', title: '表情嘴型', keywords: ['表情', '情绪', '大笑表情', 'emotion'], shortcut: true },
  { id: 'phoneme-library', tab: 'phonemes', title: '音素库', keywords: ['音素', '拼音', 'phoneme', '舌位', '锚点'], shortcut: true },
  { id: 'arch-curve', tab: 'teeth', title: '整排牙弓弧度', keywords: ['弧度', '曲线', '牙弓', '微笑弧', 'spee', 'curve', 'arch', '平齐', 'v尖', '方弓', '对称', '对齐'], shortcut: true },
  { id: 'teeth-arch', tab: 'teeth', title: '单颗排布与上下对齐', keywords: ['牙齿', '排布', '预设', '对称', '上下对齐', 'teeth', 'arranger'] },
  { id: 'tooth-inspector', tab: 'teeth', title: '单颗牙齿', keywords: ['单颗', '选牙', '牙型', '尖牙', '虎牙'] },
  { id: 'enamel', tab: 'teeth', title: '牙釉与齿缝', keywords: ['牙釉', '齿缝', '亮度', '内缩', '立体', '浮雕', '厚度', 'enamel', 'relief', '3d'] },
  { id: 'gums', tab: 'teeth', title: '牙肉 / 牙龈', keywords: ['牙肉', '牙龈', '乳头', '扇贝', 'gums'], shortcut: true },
  { id: 'tongue-3d', tab: 'tongue', title: '3D舌头编排', keywords: ['3d舌头', '舌头编排', '舌头宽度', '舌头长度', '舌尖', '中线沟', '舌背', 'tongue3d', '整个口腔', '3d牙齿', '牙龈', '牙肉', '口腔3d'], preview: 'tongue3d', shortcut: true },
  { id: 'tongue-pose', tab: 'tongue', title: '舌头姿态调试', keywords: ['姿态', '抬舌', '卷舌', '伸舌', '贴腭', '舌根', '舌位调试'], preview: 'tongue3d' },
  { id: 'tongue', tab: 'tongue', title: '舌头样式与色泽', keywords: ['舌头', '舌', '样式', '颜色', '分叉舌', '猫舌', 'tongue'], shortcut: true },
  { id: 'tongue-shape', tab: 'tongue', title: '舌头形状尺寸', keywords: ['舌形', '舌体宽度', '舌体长度', '舌尖宽', '分叉', '舌沟', '高光', '蓝图'] },
  { id: 'tongue-motion', tab: 'tongue', title: '音素舌动规律', keywords: ['舌动', '音素', '卷舌', '伸舌', '舌尖', '拱起', '厚度', '顺滑'] },
  { id: 'tongue-studio', tab: 'tongue', title: '舌形蓝图与剖面', keywords: ['蓝图', '剖面', '俯视', '矢状', 'tongue studio'] },
  { id: 'xray', tab: 'tongue', title: '口腔透视 · 一键伸舌', keywords: ['透视', '伸舌', 'xray', '剖面'], preview: 'xray', shortcut: true },
  { id: 'oral-cavity', tab: 'appearance', title: '口腔内壁', keywords: ['口腔', '内壁', 'cavity'] },
  { id: 'big-laugh', tab: 'appearance', title: '大笑配置', keywords: ['大笑', '笑', 'laugh', '苹果肌'], expand: 'expression', shortcut: true },
  { id: 'o-pucker', tab: 'appearance', title: 'O 型嘟嘴 · 圆拢敏感度', keywords: ['嘟嘴', '圆拢', 'pucker', 'o型', '圆唇'], expand: 'expression', shortcut: true },
  { id: 'speech-skin', tab: 'appearance', title: '嘴角脸颊联动', keywords: ['嘴角', '脸颊', '法令纹', '肌肉关联', '横纵'], expand: 'expression' },
  { id: 'schematic', tab: 'teeth', title: '结构选牙', keywords: ['结构', '选牙', 'schematic'], preview: 'schematic' },
];

export const ORAL_TAB_LABELS: Record<OralWorkbenchTab, string> = {
  visemes: '口型',
  emotionMouth: '表情嘴型',
  phonemes: '音素库',
  teeth: '牙齿编排',
  tongue: '舌头编排',
  appearance: '外观',
};

/** 中文模糊搜索：标题/关键词包含即命中，标题命中优先。 */
export function searchOralSections(query: string): OralSection[] {
  const q = query.trim().toLowerCase();
  if (!q) return [];
  const scored = ORAL_SECTIONS.map((s) => {
    const titleHit = s.title.toLowerCase().includes(q);
    const kwHit = s.keywords.some((k) => k.toLowerCase().includes(q) || q.includes(k.toLowerCase()));
    return { s, score: titleHit ? 2 : kwHit ? 1 : 0 };
  }).filter((x) => x.score > 0);
  scored.sort((a, b) => b.score - a.score);
  return scored.map((x) => x.s);
}

export const oralSectionDomId = (id: string) => `oral-section-${id}`;

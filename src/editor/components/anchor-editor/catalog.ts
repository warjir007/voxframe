import type { AnchorOrganTab } from '../../lib/anchorTransforms';

/**
 * 锚点编辑目录：单一数据源驱动部位导航、中文搜索与快捷入口。
 * 每个部位/配置区只登记一次（标题/中文关键词/所属部位），导航 chip、
 * 搜索结果都从这里生成，新增配置只登记一处（同 oral/calibration/performance 模式）。
 * 本模块只描述目录，不持有状态、不渲染。
 */
export interface AnchorRegionEntry {
  id: AnchorOrganTab;
  label: string;
  keywords: string[];
}

export const ANCHOR_REGIONS: AnchorRegionEntry[] = [
  { id: 'mouth', label: '嘴巴', keywords: ['嘴巴', '嘴唇', '唇', '口型', '音素', '牙齿', '舌头', 'mouth', 'lip'] },
  { id: 'eyes', label: '眼睛', keywords: ['眼睛', '眼睑', '瞳孔', '虹膜', '眨眼', 'eye', 'iris'] },
  { id: 'eyebrows', label: '眉毛', keywords: ['眉毛', '眉', '抬眉', 'brow'] },
  { id: 'face', label: '脸部轮廓', keywords: ['脸', '轮廓', '脸颊', '下颌线', 'face', 'contour'] },
  { id: 'hair', label: '头发', keywords: ['头发', '发际线', '刘海', 'hair'] },
  { id: 'chin', label: '下巴/喉咙', keywords: ['下巴', '喉咙', '颈部', '脖子', 'chin', 'throat', 'neck'] },
  { id: 'glasses', label: '眼镜', keywords: ['眼镜', '镜框', 'glasses'] },
  { id: 'body', label: '身体', keywords: ['身体', '手臂', '手', '肩膀', '骨骼', 'body', 'arm', 'hand'] },
  { id: 'all', label: '全部', keywords: ['全部', '所有', 'all'] },
];

export interface AnchorCatalogEntry {
  id: string;
  title: string;
  region: AnchorOrganTab;
  keywords: string[];
  shortcut?: boolean;
}

/** 可搜索的配置区：命中后切到所属部位（专业模式）即可见。 */
export const ANCHOR_CATALOG: AnchorCatalogEntry[] = [
  { id: 'mouth-anchors', title: '嘴巴锚点', region: 'mouth', keywords: ['嘴巴', '唇边', '嘴角', '一键锚定', 'mouth'], shortcut: true },
  { id: 'nasolabial-anchors', title: '法令纹锚点', region: 'mouth', keywords: ['法令纹', '鼻唇沟', '苹果肌', 'nasolabial', 'fold', 'apple', 'cheek'], shortcut: true },
  { id: 'phoneme-anchors', title: '音素口型锚点', region: 'mouth', keywords: ['音素', '口型', '唇形', 'phoneme', 'viseme'] },
  { id: 'eyes-anchors', title: '眼睛锚点', region: 'eyes', keywords: ['眼睛', '眼角', '眼睑', '瞳孔', '虹膜', 'eye'], shortcut: true },
  { id: 'brows-anchors', title: '眉毛锚点', region: 'eyebrows', keywords: ['眉毛', '眉形', 'brow'], shortcut: true },
  { id: 'face-contour', title: '脸部轮廓锚点', region: 'face', keywords: ['脸部', '轮廓', '脸颊', 'face'] },
  { id: 'hair-anchors', title: '头发锚点', region: 'hair', keywords: ['头发', '发际线', 'hair'], shortcut: true },
  { id: 'head-turn', title: '转头/点头', region: 'face', keywords: ['转头', '点头', '摇头', '3d网格', 'head turn'] },
  { id: 'chin-throat', title: '下巴与喉咙', region: 'chin', keywords: ['下巴', '喉咙', '颈部', 'chin', 'throat'] },
  { id: 'glasses-anchors', title: '眼镜锚点', region: 'glasses', keywords: ['眼镜', '镜框', 'glasses'] },
  { id: 'body-anchors', title: '身体骨骼锚点', region: 'body', keywords: ['身体', '手臂', '肩膀', '骨骼', '拖节点', 'body', 'rig'], shortcut: true },
];

/** 中文模糊搜索：标题/关键词包含即命中，标题命中优先。 */
export function searchAnchorCatalog(query: string): AnchorCatalogEntry[] {
  const q = query.trim().toLowerCase();
  if (!q) return [];
  const scored = ANCHOR_CATALOG.map((s) => {
    const titleHit = s.title.toLowerCase().includes(q);
    const kwHit = s.keywords.some((k) => k.toLowerCase().includes(q) || q.includes(k.toLowerCase()));
    return { s, score: titleHit ? 2 : kwHit ? 1 : 0 };
  }).filter((x) => x.score > 0);
  scored.sort((a, b) => b.score - a.score);
  return scored.map((x) => x.s);
}

export const anchorRegionLabel = (id: AnchorOrganTab): string =>
  ANCHOR_REGIONS.find((r) => r.id === id)?.label ?? '';

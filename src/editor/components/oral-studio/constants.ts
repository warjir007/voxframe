/** Static option lists and colour swatches for the oral studio panels. */
import type { DentalPresetId } from '../../../core/dentalConfig';
import type { GumStyle, OralCavityStyle, TongueStyle, ToothType } from '../../../core/types';

export const DENTAL_PRESET_BUTTONS: ReadonlyArray<{ id: DentalPresetId; label: string }> = [
  { id: 'standard', label: '标准齐齿' },
  { id: 'vampire', label: '吸血鬼双尖牙' },
  { id: 'anime-fang', label: '俏皮单虎牙' },
  { id: 'predator', label: '猛兽全尖牙' },
  { id: 'bunny', label: '萌系兔牙' },
  { id: 'gap', label: '搞怪缺牙' },
  { id: 'gold', label: '潮酷镶金牙' },
];

export const GUM_STYLE_OPTIONS: ReadonlyArray<{ id: GumStyle; label: string }> = [
  { id: 'natural', label: '自然立体' },
  { id: 'plump', label: '饱满圆润' },
  { id: 'minimal', label: '极简细龈' },
  { id: 'dark-anime', label: '暗黑二次元' },
  { id: 'cartoon', label: '卡通扁平' },
];

export const CAVITY_STYLE_OPTIONS: ReadonlyArray<{ id: OralCavityStyle; label: string }> = [
  { id: 'natural-depth', label: '自然深邃' },
  { id: 'anime-cel', label: '赛璐璐' },
  { id: 'shadowed', label: '暗影深腔' },
  { id: 'warm-glow', label: '柔光透红' },
];

export const TONGUE_STYLE_OPTIONS: ReadonlyArray<{ id: TongueStyle; label: string }> = [
  { id: 'anatomical', label: '仿真三维' },
  { id: 'anime-flat', label: '二次元平涂' },
  { id: 'cute-round', label: 'Q萌圆润' },
  { id: 'pointed', label: '魅惑尖舌' },
  { id: 'heart', label: '萌系心形' },
  { id: 'forked', label: '魅影分叉' },
  { id: 'cat-rough', label: '猫咪倒刺' },
];

export const GUM_SWATCHES = ['#9e3545', '#d46b7e', '#6e1e2c', '#4b2848', '#2d6b5e', '#c9384b'];
export const CAVITY_SWATCHES = ['#26080d', '#45151e', '#5c1a2c', '#14080e', '#2c123c', '#112b25'];
export const TONGUE_SWATCHES = ['#d6747e', '#ef8396', '#b83f5b', '#8f4898', '#489678', '#6998c9'];


export const TOOTH_TYPE_OPTIONS: ReadonlyArray<{
  id: ToothType;
  label: string;
  shortLabel: string;
}> = [
  { id: 'normal', label: '普通牙', shortLabel: '普通' },
  { id: 'fang', label: '长尖牙', shortLabel: '尖牙' },
  { id: 'snaggle', label: '虎牙/斜尖', shortLabel: '虎牙' },
  { id: 'round', label: '圆润兔牙', shortLabel: '圆牙' },
  { id: 'flat', label: '齐平方牙', shortLabel: '方牙' },
  { id: 'gold', label: '镶金牙', shortLabel: '金牙' },
  { id: 'missing', label: '缺牙/空位', shortLabel: '缺牙' },
];

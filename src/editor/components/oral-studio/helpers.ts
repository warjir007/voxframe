/** Pure SVG path helper for a single schematic tooth. */
import type { ToothSpec } from '../../../core/types';

export function buildToothSvgPath(
  cx: number,
  gumY: number,
  w: number,
  h: number,
  isUpper: boolean,
  tooth: ToothSpec
): string {
  const dir = isUpper ? 1 : -1;
  const hw = w * 0.48;
  const tipY = gumY + dir * h;
  const point = Math.max(0, Math.min(1, tooth.pointiness));

  if (tooth.type === 'fang' || tooth.type === 'snaggle' || point > 0.6) {
    const neckY = gumY + dir * h * 0.24;
    const shoulder = hw * (0.94 - point * 0.2);
    const tipX = cx + (tooth.type === 'snaggle' ? (tooth.tiltDeg >= 0 ? hw * 0.16 : -hw * 0.16) : 0);
    return [
      `M ${(cx - hw).toFixed(1)} ${gumY.toFixed(1)}`,
      `L ${(cx - shoulder).toFixed(1)} ${neckY.toFixed(1)}`,
      `Q ${(cx - hw * 0.35).toFixed(1)} ${(gumY + dir * h * 0.72).toFixed(1)} ${tipX.toFixed(1)} ${tipY.toFixed(1)}`,
      `Q ${(cx + hw * 0.35).toFixed(1)} ${(gumY + dir * h * 0.72).toFixed(1)} ${(cx + shoulder).toFixed(1)} ${neckY.toFixed(1)}`,
      `L ${(cx + hw).toFixed(1)} ${gumY.toFixed(1)} Z`,
    ].join(' ');
  }

  if (tooth.type === 'round') {
    const ctrlY = tipY + dir * h * 0.14;
    return [
      `M ${(cx - hw).toFixed(1)} ${gumY.toFixed(1)}`,
      `L ${(cx - hw * 0.94).toFixed(1)} ${(gumY + dir * h * 0.56).toFixed(1)}`,
      `Q ${(cx - hw * 0.88).toFixed(1)} ${ctrlY.toFixed(1)} ${cx.toFixed(1)} ${tipY.toFixed(1)}`,
      `Q ${(cx + hw * 0.88).toFixed(1)} ${ctrlY.toFixed(1)} ${(cx + hw * 0.94).toFixed(1)} ${(gumY + dir * h * 0.56).toFixed(1)}`,
      `L ${(cx + hw).toFixed(1)} ${gumY.toFixed(1)} Z`,
    ].join(' ');
  }

  if (tooth.type === 'flat') {
    const r = Math.min(hw * 0.22, h * 0.18);
    const bodyEnd = tipY - dir * r;
    return [
      `M ${(cx - hw).toFixed(1)} ${gumY.toFixed(1)}`,
      `L ${(cx - hw).toFixed(1)} ${bodyEnd.toFixed(1)}`,
      `Q ${(cx - hw).toFixed(1)} ${tipY.toFixed(1)} ${(cx - hw + r).toFixed(1)} ${tipY.toFixed(1)}`,
      `L ${(cx + hw - r).toFixed(1)} ${tipY.toFixed(1)}`,
      `Q ${(cx + hw).toFixed(1)} ${tipY.toFixed(1)} ${(cx + hw).toFixed(1)} ${bodyEnd.toFixed(1)}`,
      `L ${(cx + hw).toFixed(1)} ${gumY.toFixed(1)} Z`,
    ].join(' ');
  }

  // Normal tooth with customizable subtle cusp pointiness
  const cornerY = tipY - dir * h * (0.14 + point * 0.28);
  return [
    `M ${(cx - hw).toFixed(1)} ${gumY.toFixed(1)}`,
    `L ${(cx - hw * 0.94).toFixed(1)} ${cornerY.toFixed(1)}`,
    `Q ${(cx - hw * 0.45).toFixed(1)} ${tipY.toFixed(1)} ${cx.toFixed(1)} ${tipY.toFixed(1)}`,
    `Q ${(cx + hw * 0.45).toFixed(1)} ${tipY.toFixed(1)} ${(cx + hw * 0.94).toFixed(1)} ${cornerY.toFixed(1)}`,
    `L ${(cx + hw).toFixed(1)} ${gumY.toFixed(1)} Z`,
  ].join(' ');
}

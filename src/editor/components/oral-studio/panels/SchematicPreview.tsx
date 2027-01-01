import React from 'react';
import { buildToothSvgPath } from '../helpers';
import type { OralStudioViewModel } from '../types';

export const SchematicPreview: React.FC<Pick<
    OralStudioViewModel,
    'dentalConfig' |
    'oralParams' |
    'activeArch' |
    'setActiveArch' |
    'setSelectedIndex' |
    'safeIndex' |
    'oralPal' |
    'schematic' |
    'enamelHex'
  >> = ({
  dentalConfig,
  oralParams,
  activeArch,
  setActiveArch,
  setSelectedIndex,
  safeIndex,
  oralPal,
  schematic,
  enamelHex,
}) => {
  return (
    <>
          <div className="sticky top-2 z-20 rounded-lg border border-slate-200 bg-slate-950 p-2.5 shadow-lg md:static md:shadow-none">
            <div className="mb-1.5 flex items-center justify-between text-[11px] text-slate-400">
              <span>口腔实时结构视图（点击任意牙齿即可选中编辑）</span>
              <span className="font-mono tabular-nums text-slate-300">
                张口 {Math.round(oralParams.openness * 100)}% · 展唇{' '}
                {oralParams.spread >= 0 ? '+' : ''}
                {Math.round(oralParams.spread * 100)}%
              </span>
            </div>
            <svg
              viewBox={`0 0 ${schematic.svgW} ${schematic.svgH}`}
              className="w-full h-auto max-h-[36dvh] md:max-h-none rounded border border-slate-800 bg-[#17090d]"
            >
              <defs>
                <clipPath id="oral-debug-cavity-clip">
                  <path d={schematic.innerCavityPath} />
                </clipPath>
                <linearGradient id="oral-debug-gold" x1="0" y1="0" x2="1" y2="1">
                  <stop offset="0%" stopColor="#fde68a" />
                  <stop offset="45%" stopColor="#f59e0b" />
                  <stop offset="100%" stopColor="#b45309" />
                </linearGradient>
                <linearGradient id="oral-debug-cavity" x1="0" y1="0" x2="0" y2="1">
                  <stop
                    offset="0%"
                    stopColor={`rgb(${oralPal.cavityTop[0]}, ${oralPal.cavityTop[1]}, ${oralPal.cavityTop[2]})`}
                  />
                  <stop
                    offset="48%"
                    stopColor={`rgb(${oralPal.cavityMid[0]}, ${oralPal.cavityMid[1]}, ${oralPal.cavityMid[2]})`}
                  />
                  <stop
                    offset="100%"
                    stopColor={`rgb(${oralPal.cavityBot[0]}, ${oralPal.cavityBot[1]}, ${oralPal.cavityBot[2]})`}
                  />
                </linearGradient>
                <linearGradient id="oral-debug-tongue" x1="0" y1="0" x2="0" y2="1">
                  <stop
                    offset="0%"
                    stopColor={`rgb(${oralPal.tongueTip[0]}, ${oralPal.tongueTip[1]}, ${oralPal.tongueTip[2]})`}
                  />
                  <stop
                    offset="55%"
                    stopColor={`rgb(${oralPal.tongueBody[0]}, ${oralPal.tongueBody[1]}, ${oralPal.tongueBody[2]})`}
                  />
                  <stop
                    offset="100%"
                    stopColor={`rgb(${oralPal.tongueRoot[0]}, ${oralPal.tongueRoot[1]}, ${oralPal.tongueRoot[2]})`}
                  />
                </linearGradient>
                <linearGradient id="oral-debug-tooth-cyl" x1="0" y1="0" x2="1" y2="0">
                  <stop offset="0%" stopColor="rgba(42,10,16,0.34)" />
                  <stop offset="16%" stopColor="rgba(255,244,238,0.10)" />
                  <stop offset="42%" stopColor="rgba(255,255,255,0.32)" />
                  <stop offset="68%" stopColor="rgba(255,255,255,0.02)" />
                  <stop offset="100%" stopColor="rgba(42,10,16,0.34)" />
                </linearGradient>
                <linearGradient id="oral-debug-tooth-vert-upper" x1="0" y1="0" x2="0" y2="1">
                  <stop offset="0%" stopColor="rgba(48,12,18,0.28)" />
                  <stop offset="28%" stopColor="rgba(255,255,255,0.18)" />
                  <stop offset="78%" stopColor="rgba(255,252,248,0)" />
                  <stop offset="100%" stopColor="rgba(180,210,235,0.22)" />
                </linearGradient>
                <linearGradient id="oral-debug-tooth-vert-lower" x1="0" y1="0" x2="0" y2="1">
                  <stop offset="0%" stopColor="rgba(180,210,235,0.20)" />
                  <stop offset="32%" stopColor="rgba(255,255,255,0.20)" />
                  <stop offset="76%" stopColor="rgba(255,250,246,0)" />
                  <stop offset="100%" stopColor="rgba(48,12,18,0.32)" />
                </linearGradient>
              </defs>

              {/* Layer 1 (Bottom): Customizable oral cavity interior */}
              <path
                d={schematic.innerCavityPath}
                fill={
                  oralPal.cavityStyle === 'anime-cel'
                    ? `rgb(${oralPal.cavityMid[0]}, ${oralPal.cavityMid[1]}, ${oralPal.cavityMid[2]})`
                    : 'url(#oral-debug-cavity)'
                }
              />

              {/* Layer 2 & 3 clipped inside oral aperture: Tongue -> Teeth (fixed z-order) */}
              <g clipPath="url(#oral-debug-cavity-clip)">
                {/* Layer 2: Tongue (Anatomical Sublingual Underside + 3D Thickness Skirt + Continuous Dorsum & Specular Sheen) */}
                {schematic.tongueVisible && (
                  <g opacity={schematic.tongueDepthOpacity}>
                    {/* Sublingual pocket + lingual frenulum when tip elevates (d/t/n/l) or curls (zh/ch/sh/r) */}
                    {schematic.tongueTipRaised && oralPal.tongueStyle !== 'anime-flat' && (
                      <g
                        opacity={Math.min(
                          0.95,
                          Math.max(schematic.tongueEffLift, schematic.tongueEffCurl) * 1.05
                        )}
                      >
                        <ellipse
                          cx={schematic.cx}
                          cy={Math.min(schematic.svgH - 8, schematic.tongueBaseY - 12)}
                          rx={Math.max(12, schematic.tongueWidth * 0.72)}
                          ry={16}
                          fill="rgba(34, 6, 12, 0.75)"
                        />
                        <path
                          d={`M ${schematic.cx} ${(schematic.tongueTopY + 12).toFixed(1)} L ${schematic.cx} ${Math.min(schematic.svgH - 6, schematic.tongueBaseY - 6).toFixed(1)}`}
                          stroke={`rgb(${Math.min(242, Math.round(oralPal.tongueBody[0] * 0.96))}, ${Math.min(200, Math.round(oralPal.tongueBody[1] * 0.72))}, ${Math.min(208, Math.round(oralPal.tongueBody[2] * 0.76))})`}
                          strokeWidth={2.4}
                          strokeLinecap="round"
                          opacity={0.78}
                        />
                      </g>
                    )}
                    {schematic.tongueThicknessSkirtPath && (
                      <path
                        d={schematic.tongueThicknessSkirtPath}
                        fill={`rgb(${Math.round(oralPal.tongueRoot[0] * 0.88)}, ${Math.round(oralPal.tongueRoot[1] * 0.84)}, ${Math.round(oralPal.tongueRoot[2] * 0.86)})`}
                        opacity={0.94}
                      />
                    )}
                    <path
                      d={schematic.tonguePath}
                      fill={
                        oralPal.tongueStyle === 'anime-flat'
                          ? `rgb(${oralPal.tongueTip[0]}, ${oralPal.tongueTip[1]}, ${oralPal.tongueTip[2]})`
                          : 'url(#oral-debug-tongue)'
                      }
                      stroke={
                        oralPal.tongueStyle === 'anime-flat'
                          ? `rgb(${oralPal.tongueSulcus[0]}, ${oralPal.tongueSulcus[1]}, ${oralPal.tongueSulcus[2]})`
                          : `rgba(${oralPal.tongueSulcus[0]}, ${oralPal.tongueSulcus[1]}, ${oralPal.tongueSulcus[2]}, 0.35)`
                      }
                      strokeWidth={oralPal.tongueStyle === 'anime-flat' ? 1.6 : 1.0}
                    />
                    {/* Ventral deep lingual veins + upturned curled rim meniscus */}
                    {schematic.tongueEffCurl > 0.22 && oralPal.tongueStyle !== 'anime-flat' && (
                      <g opacity={Math.min(0.85, (schematic.tongueEffCurl - 0.2) * 1.2)}>
                        <path
                          d={`M ${(schematic.cx - schematic.tongueWidth * 0.22).toFixed(1)} ${(schematic.tongueTopY + 34).toFixed(1)} Q ${(schematic.cx - schematic.tongueWidth * 0.28).toFixed(1)} ${(schematic.tongueTopY + 20).toFixed(1)} ${(schematic.cx - schematic.tongueWidth * 0.12).toFixed(1)} ${(schematic.tongueTopY + 10).toFixed(1)} M ${(schematic.cx + schematic.tongueWidth * 0.22).toFixed(1)} ${(schematic.tongueTopY + 34).toFixed(1)} Q ${(schematic.cx + schematic.tongueWidth * 0.28).toFixed(1)} ${(schematic.tongueTopY + 20).toFixed(1)} ${(schematic.cx + schematic.tongueWidth * 0.12).toFixed(1)} ${(schematic.tongueTopY + 10).toFixed(1)}`}
                          stroke="rgba(116, 72, 118, 0.45)"
                          strokeWidth={2.0}
                          strokeLinecap="round"
                          fill="none"
                        />
                        <path
                          d={`M ${(schematic.cx - schematic.tongueWidth * 0.38).toFixed(1)} ${(schematic.tongueTopY + 8).toFixed(1)} Q ${schematic.cx.toFixed(1)} ${(schematic.tongueTopY + 1).toFixed(1)} ${(schematic.cx + schematic.tongueWidth * 0.38).toFixed(1)} ${(schematic.tongueTopY + 8).toFixed(1)}`}
                          stroke={`rgb(${oralPal.tongueHighlight[0]}, ${oralPal.tongueHighlight[1]}, ${oralPal.tongueHighlight[2]})`}
                          strokeWidth={2.2}
                          strokeLinecap="round"
                          fill="none"
                          opacity={Math.min(0.65, 0.38 * schematic.tongueSheenIntensity)}
                        />
                      </g>
                    )}
                    {/* Curvature-tracking bilateral salivary sheen or anime highlight */}
                    {schematic.tongueSheenIntensity > 0.08 && !schematic.tongueTipRaised && (
                      oralPal.tongueStyle === 'anime-flat' || oralPal.tongueStyle === 'cute-round' ? (
                        <ellipse
                          cx={schematic.cx - schematic.tongueWidth * 0.22}
                          cy={schematic.tongueTopY + schematic.tongueForkOffset + 10}
                          rx={Math.max(4, schematic.tongueWidth * 0.22)}
                          ry={4.2}
                          fill="#ffffff"
                          opacity={Math.min(0.45, 0.22 * schematic.tongueSheenIntensity)}
                        />
                      ) : (
                        <path
                          d={`M ${(schematic.cx - schematic.tongueWidth * 0.32).toFixed(1)} ${(schematic.tongueTopY + schematic.tongueForkOffset + 22).toFixed(1)} Q ${(schematic.cx - schematic.tongueWidth * 0.28).toFixed(1)} ${(schematic.tongueTopY + schematic.tongueForkOffset + 10).toFixed(1)} ${(schematic.cx - schematic.tongueWidth * 0.14).toFixed(1)} ${(schematic.tongueTopY + schematic.tongueForkOffset + 4).toFixed(1)} M ${(schematic.cx + schematic.tongueWidth * 0.32).toFixed(1)} ${(schematic.tongueTopY + schematic.tongueForkOffset + 22).toFixed(1)} Q ${(schematic.cx + schematic.tongueWidth * 0.28).toFixed(1)} ${(schematic.tongueTopY + schematic.tongueForkOffset + 10).toFixed(1)} ${(schematic.cx + schematic.tongueWidth * 0.14).toFixed(1)} ${(schematic.tongueTopY + schematic.tongueForkOffset + 4).toFixed(1)}`}
                          stroke={`rgb(${oralPal.tongueHighlight[0]}, ${oralPal.tongueHighlight[1]}, ${oralPal.tongueHighlight[2]})`}
                          strokeWidth={3.2}
                          strokeLinecap="round"
                          fill="none"
                          opacity={Math.min(0.45, 0.20 * schematic.tongueSheenIntensity)}
                        />
                      )
                    )}
                    {schematic.tongueSulcusDepth > 0.04 && !schematic.tongueTipRaised && (
                      <path
                        d={`M ${schematic.cx} ${(schematic.tongueTopY + schematic.tongueForkOffset).toFixed(1)} Q ${(schematic.cx + 1).toFixed(1)} ${(schematic.tongueTopY + 26).toFixed(1)} ${schematic.cx} ${(schematic.svgH - 6).toFixed(1)}`}
                        stroke={`rgb(${oralPal.tongueSulcus[0]}, ${oralPal.tongueSulcus[1]}, ${oralPal.tongueSulcus[2]})`}
                        strokeWidth={Math.min(3.4, 1.8 * Math.max(0.5, schematic.tongueSulcusDepth))}
                        strokeLinecap="round"
                        fill="none"
                        opacity={Math.min(
                          0.9,
                          (oralPal.tongueStyle === 'anime-flat' ? 0.35 : 0.52) *
                            schematic.tongueSulcusDepth
                        )}
                      />
                    )}
                    {oralPal.tongueStyle === 'cat-rough' && (
                      <g
                        fill={`rgb(${oralPal.tongueSulcus[0]}, ${oralPal.tongueSulcus[1]}, ${oralPal.tongueSulcus[2]})`}
                        opacity={0.45}
                      >
                        {[-14, 14, -22, 0, 22].map((dx, i) => (
                          <circle
                            key={i}
                            cx={schematic.cx + dx}
                            cy={schematic.tongueTopY + (i < 2 ? 14 : 24)}
                            r={1.8}
                          />
                        ))}
                      </g>
                    )}
                  </g>
                )}

                {/* Layer 3: Gums + Upper & Lower Teeth (above tongue, below lips) */}
                {dentalConfig.upperShow && schematic.gumShow && (
                  <path
                    d={schematic.upperGumPath}
                    fill={`rgb(${oralPal.gumUpperMid[0]}, ${oralPal.gumUpperMid[1]}, ${oralPal.gumUpperMid[2]})`}
                    opacity={Math.min(0.95, schematic.gumOpacity * 0.92)}
                  />
                )}
                {dentalConfig.lowerShow && schematic.gumShow && (
                  <path
                    d={schematic.lowerGumPath}
                    fill={`rgb(${oralPal.gumLowerMid[0]}, ${oralPal.gumLowerMid[1]}, ${oralPal.gumLowerMid[2]})`}
                    opacity={Math.min(0.95, schematic.gumOpacity * 0.92)}
                  />
                )}

                <g opacity={schematic.teethRecessOpacity}>
                {dentalConfig.upperShow &&
                  schematic.upperTeeth.map((item) => {
                    const isSelected =
                      activeArch === 'upper' && item.index === safeIndex;
                    const path = buildToothSvgPath(
                      item.cx,
                      item.gumY,
                      item.widthPx,
                      item.heightPx,
                      true,
                      item.tooth
                    );
                    const isMissing = !item.tooth.enabled || item.tooth.type === 'missing';
                    return (
                      <g
                        key={`u-${item.tooth.id}-${item.index}`}
                        transform={`rotate(${(item.tooth.tiltDeg + item.archTiltDeg).toFixed(2)} ${item.cx} ${item.gumY})`}
                        opacity={item.depthShade}
                        onClick={() => {
                          setActiveArch('upper');
                          setSelectedIndex(item.index);
                        }}
                        className="cursor-pointer"
                      >
                        {isMissing ? (
                          <path
                            d={path}
                            fill="transparent"
                            stroke={isSelected ? '#38bdf8' : 'rgba(255,255,255,0.22)'}
                            strokeDasharray="3 2"
                            strokeWidth={isSelected ? 2 : 1}
                          />
                        ) : (
                          <>
                            <path
                              d={path}
                              fill={
                                item.tooth.type === 'gold'
                                  ? 'url(#oral-debug-gold)'
                                  : enamelHex
                              }
                            />
                            <path d={path} fill="url(#oral-debug-tooth-vert-upper)" />
                            <path
                              d={path}
                              fill="url(#oral-debug-tooth-cyl)"
                              stroke={isSelected ? '#2563eb' : 'rgba(71,44,40,0.48)'}
                              strokeWidth={isSelected ? 2.2 : 0.9}
                            />
                          </>
                        )}
                      </g>
                    );
                  })}

                {dentalConfig.lowerShow &&
                  schematic.lowerTeeth.map((item) => {
                    const isSelected =
                      activeArch === 'lower' && item.index === safeIndex;
                    const path = buildToothSvgPath(
                      item.cx,
                      item.gumY,
                      item.widthPx,
                      item.heightPx,
                      false,
                      item.tooth
                    );
                    const isMissing = !item.tooth.enabled || item.tooth.type === 'missing';
                    return (
                      <g
                        key={`l-${item.tooth.id}-${item.index}`}
                        transform={`rotate(${(item.tooth.tiltDeg + item.archTiltDeg).toFixed(2)} ${item.cx} ${item.gumY})`}
                        opacity={item.depthShade}
                        onClick={() => {
                          setActiveArch('lower');
                          setSelectedIndex(item.index);
                        }}
                        className="cursor-pointer"
                      >
                        {isMissing ? (
                          <path
                            d={path}
                            fill="transparent"
                            stroke={isSelected ? '#38bdf8' : 'rgba(255,255,255,0.22)'}
                            strokeDasharray="3 2"
                            strokeWidth={isSelected ? 2 : 1}
                          />
                        ) : (
                          <>
                            <path
                              d={path}
                              fill={
                                item.tooth.type === 'gold'
                                  ? 'url(#oral-debug-gold)'
                                  : enamelHex
                              }
                            />
                            <path d={path} fill="url(#oral-debug-tooth-vert-lower)" />
                            <path
                              d={path}
                              fill="url(#oral-debug-tooth-cyl)"
                              stroke={isSelected ? '#2563eb' : 'rgba(71,44,40,0.48)'}
                              strokeWidth={isSelected ? 2.2 : 0.9}
                            />
                          </>
                        )}
                      </g>
                    );
                  })}
                </g>
              </g>

              {/* Layer 4 (Top): Lip Ring Mesh (outer border to inner opening rim, 0 thickness at corners) */}
              <path
                d={`${schematic.lipOuterPath} ${schematic.innerCavityPath}`}
                fill="#7f3243"
                fillRule="evenodd"
                opacity={0.72}
              />
              <path
                d={schematic.lipOuterPath}
                fill="none"
                stroke="#9f4256"
                strokeWidth={1.1}
                opacity={0.65}
              />
              <path
                d={schematic.innerCavityPath}
                fill="none"
                stroke="#d67887"
                strokeWidth={2.0}
                opacity={0.9}
              />
            </svg>
          </div>
    </>
  );
};

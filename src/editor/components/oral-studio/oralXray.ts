/**
 * Pure geometry for the oral-cavity X-ray / cutaway debug view （口腔透视）.
 * Sagittal (side) cross-section, face pointing right, driven entirely by the
 * current oral debug pose so it stays in sync with phoneme preview, pose
 * sliders and auto-cycle. No rendering here — the panel draws these points.
 */
import type { OralDebugPoseParams } from '../../../core/oralPresets';

export interface XrayPoint { x: number; y: number }

export interface OralXrayGeometry {
  viewW: number;
  viewH: number;
  /** Lip aperture centre gap in px (0 = sealed). */
  lipGap: number;
  /** Forward lip protrusion in px beyond rest. */
  lipProtrusion: number;
  /** Lower jaw drop in px. */
  jawDrop: number;
  upperLip: XrayPoint;
  lowerLip: XrayPoint;
  upperTeeth: { x: number; y: number; w: number; h: number };
  lowerTeeth: { x: number; y: number; w: number; h: number };
  /** Tongue outline control points, root -> body -> blade -> tip. */
  tongue: XrayPoint[];
  tongueTip: XrayPoint;
  /** Hard palate curve points, teeth -> velum. */
  palate: XrayPoint[];
  /** Velum (soft palate) tip; lowers for nasal-ish/back poses. */
  velumTip: XrayPoint;
  /** Posterior pharynx wall x at velum height. */
  pharynxX: number;
  /** Airflow channel width 0..1 (0 = blocked at lips). */
  airflow: number;
  contacts: {
    lipClosure: boolean;
    labiodental: boolean;
    tongueTipAlveolar: boolean;
    tongueBodyPalate: boolean;
    velumRaised: boolean;
  };
}

const clamp01 = (v: number) => Math.max(0, Math.min(1, Number.isFinite(v) ? v : 0));

export function buildOralXrayGeometry(pose: OralDebugPoseParams): OralXrayGeometry {
  const openness = clamp01(pose.openness);
  const roundness = clamp01(pose.roundness);
  const lipPress = clamp01(pose.lipPress);
  const labiodental = clamp01(pose.labiodental);
  const teethGap = clamp01(pose.teethGap ?? openness * 0.8);

  // Jaw rotates down/back around a condyle pivot left of the teeth.
  const jawDrop = teethGap * 34 + openness * 10;
  const jawBack = jawDrop * 0.22;

  // Lips: protrude with roundness, retract with spread, seal with lipPress.
  const lipProtrusion = roundness * 26 - Math.max(0, pose.spread) * 6;
  const lipX = 292 + lipProtrusion;
  const aperture = openness * 46 * (1 - lipPress) * (1 - labiodental * 0.55);
  const lipGap = lipPress > 0.6 ? 0 : aperture;
  const mouthMidY = 118 + jawDrop * 0.28;
  const upperLip: XrayPoint = { x: lipX, y: mouthMidY - lipGap / 2 - 4 };
  // Labiodental: lower lip tucks up/back under the upper teeth.
  const lowerLip: XrayPoint = {
    x: lipX - jawBack - labiodental * 20,
    y: mouthMidY + lipGap / 2 + 4 - labiodental * (10 + lipGap / 2),
  };

  const upperTeeth = { x: 272, y: 96, w: 13, h: 26 };
  const lowerTeeth = { x: 272 - jawBack, y: 128 + jawDrop, w: 12, h: 22 };

  // Tongue: prefer the 4-point articulation, fall back to legacy channels.
  const t = pose.tongue;
  const tipUp = clamp01(t?.tipUp ?? pose.tongueLift);
  const tipFront = clamp01(t?.tipFront ?? 0.3 + clamp01(pose.tongueProtrusion) * 0.65 + tipUp * 0.3);
  const bladeUp = clamp01(t?.bladeUp ?? pose.tongueBlade);
  const bodyUp = clamp01(t?.bodyUp ?? pose.tongueBlade * 0.7);
  const bodyFront = clamp01(t?.bodyFront ?? 0.5 - clamp01(pose.tongueBack ?? 0) * 0.4);
  const curl = clamp01(t?.curl ?? Math.max(0, pose.tongueCurl));
  const floorY = 158 + jawDrop * 0.75;
  const tongueTip: XrayPoint = {
    x: 196 + tipFront * 82 - curl * 26,
    y: floorY - 8 - tipUp * 52 - curl * 10,
  };
  const tongue: XrayPoint[] = [
    { x: 104, y: floorY + 16 }, // root, down toward hyoid
    { x: 118 + bodyFront * 26, y: floorY - 14 - bodyUp * 30 - clamp01(pose.tongueBack ?? 0) * 8 },
    { x: 168 + bodyFront * 30, y: floorY - 16 - Math.max(bodyUp, bladeUp * 0.8) * 34 },
    { x: 216, y: floorY - 12 - bladeUp * 40 },
    tongueTip,
  ];

  // Hard palate: alveolar ridge behind upper teeth arching back to velum.
  const palate: XrayPoint[] = [
    { x: 270, y: 94 },
    { x: 238, y: 76 },
    { x: 196, y: 68 },
    { x: 152, y: 72 },
    { x: 122, y: 84 },
  ];
  // Velum lowers when the tongue back rises (velar/nasal-ish) or lips seal
  // with an open jaw (nasal murmur posture); otherwise raised for oral sounds.
  const velumLower = clamp01((pose.tongueBack ?? 0) * 0.8 + (lipPress > 0.6 ? 0.45 : 0));
  const velumTip: XrayPoint = { x: 104, y: 92 + velumLower * 30 };

  const airflow = lipGap <= 0.5 ? 0 : clamp01(lipGap / 40);

  return {
    viewW: 360,
    viewH: 240,
    lipGap,
    lipProtrusion,
    jawDrop,
    upperLip,
    lowerLip,
    upperTeeth,
    lowerTeeth,
    tongue,
    tongueTip,
    palate,
    velumTip,
    pharynxX: 66,
    airflow,
    contacts: {
      lipClosure: lipPress > 0.6 || lipGap <= 0.5,
      labiodental: labiodental > 0.55,
      tongueTipAlveolar: tipUp > 0.72 && tongueTip.x > 225,
      tongueBodyPalate: bodyUp > 0.68,
      velumRaised: velumLower < 0.35,
    },
  };
}

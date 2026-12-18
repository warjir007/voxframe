import {
  BodyRigState,
  FingerJointAnglesDeg,
  HandJointAnglesDeg,
  HandPoseClass,
  MouthStyle,
  Point2D,
  RigAnimationArmKeyframe,
  RigAnimationCategory,
  RigAnimationClip,
  RigAnimationKeyframe,
} from '../../core/types';

export const VALID_HAND_POSES: readonly HandPoseClass[] = [
  'neutral',
  'open-palm',
  'fist',
  'victory',
  'thumbs-up',
  'ok',
  'rock',
  'gun',
  'spread',
  'pointing',
  'counting',
  'palm-up',
  'waving',
  'chin-touch',
  'pinch',
] as const;

export const VALID_ANIMATION_CATEGORIES: readonly RigAnimationCategory[] = [
  'idle',
  'greeting',
  'action',
  'emotion',
  'dance',
  'combat',
  'custom',
] as const;

export interface MotionPromptPreset {
  id: string;
  label: string;
  sentence: string;
}

export const MOTION_PROMPT_QUICK_IDEAS: readonly MotionPromptPreset[] = [
  {
    id: 'wave-tilt',
    label: '挥手微笑歪头',
    sentence: '右手抬高到脸旁开心挥手打招呼，同时身体微微前倾并轻快歪头微笑',
  },
  {
    id: 'think-eureka',
    label: '托腮思考→点赞',
    sentence: '先右手托腮歪头认真思考，随后灵光一闪抬手竖起大拇指点赞并开心点头',
  },
  {
    id: 'ok-cheer',
    label: '比OK欢呼致意',
    sentence: '右手在胸前比OK手势并轻微晃动手腕，左手张开配合身体轻快律动欢呼',
  },
  {
    id: 'arms-crossed-nod',
    label: '抱胸赞许点头',
    sentence: '双手抱在胸前自信站姿，头微微向一侧倾斜然后沉稳地赞许点头',
  },
  {
    id: 'hands-hips-sassy',
    label: '叉腰傲娇摇头',
    sentence: '双手叉腰放在骨盆两侧，微微仰头傲娇地左右轻微摇头晃肩',
  },
  {
    id: 'shy-peek',
    label: '害羞捂脸晃肩',
    sentence: '双手抬起到下巴前做捏指/半遮羞动作，头微低害羞地左右轻轻晃动',
  },
];

export interface BuildExternalMotionPromptOptions {
  bodyRig: BodyRigState | null;
  speciesOrLabel?: string;
  subjectType?: 'human' | 'animal' | 'stylized';
  mouthStyle?: MouthStyle;
  mouthPerspective?: { enabled: boolean; yawDeg: number; pitchDeg?: number } | null;
  userDescription: string;
  mode: 'new-clip' | 'refine-clip';
  currentClip?: RigAnimationClip | null;
  targetDurationSec?: number;
  targetLoop?: boolean;
}

function clamp(v: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, v));
}

function dist(a: Point2D, b: Point2D): number {
  return Math.hypot(a.x - b.x, a.y - b.y);
}

function r1(v: number): number {
  return Math.round(v * 10) / 10;
}

function r2(v: number): number {
  return Math.round(v * 100) / 100;
}

/**
 * Generates a self-contained prompt that the user can copy-paste into any external AI
 * (ChatGPT, Claude, DeepSeek, Gemini, Qwen, etc.) to generate a RigAnimationClip JSON
 * from a single natural-language sentence.
 */
export function buildExternalAiMotionPrompt(opts: BuildExternalMotionPromptOptions): string {
  const {
    bodyRig,
    speciesOrLabel = 'Stylized Character',
    subjectType,
    mouthStyle = 'anime',
    mouthPerspective,
    userDescription,
    mode,
    currentClip,
    targetDurationSec,
    targetLoop,
  } = opts;

  const trimmedReq =
    userDescription.trim() || '自然优雅地挥手打招呼并微微点头微笑';

  let skeletonBlock = 'Body rig not detected yet; use standard 1000x1000 portrait proportions (chest ~ (500, 560), wrists ~ (350, 720) and (650, 720)).';
  let offsetHintBlock = '';

  if (bodyRig) {
    const { neck, chestCenter, pelvis, leftArm, rightArm } = bodyRig.anchors;
    const lUpper = Math.round(dist(leftArm.shoulder, leftArm.elbow));
    const lFore = Math.round(dist(leftArm.elbow, leftArm.wrist));
    const rUpper = Math.round(dist(rightArm.shoulder, rightArm.elbow));
    const rFore = Math.round(dist(rightArm.elbow, rightArm.wrist));

    const rigSummary = {
      character: speciesOrLabel || 'Character',
      mouthStyle,
      canvasSpace: '1000x1000 normalized pixels (top-left=(0,0), +x=viewer RIGHT, +y=DOWN, -y=UP)',
      anchors: {
        neck: { x: Math.round(neck.x), y: Math.round(neck.y) },
        chestCenter: { x: Math.round(chestCenter.x), y: Math.round(chestCenter.y) },
        pelvis: { x: Math.round(pelvis.x), y: Math.round(pelvis.y) },
        viewerLeftArm_rigLeft: {
          shoulder: { x: Math.round(leftArm.shoulder.x), y: Math.round(leftArm.shoulder.y) },
          ...(leftArm.upperArmEdge
            ? {
                upperArmEdge: {
                  x: Math.round(leftArm.upperArmEdge.x),
                  y: Math.round(leftArm.upperArmEdge.y),
                },
              }
            : {}),
          ...(leftArm.armpit
            ? { armpit: { x: Math.round(leftArm.armpit.x), y: Math.round(leftArm.armpit.y) } }
            : {}),
          elbow: { x: Math.round(leftArm.elbow.x), y: Math.round(leftArm.elbow.y) },
          restWrist: { x: Math.round(leftArm.wrist.x), y: Math.round(leftArm.wrist.y) },
          maxArmReachPx: lUpper + lFore,
          visible: leftArm.visible,
          defaultPose: leftArm.poseClass,
          defaultZLayer: leftArm.zLayer ?? 'front-of-torso',
        },
        viewerRightArm_rigRight: {
          shoulder: { x: Math.round(rightArm.shoulder.x), y: Math.round(rightArm.shoulder.y) },
          ...(rightArm.upperArmEdge
            ? {
                upperArmEdge: {
                  x: Math.round(rightArm.upperArmEdge.x),
                  y: Math.round(rightArm.upperArmEdge.y),
                },
              }
            : {}),
          ...(rightArm.armpit
            ? { armpit: { x: Math.round(rightArm.armpit.x), y: Math.round(rightArm.armpit.y) } }
            : {}),
          elbow: { x: Math.round(rightArm.elbow.x), y: Math.round(rightArm.elbow.y) },
          restWrist: { x: Math.round(rightArm.wrist.x), y: Math.round(rightArm.wrist.y) },
          maxArmReachPx: rUpper + rFore,
          visible: rightArm.visible,
          defaultPose: rightArm.poseClass,
          defaultZLayer: rightArm.zLayer ?? 'front-of-torso',
        },
      },
    };
    skeletonBlock = JSON.stringify(rigSummary, null, 2);

    const chinY = Math.round(neck.y - 25);
    const lToChestX = Math.round(chestCenter.x - leftArm.wrist.x);
    const lToChestY = Math.round(chestCenter.y - leftArm.wrist.y);
    const rToChestX = Math.round(chestCenter.x - rightArm.wrist.x);
    const rToChestY = Math.round(chestCenter.y - rightArm.wrist.y);
    const lToChinX = Math.round(neck.x - leftArm.wrist.x);
    const lToChinY = Math.round(chinY - leftArm.wrist.y);
    const rToChinX = Math.round(neck.x - rightArm.wrist.x);
    const rToChinY = Math.round(chinY - rightArm.wrist.y);

    offsetHintBlock = [
      `Useful wristOffset reference deltas (from restWrist) for this character:`,
      `- leftArm wristOffset to reach chestCenter ≈ { x: ${lToChestX}, y: ${lToChestY} }, to reach chin ≈ { x: ${lToChinX}, y: ${lToChinY} }`,
      `- rightArm wristOffset to reach chestCenter ≈ { x: ${rToChestX}, y: ${rToChestY} }, to reach chin ≈ { x: ${rToChinX}, y: ${rToChinY} }`,
      `- Keep total distance from shoulder to (restWrist + wristOffset) <= maxArmReachPx (~${Math.max(lUpper + lFore, rUpper + rFore)}px) so elbows stay naturally bent instead of hyper-extending, and pair high raises with natural shoulderLift (+4..14) so the armpit crease deforms smoothly without pinching.`,
    ].join('\n');
  }

  const refineSection =
    mode === 'refine-clip' && currentClip
      ? `\n### Existing Clip JSON to Modify/Refine\n\`\`\`json\n${JSON.stringify(currentClip, null, 2)}\n\`\`\`\n`
      : '';

  const durationHint =
    typeof targetDurationSec === 'number' && Number.isFinite(targetDurationSec)
      ? `Target durationSec: ~${clamp(targetDurationSec, 0.6, 12).toFixed(1)}s.`
      : 'Choose an expressive durationSec between 1.6 and 6.0 seconds.';

  const loopHint =
    typeof targetLoop === 'boolean'
      ? `Set "loop": ${targetLoop}.`
      : 'Set "loop": true for cyclic/idle/dance motions (and match t=0.0 and t=1.0 cleanly), or "loop": false for one-shot gestures (returning smoothly to neutral at t=1.0).';

  const isSideProfile =
    Boolean(mouthPerspective?.enabled) || Math.abs(mouthPerspective?.yawDeg ?? 0) >= 12;
  const yawDeg = Math.round(mouthPerspective?.yawDeg ?? 0);
  const isAnimal =
    subjectType === 'animal' ||
    mouthStyle === 'cat' ||
    mouthStyle === 'muzzle' ||
    mouthStyle === 'bunny' ||
    mouthStyle === 'beak';

  const sideMotionBlock = isSideProfile
    ? `\n### Side-Profile / 3/4 Oblique Rig Reminder (侧面 / 斜侧面动作专项提醒)\n- Character camera yaw is **${yawDeg > 0 ? `+${yawDeg}` : yawDeg}°** (${yawDeg < 0 ? 'facing viewer left' : yawDeg > 0 ? 'facing viewer right' : '3/4 turned'}). Respect depth occlusion: keep the far-side arm \`zLayer: "behind-torso"\` and avoid wild wide frontal chest-crossing swings that intersect the profile silhouette.\n- For \`head\`: favor natural cervical-spine \`pitch\` nods (\`-0.22..+0.25\`) and subtle camera-facing \`yaw\` turns rather than heavy flat frontal \`rollDeg\`, which feels unnatural on a side profile.\n`
    : '';
  const animalMotionBlock = isAnimal
    ? `\n### Animal / Non-Human Motion Reminder (动物角色动作专项提醒)\n- Subject is **${speciesOrLabel}** (\`mouthStyle: "${mouthStyle}"\`). Match limb/body cadence to animal/creature anatomy (e.g., lively ear/head bobs, compact paw/wing/claw arcs respecting \`fingerCount\`, and bouncy animalistic timing rather than stiff human gestures).\n`
    : '';

  return `You are a 2D skeletal character animator and motion choreographer.
Generate a single JSON object matching the \`RigAnimationClip\` schema below based on the user's motion request.
${sideMotionBlock}${animalMotionBlock}
### User Motion Request
"${trimmedReq}"

### Character Live Rest Skeleton (1000x1000 Canvas Coordinates)
\`\`\`json
${skeletonBlock}
\`\`\`
${offsetHintBlock ? `\n${offsetHintBlock}\n` : ''}${refineSection}
### Coordinate & Rigging Conventions (CRITICAL)
1. Canvas coordinates are 0..1000:
   - \`-y\` is UP (raising a hand/shoulder), \`+y\` is DOWN.
   - \`-x\` is viewer LEFT, \`+x\` is viewer RIGHT.
   - Note: \`leftArm\` in the rig is the arm rooted on \`leftArm.shoulder.x\`, \`rightArm\` is on \`rightArm.shoulder.x\`. Always respect the anchor coordinates above (including \`upperArmEdge\` shoulder-neck guard and \`armpit\` torso protection boundary) so arms never pull neck/collar pixels or clip straight through the chest unless intentionally placed in front (\`zLayer: "front-of-torso"\`) or behind (\`"behind-torso"\`).
2. \`wristOffset: { x, y }\` is relative to that arm's \`restWrist\` (preferred over \`wristPos\`). Typical range: \`x: -180..180\`, \`y: -220..120\`. When lifting hands high above the shoulder, add realistic \`shoulderLift\` (\`4..14\`) to preserve clean armpit seam geometry.
3. \`spine\`:
   - \`leanX\`: -30..30 px horizontal torso sway
   - \`leanY\`: -30..30 px vertical bounce/bow (+y crouches/bows down, -y lifts chest up)
   - \`tiltDeg\`: -14..14 deg torso lean
   - \`scale\`: 0.95..1.07 breathing/lean-in scale
4. \`head\`:
   - \`yaw\`: -0.55..0.55 turn left/right
   - \`pitch\`: -0.55..0.55 (+ = look up, - = nod down)
   - \`rollDeg\`: -14..14 head tilt angle
5. \`poseClass\` & 2D Hierarchical Finger Joints (\`wrist -> MCP -> PIP -> DIP -> Tip\`):
   - \`poseClass\` presets: \`${VALID_HAND_POSES.join(' | ')}\`
   - Optional \`fingerJointAngles\` per arm for exact per-finger joint control (\`thumb/index/middle/ring/pinky\`: \`{ mcp: -20..90, pip: -15..110, dip: -10..95 }\`).
   - Kinematic chain rule: \`MCP\` rotates the whole finger around the palm knuckle, \`PIP\` cascades distally from \`MCP\`, and \`DIP\` cascades from \`PIP\` with smooth joint blending. Positive angles flex the 4 fingers toward the thumb side and flex the thumb inward toward the palm; distribute bends naturally across \`mcp -> pip -> dip\` (e.g. fist \`{ mcp: 75, pip: 95, dip: 70 }\`) rather than bending only a single distal joint.
6. \`zLayer\`: \`"front-of-torso"\` | \`"behind-torso"\` (use \`"front-of-torso"\` for waves, chin-touches, and chest gestures so hands stay visible above neck/torso!).
7. \`browLift\`: -0.5..1.0 (subtle eyebrow expression), \`bodyMotionPulse\`: 0.5..1.8.
8. Include 4 to 8 unhurried, smooth keyframes with ascending \`t\` starting at \`0.0\` and ending at \`1.0\`: ease smoothly into the first move with a slight pause/hold, transition smoothly into the second move followed by a soft fade/settle, and leave a natural breathing pause between distinct movements. ${durationHint} ${loopHint}

### Required Output Format
Return ONLY valid JSON inside a \`\`\`json code block (no extra commentary needed) matching:
\`\`\`json
{
  "id": "kebab-case-id",
  "name": "Short Action Name",
  "category": "action",
  "description": "One-sentence description of the choreography.",
  "durationSec": 2.8,
  "loop": false,
  "keyframes": [
    {
      "t": 0.0,
      "spine": { "leanX": 0, "leanY": 0, "tiltDeg": 0, "scale": 1.0 },
      "head": { "yaw": 0, "pitch": 0, "rollDeg": 0 },
      "leftArm": { "wristOffset": { "x": 0, "y": 0 }, "shoulderLift": 0, "wristWaveDeg": 0, "poseClass": "neutral", "zLayer": "front-of-torso" },
      "rightArm": { "wristOffset": { "x": 0, "y": 0 }, "shoulderLift": 0, "wristWaveDeg": 0, "poseClass": "neutral", "zLayer": "front-of-torso" },
      "browLift": 0,
      "bodyMotionPulse": 1.0
    }
  ]
}
\`\`\``;
}

export interface ParsedExternalMotionResult {
  ok: true;
  clip: RigAnimationClip;
  additionalClips: RigAnimationClip[];
  warnings: string[];
}

export interface ParsedExternalMotionError {
  ok: false;
  error: string;
}

function extractCandidateJsonText(raw: string): string {
  const trimmed = raw.trim();
  const fencedMatch = trimmed.match(/```(?:json|JSON)?\s*([\s\S]*?)```/);
  if (fencedMatch && fencedMatch[1]) {
    return fencedMatch[1].trim();
  }
  const firstBrace = trimmed.indexOf('{');
  const firstBracket = trimmed.indexOf('[');
  let start = -1;
  if (firstBrace >= 0 && firstBracket >= 0) {
    start = Math.min(firstBrace, firstBracket);
  } else {
    start = Math.max(firstBrace, firstBracket);
  }
  if (start >= 0) {
    const openChar = trimmed[start];
    const closeChar = openChar === '{' ? '}' : ']';
    const lastClose = trimmed.lastIndexOf(closeChar);
    if (lastClose > start) {
      return trimmed.slice(start, lastClose + 1).trim();
    }
  }
  return trimmed;
}

function asNum(v: unknown): number | undefined {
  if (typeof v === 'number' && Number.isFinite(v)) return v;
  if (typeof v === 'string' && v.trim() !== '') {
    const n = Number(v);
    if (Number.isFinite(n)) return n;
  }
  return undefined;
}

function sanitizeJointAngle(raw: unknown): FingerJointAnglesDeg | undefined {
  if (!raw || typeof raw !== 'object') return undefined;
  const obj = raw as Record<string, unknown>;
  const mcp = asNum(obj.mcp);
  const pip = asNum(obj.pip);
  const dip = asNum(obj.dip);
  if (mcp === undefined && pip === undefined && dip === undefined) return undefined;
  return {
    mcp: r1(clamp(mcp ?? 0, -90, 120)),
    pip: r1(clamp(pip ?? 0, -90, 135)),
    dip: r1(clamp(dip ?? 0, -90, 110)),
  };
}

function sanitizeArmKeyframe(
  raw: unknown,
  warnings: string[],
  kfLabel: string,
  sideLabel: string
): RigAnimationArmKeyframe | undefined {
  if (!raw || typeof raw !== 'object') return undefined;
  const obj = raw as Record<string, unknown>;
  const out: RigAnimationArmKeyframe = {};

  if (obj.wristOffset && typeof obj.wristOffset === 'object') {
    const wo = obj.wristOffset as Record<string, unknown>;
    const x = asNum(wo.x);
    const y = asNum(wo.y);
    if (x !== undefined || y !== undefined) {
      out.wristOffset = {
        x: r1(clamp(x ?? 0, -450, 450)),
        y: r1(clamp(y ?? 0, -450, 450)),
      };
    }
  }

  if (obj.wristPos && typeof obj.wristPos === 'object') {
    const wp = obj.wristPos as Record<string, unknown>;
    const x = asNum(wp.x);
    const y = asNum(wp.y);
    if (x !== undefined && y !== undefined) {
      out.wristPos = {
        x: Math.round(clamp(x, 0, 1000)),
        y: Math.round(clamp(y, 0, 1000)),
      };
    }
  }

  const shoulderLift = asNum(obj.shoulderLift);
  if (shoulderLift !== undefined) {
    out.shoulderLift = r1(clamp(shoulderLift, -35, 55));
  }

  const wristWaveDeg = asNum(obj.wristWaveDeg);
  if (wristWaveDeg !== undefined) {
    out.wristWaveDeg = r1(clamp(wristWaveDeg, -75, 75));
  }

  if (typeof obj.poseClass === 'string') {
    const pose = obj.poseClass.trim() as HandPoseClass;
    if ((VALID_HAND_POSES as readonly string[]).includes(pose)) {
      out.poseClass = pose;
    } else {
      warnings.push(`${kfLabel}.${sideLabel}: unknown poseClass "${obj.poseClass}", defaulted to neutral`);
      out.poseClass = 'neutral';
    }
  }

  if (obj.zLayer === 'front-of-torso' || obj.zLayer === 'behind-torso') {
    out.zLayer = obj.zLayer;
  }

  if (obj.fingerJointAngles && typeof obj.fingerJointAngles === 'object') {
    const fjaRaw = obj.fingerJointAngles as Record<string, unknown>;
    const fja: Partial<HandJointAnglesDeg> = {};
    const thumb = sanitizeJointAngle(fjaRaw.thumb);
    const index = sanitizeJointAngle(fjaRaw.index);
    const middle = sanitizeJointAngle(fjaRaw.middle);
    const ring = sanitizeJointAngle(fjaRaw.ring);
    const pinky = sanitizeJointAngle(fjaRaw.pinky);
    if (thumb) fja.thumb = thumb;
    if (index) fja.index = index;
    if (middle) fja.middle = middle;
    if (ring) fja.ring = ring;
    if (pinky) fja.pinky = pinky;
    if (Object.keys(fja).length > 0) {
      out.fingerJointAngles = fja;
    }
  }

  if (obj.fingerCurls && typeof obj.fingerCurls === 'object') {
    const fcRaw = obj.fingerCurls as Record<string, unknown>;
    const fc: NonNullable<RigAnimationArmKeyframe['fingerCurls']> = {};
    const keys = ['thumb', 'index', 'middle', 'ring', 'pinky'] as const;
    for (const k of keys) {
      const val = asNum(fcRaw[k]);
      if (val !== undefined) fc[k] = r2(clamp(val, 0, 1));
    }
    if (Object.keys(fc).length > 0) {
      out.fingerCurls = fc;
    }
  }

  return Object.keys(out).length > 0 ? out : undefined;
}

function sanitizeKeyframe(
  raw: unknown,
  idx: number,
  total: number,
  warnings: string[]
): RigAnimationKeyframe | null {
  if (!raw || typeof raw !== 'object') return null;
  const obj = raw as Record<string, unknown>;
  const fallbackT = total <= 1 ? 0 : idx / (total - 1);
  const rawT = asNum(obj.t);
  const t = r2(clamp(rawT ?? fallbackT, 0, 1));
  const label = `kf[${idx}]`;

  const kf: RigAnimationKeyframe = { t };

  if (obj.spine && typeof obj.spine === 'object') {
    const sp = obj.spine as Record<string, unknown>;
    const leanX = asNum(sp.leanX);
    const leanY = asNum(sp.leanY);
    const tiltDeg = asNum(sp.tiltDeg);
    const scale = asNum(sp.scale);
    kf.spine = {
      ...(leanX !== undefined ? { leanX: r1(clamp(leanX, -60, 60)) } : {}),
      ...(leanY !== undefined ? { leanY: r1(clamp(leanY, -60, 60)) } : {}),
      ...(tiltDeg !== undefined ? { tiltDeg: r1(clamp(tiltDeg, -22, 22)) } : {}),
      ...(scale !== undefined ? { scale: r2(clamp(scale, 0.88, 1.15)) } : {}),
    };
  }

  if (obj.head && typeof obj.head === 'object') {
    const hd = obj.head as Record<string, unknown>;
    const yaw = asNum(hd.yaw);
    const pitch = asNum(hd.pitch);
    const rollDeg = asNum(hd.rollDeg);
    kf.head = {
      ...(yaw !== undefined ? { yaw: r2(clamp(yaw, -0.8, 0.8)) } : {}),
      ...(pitch !== undefined ? { pitch: r2(clamp(pitch, -0.8, 0.8)) } : {}),
      ...(rollDeg !== undefined ? { rollDeg: r1(clamp(rollDeg, -22, 22)) } : {}),
    };
  }

  const leftArm = sanitizeArmKeyframe(obj.leftArm, warnings, label, 'leftArm');
  if (leftArm) kf.leftArm = leftArm;

  const rightArm = sanitizeArmKeyframe(obj.rightArm, warnings, label, 'rightArm');
  if (rightArm) kf.rightArm = rightArm;

  const browLift = asNum(obj.browLift);
  if (browLift !== undefined) {
    kf.browLift = r2(clamp(browLift, -0.8, 1.0));
  }

  const pulse = asNum(obj.bodyMotionPulse);
  if (pulse !== undefined) {
    kf.bodyMotionPulse = r2(clamp(pulse, 0, 2.0));
  }

  return kf;
}

function sanitizeClipObject(
  raw: Record<string, unknown>,
  warnings: string[],
  fallbackIdx = 0
): RigAnimationClip | null {
  const rawKfs = Array.isArray(raw.keyframes) ? raw.keyframes : null;
  if (!rawKfs || rawKfs.length === 0) return null;

  const parsedKfs: RigAnimationKeyframe[] = [];
  for (let i = 0; i < rawKfs.length; i++) {
    const kf = sanitizeKeyframe(rawKfs[i], i, rawKfs.length, warnings);
    if (kf) parsedKfs.push(kf);
  }
  if (parsedKfs.length === 0) return null;

  parsedKfs.sort((a, b) => a.t - b.t);
  if (parsedKfs.length === 1) {
    parsedKfs.push({ ...parsedKfs[0], t: 1.0 });
    parsedKfs[0].t = 0.0;
    warnings.push('Single keyframe expanded to t=0.0..1.0');
  } else {
    if (parsedKfs[0].t > 0.001) {
      parsedKfs.unshift({ ...parsedKfs[0], t: 0.0 });
      warnings.push('Inserted missing start keyframe at t=0.0');
    }
    if (parsedKfs[parsedKfs.length - 1].t < 0.999) {
      parsedKfs.push({ ...parsedKfs[parsedKfs.length - 1], t: 1.0 });
      warnings.push('Inserted missing end keyframe at t=1.0');
    }
  }

  const rawId = typeof raw.id === 'string' ? raw.id.trim() : '';
  const safeId =
    rawId
      .toLowerCase()
      .replace(/[^a-z0-9_-]+/g, '-')
      .replace(/^-+|-+$/g, '') || `ai-motion-${Date.now()}-${fallbackIdx + 1}`;

  const rawName = typeof raw.name === 'string' && raw.name.trim() ? raw.name.trim() : `AI Action ${fallbackIdx + 1}`;
  const rawCat = typeof raw.category === 'string' ? (raw.category.trim() as RigAnimationCategory) : 'custom';
  const category: RigAnimationCategory = (VALID_ANIMATION_CATEGORIES as readonly string[]).includes(rawCat)
    ? rawCat
    : 'custom';
  const durationSec = r2(clamp(asNum(raw.durationSec) ?? 2.8, 0.5, 16));
  const loop = typeof raw.loop === 'boolean' ? raw.loop : false;
  const description = typeof raw.description === 'string' ? raw.description.trim() : undefined;

  return {
    id: safeId,
    name: rawName,
    category,
    ...(description ? { description } : {}),
    durationSec,
    loop,
    keyframes: parsedKfs,
  };
}

/**
 * Parses JSON returned by an external AI (or exported clip JSON) into validated RigAnimationClip(s).
 */
export function parseExternalMotionClipJson(
  rawText: string
): ParsedExternalMotionResult | ParsedExternalMotionError {
  if (!rawText || !rawText.trim()) {
    return { ok: false, error: '请先粘贴其它 AI 返回的动作 JSON 内容。' };
  }

  const candidate = extractCandidateJsonText(rawText);
  let parsed: unknown;
  try {
    parsed = JSON.parse(candidate);
  } catch (err) {
    return {
      ok: false,
      error: `JSON 解析失败：${err instanceof Error ? err.message : String(err)}`,
    };
  }

  const warnings: string[] = [];
  const clips: RigAnimationClip[] = [];

  if (Array.isArray(parsed)) {
    const looksLikeClips = parsed.some(
      (item) => item && typeof item === 'object' && Array.isArray((item as Record<string, unknown>).keyframes)
    );
    if (looksLikeClips) {
      parsed.forEach((item, idx) => {
        if (item && typeof item === 'object') {
          const clip = sanitizeClipObject(item as Record<string, unknown>, warnings, idx);
          if (clip) clips.push(clip);
        }
      });
    } else {
      const clip = sanitizeClipObject(
        {
          id: `ai-motion-${Date.now()}`,
          name: 'AI Keyframed Action',
          category: 'custom',
          durationSec: 2.8,
          loop: false,
          keyframes: parsed,
        },
        warnings,
        0
      );
      if (clip) clips.push(clip);
    }
  } else if (parsed && typeof parsed === 'object') {
    const obj = parsed as Record<string, unknown>;
    if (Array.isArray(obj.clips)) {
      obj.clips.forEach((item, idx) => {
        if (item && typeof item === 'object') {
          const clip = sanitizeClipObject(item as Record<string, unknown>, warnings, idx);
          if (clip) clips.push(clip);
        }
      });
    } else if (obj.clip && typeof obj.clip === 'object') {
      const clip = sanitizeClipObject(obj.clip as Record<string, unknown>, warnings, 0);
      if (clip) clips.push(clip);
    } else {
      const clip = sanitizeClipObject(obj, warnings, 0);
      if (clip) clips.push(clip);
    }
  }

  if (clips.length === 0) {
    return {
      ok: false,
      error: '未找到有效的 keyframes 数组，请确认粘贴的是完整的动作 JSON。',
    };
  }

  return {
    ok: true,
    clip: clips[0],
    additionalClips: clips.slice(1),
    warnings,
  };
}

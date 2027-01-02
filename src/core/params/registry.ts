// Parameter registry — single definition source for rig parameters.
//
// Every parameter's range, default, layer, owner, blend rule, smoothing and
// UI metadata live here exactly once. Types, defaults, validation and (later)
// generated UI controls derive from PARAM_DEFS instead of restating numbers
// in presets, validators and renderer constants.
//
// Length-like parameters are ratios of face height / head width, never px,
// so a character behaves identically at any render size.
//
// Layers: identity/calibration persist with the character, tuning is a
// global default with per-character override, runtime is never saved.
// Resolution order: global default -> character-type preset -> character
// override -> runtime intent.
//
// Behaviour contract: every default below equals the value previously
// hard-coded at its use site, so migrating a constant into the registry
// changes nothing until a caller explicitly overrides it.

export type ParamLayer = 'identity' | 'calibration' | 'tuning' | 'runtime';
export type ParamUnit = 'ratio' | 'deg' | 'ms';
export type ParamBlend = 'override' | 'add' | 'multiply' | 'max';
export type CharacterType = 'human' | 'anime' | 'animal';

export interface ParamDef {
  id: string;
  label: string;
  min: number;
  max: number;
  default: number;
  unit: ParamUnit;
  layer: ParamLayer;
  /** Unique writer of this parameter. */
  owner: string;
  blend: ParamBlend;
  smoothing?: { attackMs: number; releaseMs: number };
  /** 'producer' = upstream already smoothed (OneEuro/timeline); evaluator
   *  must not smooth again or lip-sync gains a second lag stage. */
  smoothingAppliedBy?: 'producer' | 'evaluator';
  /** False = defined for completeness, no consumer reads it yet (panel
   *  shows it disabled instead of pretending it does something). */
  wired?: boolean;
  ui?: { group: string; advanced: boolean; step: number };
  /** Schema version that introduced the parameter. */
  since: number;
}

export const PARAMS_SCHEMA_VERSION = 1;

const rt = (
  id: string, label: string, min: number, max: number, def: number,
  owner: string, group: string, extra: Partial<ParamDef> = {},
): ParamDef => ({
  id, label, min, max, default: def, unit: 'ratio', layer: 'runtime',
  owner, blend: 'override', ui: { group, advanced: false, step: 0.01 },
  since: 1, ...extra,
});

const tuning = (
  id: string, label: string, min: number, max: number, def: number,
  unit: ParamUnit, owner: string, group: string, step = 0.01,
): ParamDef => ({
  id, label, min, max, default: def, unit, layer: 'tuning', owner,
  blend: 'override', ui: { group, advanced: true, step }, since: 1,
});

export const PARAM_DEFS: readonly ParamDef[] = [
  // mouth.* — owned by the speech timeline / mic / oral-debug channel.
  rt('mouth.jaw.open', '下颌开口', 0, 1, 0, 'speech', 'mouth', { smoothing: { attackMs: 22, releaseMs: 55 }, smoothingAppliedBy: 'producer' }),
  rt('mouth.teethGap', '上下齿距', 0, 1, 0, 'speech', 'mouth'),
  rt('mouth.spread', '展唇', -1, 1, 0, 'speech', 'mouth', { smoothing: { attackMs: 40, releaseMs: 65 }, smoothingAppliedBy: 'producer' }),
  rt('mouth.round', '圆唇', 0, 1, 0, 'speech', 'mouth', { smoothing: { attackMs: 50, releaseMs: 65 }, smoothingAppliedBy: 'producer' }),
  rt('mouth.press', '闭唇压紧', 0, 1, 0, 'speech', 'mouth'),
  rt('mouth.labiodental', '唇齿', 0, 1, 0, 'speech', 'mouth'),
  // tongue.* — four-point articulation model.
  rt('tongue.tip.up', '舌尖高低', 0, 1, 0, 'speech', 'tongue'),
  rt('tongue.tip.front', '舌尖前后', 0, 1, 0, 'speech', 'tongue'),
  rt('tongue.blade.up', '舌叶抬高', 0, 1, 0, 'speech', 'tongue'),
  rt('tongue.body.up', '舌体高低', 0, 1, 0, 'speech', 'tongue'),
  rt('tongue.body.front', '舌体前后', 0, 1, 0, 'speech', 'tongue'),
  rt('tongue.curl', '卷舌', 0, 1, 0, 'speech', 'tongue'),
  rt('tongue.groove', '舌中凹槽', 0, 1, 0, 'speech', 'tongue'),
  rt('tongue.lateral', '舌侧降低', 0, 1, 0, 'speech', 'tongue'),
  // Legacy scalar tongue channels still consumed by the renderer alongside
  // the four-point model; registered so the producer switch covers them.
  rt('tongue.lift', '舌抬升（兼容）', 0, 1, 0.04, 'speech', 'tongue'),
  rt('tongue.protrusion', '舌前伸（兼容）', 0, 1, 0, 'speech', 'tongue'),
  rt('tongue.back', '舌根抬起', 0, 1, 0, 'speech', 'tongue'),
  // Legacy blade/curl scalars are damped separately from the four-point
  // model upstream; separate ids keep the producer switch frame-exact.
  rt('tongue.blade.legacy', '舌叶（兼容标量）', 0, 1, 0, 'speech', 'tongue', { ui: { group: 'tongue', advanced: true, step: 0.01 } }),
  rt('tongue.curl.legacy', '卷舌（兼容标量）', 0, 1, 0, 'speech', 'tongue', { ui: { group: 'tongue', advanced: true, step: 0.01 } }),
  // head.* — pose (deg) and its limits.
  rt('head.yaw', '转头', -60, 60, 0, 'pose', 'head', { unit: 'deg', ui: { group: 'head', advanced: false, step: 0.5 } }),
  rt('head.pitch', '点头', -30, 30, 0, 'pose', 'head', { unit: 'deg', ui: { group: 'head', advanced: false, step: 0.5 } }),
  rt('head.roll', '歪头', -20, 20, 0, 'pose', 'head', { unit: 'deg', ui: { group: 'head', advanced: false, step: 0.5 } }),
  tuning('head.yaw.limit', '转头限幅', 0, 60, 28, 'deg', 'tuning', 'head', 0.5),
  tuning('head.pitch.limit', '点头限幅', 0, 30, 16, 'deg', 'tuning', 'head', 0.5),
  tuning('head.roll.limit', '歪头限幅', 0, 20, 9, 'deg', 'tuning', 'head', 0.5),
  tuning('head.profileExtraYaw', '侧脸额外转头', 0, 40, 16, 'deg', 'tuning', 'head', 0.5),
  tuning('head.maxYawTravel', '转头总行程上限', 0, 90, 60, 'deg', 'tuning', 'head', 0.5),
  tuning('head.reliefScale', '面部浮雕强度', 0, 2, 1, 'ratio', 'tuning', 'head'),
  // head.motion.* — layered head motion (head-motion plan §7). Daily
  // limits are the everyday composer box; head.*.limit above stays the
  // special-action renderer box (28/16/9).
  tuning('head.motion.intensity', '头部动作强度', 0, 2, 1, 'ratio', 'tuning', 'head'),
  tuning('head.motion.frequency', '头部动作频率', 0, 2, 1, 'ratio', 'tuning', 'head'),
  tuning('head.limit.yawDaily', '日常转头限幅', 0, 28, 12, 'deg', 'tuning', 'head', 0.5),
  tuning('head.limit.pitchDaily', '日常点头限幅', 0, 16, 8, 'deg', 'tuning', 'head', 0.5),
  tuning('head.limit.rollDaily', '日常歪头限幅', 0, 9, 6, 'deg', 'tuning', 'head', 0.5),
  tuning('head.lag.eyeMs', '眼先行·头跟随延迟', 60, 120, 90, 'ms', 'tuning', 'head', 5),
  // neck.*
  tuning('neck.band', '颈部柔性带高（脸高比）', 0, 0.5, 0.14, 'ratio', 'tuning', 'neck'),
  tuning('neck.follow.yaw', '颈部跟随·转头', 0, 1, 0.25, 'ratio', 'tuning', 'neck'),
  tuning('neck.follow.pitch', '颈部跟随·点头', 0, 1, 0.4, 'ratio', 'tuning', 'neck'),
  tuning('neck.follow.roll', '颈部跟随·歪头', 0, 1, 0.7, 'ratio', 'tuning', 'neck'),
  // hair.*
  tuning('hair.sway.amplitude', '头发摆动幅度', 0, 2, 1, 'ratio', 'tuning', 'hair'),
  tuning('hair.sway.damping', '头发摆动阻尼', 0, 1, 0.5, 'ratio', 'tuning', 'hair'),
  tuning('hair.layerWeight', '头发分层权重', 0, 1, 1, 'ratio', 'tuning', 'hair'),
  // eyes.* / brows.* / expression.*
  rt('eyes.open.left', '左眼睁开', 0, 1.35, 1, 'ocular', 'eyes'),
  rt('eyes.open.right', '右眼睁开', 0, 1.35, 1, 'ocular', 'eyes'),
  rt('eyes.gaze.x', '视线左右', -1, 1, 0, 'ocular', 'eyes'),
  rt('eyes.gaze.y', '视线上下', -1, 1, 0, 'ocular', 'eyes'),
  rt('brows.raise', '抬眉', -1, 1, 0, 'ocular', 'brows', { blend: 'add' }),
  rt('expression.intensity', '表情强度', 0, 1, 1, 'expression', 'expression'),
  // emotion.* — continuous VAD state owned by the emotion engine
  // (player/lib/emotion); planner channels are additive over speech/pose.
  rt('emotion.v', '情绪·愉悦 V', -1, 1, 0, 'emotion', 'emotion'),
  rt('emotion.a', '情绪·唤醒 A', -1, 1, 0, 'emotion', 'emotion'),
  rt('emotion.d', '情绪·掌控 D', -1, 1, 0, 'emotion', 'emotion'),
  rt('emotion.mood.v', '心境·愉悦', -1, 1, 0, 'emotion', 'emotion'),
  rt('emotion.mood.a', '心境·唤醒', -1, 1, 0, 'emotion', 'emotion'),
  rt('mouth.corner', '嘴角情绪叠加', -1, 1, 0, 'emotion', 'mouth', { blend: 'add' }),
  // Mouth-corner micro-expressions + nasolabial (plan §1), L/R independent,
  // owned by the micro-expression engine; debug panel is the manual entry.
  rt('mouth.cornerPull.left', '嘴角上提·左', 0, 1, 0, 'emotion', 'micro'),
  rt('mouth.cornerPull.right', '嘴角上提·右', 0, 1, 0, 'emotion', 'micro'),
  rt('mouth.cornerDown.left', '嘴角下压·左', 0, 1, 0, 'emotion', 'micro'),
  rt('mouth.cornerDown.right', '嘴角下压·右', 0, 1, 0, 'emotion', 'micro'),
  rt('mouth.dimple.left', '嘴角窝·左', 0, 1, 0, 'emotion', 'micro'),
  rt('mouth.dimple.right', '嘴角窝·右', 0, 1, 0, 'emotion', 'micro'),
  rt('mouth.cheekRaise.left', '苹果肌·左', 0, 1, 0, 'emotion', 'micro'),
  rt('mouth.cheekRaise.right', '苹果肌·右', 0, 1, 0, 'emotion', 'micro'),
  rt('mouth.nasolabial.left', '法令纹·左', 0, 1, 0, 'emotion', 'micro'),
  rt('mouth.nasolabial.right', '法令纹·右', 0, 1, 0, 'emotion', 'micro'),
  rt('eyes.smile', '眼笑（真笑耦合）', 0, 1, 0, 'emotion', 'micro'),
  // Character-type defaults (plan §5): human strength 0.6-0.8 (0.7),
  // anime/animal nasolabial off via presets below; corner motion stays.
  tuning('mouth.nasolabial.strength', '法令纹强度（角色）', 0, 1.5, 0.7, 'ratio', 'tuning', 'micro'),
  tuning('mouth.micro.intensity', '微表情强度', 0, 2, 1, 'ratio', 'tuning', 'micro'),
  tuning('mouth.micro.idleEnabled', '空闲随机微表情（1开0关）', 0, 1, 1, 'ratio', 'tuning', 'micro', 1),
  rt('breath.rateMul', '呼吸速率倍率', 0.4, 2, 1, 'emotion', 'emotion'),
  rt('blink.rateMul', '眨眼频率倍率', 0.4, 2, 1, 'emotion', 'emotion'),
  // breath.* / heart.* — physiology (breath-heartbeat plan §4). Panel is
  // the single entry; each can be switched off independently (0 depth /
  // 0 visibility). heart.sound is registered for the optional S1/S2 sound
  // (default off; no audio consumer wired yet, panel disables it).
  tuning('breath.rate', '呼吸频率（次/分）', 6, 30, 14, 'ratio', 'tuning', 'physiology', 0.5),
  tuning('breath.depth', '呼吸深度', 0, 2, 1, 'ratio', 'tuning', 'physiology'),
  tuning('heart.bpm', '静息心率（bpm）', 40, 120, 72, 'ratio', 'tuning', 'physiology', 1),
  tuning('heart.visibility', '心跳可见度', 0, 2, 1, 'ratio', 'tuning', 'physiology'),
  tuning('heart.sound', '心跳音效（1开0关）', 0, 1, 0, 'ratio', 'tuning', 'physiology', 1),
  tuning('heart.cartoon', '夸张心跳·卡通（1开0关）', 0, 1, 0, 'ratio', 'tuning', 'physiology', 1),
  // behavior.* — duplex behaviour (listening/speaking/yielding). Tuning:
  // master switch, intensity, per-action switches. Runtime state values
  // are written by the behaviour engine for the debug panel.
  tuning('behavior.enabled', '双工行为（1开0关）', 0, 1, 1, 'ratio', 'tuning', 'behavior', 1),
  tuning('behavior.intensity', '双工行为强度', 0, 1.5, 1, 'ratio', 'tuning', 'behavior'),
  tuning('behavior.nod', '点头附和（1开0关）', 0, 1, 1, 'ratio', 'tuning', 'behavior', 1),
  tuning('behavior.browFlash', '抬眉反应（1开0关）', 0, 1, 1, 'ratio', 'tuning', 'behavior', 1),
  tuning('behavior.gazeAvert', '思考看别处（1开0关）', 0, 1, 1, 'ratio', 'tuning', 'behavior', 1),
  tuning('behavior.mouthPart', '吸气张嘴（1开0关）', 0, 1, 1, 'ratio', 'tuning', 'behavior', 1),
  rt('behavior.speaking', '行为·说话', 0, 1, 0, 'behavior', 'behavior'),
  rt('behavior.listening', '行为·倾听', 0, 1, 0, 'behavior', 'behavior'),
  rt('behavior.onsetProb', '行为·对方起音概率', 0, 1, 0, 'behavior', 'behavior'),
  rt('behavior.yielding', '行为·让话', 0, 1, 0, 'behavior', 'behavior'),
  rt('behavior.engagement', '行为·参与度', 0, 1, 0, 'behavior', 'behavior'),
  // Curious/shy choreography (curious-shy plan §1/§4/§5). Runtime channels
  // written by the behaviour engine; tuning is the single panel entry.
  tuning('behavior.curious.enabled', '好奇编排（1开0关）', 0, 1, 1, 'ratio', 'tuning', 'behavior', 1),
  tuning('behavior.shy.enabled', '害羞编排（1开0关）', 0, 1, 1, 'ratio', 'tuning', 'behavior', 1),
  tuning('behavior.blush.strength', '脸红强度', 0, 1.5, 1, 'ratio', 'tuning', 'behavior'),
  tuning('behavior.blush.animeLines', '脸红斜线·动漫（1开0关）', 0, 1, 0, 'ratio', 'tuning', 'behavior', 1),
  rt('behavior.leanIn', '行为·前倾', -0.6, 1, 0, 'behavior', 'behavior'),
  rt('behavior.blush', '行为·脸红', 0, 1, 0, 'behavior', 'behavior'),
  rt('behavior.cornerPull', '行为·嘴角上提', 0, 1, 0, 'behavior', 'behavior'),
  rt('behavior.lipPressSoft', '行为·轻抿嘴', 0, 1, 0, 'behavior', 'behavior'),
  rt('behavior.eyeSmile', '行为·眼笑', 0, 1, 0, 'behavior', 'behavior'),
  rt('behavior.shoulderLift', '行为·耸肩', 0, 1, 0, 'behavior', 'behavior'),
  // Personality (slowest timescale) — tuning layer, panel is single entry.
  tuning('emotion.personality.baselineV', '性格·愉悦基线', -1, 1, 0.08, 'ratio', 'tuning', 'emotion'),
  tuning('emotion.personality.baselineA', '性格·唤醒基线', -1, 1, 0, 'ratio', 'tuning', 'emotion'),
  tuning('emotion.personality.baselineD', '性格·掌控基线', -1, 1, 0.1, 'ratio', 'tuning', 'emotion'),
  tuning('emotion.personality.sensitivity', '性格·敏感度', 0, 2, 1, 'ratio', 'tuning', 'emotion'),
  tuning('emotion.personality.expressiveness', '性格·外显程度', 0, 2, 1, 'ratio', 'tuning', 'emotion'),
  tuning('emotion.personality.recovery', '性格·恢复速度', 0.25, 3, 1, 'ratio', 'tuning', 'emotion'),
  // render.* — migrated renderer constants.
  tuning('render.lipReliefStrength', '唇部浮雕明暗强度', 0, 3, 1.28, 'ratio', 'tuning', 'render'),
  tuning('render.featherWidth', '边缘羽化宽度（脸高比）', 0, 0.2, 0.02, 'ratio', 'tuning', 'render', 0.001),
  // Screen-space outline mask: boundary sampled in projected coordinates so
  // it always fits the portrait contour; 0 = mask rides the mesh (old path).
  tuning('render.maskScreenLock', '投影坐标遮罩·边界贴合轮廓（1开0关）', 0, 1, 1, 'ratio', 'tuning', 'render', 1),
  // mouth decay / anticipation taus (ms), previously literals in audioFeatures.
  tuning('mouth.decay.pauseMs', '停顿开口衰减', 1, 500, 46, 'ms', 'tuning', 'mouth', 1),
  tuning('mouth.decay.fastMs', '连读开口衰减', 1, 500, 24, 'ms', 'tuning', 'mouth', 1),
  tuning('mouth.decay.cornerPauseMs', '停顿嘴角衰减', 1, 500, 52, 'ms', 'tuning', 'mouth', 1),
  tuning('mouth.decay.cornerFastMs', '连读嘴角衰减', 1, 500, 30, 'ms', 'tuning', 'mouth', 1),
  tuning('mouth.anticipation.openMs', '开口提前量', 1, 500, 26, 'ms', 'tuning', 'mouth', 1),
  tuning('mouth.anticipation.roundMs', '圆唇提前量', 1, 500, 70, 'ms', 'tuning', 'mouth', 1),
  // mouth.transition.* — live-tunable fast-speech & connected-speech (连读) transition controls.
  tuning('mouth.transition.springScale', '横向弹簧追踪速度', 0.5, 4.0, 1.0, 'ratio', 'tuning', 'mouth', 0.05),
  tuning('mouth.transition.leadMs', '横向弹簧预判提前量', 0, 80, 28, 'ms', 'tuning', 'mouth', 2),
  tuning('mouth.transition.dynSpeed', '离线口型动力学速度', 0.5, 3.0, 1.0, 'ratio', 'tuning', 'mouth', 0.05),
  tuning('mouth.transition.overlapScale', '音素目标保持比例', 0.4, 1.0, 0.78, 'ratio', 'tuning', 'mouth', 0.02),
  tuning('mouth.transition.bridgeScale', '连读跨音节过渡比例', 0.3, 1.6, 1.0, 'ratio', 'tuning', 'mouth', 0.05),
  tuning('mouth.transition.roundLeadMs', '圆唇提前量（时间轴）', 0, 100, 42, 'ms', 'tuning', 'mouth', 2),
  tuning('mouth.transition.glide', '大幅换型提前量', 0, 0.8, 0.45, 'ratio', 'tuning', 'mouth', 0.05),
  tuning('mouth.transition.softness', '过渡柔和度', 0, 1, 0.6, 'ratio', 'tuning', 'mouth', 0.05),
  tuning('mouth.transition.bridgeMs', '短音节衔接时长', 0, 100, 56, 'ms', 'tuning', 'mouth', 2),
  tuning('mouth.transition.flow', '口型连贯度（0 关闭）', 0, 2, 1, 'ratio', 'tuning', 'mouth', 0.05),
  tuning('mouth.transition.fastFollow', '快语速与连读追随增强', 0, 2.0, 1.0, 'ratio', 'tuning', 'mouth', 0.05),
  // mouth.perf.* — speaking lip-sync rendering performance controls (all wired; defaults preserve exact current quality).
  tuning('mouth.perf.levelTolDeg', '水平快路径容差角', 0, 8, 0, 'deg', 'tuning', 'mouth', 0.1),
  tuning('mouth.perf.warpQuality', '唇缘双三次采样（1开0极速双线性）', 0, 1, 1, 'ratio', 'tuning', 'mouth', 1),
  tuning('mouth.perf.skipDiffPx', '微小位移跳过阈值', 0.02, 0.30, 0.045, 'ratio', 'tuning', 'mouth', 0.005),
  tuning('mouth.perf.cavityQuant', '口腔缓存量化步长倍率', 0.25, 2.5, 1.0, 'ratio', 'tuning', 'mouth', 0.05),
  tuning('mouth.perf.cavityLiveHz', '口腔高光刷新频率（Hz）', 0, 4, 2, 'ratio', 'tuning', 'mouth', 0.5),
  tuning('mouth.perf.cavityDetail', '口腔内壁解剖细节（1开0快）', 0, 1, 1, 'ratio', 'tuning', 'mouth', 1),
  tuning('mouth.perf.creaseEnabled', '说话微褶皱逐像素着色（1开0关）', 0, 1, 1, 'ratio', 'tuning', 'mouth', 1),
  // mouth.dynamics.* — live & offline speaking filter/spring parameters (defaults match previous literals).
  tuning('mouth.dynamics.openMinCut', '下颌最小截止频率（Hz）', 8, 36, 19.5, 'ratio', 'tuning', 'mouth', 0.5),
  tuning('mouth.dynamics.shapeMinCut', '舌形最小截止频率（Hz）', 6, 28, 13.0, 'ratio', 'tuning', 'mouth', 0.5),
  tuning('mouth.dynamics.openBeta', '下颌速度响应斜率', 0.5, 8.0, 3.5, 'ratio', 'tuning', 'mouth', 0.1),
  tuning('mouth.dynamics.openMaxStep', '单帧最大开口步幅', 0.08, 0.60, 0.26, 'ratio', 'tuning', 'mouth', 0.01),
  tuning('mouth.dynamics.softCloseRatio', '停顿柔收口频率比例', 0.40, 1.10, 0.76, 'ratio', 'tuning', 'mouth', 0.02),
  tuning('mouth.dynamics.bilabialSnap', '双唇音闭口敏捷倍率', 0.5, 2.0, 1.0, 'ratio', 'tuning', 'mouth', 0.05),
  tuning('mouth.dynamics.tongueSpeed', '舌头追踪速度倍率', 0.5, 2.0, 1.0, 'ratio', 'tuning', 'mouth', 0.05),
  tuning('mouth.dynamics.spreadAttackOmega', '展唇弹簧启动刚度', 8, 40, 19, 'ratio', 'tuning', 'mouth', 0.5),
  tuning('mouth.dynamics.spreadReleaseOmega', '展唇弹簧回弹刚度', 6, 35, 15.5, 'ratio', 'tuning', 'mouth', 0.5),
  tuning('mouth.dynamics.roundAttackOmega', '圆唇弹簧启动刚度', 8, 45, 22, 'ratio', 'tuning', 'mouth', 0.5),
  tuning('mouth.dynamics.roundReleaseOmega', '圆唇弹簧回弹刚度', 6, 38, 17.5, 'ratio', 'tuning', 'mouth', 0.5),
  tuning('mouth.dynamics.springVMax', '横向弹簧最大速度倍率', 0.5, 3.0, 1.0, 'ratio', 'tuning', 'mouth', 0.05),
  tuning('mouth.dynamics.peakPreserve', '连读尖峰保留强度', 0, 2.0, 1.0, 'ratio', 'tuning', 'mouth', 0.05),
  tuning('mouth.dynamics.accelLimit', '离线加速度上限倍率', 0.5, 3.0, 1.0, 'ratio', 'tuning', 'mouth', 0.05),
];

// Defined but not yet consumed by any producer/renderer. The generated
// panel disables these instead of offering dead sliders; remove an id here
// when its consumer is wired.
const UNWIRED_IDS = new Set([
  'head.reliefScale',
  'neck.follow.yaw', 'neck.follow.pitch', 'neck.follow.roll',
  'hair.sway.amplitude', 'hair.sway.damping', 'hair.layerWeight',
  'eyes.open.left', 'eyes.open.right', 'eyes.gaze.x', 'eyes.gaze.y',
  'render.featherWidth',
  'heart.sound', // S1/S2 sound not wired yet; lub/dub are produced
]);
for (const def of PARAM_DEFS) if (UNWIRED_IDS.has(def.id)) def.wired = false;

const BY_ID = new Map(PARAM_DEFS.map((d) => [d.id, d]));

export function getParamDef(id: string): ParamDef | undefined {
  return BY_ID.get(id);
}

/** Registry default; throws on unknown id so typos fail loudly in dev. */
export function paramDefault(id: string): number {
  const def = BY_ID.get(id);
  if (!def) throw new Error(`unknown param: ${id}`);
  return def.default;
}

export function clampParam(id: string, value: number): number {
  const def = BY_ID.get(id);
  if (!def || !Number.isFinite(value)) return def?.default ?? value;
  return Math.min(def.max, Math.max(def.min, value));
}

export type ParamValues = Record<string, number>;

/**
 * Character-type presets. Human is the identity preset (all defaults);
 * anime/animal only take effect when a caller explicitly resolves with
 * that type, so existing characters are unaffected.
 */
export const CHARACTER_TYPE_PRESETS: Record<CharacterType, ParamValues> = {
  human: {},
  anime: { 'expression.intensity': 1, 'head.yaw.limit': 34, 'head.pitch.limit': 20, 'mouth.nasolabial.strength': 0, 'behavior.blush.animeLines': 1 },
  animal: { 'head.yaw.limit': 22, 'head.pitch.limit': 12, 'render.lipReliefStrength': 0, 'mouth.nasolabial.strength': 0, 'behavior.blush.strength': 0 },
};

export interface ResolveLayers {
  characterType?: CharacterType;
  /** Per-character persisted overrides (calibration/tuning). */
  character?: ParamValues;
  /** Runtime intents for this frame; never persisted. */
  runtime?: ParamValues;
}

/** global default -> type preset -> character override -> runtime, clamped. */
export function resolveParams(layers: ResolveLayers = {}): ParamValues {
  const out: ParamValues = {};
  for (const def of PARAM_DEFS) out[def.id] = def.default;
  const apply = (values?: ParamValues) => {
    if (!values) return;
    for (const [id, v] of Object.entries(values)) {
      if (BY_ID.has(id) && Number.isFinite(v)) out[id] = clampParam(id, v);
    }
  };
  if (layers.characterType) apply(CHARACTER_TYPE_PRESETS[layers.characterType]);
  apply(layers.character);
  apply(layers.runtime);
  return out;
}

export interface ParamWarning {
  id: string;
  message: string;
}

/** Validate persisted values: unknown ids and out-of-range values warn. */
export function validateParams(values: ParamValues): ParamWarning[] {
  const warnings: ParamWarning[] = [];
  for (const [id, v] of Object.entries(values)) {
    const def = BY_ID.get(id);
    if (!def) warnings.push({ id, message: 'unknown param (kept as-is)' });
    else if (!Number.isFinite(v)) warnings.push({ id, message: 'not a finite number' });
    else if (v < def.min || v > def.max) {
      warnings.push({ id, message: `out of range [${def.min}, ${def.max}], clamped` });
    }
  }
  return warnings;
}

/** Legacy flat field names -> registry ids, for old character files. */
export const LEGACY_PARAM_NAMES: Record<string, string> = {
  openness: 'mouth.jaw.open',
  teethGap: 'mouth.teethGap',
  spread: 'mouth.spread',
  roundness: 'mouth.round',
  lipPress: 'mouth.press',
  labiodental: 'mouth.labiodental',
  tongueCurl: 'tongue.curl',
  tongueBlade: 'tongue.blade.up',
  lip3dStrength: 'render.lipReliefStrength',
  neckBand: 'neck.band',
};

export interface MigratedParams {
  paramsVersion: number;
  values: ParamValues;
  /** Unknown fields preserved verbatim so nothing is lost on round-trip. */
  unknown: Record<string, unknown>;
  warnings: ParamWarning[];
}

/**
 * Migrate a persisted param bag to the current schema. Legacy names are
 * mapped, known values clamped with warnings, unknown fields preserved.
 * A bag with no paramsVersion is treated as version 0 (legacy flat names).
 */
export function migrateParams(raw: Record<string, unknown> | null | undefined): MigratedParams {
  const values: ParamValues = {};
  const unknown: Record<string, unknown> = {};
  const warnings: ParamWarning[] = [];
  if (raw) {
    for (const [key, v] of Object.entries(raw)) {
      if (key === 'paramsVersion') continue;
      const id = BY_ID.has(key) ? key : LEGACY_PARAM_NAMES[key];
      if (id && typeof v === 'number') {
        if (v < BY_ID.get(id)!.min || v > BY_ID.get(id)!.max) {
          warnings.push({ id, message: `out of range, clamped from ${v}` });
        }
        values[id] = clampParam(id, v);
      } else {
        unknown[key] = v;
        warnings.push({ id: key, message: 'unknown field (preserved)' });
      }
    }
  }
  return { paramsVersion: PARAMS_SCHEMA_VERSION, values, unknown, warnings };
}

import { PHONEME_LANGUAGE_META, type LanguagePhonemeLibrary, type PhonemeEntry, type PhonemeLanguageCode } from './types';

/**
 * Builds a comprehensive, rigorous expert prompt tailored for external AI models
 * (Claude, GPT-4o, DeepSeek, Gemini, etc.) to batch-tune high-precision, anatomically
 * authentic phoneme visemes, timing curves, and 8-point lip-edge contour anchors (edgeAnchors)
 * for the digital human avatar engine.
 */
export function buildExternalAiPhonemeLibraryPrompt(
  library: LanguagePhonemeLibrary,
  userInstruction?: string
): string {
  const currentJson = JSON.stringify(library, null, 2);
  const matchedMeta = PHONEME_LANGUAGE_META.find((m) => m.code === library.language);
  const langName = matchedMeta ? matchedMeta.label : library.language;

  return `# 角色设定与任务目标
你是一位全球顶级的数字人语音解剖学专家、国际音标 (IPA) 语音学家以及超写实数字人唇形对齐（Digital Human Lip-Sync & 3D Viseme Dynamics）算法工程师。
你的任务是：针对目标语言【${langName}】，对下方提供的音素口型库（Phoneme Library）进行高精度全维度微调，使数字人在发音时的唇、齿、舌、颌动作与【精细唇形闭环锚点 (edgeAnchors)】完全符合真实人类解剖学发音机制，彻底消除“机械嘴”、“嘴瓢”、“含糊吞音”和“不自然开合”。

---

# 可调参数规范与解剖生理学参考 (Phonetic Parameter Reference)

每个音素对象包含以下可调参数（所有参数均为数值，请根据解剖学生理学发音机理准确赋值）：

### 1. 基础唇颚形变 (Basic Lip & Jaw Dimensions)
- \`openness\` (0.00 ~ 1.00): 下颌垂直开口度（**必须拉出微开 / 半开 / 大开多档层次，严禁二元化为只张大或全闭**）。
  - 闭音节/塞音 (b/p/m/d/t): 0.00 ~ 0.08
  - 微开闭元音/轻元音 (i/u/ü/ci/zi): 0.12 ~ 0.26
  - 小半开/中元音 (e/ei/ou/er): 0.34 ~ 0.52
  - 立体圆唇 O 型元音 (o/uo/ao): 0.48 ~ 0.68（配合高 \`roundness\` 与负 \`spread\` 形成竖椭圆立体 O 型）
  - 饱满大开元音 (a/ah/ang): 0.82 ~ 1.00
- \`spread\` (-1.00 ~ +1.00): 口角横向展开度（正值为横向拉伸展唇，负值为向内聚拢圆唇）。
  - 极度展唇 (i/ee): +0.65 ~ +0.95
  - 中立舒展: 0.00 ~ +0.20
  - 立体 O 型聚拢 (o/uo): -0.55 ~ -0.78
  - 极度紧收前突圆唇 (u/w/ü): -0.80 ~ -0.95
- \`roundness\` (0.00 ~ 1.00): 唇周前突环形聚拢与外翻厚感程度 (3D Pucker / Protrusion)。
  - 非圆唇音: 0.00
  - 半圆唇 O 型音 (o/uo/oh): 0.68 ~ 0.90（触发唇缘前突、纵向椭圆收缩与腔内纵深阴影）
  - 强圆唇音 (u, w, ü): 0.88 ~ 1.00
- \`weight\` (0.10 ~ 2.00): 该音素在复韵母或音节过渡中的时间权重。
  - 介音/轻声弱辅音: 0.25 ~ 0.45
  - 辅音成阻: 0.50 ~ 0.75
  - 核心主元音: 1.00 ~ 1.25
  - 句尾长元音: 1.20 ~ 1.50
- \`soundSensitivity\` (0.20 ~ 2.00): 动态声压驱动灵敏度系数。
  - 闭唇/轻辅音: 0.20 ~ 0.50
  - 饱满开元音: 1.00 ~ 1.15

### 2. 辅音闭合与唇齿接触 (Consonant Closures & Contacts)
- \`lipPress\` (0.00 ~ 1.00): 双唇紧闭挤压力度。
  - 双唇音 (b, p, m): 0.80 ~ 1.00 (触发严格闭唇贴合算法)
  - 其余音素: 0.00
- \`labiodental\` (0.00 ~ 1.00): 下唇内卷贴合上切牙程度。
  - 唇齿摩擦音 (f, v): 0.80 ~ 1.00 (触发下唇内收露出上门牙特征)
  - 其余音素: 0.00

### 3. 舌位解剖与腔体控制 (Tongue Anatomy & Posture)
- \`tongueLift\` (0.00 ~ 1.00): 舌尖向上抬升触碰上齿龈/硬腭高度。
  - 舌尖中音/齿龈音 (d, t, n, l): 0.75 ~ 0.95
  - 舌尖前塞擦音 (z, c, s): 0.60 ~ 0.80
  - 元音: 0.00 ~ 0.15
- \`tongueCurl\` (0.00 ~ 1.00): 舌尖后卷卷舌度 (Retroflexion)。
  - 翘舌音/舌尖后音 (zh, ch, sh, r) 及儿化韵 (er): 0.70 ~ 0.95
  - 其余非卷舌音: 0.00
- \`tongueBlade\` (0.00 ~ 1.00): 舌面/舌叶隆起拱向硬腭度 (Palatal Arch)。
  - 舌面音 (j, q, x) 及高前元音 (i): 0.60 ~ 0.88
  - 其它非硬腭化音: 0.00 ~ 0.10
- \`tongueProtrusion\` (0.00 ~ 1.00): 舌尖伸出上下切牙之间程度。
  - 齿间音 (英语 th 如 /θ/, /ð/): 0.50 ~ 0.80
  - 普通话等无齿间音的语言保持: 0.00
- \`tongueRetract\` (0.00 ~ 1.00): 舌根向咽壁后缩程度 (Pharyngeal Root Retraction)。
  - 后低元音 (a, ang, o, u): 0.25 ~ 0.55
  - 前高元音: 0.00
- **咬齿与上下颌骨骼驱动规范（引擎已采用上颚固定 + 下颚驱动 + 真实 I 类覆颌遮挡层级）**：
  - **上排牙齿与上牙肉由上颚（颅骨）刚性固定驱动**：说话、微笑或大笑时只通过上唇掀抬露出更多牙釉质，绝不上移/缩放或随下颌偏转而漂移；**下排牙齿与下牙肉由下颚骨（TMJ 铰链）与 \`teethGap\` 独立驱动**，不粘附软下唇。
  - **实现真实咬齿（\`teethGap: 0.00 ~ 0.08\`）**：将 \`teethGap\` 设为 \`0.00\` 可在嘴唇张开（如咬牙切齿、嘶音 \`s/z/c\`）时依然让上下切牙严密轻咬合拢（I 类覆颌接触）；发 \`s/z/c\` 建议 \`teethGap: 0.03 ~ 0.06\`、\`openness: 0.14 ~ 0.24\`；发 \`sh/ch/zh/r\` 建议 \`teethGap: 0.08 ~ 0.14\`；大开元音 (\`a/ah/ang\`) 则同步增大 \`teethGap\` 与 \`openness\`。
  - 常规发音时，**舌头始终位于上下齿内侧后方**，**上切牙自然覆叠在下切牙前方**，咬齿闭合时舌尖不可穿透切牙；仅齿间音 (\`th / θ / ð\`) 在 \`teethGap >= 0.12\` 时可将 \`tongueProtrusion\` 设为 \`0.50 ~ 0.80\` 使舌尖轻伸至上下切牙咬合缝之间。
  - **下排牙齿显隐规律（引擎已按发音嘴型自动驱动下齿显露与下唇覆盖）**：请确保各音素的 \`openness\` / \`spread\` / \`roundness\` / \`labiodental\` / \`teethGap\` 准确拉开差异——\`s/z/c\`、咬齿音与展唇元音 \`i/e/ee/eh\` 保持清晰露下齿；\`sh/ch/zh\` 保持微突喇叭口（\`roundness: 0.30 ~ 0.56\`）保留微弱下齿反光；大开元音 \`a/ah\` 露出下牙弓于 U 型下唇内；而 \`o/u/w\` 圆唇与 \`f/v\` 唇齿音会自动将下排牙齿平稳隐入下唇内侧，避免生硬悬浮或半透明穿模。
  - 宽开口元音（\`a/o/e\`）请配合自然圆润的口角与轻度颊廊收束（避免将嘴角过度拉成死板方形），使引擎渲染的腭穹、腭弓暗影与口腔纵深保持自然写实。

### 4. 微细形态与颌骨控制 (Morphological Fine Tuning)
- \`cornerLift\` (-0.50 ~ +0.50): 口角微抬与下拉微调。
  - 自然展唇微笑感 (i, e, ü): +0.10 ~ +0.30
  - 严肃/下垂/圆唇收束 (u, o): -0.05 ~ -0.15
- \`jawDrop\` (0.50 ~ 1.50): 下颌开口度头顶倍率。
  - 核心宽开口音 (a, ia, ua): 1.10 ~ 1.30
  - 紧密塞音/闭唇音: 0.80 ~ 0.95

### 5. 时间动力学与过渡控制 (Temporal Dynamics & Blending)
- \`holdRatio\` (0.00 ~ 0.85): 目标口型持阻平台期占比 (默认 0.35)。
  - 双唇闭合塞音 (b, p, m) 与关键元音建议设为 0.55 ~ 0.75，使动作停留清晰、不飘忽。
  - 快速滑音/过渡音设为 0.15 ~ 0.25。
- \`transitionRatio\` (0.10 ~ 0.90): 与相邻音素的混合过渡时长占比 (默认 0.40)。
  - 爆发性塞音建议 0.20 ~ 0.30 (清脆利落)。
  - 连贯元音建议 0.50 ~ 0.70 (柔和连音)。
- \`minDurationMs\` (0 ~ 300): 该音素必须保证的最低持续物理毫秒下限 (ms)。
  - 塞音闭合阻断建议 40 ~ 70ms，防止极快语速下吞音。
  - 核心元音建议 60 ~ 100ms。

### 6. 自定义唇形精细闭环锚点 (8-Point Lip Edge Contour Anchors: \`edgeAnchors\`)
本引擎内置了 8 点闭环唇缘拟真骨骼形变系统。你可以在音素中添加 \`edgeAnchors\` 字段，对嘴唇外轮廓的 8 个解剖标志点指定精确的位移向量 \`{ du, dv }\`：
- **坐标系规范**：
  - 以 \`mouthWidth\`（嘴宽）归一化。
  - \`du\` 为水平横向偏移：正值向右，负值向左（对于左侧是向外展拉，对于右侧是向中线聚拢）。范围 \`-0.38 ~ +0.38\`。
  - \`dv\` 为垂直纵向偏移：负值向上提拉，正值向下沉坠。范围 \`-0.38 ~ +0.38\`。
  - 通常在 \`±0.02 ~ ±0.08\` 即可雕刻出极具质感的好莱坞级唇部微表情。
- **8 个闭环锚点顺时针生理定义**：
  1. \`ml\` (左嘴角 Commissure Left): 唇裂左角端点。展唇时 \`du: -0.04 ~ -0.08\`，微扬时 \`dv: -0.02 ~ -0.04\`；圆唇聚拢时 \`du: +0.03 ~ +0.06\`。
  2. \`ulL\` (左上唇峰 Cupid's Peak Left): 左侧 1/4 上唇轮廓弧峰。
  3. \`ul\` (上唇正中结节 Philtrum Center Notch): 人中正下方中唇结节。咬唇或展唇露齿时提拉 \`dv: -0.02 ~ -0.05\`；闭唇压紧时 \`dv: +0.02 ~ +0.04\`。
  4. \`ulR\` (右上唇峰 Cupid's Peak Right): 右侧 1/4 上唇轮廓弧峰。
  5. \`mr\` (右嘴角 Commissure Right): 唇裂右角端点。展唇时 \`du: +0.04 ~ +0.08\`，微扬时 \`dv: -0.02 ~ -0.04\`；圆唇聚拢时 \`du: -0.03 ~ -0.06\`。
  6. \`llR\` (右下唇弧 Lower Lip Right): 下唇右侧 3/4 承托弧线。
  7. \`ll\` (下唇正中结节 Lower Lip Center): 下唇正中轮廓。大开口发 /a/ 时显著下压 \`dv: +0.06 ~ +0.12\`；闭唇压平时 \`dv: -0.03 ~ -0.05\`；咬下唇 /f/ 时提压 \`dv: -0.04 ~ -0.06\`。
  8. \`llL\` (左下唇弧 Lower Lip Left): 下唇左侧 1/4 承托弧线。

- **精细锚点示例 (Standard JSON Object Format)**：
\`\`\`json
"edgeAnchors": {
  "ml": { "du": -0.05, "dv": -0.02 },
  "ulL": { "du": -0.02, "dv": -0.02 },
  "ul": { "du": 0.00, "dv": -0.03 },
  "ulR": { "du": 0.02, "dv": -0.02 },
  "mr": { "du": 0.05, "dv": -0.02 },
  "llR": { "du": 0.02, "dv": 0.03 },
  "ll": { "du": 0.00, "dv": 0.06 },
  "llL": { "du": -0.02, "dv": 0.03 }
}
\`\`\`
- **立体 O 型圆唇示例 (Rounded /o/ Vertical-Oval Format)**：
\`\`\`json
"edgeAnchors": {
  "ml": { "du": 0.055, "dv": 0.00 },
  "ulL": { "du": 0.02, "dv": -0.028 },
  "ul": { "du": 0.00, "dv": -0.042 },
  "ulR": { "du": -0.02, "dv": -0.028 },
  "mr": { "du": -0.055, "dv": 0.00 },
  "llR": { "du": -0.02, "dv": 0.055 },
  "ll": { "du": 0.00, "dv": 0.082 },
  "llL": { "du": 0.02, "dv": 0.055 }
}
\`\`\`
*(注：如果某音素保持平整自然形态，\`edgeAnchors\` 字段可省略)*

### 7. 各类音素的真实唇线弧度与防畸变规范 (Lip-Line Realism & Anti-Distortion)
引擎渲染层已内置零开销唇线轮廓 LUT 与平滑唇齿过渡曲线，配置 \`edgeAnchors\` 时请遵循以下真实解剖学规律，避免嘴角撕裂或三角形尖顶：
- **双唇闭音 (b/p/m)**：中线平直贴合，\`ul\`/\`ll\` 相对对称微向中线收束（\`dv ≈ ±0.01\`），嘴角略收；与闭唇参数 \`lipPress\` 同步过渡。
- **唇齿擦音 (f/v)**：下唇向内卷收贴合上切牙（引擎自动平滑收薄下唇红并渐隐接触阴影），上唇 \`ulL/ul/ulR\` 整体轻抬露上齿，嘴角保持放松勿骤然下拉。
- **大开元音 (a/AA/AE)**：\`ulL/ul/ulR\` 协同轻抬保持宽阔弧顶（避免尖三角形上唇），\`llL/ll/llR\` 构成圆润 U 型下唇承托弧。
- **展唇/齐齿音 (i/IY/e/j/q/x/s/z/c)**：嘴角平稳外拉，保留柔和唇峰；下唇保持平缓宽弧（避免鼓包或尖峰）。
- **翘舌/龈后音 (zh/ch/sh/r/SH/CH/JH/R)**：轻微前突的方圆喇叭口，\`ulL/ulR\` 与 \`llL/llR\` 同步饱满支撑，不要过度挤成小圆洞。
- **圆唇/撮口音 (o/OW/AO/u/ü/UW/w)**：嘴角向内平稳聚拢，上下唇弧平滑对称，过渡到唇角时位移渐归零以防角部畸变。
- **齿龈/齿间/软腭辅音 (d/t/n/l/TH/DH/g/k/h)**：保持克制自然的轻开唇线，为舌尖/舌叶留出清晰可视空间，避免夸张拉扯嘴角。

---

# 用户特定调优诉求
${userInstruction ? userInstruction : '请综合解剖学精准度，全面优化该语言的每一个音素参数：拉清微开、半开与大开元音的开口层次，强化 o/u/ü 的立体前突圆唇 O 型收束，为所有主要音素族（含翘舌方圆口、唇齿内卷、展唇平弧、齿龈/齿间轻开）配置流畅无畸变的精细闭环锚点 (edgeAnchors)，提升唇齿立体感、辅音咬字阻断感及真实过渡连贯性。'}

---

# 当前口型库输入 JSON (Current Input)
\`\`\`json
${currentJson}
\`\`\`

---

# 输出要求 (CRITICAL)
1. 必须输出完整的、严格合法的 JSON 对象，不要做任何省略（不要出现 "// 其余音素保持不变" 或 "..."）。
2. JSON 必须包裹在单一段 \`\`\`json 和 \`\`\` 代码块中，保持格式格式化缩进。
3. \`schema\` 必须为 "voxframe.phoneme_library.v1"，\`language\` 保持一致。
4. 鼓励为典型音素（如 a, o, e, i, u, ü, b, p, m, f 等）配置精细 \`edgeAnchors\` 闭环锚点。
5. 所有数值字段必须在上述合法范围内。`;
}

/**
 * Builds a prompt for tuning the fine mouth anchors of a single phoneme.
 */
export function buildSinglePhonemeAiPrompt(
  entry: PhonemeEntry,
  language: PhonemeLanguageCode,
  userInstruction?: string
): string {
  const matchedMeta = PHONEME_LANGUAGE_META.find((m) => m.code === language);
  const langName = matchedMeta ? matchedMeta.label : language;
  const currentJson = JSON.stringify(entry, null, 2);

  return `# 角色设定与任务目标
你是一位全球顶级的数字人语音解剖学专家与唇形雕塑师。
请针对语言【${langName}】中的单个音素【${entry.symbol} (${entry.ipa || ''}) · ${entry.label}】，为它专门设计最写实逼真的 8 点闭环唇形轮廓精细锚点 (\`edgeAnchors\`) 以及形态微调参数。

### 8 点闭环锚点格式规范：
- \`ml\` (左嘴角): 展唇 \`du: -0.04 ~ -0.08\`, 聚拢 \`du: +0.03 ~ +0.06\`, 微扬 \`dv: -0.02 ~ -0.04\`
- \`ulL\` (左上唇峰), \`ul\` (上唇正中), \`ulR\` (右上唇峰)
- \`mr\` (右嘴角): 展唇 \`du: +0.04 ~ +0.08\`, 聚拢 \`du: -0.03 ~ -0.06\`, 微扬 \`dv: -0.02 ~ -0.04\`
- \`llR\` (右下唇弧), \`ll\` (下唇正中), \`llL\` (左下唇弧)

${userInstruction ? `### 特别诉求：\n${userInstruction}\n` : ''}

### 当前音素数据：
\`\`\`json
${currentJson}
\`\`\`

### 输出要求：
请输出包含 \`edgeAnchors\` 的完整单音素 JSON 对象，包裹在 \`\`\`json\`\`\` 代码块中。`;
}

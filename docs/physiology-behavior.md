# 呼吸/心跳 + 双工行为

## 呼吸与心跳（`player/lib/physiologyMotion.ts`）

- 心脏相位积分：`beatPhase += dt * hrSmooth / 60 / rrFactor`，不再用
  `timeSec / period`（心率一变相位跳变、运行越久跳得越大）。
- `hrSmooth` 追目标心率（基线 + 唤醒×16 + 说话 6.5），上升 τ=1.0s
  （约 3s 到位）、回落 τ=3.3s（约 10s）。
- RR 间期带种子慢随机游走 ±5%；RSA：吸气 +3%、呼气 −3%。
- 视觉脉冲单峰快起慢落；S1/S2（lub/dub）保留给可选音效与面部血色。
- 静息胸口位移 ≤0.5px、激动约 1px（720 画布，渲染按脸高缩放）；
  卡通角色 `heart.cartoon` 开关夸张 6 倍。
- 删除半透明椭圆叠图，改为 `warp.ts:applyChestBreathWarp` 网格局部位移：
  胸口上抬增宽（中心权重向外衰减）、肩晚约 100ms、头更晚、颈侧极弱
  脉动、背景与画面边缘固定。
- 呼吸：静息 12–16 次/分，吸气 40% / 呼气 55% / 末尾停顿；每周期
  周期与深度 ±10% 种子随机；深呼吸间隔 1–3 分钟。说话时句前快速
  吸气（时间轴预读 200ms 触发，0.3–0.6s），说话中缓慢呼出，句间停顿
  补气。紧张快而浅、放松慢而深（唤醒调制）；`triggerSigh` 长呼气。
- 离线导出固定步长积分 + 种子缓存，同种子逐帧一致。
- 参数（注册表 physiology 组，面板单入口）：`breath.rate`、
  `breath.depth`、`heart.bpm`、`heart.visibility`、`heart.sound`
  （音效未接线，面板禁用）、`heart.cartoon`。旧心率滑杆仍作基线，
  注册表改动后覆盖。

## 双工行为（`player/lib/behavior/`）

- `types/features/state/actions/engine` 五模块。用户通道起音：
  rms > 噪声底×2.5 持续 40ms，释放阈值 ×1.8 迟滞；复用
  `micNoiseFloorRef`。麦克风开启 echoCancellation/noiseSuppression。
  角色通道读已生成时间轴，`agentAhead` 预读 200ms。音高自相关
  70–400Hz，低置信返回 null。
- 连续状态 speaking/listening/onsetProb/yielding/engagement，
  非对称时间常数（计划 §4 参考值）。
- 持续姿态：倾听前倾 1.5° + 歪头 2.5°（方向在 attend 上升时抽一次）
  + 抬眉/睁眼。微动作调度器（起势/回落/冷却，幅度 0.8–1.2 种子
  随机）：点头（倾听中用户停顿 250–500ms，冷却 2.5s）、抬眉
  （重音/打断）、眨眼（轮次切换）、吸气张嘴（agentAhead 有声而
  当前静音）、看别处（思考 >600ms）。
- 打断：yielding>0.6 且用户有声 >200ms（过滤咳嗽/“嗯”）→ 发 yield
  事件、嘴型压向静止、看向用户。停 TTS 由对话层执行；Live Call
  仍走 Gemini interrupted 事件。本地麦克风模式用户通道完整；
  Live Call 模式渲染循环不分析用户麦克风，listening 保持中性。
- 接入：参数层连续偏移通道 `setBehaviorOffsets()/behaviorOffsets`，
  合成顺序 手动/动画 → 姿态/眼部 → +行为偏移 → 限幅；嘴仅
  speaking<0.1 时应用 mouthPart；导出/非 Live 偏移置零；每帧复用对象。
- 开关/强度/各动作开关在注册表 behavior 组；调试面板（表演·高级
  「双工行为」）实时画五状态量、偏移与触发原因。输入录制/回放：
  `BehaviorEngine.startRecording/stopRecording/replay`（种子确定性）。
- 情绪标记随时间轴下发沿用既有 expression schedule（来源 schedule，
  强度过渡既有 190/760ms）。

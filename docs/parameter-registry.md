# 参数注册表（盘点与迁移状态）

单一定义源：`src/core/params/registry.ts`。求值流水线：
`src/core/params/evaluate.ts`（意图 → 仲裁 → blend → 约束 → 平滑 → 限幅 → 复用快照）。
测试：`src/core/params/registry.test.ts`（`npx tsx` 运行）。

## 已迁移（默认值 = 原硬编码，行为不变）

| 注册表 id | 原常量 | 原位置 |
|---|---|---|
| `render.lipReliefStrength` | `LIP_3D_STRENGTH = 1.28` | renderer/mouthStage.ts |
| `neck.band` | `NECK_BAND = 0.14` | renderer/headFaceMesh3D.ts |
| `head.yaw.limit` / `head.pitch.limit` / `head.roll.limit` | 28° / 16° / 9° | renderer/headProxy.ts |
| `head.profileExtraYaw` / `head.maxYawTravel` | 16° / 60° | renderer/headProxy.ts |
| `mouth.decay.pauseMs` / `fastMs` | 55 / 30 | audioFeatures.ts |
| `mouth.decay.cornerPauseMs` / `cornerFastMs` | 65 / 40 | audioFeatures.ts |
| `mouth.anticipation.openMs` / `roundMs` | 22 / 50 | audioFeatures.ts |

## 面板 UI（已做）

- `editor/panels/performance/ParamRegistryPanel.tsx`：由注册表生成，
  挂在「表演 · 高级」首个折叠区。分组（命名空间）、搜索、只看已修改、
  高级默认隐藏、单参数/整作用域复位、加载警告展示。
- tuning 覆盖持久化：`core/params/tuningStore.ts`，全局 → 当前角色，
  localStorage `voxframe-param-tuning-v1`，迁移/限幅/警告走注册表函数。
  角色作用域暂用 `current` 槽位（表演页 props 无稳定角色 id）；
  有 id 后调 `setCharacterKey()` 即可跟随角色。
- 已迁移常量改为动态读取（`getParamValue`），面板修改即时生效：
  唇部浮雕、颈带、头部限幅、口型衰减/提前量。
- 运行时参数在面板只读（生产者每帧写入）；`wired=false` 的参数
  （neck.follow/hair/eyes/brows/expression.intensity/head.reliefScale/
  render.featherWidth/head 姿态）禁用并标「未接线」，不提供死滑杆。

## 生产者切换（已做）

- mouth/tongue 生产者改走求值流水线：`RigParameterStore.composeMouth`
  把 speech/oral-debug/idle 参数以意图提交（优先级 40/30/10），
  经仲裁 → blend → 约束 → 平滑 → 限幅 → 复用快照，渲染循环只读
  composed 结果；`lastMouthSnapshot` 暴露来源供调试。
- 等价性：上游已平滑的参数标 `smoothingAppliedBy:'producer'`，
  求值器不二次平滑（避免口型多一层延迟）；闭唇约束只拦截不一致
  状态（press≥0.9 且开口>0.25），正常过渡帧不缩放。
  240 帧确定性扫描逐帧 deepEqual；舌型矩阵截图与切换前逐像素一致。
- legacy 舌标量（lift/protrusion/blade.legacy/curl.legacy/back）单独
  注册，与四点模型并行，保证逐帧等价。

## 未做（后续期）

- 调试视图（当前值/来源/曲线）、预设导入导出、参数序列录制回放、撤销。
- head/eyes/brows/expression 生产者切换（注册表已定义，面板只读/未接线）。
- 角色文件读写接入 paramsVersion 迁移；角色作用域绑定真实角色 id。

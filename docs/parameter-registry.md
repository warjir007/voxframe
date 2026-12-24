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

## 已定义、待接线

- `mouth.*` / `tongue.*` 运行时参数：注册表已覆盖，求值流水线可用；
  现有生产者仍走 `parameterLayer.ts` 通道与音素时间轴，未切换写入路径。
- `neck.follow.*`、`hair.*`、`eyes.*`、`brows.*`、`expression.intensity`、
  `head.reliefScale`、`render.featherWidth`：定义与默认值就绪，
  渲染器内对应字面量尚未逐个替换。
- 分层解析（全局 → 角色类型预设 → 角色覆盖 → 运行时）与
  `paramsVersion` 迁移（旧字段映射、未知字段保留、越界限幅+警告）
  已实现为纯函数，角色文件读写尚未接入。

## 未做（后续期）

- 由注册表生成的分组面板（搜索/复位/只看已修改/撤销）与调试视图
  （当前值/来源/曲线）、预设导入导出、参数序列录制回放。
- 生产者全面改走求值流水线（需逐帧等价回归后切换）。

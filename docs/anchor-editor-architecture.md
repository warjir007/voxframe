# 锚点编辑板块架构

高内聚低耦合分拆（同 oral-studio / calibration / performance 模式），配置值与持久化格式不变。

## 结构

- `src/editor/components/AnchorEditorPanel.tsx` — 面板壳，只做组装：桌面头栏、已选锚点摘要、滚动控件区；不持有导航/派生状态。
- `anchor-editor/catalog.ts` — 目录单一数据源：9 个部位 + 可搜索配置区（标题/中文关键词/所属部位/快捷）。导航 chip、搜索结果、快捷入口全由它生成，新增配置只登记一处。
- `anchor-editor/hooks/useAnchorEditorNav.ts` — 导航状态层：新手/专业模式（localStorage 持久化）、部位选择（预加载 region chunk）、搜索跳转（切专业模式 + 所属部位）。不持有锚点配置值。
- `anchor-editor/hooks/useAnchorEditorDerived.ts` — 派生状态层：fullLm、眼/眉计数、选中点、颜色 picker 值等只计算一次、只读共享；输入收窄为实际用到的 props 子集。
- `anchor-editor/shell/AnchorEditorNav.tsx` — 导航壳：新手/专业分段 + 中文搜索（16px 防 iOS 缩放）+ 部位 chip 横滑行（边缘渐隐）+ 快捷入口。同一套导航供所有断点，替代旧的移动 sheet + 桌面网格两份重复 tablist。
- `anchor-editor/*Region.tsx` — 每部位一个模块（嘴巴/眼睛/眉毛/脸部轮廓/头发/下巴喉咙/眼镜/身体/转头），懒加载；各自声明 `Pick<AnchorEditorRegionProps, ...>` 窄 props 契约（types.ts），只含实际用到的 6–69 个字段，不再整份复制 import 头与全量解构。
- `anchor-editor/types.ts` — 面板 props 契约 + 派生契约 + 各 region 窄契约。

## 手机 UI/UX

- 导航位于面板 flex 列顶部（shrink-0），滚动控件区时始终可见；主图预览在面板外，编辑时保持可见。
- 搜「嘴巴/眼镜/转头/骨骼」直达对应部位（自动切专业模式）；快捷 chip 一键到常用部位。
- 紧凑密度：28–30px chip、小图标，次要入口收进搜索/快捷，不堆按钮墙；safe-area 内边距。
- 部位隔离不变：编辑某部位时只显示该部位锚点；主图缩放 0.5–3x 不变（AppShell/overlay 层，未触碰）。

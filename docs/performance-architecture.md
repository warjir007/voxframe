# 表演配置板块架构

高内聚低耦合拆分（同口齿 oral-studio / 校准 calibration 模式），配置值与持久化格式不变。

- `src/editor/panels/PerformanceTab.tsx` — 组装器（29 行），不持有配置状态。
- `performance/catalog.ts` — 配置目录单一数据源：5 分区 + 高级 7 子区登记一次（标题/中文关键词/快捷/聚焦 id），导航、中文搜索、快捷 chip 全由它生成；新增配置只登记一处。
- `performance/hooks/usePerformanceNav.ts` — 导航状态层（当前分区/高级子区聚焦/搜索跳转展开+滚动定位），不持有配置值。
- `performance/shell/PerformanceNav.tsx` — 手机优先粘性导航壳：中文搜索（16px 防 iOS 缩放）+ 分段分区 + 快捷 chip 横滑行（边缘渐隐）。
- `performance/{Expression,EyeBrow,Motion,Vfx}Section.tsx` — 领域分区，各自 `Pick<PerformanceTabProps, ...>` 窄 props。
- `performance/AdvancedSection.tsx` — 高级组装器；子区在 `performance/advanced/`：DebugPanelsSection（参数注册表/情绪系统/微表情/双工行为）、EmotionMappingSection（情绪→眼部映射）、LayeringSection（人物分层）、BodyRigSection（身体骨骼/外部驱动），JSX 原样搬移，搜索命中自动展开对应折叠区并滚动定位。
- `performance/types.ts` — 组装契约（PerformanceTabProps），分区以 Pick 收窄。

手机 UX：导航粘性吸顶滚动多深都能切换；搜「分层/手势/眉毛/骨骼」直达并自动展开；快捷 chip 一键到常用区。

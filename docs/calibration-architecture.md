# 校准配置板块架构

高内聚低耦合拆分（同 oral-studio 模式），配置值与持久化格式不变。

- `src/editor/panels/CastTab.tsx`：组装层，只组装导航与六个分区，不持有配置状态。
- `src/editor/panels/calibration/catalog.ts`：配置目录单一数据源（分区标题/中文关键词/快捷），驱动粘性导航、中文搜索与快捷 chip；新增配置只登记一处。
- `src/editor/panels/calibration/types.ts`：`CastTabProps` 组装契约；各分区用 `Pick<CastTabProps, ...>` 只取自己领域的窄 props。
- `src/editor/panels/calibration/hooks/useCalibrationNav.ts`：导航状态层（当前分区/滚动跳转），不持有配置值。
- `src/editor/panels/calibration/shell/CalibrationNav.tsx`：手机优先粘性导航（搜索框 16px 防 iOS 缩放、分区 chip 横滑行、搜索直达）。
- `src/editor/panels/calibration/sections/`：按领域拆分——`PortraitSection`（素材与人像）、`SamplesSection`（样例与已存照片）、`StageSection`（舞台高度与背景）、`KinematicsSection`（口型动力学，敏感度唯一入口）、`EyesSection`（眼眉镜）、`ProfilesSection`（角色档案）。

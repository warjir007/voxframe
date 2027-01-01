# 口齿配置板块架构（高内聚低耦合）

```
src/editor/components/oral-studio/
  OralDebugStudio.tsx        组合根：只组装，不持有业务状态（721→~130 行）
  catalog.ts                 配置目录单一数据源：分区/页签/中文关键词/展开与预览动作
  types.ts                   对外 Props 契约 + OralStudioViewModel（面板用 Pick 取窄切片）
  hooks/
    useOralStudioState.ts    状态层：页签/预览/折叠/音素与表情锚点/搜索跳转
    useToothArchEditing.ts   牙齿域：牙弓选择与单颗编辑（不再混入口型选择）
  shell/
    WorkbenchNav.tsx         粘性分段页签 + 中文搜索 + 快捷 chip 行（由 catalog 生成）
    PreviewColumn.tsx        共享粘性预览：真人/结构选牙/口腔透视，手机可收起
    Section.tsx              分段锚点（搜索跳转落点）
  tabs/
    VisemeTab.tsx            口型：样式/微调/预设/临时姿态
    TeethTab.tsx             牙齿：牙弓/单颗/牙釉
    AppearanceTab.tsx        外观：牙龈/口腔/舌头/舌动/表达专项折叠区
  panels/                    各配置卡（单一职责，Pick 窄 props）
    phoneme/                 音素库子件：templates.ts 纯数据 + ParamSlider
    preview/edgeGeometry.ts  真人预览唇缘几何纯函数
```

原则：
- 新增配置区只在 catalog.ts 登记一次，导航/搜索/快捷入口自动出现；
- 状态只有一个源（useOralStudioState），面板只收自己渲染需要的 props 切片；
- 配置值与持久化格式不变，每个参数一个入口；
- 手机优先：粘性导航与预览、chip 横滑、搜索直达、折叠区自动展开定位。

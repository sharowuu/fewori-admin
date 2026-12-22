# Fewori 单组件使用指南索引（component-guides）

本目录按单组件拆分，供开发者与 AI Coding Agent **按需读取**，避免一次性塞入全部文档撑爆上下文。

- 视觉与语义 Token：见根目录 [DESIGN.md](../DESIGN.md)
- 全量路由与组合范式：见根目录 [USAGE.md](../USAGE.md)

## 按职能索引（共 27 个导出模块）

### 布局与容器
- [FeworiUi.md](FeworiUi.md) — 根作用域容器（`FeworiUi`）
- [Sidebar.md](Sidebar.md) — 左侧导航栏与后台壳层（`Sidebar`, `AppShell`）
- [PageHeader.md](PageHeader.md) — 页面顶栏标题与操作区（`PageHeader`）
- [ErrorPages.md](ErrorPages.md) — 404 / 403 兜底页（`NotFoundView`, `ForbiddenView`）

### 导航与切换
- [Tabs.md](Tabs.md) — 标签页切换（`Tabs`）
- [Steps.md](Steps.md) — 多步骤进度向导（`Steps`）
- [FilterChip.md](FilterChip.md) — 轻量筛选芯片（`FilterChip`）

### 操作与菜单
- [Button.md](Button.md) — 按钮与链接按钮（`Button`, `ButtonLink`）
- [Menu.md](Menu.md) — 菜单与下拉菜单（`Menu`, `MenuItem`, `MenuDivider`, `DropdownMenu`）

### 表单输入
- [Input.md](Input.md) — 单行输入框（`Input`）
- [Textarea.md](Textarea.md) — 多行文本域（`Textarea`）
- [Select.md](Select.md) — 下拉选择器（`Select`）
- [Checkbox.md](Checkbox.md) — 复选框（`Checkbox`）
- [Upload.md](Upload.md) — 点击/拖拽文件上传（`Upload`）
- [FieldLabel.md](FieldLabel.md) — 表单字段标签工具（`FieldLabel`, `renderFieldLabel`）

### 数据展示
- [Table.md](Table.md) — 数据表格家族（`Table`, `THead`, `TBody`, `TR`, `TH`, `TD`, `TableSub`, `TableChevron`）
- [DataTableRow.md](DataTableRow.md) — 整行可跳转表格行（`DataTableRow`）
- [MetricCard.md](MetricCard.md) — 核心指标卡片（`MetricCard`）
- [StatusBadge.md](StatusBadge.md) — 状态徽标（`StatusBadge`）
- [EmptyState.md](EmptyState.md) — 空状态占位（`EmptyState`）
- [Icon.md](Icon.md) — Lucide 图标统一封装（`Icon`, `MUI_ICON_STROKE`）
- [FileTypeIcon.md](FileTypeIcon.md) — 文件类型彩色图标（`FileTypeIcon`）

### 反馈与浮层
- [Notice.md](Notice.md) — 页面内持久提示横幅（`Notice`）
- [Toast.md](Toast.md) — 受控底部轻提示（`Toast`, `ToastViewport`）
- [EphemeralToast.md](EphemeralToast.md) — 自动消失一次性轻提示（`EphemeralToast`）
- [Modal.md](Modal.md) — 模态弹窗（`Modal`）
- [Drawer.md](Drawer.md) — 侧滑抽屉（`Drawer`）

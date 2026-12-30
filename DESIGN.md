# Fewori 设计系统视觉规范（DESIGN.md）

> **本文档是 Fewori 项目视觉与样式的唯一真相源（Single Source of Truth）。**
> 所有新页面、新组件、样式改造与 AI 生成界面，必须严格遵守本文档与 `components/fewori-ui/tokens.css`。

---

## 1. 唯一真相源与作用域（Single Source of Truth）

- **唯一真相源**：`components/fewori-ui/tokens.css`（所有语义 Token 均定义在 `.fewori-ui` 作用域内）与 `components/fewori-ui/components.css`。
- **根容器要求**：页面必须包裹在 `<FeworiUi>`（或使用已内置 `<FeworiUi>` 的 `MerchantShell` / `OpsShell` / `AccountShell`）之内，才能获得正确的 Token、字体与组件样式。
- **历史样式冻结（Legacy / Frozen）**：
  - `app/globals.css`（旧版墨绿/米白主题，包含 944 处历史硬编码 hex）**仅用于兼容未迁移的历史页面，严禁向其中新增规则或在新代码里引用其旧 Token（如 `--accent`、`--paper`、`--ink`）**。
  - `components/fewori-ui/legacy-in-mui.css`（历史类名视觉桥接层）**已冻结，严禁新增桥接规则**；新界面一律使用 `@/components/fewori-ui` 组件。

---

## 2. 颜色 Token（Colors）

所有值均直接取自 `components/fewori-ui/tokens.css`，禁止在 TSX 或新 CSS 中硬编码 hex / rgba。

### 2.1 背景与表面（Background & Surface）

| CSS 变量（别名） | 完整前缀变量 | 值 | 用途 |
|---|---|---|---|
| `--bg-page` | `--mui-bg-page` | `#ffffff` | 页面主画布背景 |
| `--bg-sidebar` | `--mui-bg-sidebar` | `#fbfcfd` | 侧边栏背景 |
| `--bg-surface` | `--mui-bg-surface` | `#ffffff` | 卡片、面板、弹窗等容器表面 |
| `--bg-input` | `--mui-bg-input` | `#fbfcfd` | 输入框、文本域、下拉触发器默认底色 |
| `--bg-hover` | `--mui-bg-hover` | `rgba(112, 115, 147, 0.06)` | 列表行、菜单项、幽灵按钮悬停底色 |
| `--bg-selected` | `--mui-bg-selected` | `rgba(112, 115, 147, 0.1)` | 导航选中、表格行选中、筛选芯片激活态 |
| `--bg-selected-hover` | `--mui-bg-selected-hover` | `rgba(112, 115, 147, 0.16)` | 选中态悬停底色 |
| `--bg-scrim` | `--mui-bg-scrim` | `rgba(112, 115, 147, 0.22)` | Modal / Drawer 遮罩层 |
| `--bg-inverted` | `--mui-bg-inverted` | `#1e1e2a` | Toast 等深色反转容器背景 |

### 2.2 边框（Border）

| CSS 变量 | 值 | 用途 |
|---|---|---|
| `--border-default` | `rgba(112, 115, 147, 0.1)` | 默认分割线、表格线、面板边框 |
| `--border-emphasized` | `rgba(112, 115, 147, 0.16)` | 强调边框、按钮次级边框 |
| `--border-input` | `rgba(112, 115, 147, 0.16)` | 表单控件默认边框 |
| `--border-input-hover` | `rgba(112, 115, 147, 0.22)` | 表单控件悬停边框 |
| `--border-focus` | `#707393` | 控件聚焦边框 |
| `--border-row-selected` | `#707393` | 表格选中行边框 |
| `--border-error` | `rgba(208, 50, 117, 0.22)` | 表单错误态默认边框 |
| `--border-error-focus` | `#d03275` | 表单错误态聚焦边框 |

### 2.3 文字（Text）

| CSS 变量 | 值 | 用途 |
|---|---|---|
| `--text-title` | `#1e1e2a` | 页面大标题、区块标题、关键数值 |
| `--text-default` | `#363644` | 默认正文、表单值、表格主字段 |
| `--text-secondary` | `#535461` | 次级正文、标签、表头 |
| `--text-tertiary` | `#70707d` | 辅助说明、时间戳、次要元信息 |
| `--text-placeholder` | `#9d9da8` | 输入框占位提示文本 |
| `--text-link` | `#465bd1` | 文本链接默认色 |
| `--text-link-hover` | `#3442a6` | 文本链接悬停色 |

### 2.4 品牌主色（Primary）

| CSS 变量 | 值 | 用途 |
|---|---|---|
| `--primary` | `#5266eb` | 主按钮填充、复选框勾选填充、主要交互强调 |
| `--primary-hover` | `#465bd1` | 主按钮悬停填充 |
| `--on-primary` | `#ffffff` | 主色底上的文字/图标 |
| `--on-primary-check` | `#ffffff` | 复选框主色底上的对勾 |
| `--primary-tint` | `rgba(82, 102, 235, 0.1)` | 主色浅底高亮（信息提示、轻高亮） |
| `--primary-tint-hover` | `rgba(82, 102, 235, 0.16)` | 主色浅底悬停态 |

### 2.5 语义与图标色（Semantic & Icon）

| CSS 变量 | 值 | 用途 |
|---|---|---|
| `--success-text` / `--success-icon` / `--success-bg` | `#036e43` / `#188554` / `rgba(24, 133, 84, 0.1)` | 成功状态（已通过、已收货、已到账） |
| `--warning-text` / `--warning-icon` / `--warning-bg` | `#a44200` / `#c45000` / `rgba(196, 80, 0, 0.1)` | 警告/待处理状态（审核中、待补件） |
| `--error-text` / `--error-icon` / `--error-bg` / `--error-bg-hover` | `#b0175f` / `#d03275` / `rgba(208, 50, 117, 0.1)` / `rgba(208, 50, 117, 0.16)` | 错误/危险操作（驳回、冻结、删除） |
| `--highlight-bg` | `rgba(0, 127, 149, 0.1)` | 特殊高亮徽标底色 |
| `--neutral-bg` | `rgba(112, 115, 147, 0.16)` | 中性状态徽标底色（草稿、已关闭） |
| `--icon-default` / `--icon-secondary` / `--icon-tertiary` / `--icon-emphasis` | `#363644` / `#70707d` / `#9d9da8` / `#1e1e2a` | 图标四级层级色 |
| `--toast-success-icon` / `--toast-error-icon` / `--toast-text` | `#188554` / `#d03275` / `#ffffff` | 深色 Toast 内图标与文字 |

---

## 3. 字体与排版（Typography）

- **字体栈**：`--font-family: "Inter Variable", "Noto Sans SC Variable", "PingFang SC", "Microsoft YaHei", sans-serif;`
  - 西文与数字使用 `@fontsource-variable/inter`（通过 `next/font/local` 加载），中文使用 `@fontsource-variable/noto-sans-sc`。
- **字重 Token**：
  - `--font-weight-title: 380`（大标题/指标数值轻量精致感）
  - `--font-weight-regular: 400`（默认正文）
  - `--font-weight-emphasis: 480`（强调文字、按钮、表头、字段标签）

| 层级 | 字号 Token | 字号值 | 行高 Token | 行高值 | 典型场景 |
|---|---|---|---|---|---|
| Hero | `--font-size-hero` | `34px` | `--line-height-hero` | `44px` | 营销/独立页主标题 |
| Title | `--font-size-title` | `28px` | `--line-height-title` | `36px` | `PageHeader` 页面标题、`MetricCard` 核心数值 |
| Section Num | `--font-size-section-num` | `19px` | `--line-height-section-num` | `28px` | 次级指标数值 |
| Section | `--font-size-section` | `17px` | `--line-height-section` | `28px` | 面板标题、弹窗标题 |
| Body | `--font-size-body` | `15px` | `--line-height-body` | `24px` | 默认正文、表单输入值 |
| Secondary | `--font-size-secondary` | `14px` | `--line-height-secondary` | `20px` | 按钮文字、表格内容、副标题 |
| Label | `--font-size-label` | `13px` | `--line-height-label` | `20px` | 字段标签、导航项、筛选芯片 |
| Tiny | `--font-size-tiny` | `12px` | `--line-height-tiny` | `20px` | 徽标、辅助提示、时间戳、表头 |

---

## 4. 间距、圆角、阴影与布局（Spacing, Radii, Shadows & Layout）

### 4.1 间距网格（4px 基准）

页面间距只用 4 的倍数。`--space-2`、`--space-6` 仍保留在 token 中，但不作为页面间距档位。

| Token | 值 | 常见用途 |
|---|---|---|
| `--space-2` | `2px` | 不作为页面间距档位 |
| `--space-4` | `4px` | 文字与图标间距、徽标内边距 |
| `--space-6` | `6px` | 不作为页面间距档位 |
| `--space-8` | `8px` | 同一组内部：标题与说明、字段标签与输入框；横向按钮组 |
| `--space-12` | `12px` | 紧凑列表项间距、面包屑下边距 |
| `--space-16` | `16px` | 卡片与卡片、不同组之间、表单字段之间；卡片上下内边距；手机页边距 |
| `--space-20` | `20px` | 卡片左右内边距、弹窗内边距 |
| `--space-24` | `24px` | 桌面页边距、页头到下方内容、标签页到下方内容 |
| `--space-32` | `32px` | 大区块留白，不作为页面主容器内边距 |
| `--space-40` / `--space-48` / `--space-56` / `--space-64` | `40px` / `48px` / `56px` / `64px` | 大区块留白、空状态上下留白、Toast 底部偏移 |

### 4.1.1 页面间距

适用范围：商家端、买家端、平台管理端和公开商品页。

三条原则：

1. **建立间距体系和层级。** 所有间距使用 4 的倍数。由外到内层层递减：桌面页边距 24px，卡片与卡片之间 16px，标题和说明文字之间 8px，文字和图标之间 4px。同一层级的内容必须用同一档间距。
2. **遵循亲密性原则。** 同一组内的标题和说明文字间距为 8px；不同组之间的间距为 16px。组内间距必须小于组间间距，让信息分组清楚。
3. **算清真实视觉间距。** 不要给每个元素单独留内边距，否则实际看到的间距会远大于设定值。必须把同一个空隙里的 margin、padding 和 gap 合并计算，而不是只看其中一个值。

#### 间距体系

| 层级 | 间距 | 用在哪里 |
|---|---|---|
| 页面 | `24px` | 桌面页边距，即主内容区到窗口或侧栏的距离 |
| 页面内的大区块 | `24px` | 页头到下方第一块内容；标签页到下方内容 |
| 卡片与卡片 | `16px` | 同一层级的卡片之间，包括左右并排和上下排列 |
| 不同组之间 | `16px` | 卡片内部，一组内容与下一组内容之间 |
| 同一组内部 | `8px` | 标题和它的说明文字；同一组里紧挨着的文字 |
| 文字和图标 | `4px` | 同一行里图标和旁边的文字 |

同一层级必须同一档。一页里卡片之间都是 16px，不能有的 12px、有的 24px。指标卡和普通卡片如果处在同一层级，也用 16px。

手机（宽度不超过 800px）页边距用 16px。

#### 亲密性

- 同一组：标题和说明文字之间 8px。字段标签和输入框属于同一组，也用 8px。
- 不同组：两组之间 16px。例如一个表单字段和下一字段，一组说明和下一组说明。
- 组内间距必须小于组间间距。不能出现标题和说明是 16px、两组之间却是 8px 的情况。
- 卡片和卡片是页面上的不同块，之间 16px。卡片内部如果还要再分组，组间仍是 16px，组内是 8px。

#### 真实视觉间距

间距以最终看到的空白为准。两个相邻内容之间，把它们中间所有的 margin、padding 和 gap 加在一起，总和才是这一处的间距。

不要给相邻的每个元素都单独留内边距。例如希望两块之间是 16px，如果上面一块有下内边距 16px，下面一块又有上内边距 16px，中间再加 16px 间隙，看起来会是 48px。

- 一段空白只由一侧负责。优先用父级的 gap，子元素不要再叠加同方向的 margin。
- 卡片内边距只负责内容和卡片边缘的距离，不拿来充当卡片和卡片之间的距离。
- 页头如果自己有下边距，内容区不要再加一段上边距。
- 验收时量两个可见边缘之间的像素，不看样式里单独写的某一个值。

#### 页面各处

| 位置 | 视觉间距 | 说明 |
|---|---|---|
| 桌面页边距 | `24px` | 主内容区四周 |
| 手机页边距 | `16px` | 宽度不超过 800px |
| 页头到下方第一块内容 | `24px` | 只算最终空白，页头和内容不要两边都留 |
| 标签页到下方内容 | `24px` | 与页头到内容同一层级 |
| 卡片与卡片 | `16px` | 量两张卡片外边缘之间的距离 |
| 卡片内容到卡片左右边缘 | `20px` | 卡片左右内边距 |
| 卡片内容到卡片上下边缘 | `16px` | 卡片上下内边距 |
| 卡片标题和标题下的说明 | `8px` | 同一组 |
| 卡片内不同组 | `16px` | 不同组之间 |
| 字段标签和输入框 | `8px` | 同一组 |
| 表单字段和下一字段 | `16px` | 不同组 |
| 横向相邻按钮 | `8px` | 同一组操作 |
| 纵向相邻按钮或折叠项 | `16px` | 上下排列的不同操作 |
| 文字和图标 | `4px` | 同一行 |

内容不能贴着卡片边缘。按钮、提示条、列表和表格都要算进卡片内边距里。

输入框、下拉框、文本域等输入型控件最短 240px。手机上如果可用宽度不足 240px，就占满可用宽度。这是宽度规则，不是间距档位。

### 4.2 圆角（Radius）

| Token | 值 | 适用元素 |
|---|---|---|
| `--radius-badge` | `4px` | `StatusBadge`、小标签 |
| `--radius-control` | `8px` | `Input`、`Textarea`、`Select`、下拉菜单、小卡片 |
| `--radius-card` | `12px` | `MetricCard`、`Panel`、`Notice`、`Modal` |
| `--radius-panel` | `24px` | 大型容器/弹窗/独立页卡片 |
| `--radius-pill` | `9999px` | `Button`（胶囊按钮）、`FilterChip` |

### 4.3 阴影（Shadows）

| Token | 值 | 适用元素 |
|---|---|---|
| `--shadow-card` | `0 0 2px #afb2ce8f, 0 1px 4px #0404341a` | 卡片、浮起按钮（`elevated`） |
| `--shadow-menu` | `0 1px 4px rgba(183, 187, 219, 0.14), 0 0 1px rgba(175, 178, 206, 0.9)` | `Menu`、`Select` 弹层 |
| `--shadow-modal` | `0 0 2px #afb2cea6, 0 0 3px #00000017, 0 12px 16px #00000003, 0 22px 28px #0000000a` | `Modal`、`Drawer`、`Toast` |

### 4.4 控件高度与布局宽度（Controls & Layout）

| Token | 值 | 说明 |
|---|---|---|
| `--control-height` | `40px` | 标准表单控件（Input / Select）高度 |
| `--control-padding-y` | `7px` | 控件纵向内边距 |
| `--sidebar-width` | `220px` | 桌面端侧边栏固定宽度 |
| `--topbar-height` | `48px` | 移动端顶栏高度 |
| `--drawer-width` | `280px` | 移动端侧边抽屉默认宽度 |
| `--content-width` | `968px` | 后台页面内容最大宽度 |

### 4.5 层级（Z-Index）

来自 `components/fewori-ui/components.css`：

| 层级 | z-index | 对应组件 |
|---|---|---|
| 顶栏 | `40` | 移动端 Topbar |
| 下拉浮层 | `50` | `DropdownMenu` / `Select` 面板 |
| 弹窗 / 通用抽屉 | `1000` | `Modal` / `Drawer` 遮罩与面板 |
| 移动端侧边栏遮罩 / 面板 | `1050` / `1060` | 响应式侧边导航抽屉 |
| 全局提示 | `1100` | `ToastViewport` |

---

## 5. 图标与动效规范（Iconography & Motion）

### 5.1 图标（`lucide-react` + `<Icon>`）

- 统一通过 `@/components/fewori-ui` 的 `<Icon icon={...} />` 渲染 `lucide-react` 图标，默认描边宽度 `MUI_ICON_STROKE = 2.25`（圆头圆角），禁止手写裸 SVG 替代标准业务图标。
- 语义尺寸映射（定义于 `components/fewori-ui/Icon.tsx`）：
  - `button`: `11px` | `sidebar`: `12px` | `badge`: `12px` | `buttonLg` / `iconButton` / `filter` / `close`: `13px` | 默认数值: `16px` | `empty`: `28px`。

### 5.2 动效与过渡（Motion & Transitions）

定义于 `components/fewori-ui/components.css` 与 `components/fewori-ui/presence.ts`：

- **缓动曲线**：
  - 进场：`--motion-ease-enter: cubic-bezier(0.2, 0.8, 0.2, 1)`
  - 离场：`--motion-ease-leave: cubic-bezier(0.4, 0, 1, 1)`
- **时长规范**：
  - 控件微交互（按钮/输入框 hover、focus）：`0.15s ease`（按压 transform `0.1s ease`）
  - 浮层弹板（Menu / Select `pop`）：进场 `180ms` / 离场 `120ms`（`MOTION_EXIT_MS.pop = 120`）
  - 模态框（`Modal`）：进场 `200ms` / 离场 `140ms`（`MOTION_EXIT_MS.modal = 140`）
  - 轻提示（`Toast`）：进场 `220ms` / 离场 `160ms`（`MOTION_EXIT_MS.toast = 160`）
  - 抽屉（`Drawer`）：进场 `280ms` / 离场 `200ms`（`MOTION_EXIT_MS.drawer = 200`）
  - 页面入场（`@keyframes mui-page-enter`）：`200ms var(--motion-ease-enter) backwards`
- **无障碍降级**：必须尊重 `prefers-reduced-motion: reduce`（`usePresence` 会将离场等待压缩至 `<= 100ms`）。

---

## 6. 硬红线（Do's & Don'ts）

### Do（必须遵守）
1. **组件优先**：凡是按钮、输入框、多行文本、下拉选择、复选框、表格、状态徽标、指标卡、提示条、弹窗、抽屉、空状态，一律从 `@/components/fewori-ui` 引入 React 组件。
2. **Token 优先**：自定义业务样式需要颜色、间距、圆角、阴影时，必须引用 `tokens.css` 的 CSS 变量（`var(--...)`）。
3. **布局类名优先**：使用 `components.css` 已有的布局工具类（如 `.mui-stack`、`.mui-panel`、`.mui-panel__head`、`.mui-panel__body`、`.mui-field-grid`、`.mui-row-actions`、`.mui-muted`、`.mui-tiny`）组织页面结构。
4. **合规验证**：修改任何 UI 文件后，必须运行 `npm run ds:check` 与 `npm run typecheck`，确保零新增违规。

### Don't（严格禁止）
1. **禁止写裸 HTML 控件**：禁止在 `app/**/*.tsx` 中直接写 `<button>`、`<input>`（`type="hidden"` 除外）、`<textarea>`、`<select>`、`<table>`，哪怕手动拼了 `className="mui-btn"` 或 `className="mui-input"` 也不允许。
2. **禁止内联样式**：禁止在 TSX 中使用 `style={{ ... }}` 编写间距、对齐、边框、圆角、字号或颜色。
3. **禁止硬编码色值**：禁止在 TSX 字符串或新 CSS 中出现 `#RRGGBB` / `#RGB` 字面量色值。
4. **禁止复用历史旧类名**：禁止在新代码中引入 `primary-button`、`quiet-button`、`platform-table`、`form-select` 等 `app/globals.css` 遗留类名。
5. **禁止修改冻结样式表**：禁止向 `app/globals.css` 或 `components/fewori-ui/legacy-in-mui.css` 追加新样式。

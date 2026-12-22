# Fewori 组件使用路由与组合规范（USAGE.md）

> **本文档告诉开发者与 AI Coding Agent：什么场景必须用哪个组件、不能用什么替代、如何组合出完整页面。**
> 开发具体组件前，请先查阅本文档定位组件，再按需打开对应的 `component-guides/<Name>.md`。

---

## 1. 引入规范

所有设计系统组件统一从 barrel 入口引入，**禁止深层路径引入**：

```tsx
// ✅ 正确
import { Button, ButtonLink, Input, Textarea, Select, Notice, PageHeader } from '@/components/fewori-ui';

// ❌ 禁止
import { Button } from '@/components/fewori-ui/Button';
```

> **Server / Client 边界提示**：`Button`、`ButtonLink`、`Input`、`Textarea`、`Checkbox`、`StatusBadge`、`MetricCard`、`Table` 家族、`Tabs`、`FilterChip`、`EmptyState`、`PageHeader`、`Notice`、`ErrorPages`、`Icon`、`FieldLabel`、`FeworiUi` 均为无状态组件，可直接在 Next.js Server Component 中使用；含交互浮层或状态管理的组件（`Select`、`Modal`、`Drawer`、`Menu` / `DropdownMenu`、`Toast`、`EphemeralToast`、`Sidebar` / `AppShell`、`Steps`、`Upload`、`DataTableRow`、`FileTypeIcon`）已声明 `'use client'`，可被 Server Component 导入并在客户端水合。

---

## 2. 全量 27 组件模块路由表

下表覆盖 `components/fewori-ui/index.ts` 导出的全部 27 个组件模块（按职能分组）：

### 2.1 布局与容器（Layout）

| 组件模块 | 导出符号 | 适用场景（When to Use） | 不适用场景（When NOT to Use） | 单组件指南 |
|---|---|---|---|---|
| **FeworiUi** | `FeworiUi` | 页面/布局根节点，提供 `.fewori-ui` Token 与字体作用域 | 已有 `MerchantShell` / `OpsShell` / `AccountShell` 包裹的子页面无需重复包裹 | [FeworiUi.md](component-guides/FeworiUi.md) |
| **Sidebar** | `Sidebar`, `AppShell` | 后台左侧固定导航栏与响应式中后台壳层 | 面向买家的独立商品页、结算页、登录页 | [Sidebar.md](component-guides/Sidebar.md) |
| **PageHeader** | `PageHeader` | 页面顶部主标题、副标题与右侧主操作按钮区 | 卡片/面板内部小标题（应使用 `.mui-panel__head`） | [PageHeader.md](component-guides/PageHeader.md) |
| **ErrorPages** | `NotFoundView`, `ForbiddenView` | 404 页面不存在、403 无权限访问整页兜底 | 列表无数据（应用 `EmptyState`）或表单校验报错（应用 `Notice`） | [ErrorPages.md](component-guides/ErrorPages.md) |

### 2.2 导航与切换（Navigation）

| 组件模块 | 导出符号 | 适用场景（When to Use） | 不适用场景（When NOT to Use） | 单组件指南 |
|---|---|---|---|---|
| **Tabs** | `Tabs` | 同级视图切换（如订单状态分组、资金明细分类） | 多步骤线性流程（应用 `Steps`）或页面级主导航（应用 `Sidebar`） | [Tabs.md](component-guides/Tabs.md) |
| **Steps** | `Steps` | 多步骤向导进度条与步骤切换（如 KYC 企业资料分步填报） | 并列平等的视图标签（应用 `Tabs`） | [Steps.md](component-guides/Steps.md) |
| **FilterChip** | `FilterChip` | 列表页轻量筛选条件开关或触发器 | 主操作提交（应用 `Button`）或只读状态展示（应用 `StatusBadge`） | [FilterChip.md](component-guides/FilterChip.md) |

### 2.3 操作与菜单（Action）

| 组件模块 | 导出符号 | 适用场景（When to Use） | 不适用场景（When NOT to Use） | 单组件指南 |
|---|---|---|---|---|
| **Button** | `Button`, `ButtonLink` | 所有点击操作、表单提交（`type="submit"`）、按钮样式路由跳转（`ButtonLink`） | 纯正文内文字超链接（应使用 `<Link className="mui-link">`） | [Button.md](component-guides/Button.md) |
| **Menu** | `Menu`, `MenuItem`, `MenuDivider`, `DropdownMenu` | 表格行更多操作、账号下拉菜单、次级操作收起 | 表单字段单选值选择（应用 `Select`） | [Menu.md](component-guides/Menu.md) |

### 2.4 表单输入（Form）

| 组件模块 | 导出符号 | 适用场景（When to Use） | 不适用场景（When NOT to Use） | 单组件指南 |
|---|---|---|---|---|
| **Input** | `Input` | 单行文本、数字、邮箱、密码、搜索、金额等表单输入 | 多行长文本（应用 `Textarea`）或隐藏表单字段（`<input type="hidden">`） | [Input.md](component-guides/Input.md) |
| **Textarea** | `Textarea` | 多行文本输入（商品描述、退货政策正文、提现备注、驳回原因） | 单行简短输入（应用 `Input`） | [Textarea.md](component-guides/Textarea.md) |
| **Select** | `Select` | 预设枚举值的单选下拉（运费计费方式、退货原因、商家筛选） | 少于 2 个互斥开关（应用 `Checkbox`）或操作命令列表（应用 `DropdownMenu`） | [Select.md](component-guides/Select.md) |
| **Checkbox** | `Checkbox` | 布尔勾选开关（设为默认模板、同意条款、列表多选） | 多选一枚举（应用 `Select`） | [Checkbox.md](component-guides/Checkbox.md) |
| **Upload** | `Upload` | 文件点击/拖拽上传（商品主图、KYC 资质证件），原生保留 `<input type="file">` 以支持表单提交 | 普通文本输入或仅展示已上传文件图标（图标应用 `FileTypeIcon`） | [Upload.md](component-guides/Upload.md) |
| **FieldLabel** | `FieldLabel`, `renderFieldLabel` | 自定义组合表单控件的统一样式标签（支持末尾 `*` 自动标红） | 已使用 `Input` / `Textarea` / `Select` 且直接传 `label` prop 的场景 | [FieldLabel.md](component-guides/FieldLabel.md) |

### 2.5 数据展示（Data Display）

| 组件模块 | 导出符号 | 适用场景（When to Use） | 不适用场景（When NOT to Use） | 单组件指南 |
|---|---|---|---|---|
| **Table** | `Table`, `THead`, `TBody`, `TR`, `TH`, `TD`, `TableSub`, `TableChevron` | 所有结构化数据列表（商品、订单、流水、提现、KYC 审核） | 键值对详情展示（应用 `.mui-kv` / `.mui-panel`） | [Table.md](component-guides/Table.md) |
| **DataTableRow** | `DataTableRow` | 整行可点击跳转且自动忽略内部按钮/链接点击的表格行 | 不可点击的静态行（直接用 `TR`） | [DataTableRow.md](component-guides/DataTableRow.md) |
| **MetricCard** | `MetricCard` | 核心业务 KPI 卡片（可提现余额、待结算金额、待审核数量） | 普通说明文本块（应用 `Notice` 或 `.mui-panel`） | [MetricCard.md](component-guides/MetricCard.md) |
| **StatusBadge** | `StatusBadge` | 实体状态标签（已上架、审核中、已驳回、已打款），必须含可读文字 | 可点击筛选器（应用 `FilterChip`）或整段提示语（应用 `Notice`） | [StatusBadge.md](component-guides/StatusBadge.md) |
| **EmptyState** | `EmptyState` | 列表、筛选结果、模块首次使用无数据时的占位与引导动作 | 404/403 整页错误（应用 `ErrorPages`） | [EmptyState.md](component-guides/EmptyState.md) |
| **Icon** | `Icon`, `MUI_ICON_STROKE` | 统一封装 `lucide-react` 图标，固定 2.25 描边与语义尺寸 | 文件扩展名彩色图标（应用 `FileTypeIcon`） | [Icon.md](component-guides/Icon.md) |
| **FileTypeIcon** | `FileTypeIcon` | 根据 MIME 或文件名展示 PDF / 图片 / 通用文档图标 | 普通 UI 交互图标（应用 `Icon`） | [FileTypeIcon.md](component-guides/FileTypeIcon.md) |

### 2.6 反馈与浮层（Feedback & Overlay）

| 组件模块 | 导出符号 | 适用场景（When to Use） | 不适用场景（When NOT to Use） | 单组件指南 |
|---|---|---|---|---|
| **Notice** | `Notice` | 页面内持久性的信息、成功、警告或错误横幅提示 | 短暂自动消失的操作反馈（应用 `EphemeralToast`） | [Notice.md](component-guides/Notice.md) |
| **Toast** | `Toast`, `ToastViewport` | 受控的底部居中轻提示条与定位视口 | 路由重定向后一次性自动消失的提示（应用 `EphemeralToast`） | [Toast.md](component-guides/Toast.md) |
| **EphemeralToast** | `EphemeralToast` | 操作完成后的自动消失轻提示（默认 3000ms），如“已保存” | 需要用户必须阅读并采取动作的阻断错误（应用 `Notice`） | [EphemeralToast.md](component-guides/EphemeralToast.md) |
| **Modal** | `Modal` | 二次确认弹窗（删除、驳回、冻结）、轻量表单弹窗 | 复杂多区块详情预览或移动端导航（应用 `Drawer`） | [Modal.md](component-guides/Modal.md) |
| **Drawer** | `Drawer` | 侧滑抽屉（侧边详情、移动端菜单、多字段筛选器） | 简短二次确认（应用 `Modal`） | [Drawer.md](component-guides/Drawer.md) |

---

## 3. 历史写法 → Fewori UI 替换对照表

在改造存量页面或审查 AI 生成代码时，按以下规则替换：

| 违规 / 历史写法 | 正确替换方案 | 说明 |
|---|---|---|
| `<button className="mui-btn mui-btn--primary" type="submit">保存</button>` | `<Button variant="primary" type="submit">保存</Button>` | 禁止裸 `<button>` 手拼 `mui-btn` |
| `<button className="primary-button" type="submit">更新</button>` | `<Button variant="primary" type="submit">更新</Button>` | 废弃 `globals.css` 旧按钮类名 |
| `<button className="quiet-button" type="button">取消</button>` | `<Button variant="ghost" type="button">取消</Button>` | 废弃 `quiet-button` |
| `<label className="mui-field"><span>名称</span><input className="mui-input" name="name" /></label>` | `<Input label="名称" name="name" />` | `Input` 内置 `.mui-field`、label、hint、error |
| `<label className="mui-field"><span>正文</span><textarea name="content" rows={7} /></label>` | `<Textarea label="正文" name="content" rows={7} />` | `Textarea` 统一高度、边框与错误态 |
| `<select className="mui-input" name="reason">...</select>` | `<Select label="原因" name="reason" options={[...]} />` | 统一浮层交互与键盘导航 |
| `<table className="mui-data-table">...</table>` | `<Table><THead>...</THead><TBody>...</TBody></Table>` | 统一表头、列对齐与选中态 |
| `<div style={{ display: 'flex', gap: 8, justifyContent: 'flex-end' }}>` | `<div className="mui-row-actions">` | 复用 `components.css` 标准动作条类 |
| `<div className="mui-row-actions" style={{ justifyContent: 'flex-start' }}>` | `<div className="mui-row-actions mui-row-actions--start">` | 禁止用内联样式覆盖对齐方向 |
| `<div className="mui-stack" style={{ gap: 16 }}>` | `<div className="mui-stack">` 或新增语义类使用 `var(--space-16)` | 禁止硬编码像素内联样式 |

---

## 4. Fewori 典型页面组合范式

### 4.1 列表与筛选页（如商品列表、订单列表、平台审核列表）

```tsx
<MerchantShell merchant={merchant} currentPath="/merchant/orders">
  <PageHeader
    title="订单管理"
    subtitle="查看并处理买家订单与发货状态"
    actions={<ButtonLink href="/merchant/products/new" variant="primary">新建商品</ButtonLink>}
  />
  <section className="mui-metrics">
    <MetricCard title="待发货" value={pendingCount} />
    <MetricCard title="近 30 天成交" value={gmvText} />
  </section>
  <section className="mui-panel">
    <div className="mui-panel__body">
      {rows.length === 0 ? (
        <EmptyState title="暂无订单" description="发布商品后，买家下单会展示在这里。" />
      ) : (
        <Table>
          <THead>
            <TR><TH>订单号</TH><TH>状态</TH><TH>金额</TH><TH /></TR>
          </THead>
          <TBody>
            {rows.map(row => (
              <DataTableRow key={row.id} href={`/merchant/orders/${row.id}`}>
                <TD>{row.orderNo}</TD>
                <TD><StatusBadge tone="success">已支付</StatusBadge></TD>
                <TD amount>{row.amountText}</TD>
                <TD><TableChevron /></TD>
              </DataTableRow>
            ))}
          </TBody>
        </Table>
      )}
    </div>
  </section>
</MerchantShell>
```

### 4.2 详情与编辑表单页（如提现申请、运费模板、商品编辑）

```tsx
<PageHeader title="申请提现" subtitle="按当前可提现余额发起模拟打款申请" />
{error ? <Notice tone="error">{error}</Notice> : null}
{saved ? <Notice tone="success">已保存。</Notice> : null}
<section className="mui-panel">
  <div className="mui-panel__head"><h2>填写收款信息</h2></div>
  <div className="mui-panel__body">
    <form action={submitAction} className="mui-stack">
      <div className="mui-field-grid">
        <Input label="收款银行 *" name="bankName" required placeholder="例如：中国工商银行" />
        <Input label="开户人 *" name="bankAccountHolder" required />
      </div>
      <Textarea label="备注（选填）" name="merchantNote" rows={4} />
      <div className="mui-row-actions mui-row-actions--start">
        <ButtonLink href="/merchant/finance" variant="secondary">取消</ButtonLink>
        <Button variant="primary" type="submit">提交申请</Button>
      </div>
    </form>
  </div>
</section>
```

### 4.3 二次确认弹窗流（删除模板、驳回审核、冻结资金）

- 触发按钮使用 `<Button variant="danger">` 或 `<Button variant="secondary">`。
- 弹层使用 `<Modal open={open} onClose={...} size="sm" title="..." footer={...}>`。
- `footer` 内统一放置取消（`variant="secondary"`）与确认（`variant="danger"` 或 `variant="primary"`）按钮，提交态传 `loading={pending}`。

### 4.4 空态、加载态与异常态

- **空态**：使用 `<EmptyState title="..." description="..." action={<ButtonLink ... />} />`。
- **提交加载态**：按钮直接传 `loading={isPending}`，禁止为普通只读服务端页面臆造骨架屏。
- **页面内报错**：使用 `<Notice tone="error">`；字段级报错使用 `Input` / `Textarea` / `Select` 的 `error` prop。
- **404 / 403**：使用 `<NotFoundView />` / `<ForbiddenView />`。

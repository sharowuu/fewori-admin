# PageHeader

## 适用场景 / 不适用场景
- **适用**：每个后台页面的顶部标题区域，统一 28px 标题字号、副标题与右侧主操作按钮排布。
- **不适用**：面板/卡片内部二级标题（使用 `.mui-panel__head`）。

## 引入方式
```tsx
import { PageHeader } from '@/components/morrow-ui';
```

## Props 表
| Prop | 类型 | 默认值 | 说明 |
|---|---|---|---|
| `title` | `ReactNode` | 必填 | 页面主标题（渲染为 `<h1>`） |
| `subtitle` | `ReactNode` | — | 标题下方一句话说明 |
| `actions` | `ReactNode` | — | 右侧操作按钮区（推荐放 `Button` / `ButtonLink`） |
| `className` | `string` | — | 附加类名 |

## 最小可运行示例
```tsx
import { PageHeader, ButtonLink } from '@/components/morrow-ui';

<PageHeader
  title="运费与售后政策"
  subtitle="维护商品发布时可选的运费模板与退货政策。"
  actions={<ButtonLink href="/merchant/products" variant="secondary">返回商品</ButtonLink>}
/>
```

## Do / Don't
- **Do**：每个页面只放 1 个 `PageHeader` 作为一级标题。
- **Don't**：禁止手写 `<div className="page-header"><h1>...</h1></div>`。

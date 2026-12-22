# NotFoundView / ForbiddenView

## 适用场景 / 不适用场景
- **适用**：404 资源不存在、403 无权访问（如商家访问他人订单/商品）的整页标准兜底视图。
- **不适用**：列表为空（使用 `EmptyState`）；表单提交错误（使用 `Notice`）。

## 引入方式
```tsx
import { NotFoundView, ForbiddenView } from '@/components/fewori-ui';
```

## Props 表（`ErrorPageProps`）
| Prop | 类型 | 默认值（404 / 403） | 说明 |
|---|---|---|---|
| `code` | `string` | `'404'` / `'403'` | 状态码 |
| `title` | `ReactNode` | `'页面不存在'` / `'没有访问权限'` | 主标题 |
| `description` | `ReactNode` | 内置默认文案 | 说明文案 |
| `actionHref` | `string` | `'/'` | 返回按钮链接 |
| `actionLabel` | `ReactNode` | `'返回首页'` | 返回按钮文案 |

## 最小可运行示例
```tsx
import { ForbiddenView } from '@/components/fewori-ui';

<ForbiddenView
  title="无法查看该商品"
  description="你只能管理自己店铺下的商品。"
  actionHref="/merchant/products"
  actionLabel="返回商品列表"
/>
```

## Do / Don't
- **Do**：提供精准的 `actionHref` 让用户回到所属身份的工作台。
- **Don't**：禁止直接返回无样式纯文本 `<div>Not Found</div>`。

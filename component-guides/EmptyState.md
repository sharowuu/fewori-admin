# EmptyState

## 适用场景 / 不适用场景
- **适用**：表格/列表暂无数据、搜索筛选无结果、商家尚未配置运费模板或退货政策时的占位引导。
- **不适用**：404/403 整页错误（使用 `NotFoundView` / `ForbiddenView`）。

## 引入方式
```tsx
import { EmptyState } from '@/components/fewori-ui';
```

## Props 表
| Prop | 类型 | 默认值 | 说明 |
|---|---|---|---|
| `title` | `ReactNode` | 必填 | 空状态主标题 |
| `description` | `ReactNode` | — | 原因说明或下一步引导 |
| `icon` | `LucideIcon` | — | 可选 28px 图标 |
| `action` | `ReactNode` | — | 可选主操作按钮（如 `<ButtonLink variant="primary">`） |
| `className` | `string` | — | 附加类名 |

## 最小可运行示例
```tsx
import { Inbox } from 'lucide-react';
import { EmptyState, ButtonLink } from '@/components/fewori-ui';

<EmptyState
  icon={Inbox}
  title="还没有运费模板"
  description="先在下方新建一个运费模板，再在发布商品时选择它。"
  action={<ButtonLink href="/merchant/products/new" variant="primary">去发布商品</ButtonLink>}
/>
```

## Do / Don't
- **Do**：尽量给出下一步行动指引，减少用户死胡同感。
- **Don't**：禁止只渲染一行孤零零的 `<p>暂无数据</p>`。

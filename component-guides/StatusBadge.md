# StatusBadge

## 适用场景 / 不适用场景
- **适用**：展示订单、商品、KYC、提现、打款等实体的当前状态标签。
- **不适用**：可点击筛选开关（使用 `FilterChip`）；整句提示横幅（使用 `Notice`）。

## 引入方式
```tsx
import { StatusBadge } from '@/components/fewori-ui';
```

## Props 表
| Prop | 类型 | 默认值 | 说明 |
|---|---|---|---|
| `children` | `ReactNode` | 必填 | **必须包含可读状态文字**（禁止纯圆点无文字） |
| `tone` | `'success' | 'warning' | 'pending' | 'error' | 'neutral' | 'highlight'` | `'neutral'` | 语义色调 |
| `icon` | `LucideIcon` | — | 可选前置 12px 图标 |
| `className` | `string` | — | 附加类名 |

## 最小可运行示例
```tsx
import { StatusBadge } from '@/components/fewori-ui';

<StatusBadge tone="success">已通过</StatusBadge>
<StatusBadge tone="warning">审核中</StatusBadge>
<StatusBadge tone="error">已驳回</StatusBadge>
```

## Do / Don't
- **Do**：始终按语义映射 `tone`（成功=green、待审/警告=amber、驳回/冻结=rose、草稿=neutral）。
- **Don't**：禁止硬编码色值自定义徽标背景色或省略文字只放色点。

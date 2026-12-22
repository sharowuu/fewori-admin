# Tabs

## 适用场景 / 不适用场景
- **适用**：同一页面内的同级视图或状态分组切换（如全部 / 待发货 / 已完成）。
- **不适用**：有先后依赖关系的多步骤填报（使用 `Steps`）。

## 引入方式
```tsx
import { Tabs } from '@/components/morrow-ui';
```

## Props 表
| Prop | 类型 | 默认值 | 说明 |
|---|---|---|---|
| `items` | `Array<{ id: string; label: ReactNode; count?: number | string; disabled?: boolean }>` | 必填 | 标签项列表 |
| `value` | `string` | 必填 | 当前激活项 `id` |
| `onChange` | `(id: string) => void` | — | 切换回调 |
| `className` | `string` | — | 附加类名 |

## 最小可运行示例
```tsx
import { Tabs } from '@/components/morrow-ui';

<Tabs
  value="pending"
  onChange={setTab}
  items={[
    { id: 'all', label: '全部', count: 24 },
    { id: 'pending', label: '待审核', count: 5 },
    { id: 'approved', label: '已通过', count: 19 }
  ]}
/>
```

## Do / Don't
- **Do**：标签文案保持 2–5 个字，可选附带 `count`。
- **Don't**：禁止把超过 6 个标签塞进同一排而不做筛选收拢。

# FilterChip

## 适用场景 / 不适用场景
- **适用**：列表工具栏上的轻量筛选开关或下拉筛选触发器（如按状态、时间、商家筛选）。
- **不适用**：主操作按钮（使用 `Button`）或静态状态标签（使用 `StatusBadge`）。

## 引入方式
```tsx
import { FilterChip } from '@/components/fewori-ui';
```

## Props 表（继承 `ButtonHTMLAttributes<HTMLButtonElement>`）
| Prop | 类型 | 默认值 | 说明 |
|---|---|---|---|
| `children` | `ReactNode` | 必填 | 筛选标签内容 |
| `active` | `boolean` | `false` | 是否处于已筛选激活态 |
| `icon` | `LucideIcon` | — | 前置 13px 图标 |
| `showChevron` | `boolean` | `true` | 是否展示右侧下拉箭头 |

## 最小可运行示例
```tsx
import { Filter } from 'lucide-react';
import { FilterChip } from '@/components/fewori-ui';

<FilterChip icon={Filter} active={status === 'pending'} onClick={toggleFilter}>
  状态：待审核
</FilterChip>
```

## Do / Don't
- **Do**：激活态时在文案中直接体现已选条件（如“状态：待审核”）。
- **Don't**：禁止把 `FilterChip` 当作表单提交按钮使用。

# Icon

## 适用场景 / 不适用场景
- **适用**：所有 UI 交互图标，统一封装 `lucide-react`，固定 `MUI_ICON_STROKE = 2.25` 描边与语义尺寸映射。
- **不适用**：PDF/图片/文档等彩色文件类型图标（使用 `FileTypeIcon`）。

## 引入方式
```tsx
import { Icon, MUI_ICON_STROKE } from '@/components/fewori-ui';
```

## Props 表（继承 `Omit<LucideProps, 'size' | 'strokeWidth'>`）
| Prop | 类型 | 默认值 | 说明 |
|---|---|---|---|
| `icon` | `LucideIcon` | 必填 | `lucide-react` 图标组件 |
| `size` | `number | 'sidebar' | 'button' | 'buttonLg' | 'iconButton' | 'filter' | 'badge' | 'empty' | 'close'` | `16` | 语义尺寸（`button=11`, `sidebar/badge=12`, `buttonLg/iconButton/filter/close=13`, `empty=28`） |
| `strokeWidth` | `number` | `2.25` | 描边宽度（建议保持默认） |
| `label` | `string` | — | 非装饰性图标传无障碍标签；省略时自动 `aria-hidden` |

## 最小可运行示例
```tsx
import { ShieldCheck } from 'lucide-react';
import { Icon } from '@/components/fewori-ui';

<Icon icon={ShieldCheck} size="badge" />
```

## Do / Don't
- **Do**：优先使用语义 `size` 关键字而非随意写像素值。
- **Don't**：禁止直接手写裸 `<svg>` 替代标准 `lucide-react` 图标。

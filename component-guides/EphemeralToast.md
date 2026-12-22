# EphemeralToast

## 适用场景 / 不适用场景
- **适用**：Server Action 重定向后通过 URL query（如 `?saved=1`）挂载的一次性自动消失轻提示。
- **不适用**：需要持续可见的警告或错误提示（使用 `Notice`）。

## 引入方式
```tsx
import { EphemeralToast } from '@/components/morrow-ui'; // 'use client'
```

## Props 表
| Prop | 类型 | 默认值 | 说明 |
|---|---|---|---|
| `message` | `string` | 必填 | 提示文案 |
| `tone` | `'success' | 'error' | 'info'` | `'success'` | 提示类型 |
| `durationMs` | `number` | `3000` | 自动消失时长（毫秒） |

## 最小可运行示例
```tsx
import { EphemeralToast } from '@/components/morrow-ui';

{searchParams?.saved ? <EphemeralToast message="运费模板已保存" tone="success" /> : null}
```

## Do / Don't
- **Do**：配合重定向 query 给出轻量的保存成功反馈。
- **Don't**：禁止用它承载关键报错（用户可能来不及看完就消失）。

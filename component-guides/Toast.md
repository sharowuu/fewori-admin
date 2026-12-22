# Toast / ToastViewport

## 适用场景 / 不适用场景
- **适用**：受控的底部居中轻提示条（如客户端异步操作反馈队列）。
- **不适用**：一次性自动消失的页面跳转后反馈（优先使用 `EphemeralToast`）；需要用户处理的阻断错误（使用 `Notice`）。

## 引入方式
```tsx
import { Toast, ToastViewport } from '@/components/morrow-ui'; // 'use client'
```

## Props 表
| Prop | 类型 | 默认值 | 说明 |
|---|---|---|---|
| `children` | `ReactNode` | 必填 | 简短提示文案 |
| `tone` | `'success' | 'error' | 'info'` | `'info'` | 图标与语义色 |
| `onClose` | `() => void` | — | 传入时展示关闭按钮 |
| `motion` | `'open' | 'closed'` | — | 进出场动效状态 |

## 最小可运行示例
```tsx
import { Toast, ToastViewport } from '@/components/morrow-ui';

<ToastViewport>
  <Toast tone="success" motion="open" onClose={() => setOpen(false)}>
    物流单号已复制到剪贴板
  </Toast>
</ToastViewport>
```

## Do / Don't
- **Do**：始终将 `Toast` 放入 `ToastViewport` 中统一居中定位（`z-index: 1100`）。
- **Don't**：禁止在 Toast 中放长段文字或复杂交互表单。

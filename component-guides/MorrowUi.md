# MorrowUi

## 适用场景 / 不适用场景
- **适用**：包裹页面或 Layout 根节点，挂载 `.morrow-ui` 语义 Token、Inter + Noto Sans SC 字体与组件样式表。
- **不适用**：已在 `MerchantShell` / `OpsShell` / `AccountShell` 内部的页面无需重复包裹。

## 引入方式
```tsx
import { MorrowUi } from '@/components/morrow-ui';
```

## Props 表
| Prop | 类型 | 默认值 | 说明 |
|---|---|---|---|
| `children` | `ReactNode` | 必填 | 页面内容 |
| `className` | `string` | — | 附加类名（如 `mui-app-root`） |
| `as` | `'div' | 'section' | 'main'` | `'div'` | 根标签类型 |

## 最小可运行示例
```tsx
import { MorrowUi } from '@/components/morrow-ui';

export default function PublicCheckoutLayout({ children }: { children: React.ReactNode }) {
  return <MorrowUi as="div">{children}</MorrowUi>;
}
```

## Do / Don't
- **Do**：确保所有使用 Morrow UI 组件的路由都处于 `<MorrowUi>` 作用域内。
- **Don't**：禁止修改 `app/layout.tsx` 的全局 `body` 来强行覆盖历史页面。

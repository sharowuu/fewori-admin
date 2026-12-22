# Notice

## 适用场景 / 不适用场景
- **适用**：页面内持久展示的提示横幅（保存成功、表单提交错误、KYC 审核未通过警告、沙箱模式提示）。
- **不适用**：3 秒自动消失的轻量操作反馈（使用 `EphemeralToast`）。

## 引入方式
```tsx
import { Notice } from '@/components/fewori-ui';
```

## Props 表
| Prop | 类型 | 默认值 | 说明 |
|---|---|---|---|
| `children` | `ReactNode` | 必填 | 提示正文 |
| `tone` | `'info' | 'warning' | 'error' | 'success'` | `'info'` | 语义色调（自动配对应图标与底色） |
| `role` | `HTMLAttributes<HTMLDivElement>['role']` | — | 可覆写无障碍角色（错误态默认 `alert`） |
| `aria-label` | `string` | — | 可选区域标签 |
| `className` | `string` | — | 附加类名 |

## 最小可运行示例
```tsx
import { Notice } from '@/components/fewori-ui';

<Notice tone="warning">
  当前处于本地模拟模式，余额和打款均为测试数据，不会发起真实银行转账。
</Notice>
```

## Do / Don't
- **Do**：把阻断操作的错误原因直接通过 `<Notice tone="error">` 展示在表单顶部。
- **Don't**：禁止用自定义背景色 `<div style={{ background: ... }}>` 拼提示条。

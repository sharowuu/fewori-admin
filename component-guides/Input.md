# Input

## 适用场景 / 不适用场景
- **适用**：单行文本、数字、金额、邮箱、手机号、密码、搜索框等所有单行输入。
- **不适用**：多行长文本（使用 `Textarea`）；表单隐藏域（`<input type="hidden">` 可直接保留原生标签）。

## 引入方式
```tsx
import { Input } from '@/components/morrow-ui';
```

## Props 表（继承 `InputHTMLAttributes<HTMLInputElement>`）
| Prop | 类型 | 默认值 | 说明 |
|---|---|---|---|
| `label` | `ReactNode` | — | 字段标签；字符串末尾带 `*` 会自动渲染红色必填星号 |
| `hint` | `ReactNode` | — | 输入框下方的辅助说明 |
| `error` | `ReactNode` | — | 校验错误文案；传入时自动切换错误边框与 `aria-invalid` |
| `className` | `string` | — | 附加到外层 `.mui-field` 或控件的类名 |
| `id` | `string` | `rest.name` | 关联 label 与 input 的 `id` |

## 最小可运行示例
```tsx
import { Input } from '@/components/morrow-ui';

<Input
  label="提现金额（CNY）*"
  name="amount"
  type="number"
  inputMode="decimal"
  min={10}
  step="0.01"
  required
  placeholder="最低 10.00"
  hint="当前手续费 ¥0.00，模拟打款将按申请金额入账。"
/>
```

## Do / Don't
- **Do**：优先把 `label`、`hint`、`error` 交给 `Input` 统一渲染，保持表单节奏一致。
- **Don't**：禁止手写 `<label className="mui-field"><input className="mui-input" /></label>` 或无类名的裸 `<input>`。

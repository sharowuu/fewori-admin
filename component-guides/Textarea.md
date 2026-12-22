# Textarea

## 适用场景 / 不适用场景
- **适用**：多行文本输入（商品简短描述、退货/退款政策正文、提现备注、审核驳回说明、企业经营地址）。
- **不适用**：单行简短字段（使用 `Input`）。

## 引入方式
```tsx
import { Textarea } from '@/components/morrow-ui';
```

## Props 表（继承 `TextareaHTMLAttributes<HTMLTextAreaElement>`）
| Prop | 类型 | 默认值 | 说明 |
|---|---|---|---|
| `label` | `ReactNode` | — | 字段标签；末尾 `*` 自动渲染必填标记 |
| `hint` | `ReactNode` | — | 底部辅助说明 |
| `error` | `ReactNode` | — | 错误信息与错误态边框 |
| `rows` | `number` | 浏览器默认 | 建议显式指定（如 `3`、`4`、`7`） |

## 最小可运行示例
```tsx
import { Textarea } from '@/components/morrow-ui';

<Textarea
  label="退货政策正文 *"
  name="content"
  rows={7}
  required
  minLength={10}
  maxLength={10000}
  placeholder="说明可退货条件、商品状态、退款方式和运费承担方式。"
/>
```

## Do / Don't
- **Do**：始终通过 `Textarea` 统一圆角（`--radius-control`）、边框与聚焦态。
- **Don't**：禁止给裸 `<textarea>` 套 `className="mui-input"` 或裸写无样式 `<textarea>`。

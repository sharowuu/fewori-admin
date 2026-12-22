# FieldLabel / renderFieldLabel

## 适用场景 / 不适用场景
- **适用**：自定义复合控件（如多选地区组件、日期区间）需要与 `Input` 保持一致的标签样式和末尾 `*` 标红逻辑。
- **不适用**：使用 `Input` / `Textarea` / `Select` 时直接传 `label` prop 即可，无需手动套 `FieldLabel`。

## 引入方式
```tsx
import { FieldLabel, renderFieldLabel } from '@/components/fewori-ui';
```

## Props 表
| 符号 | 签名 | 说明 |
|---|---|---|
| `FieldLabel` | `{ children: ReactNode; className?: string }` | 渲染 `.mui-field__label`，末尾 `*` 自动转为红色必填标记 |
| `renderFieldLabel` | `(label: ReactNode) => ReactNode` | 纯函数工具，供自定义表单组件内部调用 |

## 最小可运行示例
```tsx
import { FieldLabel } from '@/components/fewori-ui';

<div className="mui-field">
  <FieldLabel>主要销售国家/地区 *</FieldLabel>
  {/* 自定义复合输入 */}
</div>
```

## Do / Don't
- **Do**：必填字段标签统一在文案末尾写 `*`，交给 `FieldLabel` 自动渲染红色星号。
- **Don't**：禁止手动内联 `<span style={{ color: 'red' }}>*</span>`。

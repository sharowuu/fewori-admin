# Checkbox

## 适用场景 / 不适用场景
- **适用**：单个布尔选项（如“设为默认运费模板”“我已核对信息”）或列表批量勾选。
- **不适用**：多选一枚举（使用 `Select`）。

## 引入方式
```tsx
import { Checkbox } from '@/components/morrow-ui';
```

## Props 表（继承 `Omit<InputHTMLAttributes<HTMLInputElement>, 'type'>`）
| Prop | 类型 | 默认值 | 说明 |
|---|---|---|---|
| `label` | `ReactNode` | 必填 | 复选框右侧可读标签 |
| `name` / `value` | `string` | — | 表单提交字段名与值 |
| `defaultChecked` / `checked` | `boolean` | — | 勾选状态 |

## 最小可运行示例
```tsx
import { Checkbox } from '@/components/morrow-ui';

<Checkbox name="isDefault" value="1" label="设为默认运费模板" defaultChecked={false} />
```

## Do / Don't
- **Do**：始终提供清晰可读的 `label`。
- **Don't**：禁止手写裸 `<input type="checkbox">`。

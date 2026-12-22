# Select

## 适用场景 / 不适用场景
- **适用**：从固定选项枚举中单选一项（如运费计费方式、退货原因、平台商家筛选）。
- **不适用**：布尔开关（使用 `Checkbox`）；动作命令菜单（使用 `DropdownMenu`）。

## 引入方式
```tsx
import { Select } from '@/components/morrow-ui'; // 'use client' 组件，可被 Server Component 直接导入
```

## Props 表（继承 `SelectHTMLAttributes<HTMLSelectElement>`）
| Prop | 类型 | 默认值 | 说明 |
|---|---|---|---|
| `options` | `Array<{ value: string; label: string; disabled?: boolean }>` | 必填 | 选项数组 |
| `label` | `ReactNode` | — | 字段标签 |
| `hint` | `ReactNode` | — | 辅助说明 |
| `error` | `ReactNode` | — | 错误信息 |
| `placeholder` | `string` | — | 未选值时的占位文案 |
| `value` / `defaultValue` | `string` | — | 受控 / 非受控值（兼容 Server Action 表单提交 `name`） |

## 最小可运行示例
```tsx
import { Select } from '@/components/morrow-ui';

<Select
  label="运费计费方式"
  name="rateType"
  defaultValue="free_over"
  options={[
    { value: 'free', label: '包邮' },
    { value: 'flat', label: '固定运费' },
    { value: 'free_over', label: '满额包邮' }
  ]}
/>
```

## Do / Don't
- **Do**：所有下拉单选均使用 `Select`，自动获得键盘导航、无障碍属性与统一弹层动效。
- **Don't**：禁止使用裸 `<select className="mui-input">` 或历史 `app/form-select.tsx`。

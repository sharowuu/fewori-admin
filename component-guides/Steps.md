# Steps

## 适用场景 / 不适用场景
- **适用**：线性多步骤填写流程（如商家 KYC 企业资料、受益人、资质证件、确认提交 4 步向导）。
- **不适用**：并列无顺序关系的页面切换（使用 `Tabs`）。

## 引入方式
```tsx
import { Steps } from '@/components/fewori-ui'; // 'use client'
```

## Props 表
| Prop | 类型 | 默认值 | 说明 |
|---|---|---|---|
| `items` | `Array<{ id: string; label: ReactNode; description?: ReactNode; disabled?: boolean }>` | 必填 | 步骤列表 |
| `value` | `string` | 必填 | 当前步骤 `id` |
| `onChange` | `(id: string) => void` | — | 点击切换步骤回调 |
| `className` | `string` | — | 附加类名 |

## 最小可运行示例
```tsx
import { Steps } from '@/components/fewori-ui';

<Steps
  value="docs"
  onChange={setStep}
  items={[
    { id: 'profile', label: '企业信息' },
    { id: 'people', label: '法定代表人与受益人' },
    { id: 'docs', label: '资质材料' },
    { id: 'submit', label: '核对并提交' }
  ]}
/>
```

## Do / Don't
- **Do**：未解锁步骤标记 `disabled: true`。
- **Don't**：禁止用普通按钮手动拼步骤条。

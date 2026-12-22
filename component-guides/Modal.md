# Modal

## 适用场景 / 不适用场景
- **适用**：破坏性操作二次确认（删除运费模板、驳回商品审核、冻结资金）以及轻量弹窗表单。内置焦点锁定、ESC 关闭与进出场动效。
- **不适用**：需要大面积纵向滚动的多区块详情（使用 `Drawer` 或独立详情页）。

## 引入方式
```tsx
import { Modal } from '@/components/fewori-ui'; // 'use client'
```

## Props 表
| Prop | 类型 | 默认值 | 说明 |
|---|---|---|---|
| `open` | `boolean` | 必填 | 是否打开 |
| `onClose` | `() => void` | 必填 | 关闭回调 |
| `title` | `ReactNode` | — | 弹窗标题 |
| `children` | `ReactNode` | 必填 | 弹窗主体内容 |
| `footer` | `ReactNode` | — | 底部操作按钮区 |
| `size` | `'sm' | 'md' | 'lg'` | `'md'` | 弹窗宽度规格 |
| `closeOnScrim` | `boolean` | `true` | 点击遮罩是否关闭 |

## 最小可运行示例
```tsx
import { Modal, Button } from '@/components/fewori-ui';

<Modal
  open={open}
  onClose={() => setOpen(false)}
  size="sm"
  title="确认删除运费模板"
  footer={
    <div className="mui-row-actions">
      <Button variant="secondary" onClick={() => setOpen(false)}>取消</Button>
      <Button variant="danger" onClick={handleDelete}>确认删除</Button>
    </div>
  }
>
  <p className="mui-muted">删除后无法恢复，已被商品引用的模板不支持删除。</p>
</Modal>
```

## Do / Don't
- **Do**：确认弹窗统一用 `size="sm"`，取消在左、确认在右。
- **Don't**：禁止使用浏览器原生 `window.confirm` 或手写 `position: fixed` 遮罩。

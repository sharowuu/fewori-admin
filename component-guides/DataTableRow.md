# DataTableRow

## 适用场景 / 不适用场景
- **适用**：表格行整行可点击跳转详情页，同时支持键盘 Enter/Space、Cmd/Ctrl 新标签打开，并自动忽略行内按钮/链接/输入框的点击事件。
- **不适用**：无跳转目标的静态表格行（直接使用 `TR`）。

## 引入方式
```tsx
import { DataTableRow } from '@/components/fewori-ui'; // 'use client'
```

## Props 表
| Prop | 类型 | 默认值 | 说明 |
|---|---|---|---|
| `href` | `string` | 必填 | 整行点击跳转地址 |
| `children` | `ReactNode` | 必填 | `<TD>` 单元格列表 |
| `className` | `string` | — | 附加类名 |

## 最小可运行示例
```tsx
import { DataTableRow, TD, TableChevron } from '@/components/fewori-ui';

<DataTableRow href="/merchant/orders/ord_1001">
  <TD>ORD-20261222-01</TD>
  <TD amount>¥268.00</TD>
  <TD><TableChevron /></TD>
</DataTableRow>
```

## Do / Don't
- **Do**：行内非跳转元素若需阻止冒泡，加上 `data-row-ignore-click` 属性。
- **Don't**：禁止在 `<tr>` 上手写 `onClick={() => router.push(...)}` 导致与行内按钮冲突。

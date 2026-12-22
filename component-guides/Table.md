# Table（含 THead / TBody / TR / TH / TD / TableSub / TableChevron）

## 适用场景 / 不适用场景
- **适用**：所有结构化列表页（商品列表、订单列表、资金流水、提现记录、KYC 审核队列）。
- **不适用**：少量键值对详情展示（使用 `.mui-panel` 内的列表/信息行）。

## 引入方式
```tsx
import { Table, THead, TBody, TR, TH, TD, TableSub, TableChevron } from '@/components/morrow-ui';
```

## Props 表
| 组件 | Props | 说明 |
|---|---|---|
| `Table` | `{ children: ReactNode; className?: string }` | 外层自带横向滚动容器与标准表格样式 |
| `THead` / `TBody` | `{ children: ReactNode }` | 表头与表体 |
| `TR` | `{ children: ReactNode; selected?: boolean; className?: string; href?: string; onClick?: ... }` | 表格行；`selected` 高亮边框 |
| `TH` | `ThHTMLAttributes<HTMLTableCellElement>` | 表头单元格 |
| `TD` | `TdHTMLAttributes<HTMLTableCellElement> & { secondary?: boolean; amount?: boolean }` | `secondary` 次级色；`amount` 等宽数字右对齐 |
| `TableSub` | `{ children: ReactNode }` | 主单元格下方的次级副文案 |
| `TableChevron` | `{ label?: string }`（默认 `'进入详情'`） | 行末右箭头指示器 |

## 最小可运行示例
```tsx
import { Table, THead, TBody, TR, TH, TD, TableSub, TableChevron, StatusBadge } from '@/components/morrow-ui';

<Table>
  <THead>
    <TR>
      <TH>商品</TH>
      <TH>状态</TH>
      <TH>售价</TH>
      <TH />
    </TR>
  </THead>
  <TBody>
    <TR>
      <TD>手冲咖啡礼盒<TableSub>SKU: CF-001</TableSub></TD>
      <TD><StatusBadge tone="success">已上架</StatusBadge></TD>
      <TD amount>¥198.00</TD>
      <TD><TableChevron /></TD>
    </TR>
  </TBody>
</Table>
```

## Do / Don't
- **Do**：金额/数量列传 `amount` 属性；需要整行点击跳转时配合 `DataTableRow`。
- **Don't**：禁止裸写 `<table className="mui-data-table">` 或 `<table className="platform-table">`。

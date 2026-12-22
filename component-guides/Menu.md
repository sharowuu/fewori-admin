# Menu / MenuItem / MenuDivider / DropdownMenu

## 适用场景 / 不适用场景
- **适用**：表格行“更多”操作菜单、顶栏/侧边栏账号菜单、次级命令收起。
- **不适用**：表单字段单选值（使用 `Select`）。

## 引入方式
```tsx
import { Menu, MenuItem, MenuDivider, DropdownMenu } from '@/components/morrow-ui'; // 'use client'
```

## Props 表

### `DropdownMenu`
| Prop | 类型 | 默认值 | 说明 |
|---|---|---|---|
| `trigger` | `ReactNode` | 必填 | 触发器内容（内置按钮包裹） |
| `triggerProps` | `ButtonHTMLAttributes<HTMLButtonElement>` | — | 传递给触发按钮的属性（如 `aria-label`） |
| `children` | `ReactNode` | 必填 | `MenuItem` / `MenuDivider` |
| `align` | `'start' | 'end'` | `'start'` | 水平对齐方向 |
| `placement` | `'bottom' | 'top'` | `'bottom'` | 展开方向 |

### `MenuItem`（继承 `Omit<ButtonHTMLAttributes<HTMLButtonElement>, 'children'>`）
| Prop | 类型 | 默认值 | 说明 |
|---|---|---|---|
| `children` | `ReactNode` | 必填 | 菜单项文案 |
| `icon` | `LucideIcon` | — | 前置图标 |
| `href` | `string` | — | 传入时渲染为链接 |
| `danger` | `boolean` | `false` | 危险操作高亮（如删除/下架） |

## 最小可运行示例
```tsx
import { MoreHorizontal, Pencil, Trash2 } from 'lucide-react';
import { DropdownMenu, MenuItem, MenuDivider, Icon } from '@/components/morrow-ui';

<DropdownMenu
  align="end"
  trigger={<Icon icon={MoreHorizontal} size="iconButton" />}
  triggerProps={{ 'aria-label': '更多操作' }}
>
  <MenuItem icon={Pencil} href="/merchant/products/prd_1/edit">编辑商品</MenuItem>
  <MenuDivider />
  <MenuItem icon={Trash2} danger onClick={onDelete}>删除</MenuItem>
</DropdownMenu>
```

## Do / Don't
- **Do**：危险菜单项放在底部并用 `MenuDivider` 隔开。
- **Don't**：禁止用裸 `<div>` 手写绝对定位下拉弹层。

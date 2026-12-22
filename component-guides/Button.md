# Button / ButtonLink

## 适用场景 / 不适用场景
- **适用**：所有可点击操作、表单提交（`type="submit"`）、带按钮视觉样式的路由跳转（`ButtonLink`）。
- **不适用**：正文内的文字链接（应使用 `<Link className="mui-link">`）；表格行的次级操作列表（应使用 `DropdownMenu`）。

## 引入方式
```tsx
import { Button, ButtonLink } from '@/components/morrow-ui';
```

## Props 表

### `Button`（继承 `ButtonHTMLAttributes<HTMLButtonElement>`）
| Prop | 类型 | 默认值 | 说明 |
|---|---|---|---|
| `variant` | `'primary' | 'secondary' | 'ghost' | 'danger' | 'elevated'` | `'secondary'` | 视觉层级：主操作 / 次操作 / 轻操作 / 危险操作 / 浮起按钮 |
| `size` | `'md' | 'lg'` | `'md'` | 按钮尺寸 |
| `icon` | `LucideIcon` | — | 前置图标（自动按尺寸映射 11px/13px） |
| `loading` | `boolean` | `false` | 加载态：自动禁用重复提交并展示旋转图标 |
| `iconOnly` | `boolean` | `false` | 纯图标圆形按钮（务必配 `aria-label`） |
| `type` | `'button' | 'submit' | 'reset'` | `'button'` | 表单提交必须显式传 `type="submit"` |

### `ButtonLink`（继承 `AnchorHTMLAttributes<HTMLAnchorElement>`）
| Prop | 类型 | 默认值 | 说明 |
|---|---|---|---|
| `href` | `string` | 必填 | 目标路由地址 |
| `variant` | `ButtonVariant` | `'secondary'` | 视觉层级 |
| `size` | `ButtonSize` | `'md'` | 尺寸 |
| `icon` | `LucideIcon` | — | 前置图标 |

## 最小可运行示例
```tsx
import { Plus } from 'lucide-react';
import { Button, ButtonLink } from '@/components/morrow-ui';

<div className="mui-row-actions">
  <ButtonLink href="/merchant/products/new" variant="primary" icon={Plus}>
    新建商品
  </ButtonLink>
  <Button variant="secondary" type="submit" loading={false}>
    保存修改
  </Button>
  <Button variant="danger" type="submit">
    删除模板
  </Button>
</div>
```

## Do / Don't
- **Do**：同个操作区最多保留 1 个 `primary` 主按钮；表单提交显式传 `type="submit"`。
- **Don't**：禁止裸写 `<button className="mui-btn mui-btn--primary">` 或历史类名 `primary-button` / `quiet-button`。

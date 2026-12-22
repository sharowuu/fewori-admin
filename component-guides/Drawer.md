# Drawer

## 适用场景 / 不适用场景
- **适用**：侧滑面板（如订单侧边详情、商品审核对照、移动端侧边栏菜单）。内置焦点锁定、ESC 关闭与 280ms/200ms 滑入滑出动效。
- **不适用**：简短二选一确认（使用 `Modal`）。

## 引入方式
```tsx
import { Drawer } from '@/components/fewori-ui'; // 'use client'
```

## Props 表
| Prop | 类型 | 默认值 | 说明 |
|---|---|---|---|
| `open` | `boolean` | 必填 | 是否打开 |
| `onClose` | `() => void` | 必填 | 关闭回调 |
| `title` | `ReactNode` | — | 抽屉顶部标题 |
| `children` | `ReactNode` | 必填 | 抽屉正文 |
| `side` | `'right' | 'left'` | `'right'` | 滑出方向 |
| `closeOnScrim` | `boolean` | `true` | 点击遮罩是否关闭 |
| `className` | `string` | — | 附加类名 |

## 最小可运行示例
```tsx
import { Drawer } from '@/components/fewori-ui';

<Drawer open={open} onClose={() => setOpen(false)} title="物流轨迹详情" side="right">
  <div className="mui-stack">
    <p className="mui-muted">顺丰速运 · SF1234567890</p>
  </div>
</Drawer>
```

## Do / Don't
- **Do**：详情查阅用 `side="right"`，移动端导航用 `side="left"`。
- **Don't**：禁止在抽屉内嵌套第二层抽屉。

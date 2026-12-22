# Sidebar / AppShell

## 适用场景 / 不适用场景
- **适用**：商家后台、平台运营后台的左侧固定导航栏（220px）与移动端抽屉自适应壳层。
- **不适用**：买家公开商品页、结算页、登录注册页。

## 引入方式
```tsx
import { Sidebar, AppShell } from '@/components/morrow-ui'; // 'use client'
```

## Props 表

### `Sidebar`
| Prop | 类型 | 默认值 | 说明 |
|---|---|---|---|
| `brand` | `ReactNode` | — | 顶部品牌标识 |
| `groups` | `SidebarGroup[]` | 必填 | 分组导航（每组含 `id`, `title?`, `items: SidebarItem[]`） |
| `account` | `{ name: ReactNode; email?: ReactNode; avatar?: ReactNode }` | — | 底部默认账号信息区 |
| `footer` | `ReactNode` | — | 自定义底部内容（传入时替换默认 `account`） |
| `className` | `string` | — | 附加类名 |

### `AppShell`
| Prop | 类型 | 默认值 | 说明 |
|---|---|---|---|
| `sidebar` | `ReactNode` | 必填 | 传入 `<Sidebar ... />` |
| `children` | `ReactNode` | 必填 | 右侧主内容区 |
| `className` | `string` | — | 附加类名 |

## 最小可运行示例
```tsx
import { Package, Receipt } from 'lucide-react';
import { AppShell, Sidebar } from '@/components/morrow-ui';

<AppShell
  sidebar={
    <Sidebar
      brand="Morrow"
      groups={[
        {
          id: 'main',
          items: [
            { id: 'products', label: '商品', href: '/merchant/products', icon: Package, active: true },
            { id: 'orders', label: '订单', href: '/merchant/orders', icon: Receipt, count: 3 }
          ]
        }
      ]}
    />
  }
>
  {children}
</AppShell>
```

## Do / Don't
- **Do**：同级业务壳层复用统一的 `SidebarGroup` 结构与 `active` 高亮。
- **Don't**：禁止在业务页内部自行拼装固定定位侧边栏。

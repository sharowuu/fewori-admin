'use client';

import type { ReactNode } from 'react';
import { usePathname } from 'next/navigation';
import {
  Landmark,
  LayoutDashboard,
  LogOut,
  PackageSearch,
  ShieldCheck,
  Store
} from 'lucide-react';
import { adminLogoutAction } from '@/app/actions/admin-auth';
import {
  AppShell,
  DropdownMenu,
  MorrowUi,
  Sidebar
} from '@/components/morrow-ui';

type OpsShellProps = {
  adminName: string;
  adminEmail: string;
  pendingCount: number;
  kycPendingCount: number;
  withdrawalPendingCount: number;
  children: ReactNode;
};

export function OpsShell({
  adminName,
  adminEmail,
  pendingCount,
  kycPendingCount,
  withdrawalPendingCount,
  children
}: OpsShellProps) {
  const pathname = usePathname();
  const groups = [
    {
      id: 'main',
      items: [
        {
          id: 'overview',
          label: '平台概览',
          href: '/ops',
          icon: LayoutDashboard,
          active: pathname === '/ops'
        },
        {
          id: 'merchants',
          label: '商家管理',
          href: '/ops/merchants',
          icon: Store,
          active: pathname.startsWith('/ops/merchants')
        },
        {
          id: 'products',
          label: '商品审核',
          href: '/ops/products',
          icon: PackageSearch,
          count: pendingCount > 0 ? pendingCount : undefined,
          active: pathname.startsWith('/ops/products')
        },
        {
          id: 'kyc',
          label: '支付资质审核',
          href: '/ops/kyc',
          icon: ShieldCheck,
          count: kycPendingCount > 0 ? kycPendingCount : undefined,
          active: pathname.startsWith('/ops/kyc')
        },
        {
          id: 'finance',
          label: '财务对账',
          href: '/ops/finance',
          icon: Landmark,
          count: withdrawalPendingCount > 0 ? withdrawalPendingCount : undefined,
          active: pathname.startsWith('/ops/finance')
        },
        { id: 'buyers-next', label: '买家管理 · 下一步', muted: true },
        { id: 'orders-next', label: '订单管理 · 下一步', muted: true }
      ]
    }
  ];

  return (
    <MorrowUi className="mui-app-root" as="div">
      <AppShell
        sidebar={
          <Sidebar
            brand={
              <>
                <span aria-hidden="true">M</span>
                <span>
                  Morrow <b style={{ fontWeight: 480 }}>ops</b>
                </span>
              </>
            }
            groups={groups}
            footer={
              <div className="mui-sidebar-account-menu">
                <DropdownMenu
                  align="start"
                  placement="top"
                  triggerProps={{ className: 'mui-sidebar-account-trigger', 'aria-label': '账户菜单' }}
                  trigger={
                    <>
                      <div className="mui-sidebar__avatar">{adminName.slice(0, 1).toUpperCase()}</div>
                      <div className="mui-sidebar__account-text">
                        <p className="mui-sidebar__account-name">{adminName}</p>
                        <p className="mui-sidebar__account-email">{adminEmail}</p>
                      </div>
                    </>
                  }
                >
                  <li role="none">
                    <form action={adminLogoutAction}>
                      <button type="submit" className="mui-menu__item" role="menuitem" tabIndex={-1}>
                        <LogOut aria-hidden="true" width={13} height={13} strokeWidth={2.25} className="mui-menu__icon" />
                        <span>退出</span>
                      </button>
                    </form>
                  </li>
                </DropdownMenu>
              </div>
            }
          />
        }
      >
        {children}
      </AppShell>
    </MorrowUi>
  );
}

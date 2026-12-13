'use client';

import type { ReactNode } from 'react';
import { usePathname } from 'next/navigation';
import { Link2, LogOut, Receipt, User } from 'lucide-react';
import { buyerLogoutAction } from '@/app/actions/buyer-auth';
import {
  AppShell,
  Button,
  MorrowUi,
  Sidebar
} from '@/components/morrow-ui';

type AccountShellProps = {
  buyerName: string;
  buyerEmail: string;
  orderCount?: number;
  children: ReactNode;
};

export function AccountShell({ buyerName, buyerEmail, orderCount, children }: AccountShellProps) {
  const pathname = usePathname();
  const groups = [
    {
      id: 'main',
      items: [
        {
          id: 'overview',
          label: '账户概览',
          href: '/account',
          icon: User,
          active: pathname === '/account'
        },
        {
          id: 'orders',
          label: '我的订单',
          href: '/account/orders',
          icon: Receipt,
          count: orderCount,
          active: pathname.startsWith('/account/orders')
        },
        {
          id: 'claim',
          label: '关联历史订单',
          href: '/account/claim-orders',
          icon: Link2,
          active: pathname.startsWith('/account/claim-orders')
        }
      ]
    }
  ];

  return (
    <MorrowUi className="mui-app-root" as="div">
      <AppShell
        sidebar={
          <Sidebar
            brand={
              <a href="/account" className="mui-public-logo">
                MORROW<span>®</span>
              </a>
            }
            groups={groups}
            footer={
              <div className="mui-stack" style={{ gap: 12 }}>
                <div className="mui-sidebar__account">
                  <div className="mui-sidebar__avatar">{buyerName.slice(0, 1).toUpperCase()}</div>
                  <div className="mui-sidebar__account-text">
                    <p className="mui-sidebar__account-name">{buyerName}</p>
                    <p className="mui-sidebar__account-email">{buyerEmail}</p>
                  </div>
                </div>
                <form action={buyerLogoutAction}>
                  <Button type="submit" variant="ghost" icon={LogOut} style={{ width: '100%' }}>
                    退出
                  </Button>
                </form>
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

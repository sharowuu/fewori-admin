'use client';

import type { ReactNode } from 'react';
import { useEffect, useState } from 'react';
import {
  Bell,
  Check,
  LogOut,
  Package,
  Receipt,
  Settings,
  Wallet
} from 'lucide-react';
import { logoutAction } from '@/app/actions/auth';
import {
  AppShell,
  DropdownMenu,
  MenuDivider,
  MenuItem,
  FeworiUi,
  Sidebar
} from '@/components/fewori-ui';

export type MerchantNavActive = 'products' | 'orders' | 'finance' | 'notifications' | 'settings';

type MerchantShellProps = {
  merchantName: string;
  merchantEmail: string;
  active: MerchantNavActive;
  productCount?: number;
  orderCount?: number;
  notificationCount?: number;
  children: ReactNode;
};

type MerchantLanguage = 'zh-CN' | 'en';
const LANGUAGE_STORAGE_KEY = 'fewori_merchant_language';

export function MerchantShell({
  merchantName,
  merchantEmail,
  active,
  productCount,
  orderCount,
  notificationCount,
  children
}: MerchantShellProps) {
  const [language, setLanguage] = useState<MerchantLanguage>('zh-CN');

  useEffect(() => {
    const storedLanguage = window.localStorage.getItem(LANGUAGE_STORAGE_KEY);
    if (storedLanguage === 'en' || storedLanguage === 'zh-CN') {
      setLanguage(storedLanguage);
      document.documentElement.lang = storedLanguage;
    }
  }, []);

  function selectLanguage(nextLanguage: MerchantLanguage) {
    setLanguage(nextLanguage);
    window.localStorage.setItem(LANGUAGE_STORAGE_KEY, nextLanguage);
    document.documentElement.lang = nextLanguage;
  }

  const groups = [
    {
      id: 'main',
      items: [
        { id: 'workspace', label: '工作台 · 下一步', muted: true },
        {
          id: 'products',
          label: '商品',
          href: '/merchant/products',
          icon: Package,
          count: productCount,
          active: active === 'products'
        },
        {
          id: 'orders',
          label: '订单',
          href: '/merchant/orders',
          icon: Receipt,
          count: orderCount,
          active: active === 'orders'
        },
        {
          id: 'notifications',
          label: '通知',
          href: '/merchant/notifications',
          icon: Bell,
          count: notificationCount && notificationCount > 0 ? notificationCount : undefined,
          active: active === 'notifications'
        },
        {
          id: 'finance',
          label: '资金',
          href: '/merchant/finance',
          icon: Wallet,
          active: active === 'finance'
        },
        {
          id: 'settings',
          label: '设置',
          href: '/merchant/settings/shipping',
          icon: Settings,
          active: active === 'settings'
        }
      ]
    }
  ];

  return (
    <FeworiUi className="mui-app-root" as="div">
      <AppShell
        sidebar={
          <Sidebar
            brand={
              <a href="/merchant/products" className="mui-sidebar__brand" style={{ padding: 0 }}>
                <span aria-hidden="true">M</span>
                <span>Fewori</span>
              </a>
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
                      <div className="mui-sidebar__avatar">{merchantName.slice(0, 1).toUpperCase()}</div>
                      <div className="mui-sidebar__account-text">
                        <p className="mui-sidebar__account-name">{merchantName}</p>
                        <p className="mui-sidebar__account-email">{merchantEmail}</p>
                      </div>
                    </>
                  }
                >
                  <MenuItem
                    onClick={() => selectLanguage('zh-CN')}
                    icon={language === 'zh-CN' ? Check : undefined}
                  >
                    简体中文
                  </MenuItem>
                  <MenuItem
                    onClick={() => selectLanguage('en')}
                    icon={language === 'en' ? Check : undefined}
                  >
                    English
                  </MenuItem>
                  <MenuDivider />
                  <li role="none">
                    <form action={logoutAction}>
                      <button type="submit" className="mui-menu__item" role="menuitem" tabIndex={-1}>
                        <LogOut aria-hidden="true" width={13} height={13} strokeWidth={2.25} className="mui-menu__icon" />
                        <span>退出登录</span>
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
    </FeworiUi>
  );
}

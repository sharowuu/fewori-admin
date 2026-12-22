'use client';

import Link from 'next/link';
import { useEffect, useRef, useState } from 'react';
import { logoutAction } from '@/app/actions/auth';

type MerchantSidebarProps = {
  merchantName: string;
  merchantEmail: string;
  active: 'products' | 'orders' | 'finance' | 'notifications' | 'settings';
  productCount?: number;
  orderCount?: number;
  notificationCount?: number;
};

type MerchantLanguage = 'zh-CN' | 'en';

const LANGUAGE_STORAGE_KEY = 'fewori_merchant_language';

export function MerchantSidebar({
  merchantName,
  merchantEmail,
  active,
  productCount,
  orderCount,
  notificationCount
}: MerchantSidebarProps) {
  const [menuOpen, setMenuOpen] = useState(false);
  const [language, setLanguage] = useState<MerchantLanguage>('zh-CN');
  const sidebarRef = useRef<HTMLElement>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    const storedLanguage = window.localStorage.getItem(LANGUAGE_STORAGE_KEY);
    if (storedLanguage === 'en' || storedLanguage === 'zh-CN') {
      setLanguage(storedLanguage);
      document.documentElement.lang = storedLanguage;
    }
  }, []);

  useEffect(() => {
    if (!menuOpen) return;

    const handlePointerDown = (event: PointerEvent) => {
      if (sidebarRef.current && !sidebarRef.current.contains(event.target as Node)) {
        setMenuOpen(false);
      }
    };

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        setMenuOpen(false);
        triggerRef.current?.focus();
      }
    };

    document.addEventListener('pointerdown', handlePointerDown);
    document.addEventListener('keydown', handleKeyDown);

    return () => {
      document.removeEventListener('pointerdown', handlePointerDown);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [menuOpen]);

  function selectLanguage(nextLanguage: MerchantLanguage) {
    setLanguage(nextLanguage);
    window.localStorage.setItem(LANGUAGE_STORAGE_KEY, nextLanguage);
    document.documentElement.lang = nextLanguage;
    setMenuOpen(false);
  }

  return (
    <aside className="sidebar merchant-sidebar" ref={sidebarRef}>
      <div className="merchant-sidebar-brand">
        <span className="merchant-sidebar-brand-mark" aria-hidden="true">M</span>
        <div>
          <strong>Fewori</strong>
          <span>Merchant workspace</span>
        </div>
      </div>

      <nav className="side-nav" aria-label="商家后台导航">
        <span className="side-link muted">工作台 <small>下一步</small></span>
        <Link className={`side-link${active === 'products' ? ' active' : ''}`} href="/merchant/products">
          商品 {typeof productCount === 'number' ? <b>{productCount}</b> : null}
        </Link>
        <Link className={`side-link${active === 'orders' ? ' active' : ''}`} href="/merchant/orders">
          订单 {typeof orderCount === 'number' ? <b>{orderCount}</b> : null}
        </Link>
        <Link className={`side-link${active === 'notifications' ? ' active' : ''}`} href="/merchant/notifications">
          通知 {typeof notificationCount === 'number' && notificationCount > 0 ? <b className="unread-count">{notificationCount}</b> : null}
        </Link>
        <Link className={`side-link${active === 'finance' ? ' active' : ''}`} href="/merchant/finance">资金</Link>
        <Link className={`side-link${active === 'settings' ? ' active' : ''}`} href="/merchant/settings/shipping">设置</Link>
      </nav>

      <div className="merchant-account">
        <button
          ref={triggerRef}
          className={`merchant-account-trigger${menuOpen ? ' open' : ''}`}
          type="button"
          aria-expanded={menuOpen}
          aria-haspopup="menu"
          aria-controls="merchant-account-menu"
          onClick={() => setMenuOpen(current => !current)}
        >
          <span className="merchant-account-avatar" aria-hidden="true">{merchantName.slice(0, 1).toUpperCase()}</span>
          <span className="merchant-account-copy">
            <strong>{merchantName}</strong>
            <span>{merchantEmail}</span>
          </span>
          <span className="merchant-account-chevron" aria-hidden="true">⌃</span>
        </button>

        {menuOpen ? (
          <div className="merchant-account-menu" id="merchant-account-menu" role="menu" aria-label="账户菜单">
            <div className="merchant-language-group" role="group" aria-label="选择语言">
              <span className="merchant-menu-label">语言</span>
              <button
                className={`merchant-language-option${language === 'zh-CN' ? ' selected' : ''}`}
                type="button"
                role="menuitemradio"
                aria-checked={language === 'zh-CN'}
                onClick={() => selectLanguage('zh-CN')}
              >
                <span className="merchant-language-check" aria-hidden="true">{language === 'zh-CN' ? '✓' : ''}</span>
                简体中文
              </button>
              <button
                className={`merchant-language-option${language === 'en' ? ' selected' : ''}`}
                type="button"
                role="menuitemradio"
                aria-checked={language === 'en'}
                onClick={() => selectLanguage('en')}
              >
                <span className="merchant-language-check" aria-hidden="true">{language === 'en' ? '✓' : ''}</span>
                English
              </button>
            </div>

            <div className="merchant-account-divider" />

            <form className="merchant-logout-form" action={logoutAction}>
              <button className="merchant-logout-button" type="submit" role="menuitem">
                <span aria-hidden="true">↪</span>
                退出登录
              </button>
            </form>
          </div>
        ) : null}
      </div>
    </aside>
  );
}

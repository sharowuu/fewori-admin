'use client';

import type { ReactNode } from 'react';
import type { MutableRefObject } from 'react';
import { createContext, useContext, useEffect, useId, useRef, useState } from 'react';
import { usePathname } from 'next/navigation';
import type { LucideIcon } from 'lucide-react';
import { Menu as MenuIcon, X } from 'lucide-react';
import { Button } from './Button';
import { Icon } from './Icon';
import { getFocusable, trapTab } from './focus-trap';

export type SidebarItem = {
  id: string;
  label: ReactNode;
  href?: string;
  icon?: LucideIcon;
  count?: number | string;
  active?: boolean;
  muted?: boolean;
};

export type SidebarGroup = {
  id: string;
  title?: ReactNode;
  items: SidebarItem[];
};

export type SidebarProps = {
  brand?: ReactNode;
  groups: SidebarGroup[];
  account?: {
    name: ReactNode;
    email?: ReactNode;
    avatar?: ReactNode;
  };
  /** Replaces the default account footer when provided. */
  footer?: ReactNode;
  className?: string;
};

type DrawerContextValue = {
  open: boolean;
  setOpen: (open: boolean) => void;
  drawerId: string;
  triggerRef: MutableRefObject<HTMLButtonElement | null>;
};

const DrawerContext = createContext<DrawerContextValue | null>(null);

function NavItem({ item, onNavigate }: { item: SidebarItem; onNavigate?: () => void }) {
  const classes = [
    'mui-sidebar__item',
    item.active ? 'mui-sidebar__item--active' : null,
    item.muted ? 'mui-sidebar__item--muted' : null
  ]
    .filter(Boolean)
    .join(' ');
  const content = (
    <>
      {item.icon ? <Icon icon={item.icon} size="sidebar" className="mui-sidebar__item-icon" /> : null}
      <span>{item.label}</span>
      {item.count != null ? <span className="mui-sidebar__count">{item.count}</span> : null}
    </>
  );
  // Placeholder items ("… · 下一步") are shown greyed out and are not focusable or clickable.
  if (item.muted) {
    return (
      <span className={classes} aria-disabled="true">
        {content}
      </span>
    );
  }
  if (item.href) {
    return (
      <a className={classes} href={item.href} aria-current={item.active ? 'page' : undefined} onClick={onNavigate}>
        {content}
      </a>
    );
  }
  return (
    <button type="button" className={classes} aria-current={item.active ? 'page' : undefined} onClick={onNavigate}>
      {content}
    </button>
  );
}

export function Sidebar({ brand, groups, account, footer, className }: SidebarProps) {
  const drawer = useContext(DrawerContext);
  const asideRef = useRef<HTMLElement>(null);
  const open = drawer?.open ?? false;
  const setOpen = drawer?.setOpen;

  // Mobile drawer: focus into it when opened, trap Tab, Esc closes, restore focus to the menu button.
  useEffect(() => {
    if (!open || !drawer) return;
    const aside = asideRef.current;
    if (aside) (getFocusable(aside)[0] ?? aside).focus();
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setOpen?.(false);
        return;
      }
      if (asideRef.current) trapTab(e, asideRef.current);
    };
    document.addEventListener('keydown', onKey, true);
    const prev = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    const trigger = drawer.triggerRef.current;
    return () => {
      document.removeEventListener('keydown', onKey, true);
      document.body.style.overflow = prev;
      trigger?.focus();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);

  const closeDrawer = drawer ? () => setOpen?.(false) : undefined;

  return (
    <>
      {drawer ? (
        <header className="mui-topbar">
          <div className="mui-topbar__brand">{brand ?? 'Fewori'}</div>
          <button
            ref={drawer.triggerRef}
            type="button"
            className="mui-btn mui-btn--ghost mui-btn--icon-only mui-topbar__menu"
            aria-label="打开导航菜单"
            aria-expanded={open}
            aria-controls={drawer.drawerId}
            onClick={() => setOpen?.(true)}
          >
            <Icon icon={MenuIcon} size={20} />
          </button>
        </header>
      ) : null}
      {/* Kept mounted while the drawer context exists so the scrim can fade in and out with the panel. */}
      {drawer ? (
        <div
          className={['mui-drawer-scrim', open ? 'mui-drawer-scrim--open' : null].filter(Boolean).join(' ')}
          onClick={closeDrawer}
          aria-hidden
        />
      ) : null}
      <aside
        ref={asideRef}
        id={drawer?.drawerId}
        className={['mui-sidebar', open ? 'mui-sidebar--open' : null, className].filter(Boolean).join(' ')}
        tabIndex={-1}
      >
        {drawer ? (
          <div className="mui-sidebar__drawer-head">
            <Button variant="ghost" iconOnly icon={X} aria-label="关闭导航菜单" onClick={closeDrawer} />
          </div>
        ) : null}
        {brand ? <div className="mui-sidebar__brand">{brand}</div> : null}
        <nav className="mui-sidebar__nav" aria-label="主导航">
          {groups.map((group, index) => (
            <div key={group.id} className="mui-sidebar__group">
              {index > 0 ? <hr className="mui-sidebar__divider" /> : null}
              {group.title ? <div className="mui-sidebar__group-title">{group.title}</div> : null}
              {group.items.map((item) => (
                <NavItem key={item.id} item={item} onNavigate={drawer && open ? closeDrawer : undefined} />
              ))}
            </div>
          ))}
        </nav>
        {footer ? (
          <div className="mui-sidebar__footer">{footer}</div>
        ) : account ? (
          <div className="mui-sidebar__footer">
            <div className="mui-sidebar__account">
              <div className="mui-sidebar__avatar">{account.avatar ?? (typeof account.name === 'string' ? account.name.slice(0, 1) : '?')}</div>
              <div className="mui-sidebar__account-text">
                <p className="mui-sidebar__account-name">{account.name}</p>
                {account.email ? <p className="mui-sidebar__account-email">{account.email}</p> : null}
              </div>
            </div>
          </div>
        ) : null}
      </aside>
    </>
  );
}

export function AppShell({
  sidebar,
  children,
  className
}: {
  sidebar: ReactNode;
  children: ReactNode;
  className?: string;
}) {
  const [open, setOpen] = useState(false);
  const drawerId = useId();
  const triggerRef = useRef<HTMLButtonElement | null>(null);
  const pathname = usePathname();

  // Leaving the mobile breakpoint closes the drawer.
  useEffect(() => {
    if (typeof window === 'undefined' || !window.matchMedia) return;
    const mq = window.matchMedia('(min-width: 801px)');
    const onChange = () => {
      if (mq.matches) setOpen(false);
    };
    mq.addEventListener('change', onChange);
    return () => mq.removeEventListener('change', onChange);
  }, []);

  return (
    <DrawerContext.Provider value={{ open, setOpen, drawerId, triggerRef }}>
      <div className={['mui-shell', className].filter(Boolean).join(' ')}>
        {sidebar}
        <div className="mui-shell__main">
          {/* Keyed by pathname: when the shell stays mounted across client navigations (ops layout),
              only the content area remounts and replays its enter animation; sidebar/top bar stay put. */}
          <div key={pathname} className="mui-shell__content mui-page-enter">
            {children}
          </div>
        </div>
      </div>
    </DrawerContext.Provider>
  );
}

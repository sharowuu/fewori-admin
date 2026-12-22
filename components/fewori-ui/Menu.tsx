'use client';

import type { ButtonHTMLAttributes, CSSProperties, ReactNode } from 'react';
import { createContext, useContext, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import type { LucideIcon } from 'lucide-react';
import { MOTION_EXIT_MS, usePresence } from './presence';
import { Icon } from './Icon';

export type MenuProps = {
  children: ReactNode;
  className?: string;
  /** Static preview (always visible, in flow). Default false. */
  inline?: boolean;
  align?: 'start' | 'end';
  /** Marks a floating panel positioned by its anchor. */
  floating?: boolean;
  style?: CSSProperties;
  /** Enter/leave motion state for floating panels (dropdown, select). */
  motion?: 'open' | 'closed';
  /** Edge of the panel closest to its trigger; sets the scale origin and slide direction. */
  motionPlacement?: 'bottom' | 'top';
  motionLeaving?: boolean;
};

export function Menu({ children, className, inline = false, align = 'start', floating = false, style, motion, motionPlacement = 'bottom', motionLeaving = false }: MenuProps) {
  return (
    <ul
      className={[
        'mui-menu',
        floating && !inline ? 'mui-menu--floating' : null,
        floating && !inline ? `mui-menu--${align}` : null,
        motion ? 'mui-motion-pop' : null,
        className
      ]
        .filter(Boolean)
        .join(' ')}
      role="menu"
      style={style}
      data-motion={motion}
      data-placement={motion ? motionPlacement : undefined}
      aria-hidden={motionLeaving ? true : undefined}
    >
      {children}
    </ul>
  );
}

export type MenuItemProps = Omit<ButtonHTMLAttributes<HTMLButtonElement>, 'children'> & {
  children: ReactNode;
  icon?: LucideIcon;
  href?: string;
  danger?: boolean;
};

export function MenuItem({ children, icon, href, danger, className, disabled, onClick, ...rest }: MenuItemProps) {
  const classes = ['mui-menu__item', danger ? 'mui-menu__item--danger' : null, className].filter(Boolean).join(' ');
  const content = (
    <>
      {icon ? <Icon icon={icon} size={13} className="mui-menu__icon" /> : null}
      <span>{children}</span>
    </>
  );
  if (href && !disabled) {
    return (
      <li role="none">
        <a className={classes} href={href} role="menuitem" tabIndex={-1}>
          {content}
        </a>
      </li>
    );
  }
  return (
    <li role="none">
      <button type="button" className={classes} role="menuitem" tabIndex={-1} disabled={disabled} onClick={onClick} {...rest}>
        {content}
      </button>
    </li>
  );
}

export function MenuDivider() {
  return <li role="separator" className="mui-menu__divider" />;
}

const MenuCloseContext = createContext<(() => void) | null>(null);

export type DropdownMenuProps = {
  /** Trigger element (rendered inside a button). */
  trigger: ReactNode;
  triggerProps?: ButtonHTMLAttributes<HTMLButtonElement> & { className?: string };
  children: ReactNode;
  align?: 'start' | 'end';
  /** Where the floating menu opens. Default bottom. */
  placement?: 'bottom' | 'top';
  className?: string;
};

function getMenuItems(root: HTMLElement | null) {
  if (!root) return [] as HTMLElement[];
  return Array.from(root.querySelectorAll<HTMLElement>('[role="menuitem"]')).filter(
    (el) => !el.hasAttribute('disabled') && el.getAttribute('aria-disabled') !== 'true'
  );
}

type MenuCoords = { top: number; left: number; minWidth: number };

/** Button-triggered dropdown: portal + fixed coords so overflow containers cannot clip it. */
export function DropdownMenu({ trigger, triggerProps, children, align = 'start', placement = 'bottom', className }: DropdownMenuProps) {
  const [open, setOpen] = useState(false);
  const { mounted: present, entered, leaving } = usePresence(open, MOTION_EXIT_MS.pop);
  const [coords, setCoords] = useState<MenuCoords | null>(null);
  const [mounted, setMounted] = useState(false);
  const rootRef = useRef<HTMLDivElement>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const menuRef = useRef<HTMLUListElement | null>(null);

  useEffect(() => {
    setMounted(true);
  }, []);

  function updateCoords() {
    const triggerEl = triggerRef.current;
    if (!triggerEl) return;
    const rect = triggerEl.getBoundingClientRect();
    const gutter = 16;
    const menuWidth = Math.max(180, rect.width);
    const maxLeft = window.innerWidth - gutter - menuWidth;
    let left = align === 'end' ? rect.right - menuWidth : rect.left;
    left = Math.min(Math.max(gutter, left), Math.max(gutter, maxLeft));
    const gap = 4;
    let top = rect.bottom + gap;
    if (placement === 'top') {
      const menuHeight = menuRef.current?.getBoundingClientRect().height ?? 0;
      const lift = 8;
      top = menuHeight > 0 ? rect.top - lift - menuHeight : rect.top - lift;
    }
    setCoords({ top, left, minWidth: menuWidth });
  }

  useLayoutEffect(() => {
    if (!open) return;
    updateCoords();
    const onScroll = () => updateCoords();
    window.addEventListener('resize', onScroll);
    window.addEventListener('scroll', onScroll, true);
    return () => {
      window.removeEventListener('resize', onScroll);
      window.removeEventListener('scroll', onScroll, true);
    };
  }, [open, align, placement]);

  useLayoutEffect(() => {
    if (!open || !coords || placement !== 'top') return;
    const menu = menuRef.current;
    const triggerEl = triggerRef.current;
    if (!menu || !triggerEl) return;
    const rect = triggerEl.getBoundingClientRect();
    const menuHeight = menu.getBoundingClientRect().height;
    if (menuHeight <= 0) return;
    const top = rect.top - 8 - menuHeight;
    if (Math.abs(top - coords.top) > 0.5) setCoords({ ...coords, top });
  }, [open, coords, placement]);

  useEffect(() => {
    if (!open) return;
    const menu = menuRef.current;
    const items = getMenuItems(menu);
    items[0]?.focus();

    const onDown = (e: MouseEvent) => {
      const target = e.target as Node;
      if (rootRef.current?.contains(target)) return;
      if (menuRef.current?.contains(target)) return;
      // Portaled Modal lives under document.body; keep the menu (and any
      // submit forms inside it) mounted while the dialog is open.
      if (target instanceof Element && target.closest('.mui-modal-root')) return;
      setOpen(false);
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        setOpen(false);
        triggerRef.current?.focus();
        return;
      }
      const currentItems = getMenuItems(menuRef.current);
      if (!currentItems.length) return;
      const index = currentItems.indexOf(document.activeElement as HTMLElement);
      if (e.key === 'ArrowDown') {
        e.preventDefault();
        const next = index < 0 ? 0 : (index + 1) % currentItems.length;
        currentItems[next]?.focus();
      } else if (e.key === 'ArrowUp') {
        e.preventDefault();
        const next = index < 0 ? currentItems.length - 1 : (index - 1 + currentItems.length) % currentItems.length;
        currentItems[next]?.focus();
      } else if (e.key === 'Home') {
        e.preventDefault();
        currentItems[0]?.focus();
      } else if (e.key === 'End') {
        e.preventDefault();
        currentItems[currentItems.length - 1]?.focus();
      } else if (e.key === 'Tab') {
        setOpen(false);
      }
    };
    document.addEventListener('mousedown', onDown);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('mousedown', onDown);
      document.removeEventListener('keydown', onKey);
    };
  }, [open]);

  const { className: triggerClass, ...restTrigger } = triggerProps ?? {};
  const menuNode =
    present && coords ? (
      <MenuCloseContext.Provider value={() => setOpen(false)}>
        <Menu
          floating
          align={align}
          motion={entered ? 'open' : 'closed'}
          motionPlacement={placement}
          motionLeaving={leaving}
          className="fewori-ui mui-menu--portal"
          style={{
            position: 'fixed',
            top: coords.top,
            left: coords.left,
            right: 'auto',
            minWidth: coords.minWidth,
            maxWidth: 'calc(100vw - 32px)',
            zIndex: 80
          }}
        >
          <span
            ref={node => {
              menuRef.current = node?.closest('ul') ?? null;
            }}
            role="presentation"
            style={{ display: 'contents' }}
          >
            <MenuItemsCloser>{children}</MenuItemsCloser>
          </span>
        </Menu>
      </MenuCloseContext.Provider>
    ) : null;

  return (
    <div ref={rootRef} className={['mui-menu-anchor', className].filter(Boolean).join(' ')}>
      <button
        ref={triggerRef}
        type="button"
        aria-haspopup="menu"
        aria-expanded={open}
        className={triggerClass ?? 'mui-btn mui-btn--secondary'}
        {...restTrigger}
        onClick={() => setOpen(v => !v)}
        onKeyDown={e => {
          if (e.key === 'ArrowDown' && !open) {
            e.preventDefault();
            setOpen(true);
          }
          restTrigger.onKeyDown?.(e);
        }}
      >
        {trigger}
      </button>
      {mounted && menuNode ? createPortal(menuNode, document.body) : null}
    </div>
  );
}

function MenuItemsCloser({ children }: { children: ReactNode }) {
  const close = useContext(MenuCloseContext);
  return (
    <span
      role="presentation"
      style={{ display: 'contents' }}
      onClick={e => {
        const item = (e.target as HTMLElement).closest('[role="menuitem"]');
        if (!item || item.hasAttribute('disabled')) return;
        // Closing unmounts the portaled menu. A submit button's form would be
        // disconnected before the browser submits it, so leave those open.
        if (item instanceof HTMLButtonElement && item.type === 'submit') return;
        close?.();
      }}
    >
      {children}
    </span>
  );
}

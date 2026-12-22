'use client';

import type { KeyboardEvent, MouseEvent, ReactNode } from 'react';

function isInteractiveTarget(target: EventTarget | null) {
  if (!(target instanceof Element)) return false;
  return Boolean(
    target.closest('a, button, input, select, textarea, label, [role="button"], [role="menuitem"], [data-row-ignore-click]')
  );
}

export function DataTableRow({
  href,
  children,
  className
}: {
  href: string;
  children: ReactNode;
  className?: string;
}) {
  function go(event: MouseEvent<HTMLTableRowElement> | KeyboardEvent<HTMLTableRowElement>) {
    if (isInteractiveTarget(event.target)) return;
    if ('metaKey' in event && (event.metaKey || event.ctrlKey)) {
      window.open(href, '_blank', 'noopener,noreferrer');
      return;
    }
    window.location.assign(href);
  }

  return (
    <tr
      className={['mui-row-clickable', className].filter(Boolean).join(' ')}
      tabIndex={0}
      onClick={go}
      onKeyDown={event => {
        if (event.key !== 'Enter' && event.key !== ' ') return;
        event.preventDefault();
        go(event);
      }}
    >
      {children}
    </tr>
  );
}

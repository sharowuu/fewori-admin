import type { ReactNode, TdHTMLAttributes, ThHTMLAttributes, MouseEvent } from 'react';
import { ChevronRight } from 'lucide-react';
import { Icon } from './Icon';

export function Table({ children, className }: { children: ReactNode; className?: string }) {
  return (
    <div className={['mui-table-wrap', className].filter(Boolean).join(' ')}>
      <table className="mui-table">{children}</table>
    </div>
  );
}

export function THead({ children }: { children: ReactNode }) {
  return <thead>{children}</thead>;
}

export function TBody({ children }: { children: ReactNode }) {
  return <tbody>{children}</tbody>;
}

function isInteractiveTarget(target: EventTarget | null) {
  if (!(target instanceof Element)) return false;
  return Boolean(
    target.closest('a, button, input, select, textarea, label, [role="button"], [role="menuitem"], [data-row-ignore-click]')
  );
}

export function TR({
  children,
  selected,
  className,
  href,
  onClick
}: {
  children: ReactNode;
  selected?: boolean;
  className?: string;
  /** When set, clicking the row (outside links/buttons) navigates to this URL. */
  href?: string;
  onClick?: (event: MouseEvent<HTMLTableRowElement>) => void;
}) {
  const clickable = Boolean(href || onClick);
  return (
    <tr
      className={[selected ? 'mui-table__row--selected' : null, clickable ? 'mui-row-clickable' : null, className]
        .filter(Boolean)
        .join(' ')}
      tabIndex={clickable ? 0 : undefined}
      onClick={event => {
        if (isInteractiveTarget(event.target)) return;
        if (onClick) {
          onClick(event);
          return;
        }
        if (href) {
          if (event.metaKey || event.ctrlKey || event.button === 1) {
            window.open(href, '_blank', 'noopener,noreferrer');
            return;
          }
          window.location.assign(href);
        }
      }}
      onKeyDown={event => {
        if (!clickable) return;
        if (event.key !== 'Enter' && event.key !== ' ') return;
        if (isInteractiveTarget(event.target)) return;
        event.preventDefault();
        if (onClick) {
          onClick(event as unknown as MouseEvent<HTMLTableRowElement>);
          return;
        }
        if (href) window.location.assign(href);
      }}
    >
      {children}
    </tr>
  );
}

export function TH({ children, className, ...rest }: ThHTMLAttributes<HTMLTableCellElement>) {
  return (
    <th className={className} {...rest}>
      {children}
    </th>
  );
}

export function TD({
  children,
  secondary,
  amount,
  className,
  ...rest
}: TdHTMLAttributes<HTMLTableCellElement> & { secondary?: boolean; amount?: boolean }) {
  return (
    <td
      className={[secondary ? 'mui-table__secondary' : null, amount ? 'mui-table__amount' : null, className]
        .filter(Boolean)
        .join(' ')}
      {...rest}
    >
      {children}
    </td>
  );
}

export function TableSub({ children }: { children: ReactNode }) {
  return <span className="mui-table__sub">{children}</span>;
}

export function TableChevron({ label = '进入详情' }: { label?: string }) {
  return <Icon icon={ChevronRight} size={13} className="mui-table__chevron" label={label} />;
}

import type { ButtonHTMLAttributes, ReactNode } from 'react';
import type { LucideIcon } from 'lucide-react';
import { ChevronDown } from 'lucide-react';
import { Icon } from './Icon';

export type FilterChipProps = ButtonHTMLAttributes<HTMLButtonElement> & {
  active?: boolean;
  icon?: LucideIcon;
  showChevron?: boolean;
  children: ReactNode;
};

export function FilterChip({ active, icon, showChevron = true, className, children, ...rest }: FilterChipProps) {
  return (
    <button
      type="button"
      className={['mui-filter', active ? 'mui-filter--active' : null, className].filter(Boolean).join(' ')}
      aria-pressed={active}
      {...rest}
    >
      {icon ? <Icon icon={icon} size="filter" /> : null}
      {children}
      {showChevron ? <Icon icon={ChevronDown} size="filter" /> : null}
    </button>
  );
}

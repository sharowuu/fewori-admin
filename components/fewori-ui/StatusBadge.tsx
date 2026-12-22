import type { ReactNode } from 'react';
import type { LucideIcon } from 'lucide-react';
import { Icon } from './Icon';

export type StatusBadgeTone = 'success' | 'warning' | 'pending' | 'error' | 'neutral' | 'highlight';

export type StatusBadgeProps = {
  children: ReactNode;
  tone?: StatusBadgeTone;
  icon?: LucideIcon;
  className?: string;
};

/** Status must always include text (spec §7.6) — children are required. */
export function StatusBadge({ children, tone = 'neutral', icon, className }: StatusBadgeProps) {
  return (
    <span className={['mui-badge', `mui-badge--${tone}`, className].filter(Boolean).join(' ')}>
      {icon ? <Icon icon={icon} size="badge" /> : null}
      {children}
    </span>
  );
}

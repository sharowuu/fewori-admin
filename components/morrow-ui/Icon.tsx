import type { LucideIcon, LucideProps } from 'lucide-react';

export const MUI_ICON_STROKE = 2.25;

type IconSize = number | 'sidebar' | 'button' | 'buttonLg' | 'iconButton' | 'filter' | 'badge' | 'empty' | 'close';

const SIZE_MAP: Record<Exclude<IconSize, number>, number> = {
  sidebar: 12,
  button: 11,
  buttonLg: 13,
  iconButton: 13,
  filter: 13,
  badge: 12,
  empty: 28,
  close: 13
};

export type IconProps = Omit<LucideProps, 'size' | 'strokeWidth'> & {
  icon: LucideIcon;
  size?: IconSize;
  strokeWidth?: number;
  className?: string;
  label?: string;
};

export function Icon({
  icon: Lucide,
  size = 16,
  strokeWidth = MUI_ICON_STROKE,
  className,
  label,
  ...rest
}: IconProps) {
  const px = typeof size === 'number' ? size : SIZE_MAP[size];
  return (
    <span className={['mui-icon', className].filter(Boolean).join(' ')} aria-hidden={label ? undefined : true} aria-label={label}>
      <Lucide size={px} strokeWidth={strokeWidth} absoluteStrokeWidth={false} {...rest} />
    </span>
  );
}

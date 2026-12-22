import type { AnchorHTMLAttributes, ButtonHTMLAttributes, ReactNode } from 'react';
import type { LucideIcon } from 'lucide-react';
import { Loader2 } from 'lucide-react';
import { Icon } from './Icon';

export type ButtonVariant = 'primary' | 'secondary' | 'ghost' | 'danger' | 'elevated';
export type ButtonSize = 'md' | 'lg';

export type ButtonProps = ButtonHTMLAttributes<HTMLButtonElement> & {
  variant?: ButtonVariant;
  size?: ButtonSize;
  icon?: LucideIcon;
  loading?: boolean;
  iconOnly?: boolean;
};

export function Button({
  variant = 'secondary',
  size = 'md',
  icon,
  loading = false,
  iconOnly = false,
  className,
  children,
  disabled,
  type = 'button',
  ...rest
}: ButtonProps) {
  const classes = [
    'mui-btn',
    `mui-btn--${variant}`,
    size === 'lg' ? 'mui-btn--lg' : null,
    iconOnly ? 'mui-btn--icon-only' : null,
    loading ? 'mui-btn--loading' : null,
    className
  ]
    .filter(Boolean)
    .join(' ');

  // Loading uses native disabled so Enter/Space and form submit cannot re-fire;
  // .mui-btn--loading:disabled keeps full opacity so it stays distinct from a disabled button.
  const { onClick, ...buttonRest } = rest;
  const isDisabled = Boolean(disabled || loading);
  return (
    <button
      type={type}
      className={classes}
      disabled={isDisabled}
      aria-disabled={isDisabled || undefined}
      aria-busy={loading || undefined}
      onClick={(event) => {
        if (loading) {
          event.preventDefault();
          event.stopPropagation();
          return;
        }
        onClick?.(event);
      }}
      {...buttonRest}
    >
      {loading ? (
        <Icon icon={Loader2} size={iconOnly || size === 'lg' ? 'iconButton' : 'button'} className="mui-btn__spinner" />
      ) : icon ? (
        <Icon icon={icon} size={iconOnly ? 'iconButton' : size === 'lg' ? 'buttonLg' : 'button'} />
      ) : null}
      {!iconOnly ? children : null}
      {iconOnly && !children ? <span className="sr-only">{rest['aria-label']}</span> : null}
    </button>
  );
}

export function ButtonLink({
  variant = 'secondary',
  size = 'md',
  icon,
  className,
  children,
  ...rest
}: {
  href: string;
  variant?: ButtonVariant;
  size?: ButtonSize;
  icon?: LucideIcon;
  className?: string;
  children?: ReactNode;
} & AnchorHTMLAttributes<HTMLAnchorElement>) {
  const classes = ['mui-btn', `mui-btn--${variant}`, size === 'lg' ? 'mui-btn--lg' : null, className]
    .filter(Boolean)
    .join(' ');
  return (
    <a className={classes} {...rest}>
      {icon ? <Icon icon={icon} size={size === 'lg' ? 'buttonLg' : 'button'} /> : null}
      {children}
    </a>
  );
}

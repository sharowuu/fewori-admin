import type { ReactNode } from 'react';
import { morrowUiFontClassName } from './fonts';
import './fonts.css';
import './tokens.css';
import './components.css';
import './legacy-in-mui.css';

type MorrowUiProps = {
  children: ReactNode;
  className?: string;
  as?: 'div' | 'section' | 'main';
};

/** Scopes Morrow design tokens + fonts. Existing pages stay on globals.css. */
export function MorrowUi({ children, className, as: Tag = 'div' }: MorrowUiProps) {
  const classes = ['morrow-ui', morrowUiFontClassName, className].filter(Boolean).join(' ');
  return <Tag className={classes}>{children}</Tag>;
}

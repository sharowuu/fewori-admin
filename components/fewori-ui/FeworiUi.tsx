import type { ReactNode } from 'react';
import { feworiUiFontClassName } from './fonts';
import './fonts.css';
import './tokens.css';
import './components.css';
import './legacy-in-mui.css';

type FeworiUiProps = {
  children: ReactNode;
  className?: string;
  as?: 'div' | 'section' | 'main';
};

/** Scopes Fewori design tokens + fonts. Existing pages stay on globals.css. */
export function FeworiUi({ children, className, as: Tag = 'div' }: FeworiUiProps) {
  const classes = ['fewori-ui', feworiUiFontClassName, className].filter(Boolean).join(' ');
  return <Tag className={classes}>{children}</Tag>;
}

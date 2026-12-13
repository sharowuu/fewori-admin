import type { InputHTMLAttributes, ReactNode } from 'react';
import { renderFieldLabel } from './field-label';

export type InputProps = InputHTMLAttributes<HTMLInputElement> & {
  label?: ReactNode;
  hint?: ReactNode;
  error?: ReactNode;
};

export function Input({ label, hint, error, className, id, ...rest }: InputProps) {
  const inputId = id || rest.name;
  return (
    <label className="mui-field">
      {label ? <span className="mui-field__label">{renderFieldLabel(label)}</span> : null}
      <input
        id={inputId}
        className={['mui-input', error ? 'mui-input--error' : null, className].filter(Boolean).join(' ')}
        aria-invalid={error ? true : undefined}
        {...rest}
      />
      {error ? <span className="mui-field__error">{error}</span> : hint ? <span className="mui-field__hint">{hint}</span> : null}
    </label>
  );
}

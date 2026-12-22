import type { TextareaHTMLAttributes, ReactNode } from 'react';
import { renderFieldLabel } from './field-label';

export type TextareaProps = TextareaHTMLAttributes<HTMLTextAreaElement> & {
  label?: ReactNode;
  hint?: ReactNode;
  error?: ReactNode;
};

export function Textarea({ label, hint, error, className, id, ...rest }: TextareaProps) {
  const inputId = id || rest.name;
  return (
    <label className="mui-field">
      {label ? <span className="mui-field__label">{renderFieldLabel(label)}</span> : null}
      <textarea
        id={inputId}
        className={['mui-textarea', error ? 'mui-textarea--error' : null, className].filter(Boolean).join(' ')}
        aria-invalid={error ? true : undefined}
        {...rest}
      />
      {error ? <span className="mui-field__error">{error}</span> : hint ? <span className="mui-field__hint">{hint}</span> : null}
    </label>
  );
}

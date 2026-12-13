'use client';

import type { ChangeEvent, DragEvent, InputHTMLAttributes, ReactNode } from 'react';
import { useId, useRef, useState } from 'react';
import { Upload as UploadIcon } from 'lucide-react';
import { Icon } from './Icon';
import { renderFieldLabel } from './field-label';

export type UploadProps = Omit<InputHTMLAttributes<HTMLInputElement>, 'type' | 'onChange' | 'value'> & {
  label?: ReactNode;
  hint?: ReactNode;
  error?: ReactNode;
  /** Shown inside the dropzone when no file is chosen. */
  placeholder?: ReactNode;
  onFileChange?: (file: File | null) => void;
  /** When false, the dropzone keeps the placeholder even after a file is chosen (auto-upload flows). Default true. */
  showSelectedFile?: boolean;
};

function formatFileSize(bytes: number) {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / 1024 / 1024).toFixed(1)} MB`;
}

/**
 * Standard click-or-drag upload control. Keeps a real file input for form posts.
 */
export function Upload({
  label,
  hint,
  error,
  placeholder = '拖拽文件到此处，或点击选择',
  onFileChange,
  showSelectedFile = true,
  className,
  id,
  disabled,
  accept,
  required,
  name,
  multiple,
  ...rest
}: UploadProps) {
  const generatedId = useId().replaceAll(':', '');
  const inputId = id || name || `mui-upload-${generatedId}`;
  const inputRef = useRef<HTMLInputElement>(null);
  const [dragging, setDragging] = useState(false);
  const [fileName, setFileName] = useState('');
  const [fileSize, setFileSize] = useState(0);

  function applyFile(file: File | null) {
    setFileName(file?.name || '');
    setFileSize(file?.size || 0);
    onFileChange?.(file);
  }

  function handleChange(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0] ?? null;
    applyFile(file);
  }

  function handleDrop(event: DragEvent<HTMLDivElement>) {
    event.preventDefault();
    setDragging(false);
    if (disabled) return;
    const file = event.dataTransfer.files?.[0] ?? null;
    if (!file || !inputRef.current) return;
    const transfer = new DataTransfer();
    transfer.items.add(file);
    inputRef.current.files = transfer.files;
    // Assigning files does not fire change. Dispatch once so handleChange applies the file.
    inputRef.current.dispatchEvent(new Event('change', { bubbles: true }));
  }

  return (
    <div className={['mui-field', className].filter(Boolean).join(' ')}>
      {label ? <span className="mui-field__label">{renderFieldLabel(label)}</span> : null}
      <div
        className={[
          'mui-upload',
          dragging ? 'mui-upload--dragging' : null,
          error ? 'mui-upload--error' : null,
          disabled ? 'mui-upload--disabled' : null
        ]
          .filter(Boolean)
          .join(' ')}
        onDragEnter={event => {
          event.preventDefault();
          if (!disabled) setDragging(true);
        }}
        onDragOver={event => {
          event.preventDefault();
          if (!disabled) setDragging(true);
        }}
        onDragLeave={event => {
          event.preventDefault();
          setDragging(false);
        }}
        onDrop={handleDrop}
        onClick={event => {
          if (disabled) return;
          if (event.target === inputRef.current) return;
          inputRef.current?.click();
        }}
        role="button"
        tabIndex={disabled ? -1 : 0}
        onKeyDown={event => {
          if (disabled) return;
          if (event.key === 'Enter' || event.key === ' ') {
            event.preventDefault();
            inputRef.current?.click();
          }
        }}
      >
        <input
          {...rest}
          ref={inputRef}
          id={inputId}
          className="mui-upload__input"
          type="file"
          name={name}
          accept={accept}
          required={required}
          disabled={disabled}
          multiple={multiple}
          onChange={handleChange}
        />
        <Icon icon={UploadIcon} size={20} className="mui-upload__icon" />
        <div className="mui-upload__copy">
          {showSelectedFile && fileName ? (
            <>
              <strong className="mui-upload__name">{fileName}</strong>
              <span className="mui-upload__meta">{formatFileSize(fileSize)}</span>
            </>
          ) : (
            <span className="mui-upload__placeholder">{placeholder}</span>
          )}
        </div>
      </div>
      {error ? <span className="mui-field__error">{error}</span> : hint ? <span className="mui-field__hint">{hint}</span> : null}
    </div>
  );
}

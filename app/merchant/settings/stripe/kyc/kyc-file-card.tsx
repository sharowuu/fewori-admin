'use client';

import type { ReactNode } from 'react';
import { Trash2 } from 'lucide-react';
import { Button, FileTypeIcon } from '@/components/fewori-ui';

function formatSize(bytes: number) {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(2)} KB`;
  return `${(bytes / 1024 / 1024).toFixed(2)} MB`;
}

export function KycFileCard({
  mimeType,
  filename,
  href,
  sizeBytes,
  uploading = false,
  error,
  onRemove,
  removeLabel = '删除',
  removeForm
}: {
  mimeType?: string | null;
  filename: string;
  href?: string;
  sizeBytes?: number;
  uploading?: boolean;
  error?: string | null;
  onRemove?: () => void;
  removeLabel?: string;
  removeForm?: ReactNode;
}) {
  const stateClass = error ? 'mui-file-card--error' : uploading ? 'mui-file-card--focus' : '';

  return (
    <article className={['mui-file-card', stateClass].filter(Boolean).join(' ')}>
      <FileTypeIcon mimeType={mimeType} filename={filename} size={40} />
      <div className="mui-file-card__body">
        <div className="mui-file-card__name">
          {href ? (
            <a href={href} target="_blank" rel="noreferrer">
              {filename}
            </a>
          ) : (
            filename
          )}
        </div>
        {error ? <div className="mui-file-card__error">{error}</div> : null}
        {!error && uploading ? (
          <div className="mui-file-card__progress" aria-hidden="true">
            <span style={{ width: '60%' }} />
          </div>
        ) : null}
        {!error && !uploading && sizeBytes != null ? (
          <div className="mui-file-card__meta">{formatSize(sizeBytes)}</div>
        ) : null}
      </div>
      <div className="mui-file-card__actions">
        {removeForm ? (
          removeForm
        ) : onRemove ? (
          <Button variant="ghost" iconOnly icon={Trash2} aria-label={removeLabel} onClick={onRemove} />
        ) : null}
      </div>
    </article>
  );
}

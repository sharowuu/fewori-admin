'use client';

import type { CSSProperties } from 'react';

type FileKind = 'pdf' | 'image' | 'file';

function kindFromMime(mimeType?: string | null, filename?: string | null): FileKind {
  const mime = (mimeType || '').toLowerCase();
  const name = (filename || '').toLowerCase();
  if (mime === 'application/pdf' || name.endsWith('.pdf')) return 'pdf';
  if (mime.startsWith('image/') || /\.(png|jpe?g|gif|webp|bmp)$/.test(name)) return 'image';
  return 'file';
}

function PdfGlyph({ size }: { size: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 40 48" fill="none" aria-hidden="true">
      <path
        d="M6 2h18l10 10v32a4 4 0 0 1-4 4H6a4 4 0 0 1-4-4V6a4 4 0 0 1 4-4Z"
        fill="#F3F4F6"
        stroke="#D1D5DB"
        strokeWidth="1.5"
      />
      <path d="M24 2v8a2 2 0 0 0 2 2h8" fill="#E5E7EB" stroke="#D1D5DB" strokeWidth="1.5" />
      <rect x="5" y="22" width="30" height="14" rx="2" fill="#E11D48" />
      <text
        x="20"
        y="32.5"
        textAnchor="middle"
        fill="#fff"
        fontSize="8"
        fontWeight="700"
        fontFamily="ui-sans-serif, system-ui, sans-serif"
      >
        PDF
      </text>
    </svg>
  );
}

function ImageGlyph({ size }: { size: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 40 48" fill="none" aria-hidden="true">
      <path
        d="M6 2h18l10 10v32a4 4 0 0 1-4 4H6a4 4 0 0 1-4-4V6a4 4 0 0 1 4-4Z"
        fill="#EFF6FF"
        stroke="#BFDBFE"
        strokeWidth="1.5"
      />
      <path d="M24 2v8a2 2 0 0 0 2 2h8" fill="#DBEAFE" stroke="#BFDBFE" strokeWidth="1.5" />
      <rect x="8" y="22" width="24" height="16" rx="2" fill="#3B82F6" opacity="0.15" />
      <circle cx="14" cy="28" r="2.5" fill="#3B82F6" />
      <path d="M10 36l6-6 4 4 4-5 6 7H10Z" fill="#3B82F6" />
    </svg>
  );
}

function GenericGlyph({ size }: { size: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 40 48" fill="none" aria-hidden="true">
      <path
        d="M6 2h18l10 10v32a4 4 0 0 1-4 4H6a4 4 0 0 1-4-4V6a4 4 0 0 1 4-4Z"
        fill="#F3F4F6"
        stroke="#D1D5DB"
        strokeWidth="1.5"
      />
      <path d="M24 2v8a2 2 0 0 0 2 2h8" fill="#E5E7EB" stroke="#D1D5DB" strokeWidth="1.5" />
      <rect x="10" y="24" width="20" height="2.5" rx="1" fill="#9CA3AF" />
      <rect x="10" y="30" width="16" height="2.5" rx="1" fill="#9CA3AF" />
      <rect x="10" y="36" width="12" height="2.5" rx="1" fill="#9CA3AF" />
    </svg>
  );
}

export function FileTypeIcon({
  mimeType,
  filename,
  size = 40,
  className,
  style
}: {
  mimeType?: string | null;
  filename?: string | null;
  size?: number;
  className?: string;
  style?: CSSProperties;
}) {
  const kind = kindFromMime(mimeType, filename);
  const glyph =
    kind === 'pdf' ? <PdfGlyph size={size} /> : kind === 'image' ? <ImageGlyph size={size} /> : <GenericGlyph size={size} />;
  return (
    <span className={['mui-file-type-icon', className].filter(Boolean).join(' ')} style={style} aria-hidden="true" data-kind={kind}>
      {glyph}
    </span>
  );
}

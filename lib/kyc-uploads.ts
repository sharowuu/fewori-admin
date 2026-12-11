import { createHash, randomUUID } from 'node:crypto';
import fs from 'node:fs/promises';
import path from 'node:path';

const uploadRoot = path.resolve(process.env.MORROW_KYC_UPLOAD_DIR || 'data/kyc-uploads');

export const MAX_KYC_FILE_BYTES = 10 * 1024 * 1024;

const allowedTypes: Record<string, { extension: string; matches: (buffer: Buffer) => boolean }> = {
  'application/pdf': {
    extension: 'pdf',
    matches: buffer => buffer.subarray(0, 5).toString('ascii') === '%PDF-'
  },
  'image/jpeg': {
    extension: 'jpg',
    matches: buffer => buffer.length >= 3 && buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff
  },
  'image/png': {
    extension: 'png',
    matches: buffer => buffer.length >= 8 && buffer.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))
  }
};

function isFile(value: unknown): value is File {
  if (typeof value !== 'object' || value === null) return false;
  const candidate = value as { size?: unknown; type?: unknown; arrayBuffer?: unknown; name?: unknown };
  return typeof candidate.size === 'number'
    && typeof candidate.type === 'string'
    && typeof candidate.name === 'string'
    && typeof candidate.arrayBuffer === 'function';
}

function cleanFilename(name: string) {
  const base = path.basename(name).replace(/[\u0000-\u001f\u007f]/g, '').trim();
  return (base || 'kyc-document').slice(0, 180);
}

export async function saveKycDocumentFile(file: unknown, caseId: string) {
  if (!isFile(file) || file.size === 0) {
    throw new Error('请选择要上传的证件或企业文件');
  }
  if (file.size > MAX_KYC_FILE_BYTES) {
    throw new Error('单个文件不能超过 10MB');
  }
  const allowed = allowedTypes[file.type];
  if (!allowed) {
    throw new Error('文件仅支持 PDF、JPG、JPEG 或 PNG 格式');
  }

  const buffer = Buffer.from(await file.arrayBuffer());
  if (!allowed.matches(buffer)) {
    throw new Error('文件内容与格式不匹配，请重新选择原始文件');
  }

  const safeCaseId = caseId.replace(/[^a-zA-Z0-9_-]/g, '');
  if (!safeCaseId) throw new Error('KYC 案例无效');
  const fileId = randomUUID();
  const relativeKey = path.join(safeCaseId, fileId.slice(0, 2), `${fileId}.${allowed.extension}`);
  const filePath = path.resolve(uploadRoot, relativeKey);
  if (!filePath.startsWith(`${uploadRoot}${path.sep}`)) throw new Error('文件存储路径无效');

  await fs.mkdir(path.dirname(filePath), { recursive: true, mode: 0o700 });
  await fs.writeFile(filePath, buffer, { mode: 0o600 });

  return {
    originalFilename: cleanFilename(file.name),
    storageKey: relativeKey,
    mimeType: file.type,
    sizeBytes: buffer.byteLength,
    sha256: createHash('sha256').update(buffer).digest('hex')
  };
}

export function resolveKycStoragePath(storageKey: string) {
  const filePath = path.resolve(uploadRoot, storageKey);
  if (!filePath.startsWith(`${uploadRoot}${path.sep}`)) return null;
  return filePath;
}

export async function deleteKycDocumentFile(storageKey: string | null) {
  if (!storageKey) return;
  const filePath = resolveKycStoragePath(storageKey);
  if (!filePath) return;
  await fs.unlink(filePath).catch(() => undefined);
}

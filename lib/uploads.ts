import { randomUUID } from 'node:crypto';
import fs from 'node:fs/promises';
import path from 'node:path';

const uploadRoot = path.resolve(process.env.FEWORI_UPLOAD_DIR || 'data/uploads');

const extensions: Record<string, string> = {
  'image/jpeg': 'jpg',
  'image/png': 'png',
  'image/webp': 'webp'
};

export const MAX_IMAGE_BYTES = 5 * 1024 * 1024;

export function isUploadedFile(value: unknown): value is File {
  if (typeof value !== 'object' || value === null) return false;
  const candidate = value as { size?: unknown; type?: unknown; arrayBuffer?: unknown };
  return typeof candidate.size === 'number'
    && typeof candidate.type === 'string'
    && typeof candidate.arrayBuffer === 'function';
}

export async function saveProductImage(file: File) {
  if (!isUploadedFile(file) || file.size === 0) {
    throw new Error('请上传一张商品封面图');
  }

  if (!extensions[file.type]) {
    throw new Error('图片仅支持 JPG、PNG 或 WEBP 格式');
  }

  if (file.size > MAX_IMAGE_BYTES) {
    throw new Error('图片不能超过 5MB');
  }

  const filename = `${randomUUID()}.${extensions[file.type]}`;
  const directory = path.join(uploadRoot, 'products');
  await fs.mkdir(directory, { recursive: true });
  await fs.writeFile(path.join(directory, filename), Buffer.from(await file.arrayBuffer()));

  return `/media/products/${filename}`;
}

export async function deleteUploadedImage(imageUrl: string | null) {
  if (!imageUrl?.startsWith('/media/')) return;

  const relativePath = imageUrl.replace('/media/', '');
  const filePath = path.resolve(uploadRoot, relativePath);
  if (!filePath.startsWith(`${uploadRoot}${path.sep}`)) return;

  await fs.unlink(filePath).catch(() => undefined);
}

export function resolveUploadPath(parts: string[]) {
  const filePath = path.resolve(uploadRoot, ...parts);
  if (!filePath.startsWith(`${uploadRoot}${path.sep}`)) return null;
  return filePath;
}

export function contentTypeForPath(filePath: string) {
  switch (path.extname(filePath).toLowerCase()) {
    case '.jpg':
    case '.jpeg': return 'image/jpeg';
    case '.png': return 'image/png';
    case '.webp': return 'image/webp';
    default: return 'application/octet-stream';
  }
}

export async function saveEnhancedProductImage(buffer: Buffer, mimeType: string) {
  const ext = extensions[mimeType] || 'png';
  if (buffer.length === 0 || buffer.length > MAX_IMAGE_BYTES * 2) {
    throw new Error('美化后的图片大小异常');
  }

  const filename = `enhanced-${randomUUID()}.${ext}`;
  const directory = path.join(uploadRoot, 'products');
  await fs.mkdir(directory, { recursive: true });
  await fs.writeFile(path.join(directory, filename), buffer);

  return `/media/products/${filename}`;
}

export async function readProductImageBuffer(imageUrl: string | null): Promise<{
  buffer: Buffer;
  mimeType: string;
  filename: string;
} | null> {
  if (!imageUrl || !imageUrl.startsWith('/media/products/')) return null;
  const filename = imageUrl.slice('/media/products/'.length);
  if (!filename || filename.includes('/') || filename.includes('\\') || filename.includes('..')) {
    return null;
  }
  const filePath = resolveUploadPath(['products', filename]);
  if (!filePath) return null;
  try {
    const buffer = await fs.readFile(filePath);
    return {
      buffer,
      mimeType: contentTypeForPath(filePath),
      filename
    };
  } catch {
    return null;
  }
}

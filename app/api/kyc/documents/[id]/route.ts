import { createHash } from 'node:crypto';
import fs from 'node:fs/promises';
import { NextResponse } from 'next/server';
import { getCurrentAdmin } from '@/lib/admin-auth';
import { getCurrentMerchant } from '@/lib/auth';
import { getKycDocumentForAccess } from '@/lib/kyc';
import { resolveKycStoragePath } from '@/lib/kyc-uploads';

export const dynamic = 'force-dynamic';

export async function GET(
  _request: Request,
  { params }: { params: { id: string } }
) {
  const [merchant, admin] = await Promise.all([
    getCurrentMerchant(),
    getCurrentAdmin()
  ]);

  if (!merchant && !admin) {
    return new NextResponse('Unauthorized', { status: 401 });
  }

  const document = await getKycDocumentForAccess(params.id);
  if (!document) {
    return new NextResponse('Not found', { status: 404 });
  }

  if (!admin && (merchant?.merchantStatus !== 'active' || merchant.merchantId !== document.merchantId)) {
    return new NextResponse('Forbidden', { status: 403 });
  }

  const filePath = resolveKycStoragePath(document.storageKey);
  if (!filePath) {
    return new NextResponse('Not found', { status: 404 });
  }

  try {
    const file = await fs.readFile(filePath);
    if (file.byteLength !== document.sizeBytes || createHash('sha256').update(file).digest('hex') !== document.sha256) {
      return new NextResponse('File integrity check failed', { status: 409, headers: { 'Cache-Control': 'private, no-store' } });
    }
    const encodedFilename = encodeURIComponent(document.originalFilename);
    return new NextResponse(new Uint8Array(file), {
      headers: {
        'Content-Type': document.mimeType,
        'Content-Length': String(file.byteLength),
        'Content-Disposition': `attachment; filename="kyc-document"; filename*=UTF-8''${encodedFilename}`,
        'Cache-Control': 'private, no-store',
        'X-Content-Type-Options': 'nosniff'
      }
    });
  } catch {
    return new NextResponse('Not found', { status: 404 });
  }
}

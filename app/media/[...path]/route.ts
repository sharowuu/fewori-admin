import fs from 'node:fs/promises';
import { NextResponse } from 'next/server';
import { contentTypeForPath, resolveUploadPath } from '@/lib/uploads';

export async function GET(
  _request: Request,
  { params }: { params: { path: string[] } }
) {
  const filePath = resolveUploadPath(params.path);
  if (!filePath) return new NextResponse('Not found', { status: 404 });

  try {
    const file = await fs.readFile(filePath);
    return new NextResponse(file, {
      headers: {
        'Content-Type': contentTypeForPath(filePath),
        'Cache-Control': 'public, max-age=31536000, immutable'
      }
    });
  } catch {
    return new NextResponse('Not found', { status: 404 });
  }
}

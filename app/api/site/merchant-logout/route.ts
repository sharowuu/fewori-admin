import { createHash } from 'node:crypto';
import { cookies } from 'next/headers';
import { NextResponse } from 'next/server';
import { SESSION_COOKIE } from '@/lib/auth';
import { getDatabase, writeDatabase } from '@/lib/db';

export const dynamic = 'force-dynamic';

// 官网本地预览来源。只有这个来源可以携带凭证清除商家会话。
const SITE_ORIGIN = 'http://127.0.0.1:8000';

function responseHeaders(origin: string | null) {
  const headers = new Headers({
    'Cache-Control': 'no-store',
    Vary: 'Origin'
  });
  if (origin === SITE_ORIGIN) {
    headers.set('Access-Control-Allow-Origin', SITE_ORIGIN);
    headers.set('Access-Control-Allow-Credentials', 'true');
  }
  return headers;
}

// 官网「Log out」和「Switch account」调用：只清除商家会话（当前环境的 SESSION_COOKIE），
// 不碰买家或管理员的会话 cookie。不跳转，由官网决定留在官网还是进入登录页。
// 不返回任何登录凭证。
export async function POST(request: Request) {
  const origin = request.headers.get('origin');
  const headers = responseHeaders(origin);
  if (origin !== SITE_ORIGIN) {
    return NextResponse.json({ ok: false }, { status: 403, headers });
  }

  try {
    const cookieStore = await cookies();
    const token = cookieStore.get(SESSION_COOKIE)?.value;
    if (token) {
      const database = await getDatabase();
      writeDatabase(database, 'DELETE FROM sessions WHERE token_hash = ?', [
        createHash('sha256').update(token).digest('hex')
      ]);
    }
    cookieStore.delete(SESSION_COOKIE);
    return NextResponse.json({ ok: true, loggedIn: false }, { headers });
  } catch {
    return NextResponse.json({ ok: false }, { status: 500, headers });
  }
}

export async function OPTIONS(request: Request) {
  const origin = request.headers.get('origin');
  const headers = responseHeaders(origin);
  if (origin !== SITE_ORIGIN) {
    return new NextResponse(null, { status: 403, headers });
  }
  headers.set('Access-Control-Allow-Methods', 'POST, OPTIONS');
  headers.set('Access-Control-Allow-Headers', 'Content-Type');
  return new NextResponse(null, { status: 204, headers });
}

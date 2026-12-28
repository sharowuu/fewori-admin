import { createHash } from 'node:crypto';
import { cookies } from 'next/headers';
import { NextResponse } from 'next/server';
import { SESSION_COOKIE } from '@/lib/auth';
import { getDatabase, queryOne } from '@/lib/db';

export const dynamic = 'force-dynamic';

// 官网本地预览来源。只有这个来源可以携带凭证读取登录状态。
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

// 只读地复用商家会话判断：只看商家会话 cookie，不看买家或管理员会话。
// 与 getCurrentMerchant 不同，这里在会话过期时不删除记录，保证接口不写数据库。
async function readMerchantDisplayName(): Promise<string | null> {
  const token = (await cookies()).get(SESSION_COOKIE)?.value;
  if (!token) return null;

  const database = await getDatabase();
  const row = queryOne(database, `
    SELECT s.expires_at, u.name, m.status AS merchant_status
    FROM sessions s
    JOIN merchant_users u ON u.id = s.user_id
    JOIN merchants m ON m.id = u.merchant_id
    WHERE s.token_hash = ?
    LIMIT 1
  `, [createHash('sha256').update(token).digest('hex')]);

  if (!row) return null;
  if (new Date(String(row.expires_at)).getTime() <= Date.now()) return null;
  // 已停用的商家进入后台会被送回登录页，这里按未登录处理。
  if (String(row.merchant_status || 'active') === 'suspended') return null;
  return String(row.name ?? '');
}

export async function GET(request: Request) {
  const headers = responseHeaders(request.headers.get('origin'));
  try {
    const merchantName = await readMerchantDisplayName();
    if (merchantName === null) {
      return NextResponse.json({ loggedIn: false }, { headers });
    }
    return NextResponse.json({ loggedIn: true, merchantName }, { headers });
  } catch {
    return NextResponse.json({ loggedIn: false }, { status: 500, headers });
  }
}

export async function OPTIONS(request: Request) {
  const origin = request.headers.get('origin');
  const headers = responseHeaders(origin);
  if (origin !== SITE_ORIGIN) {
    return new NextResponse(null, { status: 403, headers });
  }
  headers.set('Access-Control-Allow-Methods', 'GET, OPTIONS');
  return new NextResponse(null, { status: 204, headers });
}

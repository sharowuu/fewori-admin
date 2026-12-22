import { createHash, randomBytes, randomUUID } from 'node:crypto';
import { cookies } from 'next/headers';
import { redirect } from 'next/navigation';
import { getDatabase, queryOne, writeDatabase } from './db';

export const SESSION_COOKIE = process.env.FEWORI_STRIPE_SANDBOX === '1' ? 'fewori_sandbox_session' : 'fewori_session';
const SESSION_DAYS = 7;

export type CurrentMerchant = {
  userId: string;
  merchantId: string;
  email: string;
  name: string;
  merchantStatus: 'active' | 'suspended';
  sessionId: string;
};

function hashToken(token: string) {
  return createHash('sha256').update(token).digest('hex');
}

export async function createMerchantUser(input: {
  email: string;
  passwordHash: string;
  merchantName: string;
}) {
  const database = await getDatabase();
  const now = new Date().toISOString();
  const merchantId = `mer_${randomUUID().replaceAll('-', '').slice(0, 20)}`;
  const userId = `usr_${randomUUID().replaceAll('-', '').slice(0, 20)}`;

  database.run('BEGIN');
  try {
    database.run(`
      INSERT INTO merchants (id, name, created_at) VALUES (?, ?, ?)
    `, [merchantId, input.merchantName, now]);
    database.run(`
      INSERT INTO merchant_users (id, merchant_id, email, password_hash, name, created_at)
      VALUES (?, ?, ?, ?, ?, ?)
    `, [userId, merchantId, input.email, input.passwordHash, input.merchantName, now]);
    database.run('COMMIT');
    writeDatabase(database, 'SELECT 1');
  } catch (error) {
    database.run('ROLLBACK');
    throw error;
  }

  return { merchantId, userId };
}

export async function findUserByEmail(email: string) {
  const database = await getDatabase();
  return queryOne(database, `
    SELECT * FROM merchant_users WHERE email = ? COLLATE NOCASE LIMIT 1
  `, [email]);
}

export async function createSession(userId: string, merchantId: string) {
  const database = await getDatabase();
  const rawToken = randomBytes(32).toString('hex');
  const tokenHash = hashToken(rawToken);
  const sessionId = `ses_${randomUUID().replaceAll('-', '').slice(0, 20)}`;
  const now = new Date();
  const expiresAt = new Date(now.getTime() + SESSION_DAYS * 24 * 60 * 60 * 1000);

  writeDatabase(database, `
    INSERT INTO sessions (id, token_hash, user_id, merchant_id, expires_at, created_at)
    VALUES (?, ?, ?, ?, ?, ?)
  `, [sessionId, tokenHash, userId, merchantId, expiresAt.toISOString(), now.toISOString()]);

  const cookieStore = await cookies();
  cookieStore.set(SESSION_COOKIE, rawToken, {
    httpOnly: true,
    sameSite: 'lax',
    secure: process.env.FEWORI_SECURE_COOKIE === '1',
    path: '/',
    expires: expiresAt
  });
}

export async function getCurrentMerchant(): Promise<CurrentMerchant | null> {
  const cookieStore = await cookies();
  const token = cookieStore.get(SESSION_COOKIE)?.value;
  if (!token) return null;

  const database = await getDatabase();
  const row = queryOne(database, `
    SELECT
      s.id AS session_id,
      s.expires_at,
      u.id AS user_id,
      u.merchant_id,
      u.email,
      u.name,
      m.status AS merchant_status
    FROM sessions s
    JOIN merchant_users u ON u.id = s.user_id
    JOIN merchants m ON m.id = u.merchant_id
    WHERE s.token_hash = ?
    LIMIT 1
  `, [hashToken(token)]);

  if (!row) return null;
  if (new Date(String(row.expires_at)).getTime() <= Date.now()) {
    writeDatabase(database, 'DELETE FROM sessions WHERE id = ?', [String(row.session_id)]);
    return null;
  }

  return {
    userId: String(row.user_id),
    merchantId: String(row.merchant_id),
    email: String(row.email),
    name: String(row.name),
    merchantStatus: String(row.merchant_status || 'active') as 'active' | 'suspended',
    sessionId: String(row.session_id)
  };
}

export async function getMerchantStatus(merchantId: string) {
  const database = await getDatabase();
  const row = queryOne(database, 'SELECT status FROM merchants WHERE id = ? LIMIT 1', [merchantId]);
  return row ? String(row.status) as 'active' | 'suspended' : null;
}

export async function requireMerchant() {
  const merchant = await getCurrentMerchant();
  if (!merchant) redirect('/login');
  if (merchant.merchantStatus === 'suspended') redirect('/login?error=suspended');
  return merchant;
}

export async function deleteCurrentSession() {
  const cookieStore = await cookies();
  const token = cookieStore.get(SESSION_COOKIE)?.value;
  if (token) {
    const database = await getDatabase();
    writeDatabase(database, 'DELETE FROM sessions WHERE token_hash = ?', [hashToken(token)]);
  }
  cookieStore.delete(SESSION_COOKIE);
}

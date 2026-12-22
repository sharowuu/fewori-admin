import { createHash, randomBytes, randomUUID } from 'node:crypto';
import { cookies } from 'next/headers';
import { redirect } from 'next/navigation';
import { getDatabase, queryOne, writeDatabase } from './db';

export const ADMIN_SESSION_COOKIE = process.env.FEWORI_STRIPE_SANDBOX === '1' ? 'fewori_sandbox_admin_session' : 'fewori_admin_session';
const SESSION_DAYS = 2;

export type CurrentAdmin = {
  id: string;
  email: string;
  name: string;
  sessionId: string;
};

function hashToken(token: string) {
  return createHash('sha256').update(token).digest('hex');
}

export async function findAdminByEmail(email: string) {
  const database = await getDatabase();
  return queryOne(database, `
    SELECT * FROM admin_users WHERE email = ? COLLATE NOCASE LIMIT 1
  `, [email]);
}

export async function createAdminSession(adminId: string) {
  const database = await getDatabase();
  const rawToken = randomBytes(32).toString('hex');
  const tokenHash = hashToken(rawToken);
  const sessionId = `ases_${randomUUID().replaceAll('-', '').slice(0, 20)}`;
  const now = new Date();
  const expiresAt = new Date(now.getTime() + SESSION_DAYS * 24 * 60 * 60 * 1000);

  writeDatabase(database, `
    INSERT INTO admin_sessions (id, token_hash, admin_id, expires_at, created_at)
    VALUES (?, ?, ?, ?, ?)
  `, [sessionId, tokenHash, adminId, expiresAt.toISOString(), now.toISOString()]);

  const cookieStore = await cookies();
  cookieStore.set(ADMIN_SESSION_COOKIE, rawToken, {
    httpOnly: true,
    sameSite: 'lax',
    secure: process.env.FEWORI_SECURE_COOKIE === '1',
    path: '/',
    expires: expiresAt
  });
}

export async function getCurrentAdmin(): Promise<CurrentAdmin | null> {
  const cookieStore = await cookies();
  const token = cookieStore.get(ADMIN_SESSION_COOKIE)?.value;
  if (!token) return null;

  const database = await getDatabase();
  const row = queryOne(database, `
    SELECT s.id AS session_id, s.expires_at, u.id, u.email, u.name
    FROM admin_sessions s
    JOIN admin_users u ON u.id = s.admin_id
    WHERE s.token_hash = ?
    LIMIT 1
  `, [hashToken(token)]);

  if (!row) return null;
  if (new Date(String(row.expires_at)).getTime() <= Date.now()) {
    writeDatabase(database, 'DELETE FROM admin_sessions WHERE id = ?', [String(row.session_id)]);
    return null;
  }

  return {
    id: String(row.id),
    email: String(row.email),
    name: String(row.name),
    sessionId: String(row.session_id)
  };
}

export async function requireAdmin() {
  const admin = await getCurrentAdmin();
  if (!admin) redirect('/ops/login');
  return admin;
}

export async function deleteAdminSession() {
  const cookieStore = await cookies();
  const token = cookieStore.get(ADMIN_SESSION_COOKIE)?.value;
  if (token) {
    const database = await getDatabase();
    writeDatabase(database, 'DELETE FROM admin_sessions WHERE token_hash = ?', [hashToken(token)]);
  }
  cookieStore.delete(ADMIN_SESSION_COOKIE);
}

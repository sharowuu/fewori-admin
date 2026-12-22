import { createHash, randomBytes, randomUUID } from 'node:crypto';
import { cookies } from 'next/headers';
import { redirect } from 'next/navigation';
import { getDatabase, queryOne, writeDatabase } from './db';

export const BUYER_SESSION_COOKIE = process.env.FEWORI_STRIPE_SANDBOX === '1' ? 'fewori_sandbox_buyer_session' : 'fewori_buyer_session';
const SESSION_DAYS = 7;

export type CurrentBuyer = {
  id: string;
  email: string;
  name: string;
  phoneE164: string | null;
  sessionId: string;
};

export type BuyerCheckoutDefaults = {
  customerName: string;
  customerPhone: string;
  shippingCountry: string;
  shippingProvince: string;
  shippingCity: string;
  shippingAddress: string;
  shippingPostal: string;
};

function hashToken(token: string) {
  return createHash('sha256').update(token).digest('hex');
}

export async function createBuyerUser(input: {
  email: string;
  passwordHash: string;
  name: string;
}) {
  const database = await getDatabase();
  const now = new Date().toISOString();
  const id = `buy_${randomUUID().replaceAll('-', '').slice(0, 20)}`;

  writeDatabase(database, `
    INSERT INTO buyer_users (id, email, password_hash, name, created_at)
    VALUES (?, ?, ?, ?, ?)
  `, [id, input.email, input.passwordHash, input.name, now]);

  return { id };
}

export async function findBuyerByEmail(email: string) {
  const database = await getDatabase();
  return queryOne(database, `
    SELECT * FROM buyer_users WHERE email = ? COLLATE NOCASE LIMIT 1
  `, [email]);
}

export async function findBuyerByPhone(phoneE164: string) {
  const database = await getDatabase();
  return queryOne(database, `
    SELECT * FROM buyer_users WHERE phone_e164 = ? LIMIT 1
  `, [phoneE164]);
}

export async function createBuyerSession(buyerId: string) {
  const database = await getDatabase();
  const rawToken = randomBytes(32).toString('hex');
  const tokenHash = hashToken(rawToken);
  const sessionId = `bses_${randomUUID().replaceAll('-', '').slice(0, 20)}`;
  const now = new Date();
  const expiresAt = new Date(now.getTime() + SESSION_DAYS * 24 * 60 * 60 * 1000);

  writeDatabase(database, `
    INSERT INTO buyer_sessions (id, token_hash, buyer_id, expires_at, created_at)
    VALUES (?, ?, ?, ?, ?)
  `, [sessionId, tokenHash, buyerId, expiresAt.toISOString(), now.toISOString()]);

  const cookieStore = await cookies();
  cookieStore.set(BUYER_SESSION_COOKIE, rawToken, {
    httpOnly: true,
    sameSite: 'lax',
    secure: process.env.FEWORI_SECURE_COOKIE === '1',
    path: '/',
    expires: expiresAt
  });
}

export async function getCurrentBuyer(): Promise<CurrentBuyer | null> {
  const cookieStore = await cookies();
  const token = cookieStore.get(BUYER_SESSION_COOKIE)?.value;
  if (!token) return null;

  const database = await getDatabase();
  const row = queryOne(database, `
    SELECT s.id AS session_id, s.expires_at, u.id, u.email, u.name, u.phone_e164
    FROM buyer_sessions s
    JOIN buyer_users u ON u.id = s.buyer_id
    WHERE s.token_hash = ?
    LIMIT 1
  `, [hashToken(token)]);

  if (!row) return null;
  if (new Date(String(row.expires_at)).getTime() <= Date.now()) {
    writeDatabase(database, 'DELETE FROM buyer_sessions WHERE id = ?', [String(row.session_id)]);
    return null;
  }

  return {
    id: String(row.id),
    email: String(row.email),
    name: String(row.name),
    phoneE164: row.phone_e164 ? String(row.phone_e164) : null,
    sessionId: String(row.session_id)
  };
}

export async function requireBuyer() {
  const buyer = await getCurrentBuyer();
  if (!buyer) redirect('/buyer/login');
  return buyer;
}

export async function deleteBuyerSession() {
  const cookieStore = await cookies();
  const token = cookieStore.get(BUYER_SESSION_COOKIE)?.value;
  if (token) {
    const database = await getDatabase();
    writeDatabase(database, 'DELETE FROM buyer_sessions WHERE token_hash = ?', [hashToken(token)]);
  }
  cookieStore.delete(BUYER_SESSION_COOKIE);
}

'use server';

import { redirect } from 'next/navigation';
import { z } from 'zod';
import {
  createMerchantUser,
  createSession,
  deleteCurrentSession,
  findUserByEmail
} from '@/lib/auth';
import { getMerchantStatus } from '@/lib/auth';
import { hashPassword, verifyPassword } from '@/lib/password';

export type AuthResult =
  | { ok: true }
  | { ok: false; error: string };

const emailSchema = z.string().trim().email('请输入有效邮箱').max(160, '邮箱过长');
const passwordSchema = z.string().min(8, '密码至少需要 8 位').max(128, '密码过长');

export async function registerAction(formData: FormData): Promise<AuthResult> {
  const parsed = z.object({
    merchantName: z.string().trim().min(1, '请输入商家名称').max(80, '商家名称过长'),
    email: emailSchema,
    password: passwordSchema,
    confirmPassword: z.string()
  }).safeParse({
    merchantName: formData.get('merchantName'),
    email: formData.get('email'),
    password: formData.get('password'),
    confirmPassword: formData.get('confirmPassword')
  });

  if (!parsed.success) {
    return { ok: false, error: parsed.error.issues[0]?.message || '请检查注册信息' };
  }
  if (parsed.data.password !== parsed.data.confirmPassword) {
    return { ok: false, error: '两次输入的密码不一致' };
  }

  const existing = await findUserByEmail(parsed.data.email);
  if (existing) return { ok: false, error: '这个邮箱已经注册，请直接登录' };

  try {
    const user = await createMerchantUser({
      email: parsed.data.email,
      passwordHash: hashPassword(parsed.data.password),
      merchantName: parsed.data.merchantName
    });
    await createSession(user.userId, user.merchantId);
    return { ok: true };
  } catch (error) {
    console.error('Merchant registration failed', error);
    return { ok: false, error: '注册失败，请稍后重试' };
  }
}

export async function loginAction(formData: FormData): Promise<AuthResult> {
  const parsed = z.object({
    email: emailSchema,
    password: passwordSchema
  }).safeParse({
    email: formData.get('email'),
    password: formData.get('password')
  });

  if (!parsed.success) {
    return { ok: false, error: parsed.error.issues[0]?.message || '请检查登录信息' };
  }

  const user = await findUserByEmail(parsed.data.email);
  if (!user || !verifyPassword(parsed.data.password, String(user.password_hash))) {
    return { ok: false, error: '邮箱或密码不正确' };
  }

  const merchantStatus = await getMerchantStatus(String(user.merchant_id));
  if (merchantStatus === 'suspended') {
    return { ok: false, error: '该商家账号已被暂停，请联系平台管理员' };
  }

  await createSession(String(user.id), String(user.merchant_id));
  return { ok: true };
}

export async function logoutAction() {
  await deleteCurrentSession();
  redirect('/login');
}

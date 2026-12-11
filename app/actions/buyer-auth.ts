'use server';

import { redirect } from 'next/navigation';
import { z } from 'zod';
import {
  createBuyerSession,
  createBuyerUser,
  deleteBuyerSession,
  findBuyerByEmail
} from '@/lib/buyer-auth';
import { hashPassword, verifyPassword } from '@/lib/password';

export type BuyerAuthResult =
  | { ok: true }
  | { ok: false; error: string };

const emailSchema = z.string().trim().email('请输入有效邮箱').max(160, '邮箱过长');
const passwordSchema = z.string().min(8, '密码至少需要 8 位').max(128, '密码过长');

export async function buyerRegisterAction(formData: FormData): Promise<BuyerAuthResult> {
  const parsed = z.object({
    name: z.string().trim().min(1, '请输入姓名').max(80, '姓名过长'),
    email: emailSchema,
    password: passwordSchema,
    confirmPassword: z.string()
  }).safeParse({
    name: formData.get('name'),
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

  const existing = await findBuyerByEmail(parsed.data.email);
  if (existing) return { ok: false, error: '这个邮箱已经注册，请直接登录' };

  try {
    const buyer = await createBuyerUser({
      email: parsed.data.email,
      passwordHash: hashPassword(parsed.data.password),
      name: parsed.data.name
    });
    await createBuyerSession(buyer.id);
    return { ok: true };
  } catch (error) {
    console.error('Buyer registration failed', error);
    return { ok: false, error: '注册失败，请稍后重试' };
  }
}

export async function buyerLoginAction(formData: FormData): Promise<BuyerAuthResult> {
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

  const buyer = await findBuyerByEmail(parsed.data.email);
  if (!buyer || !verifyPassword(parsed.data.password, String(buyer.password_hash))) {
    return { ok: false, error: '邮箱或密码不正确' };
  }

  await createBuyerSession(String(buyer.id));
  return { ok: true };
}

export async function buyerLogoutAction() {
  await deleteBuyerSession();
  redirect('/buyer/login');
}

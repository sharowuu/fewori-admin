'use server';

import { redirect } from 'next/navigation';
import { z } from 'zod';
import { createAdminSession, deleteAdminSession, findAdminByEmail } from '@/lib/admin-auth';
import { verifyPassword } from '@/lib/password';

export type AdminAuthResult = { ok: true } | { ok: false; error: string };

export async function adminLoginAction(formData: FormData): Promise<AdminAuthResult> {
  const parsed = z.object({
    email: z.string().trim().email('请输入有效邮箱'),
    password: z.string().min(8, '密码至少需要 8 位').max(128, '密码过长')
  }).safeParse({ email: formData.get('email'), password: formData.get('password') });

  if (!parsed.success) return { ok: false, error: parsed.error.issues[0]?.message || '请检查登录信息' };

  const admin = await findAdminByEmail(parsed.data.email);
  if (!admin || !verifyPassword(parsed.data.password, String(admin.password_hash))) {
    return { ok: false, error: '邮箱或密码不正确' };
  }

  await createAdminSession(String(admin.id));
  return { ok: true };
}

export async function adminLogoutAction() {
  await deleteAdminSession();
  redirect('/ops/login');
}

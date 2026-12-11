'use server';

import { revalidatePath } from 'next/cache';
import { redirect } from 'next/navigation';
import { z } from 'zod';
import { requireAdmin } from '@/lib/admin-auth';
import { transitionWithdrawalAsAdmin, type WithdrawalAdminAction } from '@/lib/finance';

const actionSchema = z.object({
  withdrawalId: z.string().min(1),
  note: z.string().trim().max(1000, '说明不能超过 1000 个字符').optional()
});

async function runWithdrawalAction(formData: FormData, action: WithdrawalAdminAction) {
  const admin = await requireAdmin();
  const parsed = actionSchema.safeParse({
    withdrawalId: formData.get('withdrawalId'),
    note: formData.get('note') || undefined
  });
  if (!parsed.success) {
    redirect(`/ops/finance/withdrawals?error=${encodeURIComponent(parsed.error.issues[0]?.message || '提现信息无效')}`);
  }

  const detailPath = `/ops/finance/withdrawals/${encodeURIComponent(parsed.data.withdrawalId)}`;
  const result = await transitionWithdrawalAsAdmin({
    withdrawalId: parsed.data.withdrawalId,
    adminId: admin.id,
    action,
    note: parsed.data.note || null
  });

  revalidatePath('/merchant/finance');
  revalidatePath(`/merchant/finance/withdrawals/${parsed.data.withdrawalId}`);
  revalidatePath('/merchant/notifications');
  revalidatePath('/ops');
  revalidatePath('/ops/finance');
  revalidatePath('/ops/finance/transactions');
  revalidatePath('/ops/finance/withdrawals');
  revalidatePath(detailPath);

  if (!result.ok) {
    redirect(`${detailPath}?error=${encodeURIComponent(result.error)}`);
  }
  redirect(`${detailPath}?updated=1`);
}

export async function approveWithdrawalAction(formData: FormData) {
  await runWithdrawalAction(formData, 'approve');
}

export async function rejectWithdrawalAction(formData: FormData) {
  await runWithdrawalAction(formData, 'reject');
}

export async function processWithdrawalAction(formData: FormData) {
  await runWithdrawalAction(formData, 'process');
}

export async function payWithdrawalAction(formData: FormData) {
  await runWithdrawalAction(formData, 'pay');
}

export async function failWithdrawalAction(formData: FormData) {
  await runWithdrawalAction(formData, 'fail');
}

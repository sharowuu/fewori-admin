'use server';

import { revalidatePath } from 'next/cache';
import { redirect } from 'next/navigation';
import { z } from 'zod';
import { requireMerchant } from '@/lib/auth';
import { cancelWithdrawal, requestWithdrawal } from '@/lib/finance';

const withdrawalSchema = z.object({
  amount: z.string()
    .trim()
    .regex(/^\d+(\.\d{1,2})?$/, '请输入有效金额，最多保留两位小数')
    .transform(value => Math.round(Number(value) * 100)),
  bankName: z.string().trim().min(2, '请填写银行名称').max(80, '银行名称过长'),
  bankAccountHolder: z.string().trim().min(2, '请填写户名').max(80, '户名过长'),
  bankAccountLast4: z.string().trim().regex(/^\d{4}$/, '银行卡后四位必须是 4 位数字'),
  bankAccountLabel: z.string().trim().max(80, '账户标签过长').optional(),
  merchantNote: z.string().trim().max(500, '备注不能超过 500 个字符').optional()
});

function safeMessage(error: unknown) {
  return error instanceof Error ? error.message : '操作失败，请稍后重试';
}

function financeRedirect(notice: string): never {
  revalidatePath('/merchant/finance');
  revalidatePath('/merchant/finance/withdraw');
  revalidatePath('/merchant/finance/withdrawals');
  revalidatePath('/merchant/notifications');
  revalidatePath('/ops/finance');
  revalidatePath('/ops/finance/withdrawals');
  redirect(notice);
}

export async function requestWithdrawalAction(formData: FormData) {
  const merchant = await requireMerchant();
  const parsed = withdrawalSchema.safeParse({
    amount: formData.get('amount'),
    bankName: formData.get('bankName'),
    bankAccountHolder: formData.get('bankAccountHolder'),
    bankAccountLast4: formData.get('bankAccountLast4'),
    bankAccountLabel: formData.get('bankAccountLabel') || undefined,
    merchantNote: formData.get('merchantNote') || undefined
  });

  if (!parsed.success) {
    financeRedirect(`/merchant/finance/withdraw?error=${encodeURIComponent(parsed.error.issues[0]?.message || '请检查提现信息')}`);
  }

  const result = await requestWithdrawal({
    merchantId: merchant.merchantId,
    userId: merchant.userId,
    amountCents: parsed.data.amount,
    bankName: parsed.data.bankName,
    bankAccountHolder: parsed.data.bankAccountHolder,
    bankAccountLast4: parsed.data.bankAccountLast4,
    bankAccountLabel: parsed.data.bankAccountLabel || '',
    merchantNote: parsed.data.merchantNote || null
  });

  if (!result.ok) {
    financeRedirect(`/merchant/finance/withdraw?error=${encodeURIComponent(result.error)}`);
  }

  financeRedirect(`/merchant/finance/withdrawals/${encodeURIComponent(result.withdrawalId)}?requested=1`);
}

export async function cancelWithdrawalAction(formData: FormData) {
  const merchant = await requireMerchant();
  const parsed = z.object({
    withdrawalId: z.string().min(1)
  }).safeParse({ withdrawalId: formData.get('withdrawalId') });

  if (!parsed.success) {
    financeRedirect('/merchant/finance?error=' + encodeURIComponent('提现信息无效'));
  }

  const path = `/merchant/finance/withdrawals/${encodeURIComponent(parsed.data.withdrawalId)}`;
  const result = await cancelWithdrawal({
    withdrawalId: parsed.data.withdrawalId,
    merchantId: merchant.merchantId,
    userId: merchant.userId
  });

  financeRedirect(result.ok ? `${path}?cancelled=1` : `${path}?error=${encodeURIComponent(safeMessage(result.error))}`);
}

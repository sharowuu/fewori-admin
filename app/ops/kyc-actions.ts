'use server';

import { revalidatePath } from 'next/cache';
import { redirect } from 'next/navigation';
import { z } from 'zod';
import { requireAdmin } from '@/lib/admin-auth';
import { approveKycAndProvision, provisionApprovedSandboxMerchant } from '@/lib/stripe-merchant-provisioning';
import {
  rejectKyc,
  requestKycInfo,
  restoreSuspendedKyc,
  startKycReview,
  suspendKyc,
  type KycReviewResult
} from '@/lib/kyc';

function kycPath(caseId: string) {
  return `/ops/kyc/${encodeURIComponent(caseId)}`;
}

function revalidateKyc(caseId: string) {
  revalidatePath('/', 'layout');
  revalidatePath('/ops');
  revalidatePath('/ops/kyc');
  revalidatePath(kycPath(caseId));
  revalidatePath('/ops/products');
  revalidatePath('/merchant/products');
  revalidatePath('/merchant/notifications');
  revalidatePath('/merchant/settings/stripe');
  revalidatePath('/merchant/settings/stripe/kyc');
  revalidatePath('/merchant/finance');
}

function redirectWithResult(result: KycReviewResult, caseId: string, success: string): never {
  if (!result.ok) {
    const message = result.reason === 'not_found'
      ? '没有找到这条支付资质审核记录'
      : result.reason === 'invalid_state'
        ? '当前审核状态已变化，请刷新页面后重试'
        : '请填写至少 2 个字符的审核说明';
    redirect(`${kycPath(caseId)}?error=${encodeURIComponent(message)}`);
  }

  revalidateKyc(caseId);
  redirect(`${kycPath(caseId)}?result=${success}`);
}

function caseIdFrom(formData: FormData) {
  return String(formData.get('caseId') || '').trim();
}

export async function startKycReviewAction(formData: FormData) {
  const admin = await requireAdmin();
  const caseId = caseIdFrom(formData);
  if (!caseId) redirect('/ops/kyc?error=' + encodeURIComponent('审核记录参数无效'));

  let result: KycReviewResult;
  try {
    result = await startKycReview(caseId, admin.id);
  } catch (error) {
    console.error('Failed to start KYC review', error);
    redirect(`${kycPath(caseId)}?error=${encodeURIComponent('开始审核失败，请稍后重试')}`);
  }
  redirectWithResult(result, caseId, 'review_started');
}

export async function requestKycInfoAction(formData: FormData) {
  const admin = await requireAdmin();
  const parsed = z.object({
    caseId: z.string().trim().min(1),
    reason: z.string().trim().min(2, '请填写至少 2 个字符的补件说明').max(1000, '补件说明过长'),
    note: z.string().trim().max(1000, '内部备注过长').optional()
  }).safeParse({
    caseId: formData.get('caseId'),
    reason: formData.get('reason'),
    note: formData.get('note') || undefined
  });
  if (!parsed.success) {
    const caseId = caseIdFrom(formData);
    redirect(caseId
      ? `${kycPath(caseId)}?error=${encodeURIComponent('请填写有效的补件说明')}`
      : '/ops/kyc?error=' + encodeURIComponent('审核记录参数无效'));
  }

  let result: KycReviewResult;
  try {
    result = await requestKycInfo(parsed.data.caseId, admin.id, parsed.data.reason, parsed.data.note);
  } catch (error) {
    console.error('Failed to request KYC information', error);
    redirect(`${kycPath(parsed.data.caseId)}?error=${encodeURIComponent('提交补件要求失败，请稍后重试')}`);
  }
  redirectWithResult(result, parsed.data.caseId, 'info_requested');
}

export async function approveKycAction(formData: FormData) {
  const admin = await requireAdmin();
  const parsed = z.object({
    caseId: z.string().trim().min(1),
    reason: z.string().trim().max(1000, '审核说明过长').optional(),
    note: z.string().trim().max(1000, '内部备注过长').optional()
  }).safeParse({
    caseId: formData.get('caseId'),
    reason: formData.get('reason') || undefined,
    note: formData.get('note') || undefined
  });
  if (!parsed.success) {
    const caseId = caseIdFrom(formData);
    redirect(caseId
      ? `${kycPath(caseId)}?error=${encodeURIComponent('审核参数无效')}`
      : '/ops/kyc?error=' + encodeURIComponent('审核记录参数无效'));
  }

  let result: KycReviewResult;
  try {
    result = await approveKycAndProvision(parsed.data.caseId, admin.id, parsed.data.reason, parsed.data.note);
  } catch (error) {
    console.error('Failed to approve KYC', error);
    redirect(`${kycPath(parsed.data.caseId)}?error=${encodeURIComponent('审核通过操作失败，请稍后重试')}`);
  }
  redirectWithResult(result, parsed.data.caseId, 'approved');
}

export async function retryStripeProvisioningAction(formData: FormData) {
  await requireAdmin();
  const caseId = caseIdFrom(formData);
  if (!caseId) redirect('/ops/kyc');
  let result;
  try { result = await provisionApprovedSandboxMerchant(caseId); }
  catch { result = 'failed'; }
  revalidateKyc(caseId);
  redirect(`${kycPath(caseId)}?result=${result === 'bound' ? 'stripe_bound' : 'stripe_retry'}`);
}

export async function rejectKycAction(formData: FormData) {
  const admin = await requireAdmin();
  const parsed = z.object({
    caseId: z.string().trim().min(1),
    reason: z.string().trim().min(2, '请填写至少 2 个字符的拒绝原因').max(1000, '拒绝原因过长'),
    note: z.string().trim().max(1000, '内部备注过长').optional()
  }).safeParse({
    caseId: formData.get('caseId'),
    reason: formData.get('reason'),
    note: formData.get('note') || undefined
  });
  if (!parsed.success) {
    const caseId = caseIdFrom(formData);
    redirect(caseId
      ? `${kycPath(caseId)}?error=${encodeURIComponent('请填写有效的拒绝原因')}`
      : '/ops/kyc?error=' + encodeURIComponent('审核记录参数无效'));
  }

  let result: KycReviewResult;
  try {
    result = await rejectKyc(parsed.data.caseId, admin.id, parsed.data.reason, parsed.data.note);
  } catch (error) {
    console.error('Failed to reject KYC', error);
    redirect(`${kycPath(parsed.data.caseId)}?error=${encodeURIComponent('拒绝审核操作失败，请稍后重试')}`);
  }
  redirectWithResult(result, parsed.data.caseId, 'rejected');
}

export async function suspendKycAction(formData: FormData) {
  const admin = await requireAdmin();
  const parsed = z.object({
    caseId: z.string().trim().min(1),
    reason: z.string().trim().min(2, '请填写至少 2 个字符的暂停原因').max(1000, '暂停原因过长'),
    note: z.string().trim().max(1000, '内部备注过长').optional()
  }).safeParse({
    caseId: formData.get('caseId'),
    reason: formData.get('reason'),
    note: formData.get('note') || undefined
  });
  if (!parsed.success) {
    const caseId = caseIdFrom(formData);
    redirect(caseId
      ? `${kycPath(caseId)}?error=${encodeURIComponent('请填写有效的暂停原因')}`
      : '/ops/kyc?error=' + encodeURIComponent('审核记录参数无效'));
  }

  let result: KycReviewResult;
  try {
    result = await suspendKyc(parsed.data.caseId, admin.id, parsed.data.reason, parsed.data.note);
  } catch (error) {
    console.error('Failed to suspend KYC', error);
    redirect(`${kycPath(parsed.data.caseId)}?error=${encodeURIComponent('暂停支付资质失败，请稍后重试')}`);
  }
  redirectWithResult(result, parsed.data.caseId, 'suspended');
}

export async function restoreKycAction(formData: FormData) {
  const admin = await requireAdmin();
  const parsed = z.object({
    caseId: z.string().trim().min(1),
    reason: z.string().trim().max(1000, '恢复说明过长').optional(),
    note: z.string().trim().max(1000, '内部备注过长').optional()
  }).safeParse({
    caseId: formData.get('caseId'),
    reason: formData.get('reason') || undefined,
    note: formData.get('note') || undefined
  });
  if (!parsed.success) {
    const caseId = caseIdFrom(formData);
    redirect(caseId
      ? `${kycPath(caseId)}?error=${encodeURIComponent('恢复参数无效')}`
      : '/ops/kyc?error=' + encodeURIComponent('审核记录参数无效'));
  }

  let result: KycReviewResult;
  try {
    result = await restoreSuspendedKyc(parsed.data.caseId, admin.id, parsed.data.reason, parsed.data.note);
  } catch (error) {
    console.error('Failed to restore suspended KYC', error);
    redirect(`${kycPath(parsed.data.caseId)}?error=${encodeURIComponent('恢复支付资质失败，请稍后重试')}`);
  }
  redirectWithResult(result, parsed.data.caseId, 'restored');
}

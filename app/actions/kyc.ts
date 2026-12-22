'use server';

import { revalidatePath } from 'next/cache';
import { redirect } from 'next/navigation';
import { z } from 'zod';
import { requireMerchant } from '@/lib/auth';
import {
  addMerchantKycDocument,
  deleteMerchantKycDocument,
  deleteMerchantKycPerson,
  getOrCreateMerchantKycCase,
  FEWORI_COMPANY_DOCUMENT_TYPES,
  saveMerchantKycBusiness,
  submitMerchantKyc
} from '@/lib/kyc';
import { deleteKycDocumentFile, saveKycDocumentFile } from '@/lib/kyc-uploads';

const kycPath = '/merchant/settings/stripe/kyc';

function redirectWithError(message: string): never {
  redirect(`${kycPath}?error=${encodeURIComponent(message)}`);
}

function revalidateKyc() {
  revalidatePath(kycPath);
  revalidatePath('/merchant/settings/stripe');
  revalidatePath('/merchant/notifications');
  revalidatePath('/merchant/finance');
  revalidatePath('/ops/kyc');
  revalidatePath('/ops');
}

function firstIssue(error: z.ZodError) {
  return error.issues[0]?.message || '请检查填写内容';
}

const optionalDate = z.union([
  z.null(),
  z.string().trim().regex(/^\d{4}-\d{2}-\d{2}$/, '日期格式无效')
]).transform(value => value || null);

const businessSchema = z.object({
  legalName: z.string().trim().min(1, '请填写企业法定名称').max(160, '企业名称过长'),
  tradingName: z.string().trim().max(160, '经营名称过长').optional(),
  entityType: z.enum(['llc', 'corporation', 'sole_proprietorship', 'other']),
  registrationNumber: z.string().trim().min(1, '请填写企业注册编号').max(100, '注册编号过长'),
  incorporationDate: optionalDate,
  registeredAddress: z.string().trim().min(5, '请填写完整注册地址').max(500, '注册地址过长'),
  operatingAddress: z.string().trim().min(5, '请填写完整经营地址').max(500, '经营地址过长'),
  contactName: z.string().trim().min(1, '请填写联系人姓名').max(100, '联系人姓名过长'),
  contactEmail: z.string().trim().email('联系人邮箱格式不正确').max(200, '邮箱过长'),
  contactPhone: z.string().trim().min(5, '请填写联系人电话').max(60, '电话过长'),
  website: z.string().trim().max(300, '网站地址过长').optional(),
  industry: z.string().trim().min(1, '请填写所属行业').max(120, '行业名称过长'),
  businessDescription: z.string().trim().min(20, '业务说明至少需要 20 个字符').max(2000, '业务说明过长'),
  expectedMonthlyVolume: z.coerce.number().positive('预计月交易额必须大于 0').max(1_000_000_000),
  averageOrderValue: z.coerce.number().positive('平均客单价必须大于 0').max(100_000_000),
  salesCountries: z.string().trim().min(2, '请填写销售国家或地区').max(500, '销售地区过长'),
  fulfillmentModel: z.enum(['self_fulfilled', 'platform_3pl', 'dropshipping', 'digital'])
});

export async function saveKycBusinessAction(formData: FormData) {
  const merchant = await requireMerchant();
  if (formData.get('taxId')) redirectWithError('税号请在 Stripe 表单中提交。');
  const parsed = businessSchema.safeParse({
    legalName: formData.get('legalName'),
    tradingName: formData.get('tradingName') || undefined,
    entityType: formData.get('entityType'),
    registrationNumber: formData.get('registrationNumber'),
    incorporationDate: formData.get('incorporationDate') || null,
    registeredAddress: formData.get('registeredAddress'),
    operatingAddress: formData.get('operatingAddress'),
    contactName: formData.get('contactName'),
    contactEmail: formData.get('contactEmail'),
    contactPhone: formData.get('contactPhone'),
    website: formData.get('website') || undefined,
    industry: formData.get('industry'),
    businessDescription: formData.get('businessDescription'),
    expectedMonthlyVolume: formData.get('expectedMonthlyVolume'),
    averageOrderValue: formData.get('averageOrderValue'),
    salesCountries: formData.get('salesCountries'),
    fulfillmentModel: formData.get('fulfillmentModel')
  });
  if (!parsed.success) redirectWithError(firstIssue(parsed.error));

  let result;
  try {
    result = await saveMerchantKycBusiness(merchant.merchantId, {
      legalName: parsed.data.legalName,
      tradingName: parsed.data.tradingName,
      entityType: parsed.data.entityType,
      registrationNumber: parsed.data.registrationNumber,
      incorporationDate: parsed.data.incorporationDate,
      registeredAddress: parsed.data.registeredAddress,
      operatingAddress: parsed.data.operatingAddress,
      contactName: parsed.data.contactName,
      contactEmail: parsed.data.contactEmail,
      contactPhone: parsed.data.contactPhone,
      website: parsed.data.website,
      industry: parsed.data.industry,
      businessDescription: parsed.data.businessDescription,
      expectedMonthlyVolumeCents: Math.round(parsed.data.expectedMonthlyVolume * 100),
      averageOrderValueCents: Math.round(parsed.data.averageOrderValue * 100),
      salesCountries: parsed.data.salesCountries,
      fulfillmentModel: parsed.data.fulfillmentModel
    });
  } catch (error) {
    console.error('Failed to save merchant KYC business profile', error);
    redirectWithError('企业资料保存失败，请稍后重试');
  }

  if (result === 'not_editable') redirectWithError('当前审核状态下不能修改企业资料');
  if (result === 'not_found') redirectWithError('没有找到 KYC 企业资料');

  revalidateKyc();
  redirect(`${kycPath}?saved=business`);
}

// Draft saves accept half-filled forms: no required/format minimums, only length caps
// and known option values. Empty selects stay empty; empty amounts are stored as 0.
// Submission checks (missingItems / submitMerchantKyc) are unchanged.
const draftText = (max: number, message: string) =>
  z.preprocess(value => (value == null ? '' : value), z.string().trim().max(max, message));
const draftChoice = <T extends [string, ...string[]]>(values: T) =>
  z.preprocess(value => (value == null ? '' : value), z.union([z.literal(''), z.enum(values)]));
const draftAmount = (message: string) =>
  z.preprocess(
    value => (value == null || String(value).trim() === '' ? 0 : value),
    z.coerce.number().min(0, message).max(1_000_000_000)
  );
const businessDraftSchema = z.object({
  legalName: draftText(160, '企业名称过长'),
  tradingName: draftText(160, '经营名称过长'),
  entityType: draftChoice(['llc', 'corporation', 'sole_proprietorship', 'other']),
  registrationNumber: draftText(100, '注册编号过长'),
  incorporationDate: optionalDate,
  registeredAddress: draftText(500, '注册地址过长'),
  operatingAddress: draftText(500, '经营地址过长'),
  contactName: draftText(100, '联系人姓名过长'),
  contactEmail: draftText(200, '邮箱过长'),
  contactPhone: draftText(60, '电话过长'),
  website: draftText(300, '网站地址过长'),
  industry: draftText(120, '行业名称过长'),
  businessDescription: draftText(2000, '业务说明过长'),
  expectedMonthlyVolume: draftAmount('预计月交易额不能为负数'),
  averageOrderValue: draftAmount('平均客单价不能为负数'),
  salesCountries: draftText(500, '销售地区过长'),
  fulfillmentModel: draftChoice(['self_fulfilled', 'platform_3pl', 'dropshipping', 'digital'])
});

/** Soft draft save for autosave / secondary button: same validation & permissions, no redirect. */
export async function saveKycBusinessDraftAction(
  formData: FormData
): Promise<{ ok: true } | { ok: false; error: string }> {
  const merchant = await requireMerchant();
  if (formData.get('taxId')) return { ok: false, error: '税号请在 Stripe 表单中提交。' };
  const parsed = businessDraftSchema.safeParse({
    legalName: formData.get('legalName'),
    tradingName: formData.get('tradingName'),
    entityType: formData.get('entityType'),
    registrationNumber: formData.get('registrationNumber'),
    incorporationDate: formData.get('incorporationDate') || null,
    registeredAddress: formData.get('registeredAddress'),
    operatingAddress: formData.get('operatingAddress'),
    contactName: formData.get('contactName'),
    contactEmail: formData.get('contactEmail'),
    contactPhone: formData.get('contactPhone'),
    website: formData.get('website'),
    industry: formData.get('industry'),
    businessDescription: formData.get('businessDescription'),
    expectedMonthlyVolume: formData.get('expectedMonthlyVolume'),
    averageOrderValue: formData.get('averageOrderValue'),
    salesCountries: formData.get('salesCountries'),
    fulfillmentModel: formData.get('fulfillmentModel')
  });
  if (!parsed.success) return { ok: false, error: firstIssue(parsed.error) };

  let result;
  try {
    result = await saveMerchantKycBusiness(merchant.merchantId, {
      legalName: parsed.data.legalName,
      tradingName: parsed.data.tradingName,
      entityType: parsed.data.entityType,
      registrationNumber: parsed.data.registrationNumber,
      incorporationDate: parsed.data.incorporationDate,
      registeredAddress: parsed.data.registeredAddress,
      operatingAddress: parsed.data.operatingAddress,
      contactName: parsed.data.contactName,
      contactEmail: parsed.data.contactEmail,
      contactPhone: parsed.data.contactPhone,
      website: parsed.data.website,
      industry: parsed.data.industry,
      businessDescription: parsed.data.businessDescription,
      expectedMonthlyVolumeCents: Math.round(parsed.data.expectedMonthlyVolume * 100),
      averageOrderValueCents: Math.round(parsed.data.averageOrderValue * 100),
      salesCountries: parsed.data.salesCountries,
      fulfillmentModel: parsed.data.fulfillmentModel
    });
  } catch (error) {
    console.error('Failed to autosave merchant KYC business profile', error);
    return { ok: false, error: '企业资料保存失败，请稍后重试' };
  }

  if (result === 'not_editable') return { ok: false, error: '当前审核状态下不能修改企业资料' };
  if (result === 'not_found') return { ok: false, error: '没有找到 KYC 企业资料' };

  revalidateKyc();
  return { ok: true };
}

// Retain the legacy action names for existing clients, but never accept new identity data.
export async function addKycPersonAction(_formData: FormData): Promise<void> {
  await requireMerchant();
  redirectWithError('请在 Stripe 表单中提交身份资料。');
}

export async function updateKycPersonAction(_formData: FormData): Promise<void> {
  await requireMerchant();
  redirectWithError('请在 Stripe 表单中提交身份资料。');
}

export async function deleteKycPersonAction(formData: FormData) {
  const merchant = await requireMerchant();
  const personId = z.string().trim().min(1).safeParse(formData.get('personId'));
  if (!personId.success) redirectWithError('人员记录无效');

  let result;
  try {
    result = await deleteMerchantKycPerson(merchant.merchantId, personId.data);
  } catch (error) {
    console.error('Failed to delete merchant KYC person', error);
    redirectWithError('人员信息删除失败，请稍后重试');
  }
  if (result === 'not_found') redirectWithError('没有找到这条人员记录');
  if (result === 'not_editable') redirectWithError('当前审核状态下不能删除人员');
  if (result === 'has_documents') redirectWithError('该人员仍有关联证件，请先删除对应文件');

  revalidateKyc();
  redirect(`${kycPath}?saved=person-deleted`);
}

export async function uploadKycDocumentAction(formData: FormData) {
  const merchant = await requireMerchant();
  const parsed = z.enum(FEWORI_COMPANY_DOCUMENT_TYPES).safeParse(formData.get('documentType'));
  if (!parsed.success || formData.get('personId')) redirectWithError('只接受企业注册文件或经营许可证；请在 Stripe 提交个人证件。');
  const file = formData.get('file');
  const kycCase = await getOrCreateMerchantKycCase(merchant.merchantId);

  let saved;
  try {
    saved = await saveKycDocumentFile(file, kycCase.id);
  } catch {
    redirectWithError('附件保存失败。请检查文件为 PDF、JPG 或 PNG，且不超过 10MB。');
  }

  let result;
  try {
    result = await addMerchantKycDocument(merchant.merchantId, {
      documentType: parsed.data,
      ...saved
    });
  } catch (error) {
    await deleteKycDocumentFile(saved.storageKey);
    console.error('Failed to save merchant KYC document', error);
    redirectWithError('文件信息保存失败，请稍后重试');
  }

  if (result !== 'uploaded') {
    await deleteKycDocumentFile(saved.storageKey);
    redirectWithError(result === 'not_editable' ? '当前审核状态下不能上传文件' : '仅接受指定企业资质附件');
  }

  revalidateKyc();
  redirect(`${kycPath}?saved=document`);
}

export async function deleteKycDocumentAction(formData: FormData) {
  const merchant = await requireMerchant();
  const documentId = z.string().trim().min(1).safeParse(formData.get('documentId'));
  if (!documentId.success) redirectWithError('文件记录无效');

  let result;
  try {
    result = await deleteMerchantKycDocument(merchant.merchantId, documentId.data);
  } catch (error) {
    console.error('Failed to delete merchant KYC document', error);
    redirectWithError('文件删除失败，请稍后重试');
  }
  if (result.result === 'not_found') redirectWithError('没有找到这个文件');
  if (result.result === 'not_editable') redirectWithError('当前审核状态下不能删除文件');
  await deleteKycDocumentFile(result.storageKey);

  revalidateKyc();
  redirect(`${kycPath}?saved=${result.storageKey ? 'document-deleted' : 'document-archived'}`);
}

export async function submitKycAction(formData: FormData): Promise<{ error: string } | void> {
  const merchant = await requireMerchant();
  if (formData.get('termsAccepted') !== '1') {
    return { error: '请先确认合规与隐私声明' };
  }

  let result;
  try {
    result = await submitMerchantKyc(merchant.merchantId, merchant.userId, true);
  } catch {
    return { error: '提交审核失败，请稍后重试' };
  }

  if (!result.ok) {
    const message = result.reason === 'not_editable'
      ? '当前审核状态下不能重复提交'
      : `资料尚未完整：${(result.missingItems || []).slice(0, 4).join('、')}`;
    return { error: message };
  }

  revalidateKyc();
  redirect(`${kycPath}?submitted=1`);
}

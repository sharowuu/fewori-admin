import { randomUUID } from 'node:crypto';
import {
  getDatabase,
  persistDatabase,
  queryAll,
  queryOne,
  type Database
} from './db';
import { offlinePublishedProductsForKyc, type KycOfflinedProduct } from './product-kyc-gate';
import { merchantDirectEnabled } from './merchant-direct-config';

export type KycStatus =
  | 'draft'
  | 'pending_review'
  | 'in_review'
  | 'info_required'
  | 'approved'
  | 'rejected'
  | 'suspended'
  | 'expired';

export type KycEligibilityStatus = KycStatus | 'not_started';

export type MerchantKycEligibility = {
  caseId: string | null;
  status: KycEligibilityStatus;
  approved: boolean;
  expiresAt: string | null;
  merchantVisibleReason: string | null;
};

export type KycPersonRole = 'representative' | 'beneficial_owner' | 'director' | 'officer';

export type KycPerson = {
  id: string;
  caseId: string;
  role: KycPersonRole;
  name: string;
  dateOfBirth: string | null;
  nationality: string;
  residenceCountry: string;
  residentialAddress: string;
  title: string | null;
  ownershipPercentage: number | null;
  isPep: boolean;
  sanctionsDeclaration: boolean;
  createdAt: string;
  updatedAt: string;
};

export type KycBusinessProfile = {
  id: string;
  caseId: string;
  legalName: string;
  tradingName: string;
  entityType: string;
  registrationCountry: string;
  registrationNumber: string;
  taxId: string | null;
  taxIdMasked: string | null;
  incorporationDate: string | null;
  registeredAddress: string;
  operatingAddress: string;
  contactName: string;
  contactEmail: string;
  contactPhone: string;
  website: string | null;
  industry: string;
  businessDescription: string;
  expectedMonthlyVolumeCents: number;
  averageOrderValueCents: number;
  settlementCurrency: string;
  salesCountries: string;
  fulfillmentModel: string;
  termsAcceptedAt: string | null;
  createdAt: string;
  updatedAt: string;
};

export type KycDocumentStatus = 'uploaded' | 'submitted' | 'approved' | 'rejected' | 'replaced';

export type KycDocument = {
  id: string;
  caseId: string;
  merchantId: string;
  personId: string | null;
  personName: string | null;
  documentType: string;
  originalFilename: string;
  storageKey: string;
  mimeType: string;
  sizeBytes: number;
  sha256: string;
  status: KycDocumentStatus;
  uploadedAt: string;
  reviewedAt: string | null;
  reviewNote: string | null;
};

export type KycCase = {
  id: string;
  merchantId: string;
  version: number;
  status: KycStatus;
  submittedAt: string | null;
  inReviewAt: string | null;
  reviewedAt: string | null;
  reviewedByAdminId: string | null;
  merchantVisibleReason: string | null;
  internalNote: string | null;
  approvedAt: string | null;
  expiresAt: string | null;
  createdAt: string;
  updatedAt: string;
};

export type KycEvent = {
  id: string;
  caseId: string;
  merchantId: string;
  actorType: string;
  actorId: string | null;
  actorName: string | null;
  action: string;
  fromStatus: KycStatus | null;
  toStatus: KycStatus | null;
  merchantVisibleReason: string | null;
  internalNote: string | null;
  metadata: Record<string, unknown> | null;
  createdAt: string;
};

export type KycSubmissionSnapshot = {
  caseId: string;
  merchantId: string;
  version: number;
  capturedAt: string;
  businessProfile: KycBusinessProfile;
  people: KycPerson[];
  documents: Array<Omit<KycDocument, 'storageKey'>>;
};

export type KycSubmission = {
  id: string;
  caseId: string;
  merchantId: string;
  version: number;
  decision: 'pending' | 'info_required' | 'approved' | 'rejected' | 'withdrawn';
  snapshot: KycSubmissionSnapshot | null;
  submittedByUserId: string | null;
  submittedAt: string;
  reviewedAt: string | null;
  reviewedByAdminId: string | null;
  reviewerName: string | null;
  merchantVisibleReason: string | null;
  internalNote: string | null;
};

export type MerchantKycDetail = {
  case: KycCase;
  businessProfile: KycBusinessProfile;
  people: KycPerson[];
  documents: KycDocument[];
  events: KycEvent[];
  submissions: KycSubmission[];
  missingItems: string[];
  editable: boolean;
  canSubmit: boolean;
  activeDocumentCount: number;
};

export type AdminKycListItem = KycCase & {
  merchantName: string;
  merchantEmail: string;
  legalName: string;
  entityType: string;
  merchantStatus: 'active' | 'suspended';
};

export type AdminKycDetail = Omit<MerchantKycDetail, 'missingItems' | 'editable' | 'canSubmit' | 'activeDocumentCount'> & {
  merchantName: string;
  merchantEmail: string;
  merchantStatus: 'active' | 'suspended';
};

export type KycQueueCounts = {
  pendingReview: number;
  inReview: number;
  infoRequired: number;
  approved: number;
  rejected: number;
  suspended: number;
  expired: number;
  total: number;
};

export const KYC_STATUS_LABELS: Record<KycStatus, string> = {
  draft: '草稿',
  pending_review: '待审核',
  in_review: '审核中',
  info_required: '需补充资料',
  approved: '已通过',
  rejected: '未通过',
  suspended: '已暂停',
  expired: '已过期'
};

export const KYC_ELIGIBILITY_LABELS: Record<KycEligibilityStatus, string> = {
  ...KYC_STATUS_LABELS,
  not_started: '未提交'
};

const KYC_PRODUCT_GATE_MESSAGES: Record<KycEligibilityStatus, string> = {
  not_started: '当前还没有提交支付资质资料。你可以先保存商品草稿，审核通过后才能提交商品审核。',
  draft: '支付资质资料尚未提交。你可以先保存商品草稿，完成资质审核后才能提交商品审核。',
  pending_review: '支付资质资料正在等待平台审核。审核通过前只能保存商品草稿。',
  in_review: '平台正在审核支付资质。审核通过前只能保存商品草稿。',
  info_required: '平台要求补充支付资质资料。请处理后再提交商品审核。',
  approved: '',
  rejected: '支付资质审核未通过。请修正资料并通过审核后再提交商品审核。',
  suspended: '支付资质已被暂停。恢复审核通过前不能提交商品审核。',
  expired: '支付资质已过期。请重新完成审核后再提交商品审核。'
};

export function getProductKycGateMessage(eligibility: MerchantKycEligibility) {
  if (eligibility.approved) return '';
  const message = KYC_PRODUCT_GATE_MESSAGES[eligibility.status];
  const reason = eligibility.merchantVisibleReason?.trim();
  if (!reason || message.includes(reason)) return message;
  return `${message} ${reason}`;
}

export const KYC_ROLE_LABELS: Record<KycPersonRole, string> = {
  representative: '法定代表人',
  beneficial_owner: '受益所有人',
  director: '董事',
  officer: '高管'
};

export const KYC_DOCUMENT_TYPE_LABELS: Record<string, string> = {
  business_registration: '企业注册文件',
  business_license: '行业经营许可证',
  tax_document: '税务登记文件',
  owner_identity: '法定代表人或受益所有人证件',
  address_proof: '企业地址证明',
  other: '其他支持文件'
};

const KYC_DOCUMENT_STATUS_LABELS: Record<KycDocumentStatus, string> = {
  uploaded: '待提交',
  submitted: '审核中',
  approved: '已核验',
  rejected: '未通过',
  replaced: '已替换'
};

const editableStatuses = new Set<KycStatus>(['draft', 'info_required', 'rejected']);
const reviewableStatuses = new Set<KycStatus>(['pending_review', 'in_review']);
export const FEWORI_COMPANY_DOCUMENT_TYPES = ['business_registration', 'business_license'] as const;
export function isFeworiCompanyDocument(type: string): boolean {
  return FEWORI_COMPANY_DOCUMENT_TYPES.some(value => value === type);
}

function id(prefix: string) {
  return `${prefix}_${randomUUID().replaceAll('-', '').slice(0, 20)}`;
}

function parseJson(value: string | null): unknown {
  if (!value) return null;
  try {
    return JSON.parse(value) as unknown;
  } catch {
    return null;
  }
}

function optionalString(value: unknown) {
  return value === null || value === undefined || String(value).trim() === '' ? null : String(value);
}

export function maskTaxId(value: string) {
  const compact = value.replace(/\s+/g, '');
  if (!compact) return null;
  const visible = compact.slice(-4);
  return `${'•'.repeat(Math.max(4, Math.min(8, compact.length - visible.length)))}${visible}`;
}

export function getKycDocumentStatusLabel(status: KycDocumentStatus) {
  return KYC_DOCUMENT_STATUS_LABELS[status];
}

function mapCase(row: Record<string, unknown>): KycCase {
  return {
    id: String(row.id),
    merchantId: String(row.merchant_id),
    version: Number(row.version || 1),
    status: String(row.status) as KycStatus,
    submittedAt: optionalString(row.submitted_at),
    inReviewAt: optionalString(row.in_review_at),
    reviewedAt: optionalString(row.reviewed_at),
    reviewedByAdminId: optionalString(row.reviewed_by_admin_id),
    merchantVisibleReason: optionalString(row.merchant_visible_reason),
    internalNote: optionalString(row.internal_note),
    approvedAt: optionalString(row.approved_at),
    expiresAt: optionalString(row.expires_at),
    createdAt: String(row.created_at),
    updatedAt: String(row.updated_at)
  };
}

function mapBusinessProfile(row: Record<string, unknown>): KycBusinessProfile {
  return {
    id: String(row.id),
    caseId: String(row.case_id),
    legalName: String(row.legal_name || ''),
    tradingName: String(row.trading_name || ''),
    entityType: String(row.entity_type || 'llc'),
    registrationCountry: String(row.registration_country || 'US'),
    registrationNumber: String(row.registration_number || ''),
    taxId: optionalString(row.tax_id),
    taxIdMasked: optionalString(row.tax_id_masked),
    incorporationDate: optionalString(row.incorporation_date),
    registeredAddress: String(row.registered_address || ''),
    operatingAddress: String(row.operating_address || ''),
    contactName: String(row.contact_name || ''),
    contactEmail: String(row.contact_email || ''),
    contactPhone: String(row.contact_phone || ''),
    website: optionalString(row.website),
    industry: String(row.industry || ''),
    businessDescription: String(row.business_description || ''),
    expectedMonthlyVolumeCents: Number(row.expected_monthly_volume_cents || 0),
    averageOrderValueCents: Number(row.average_order_value_cents || 0),
    settlementCurrency: String(row.settlement_currency || 'USD'),
    salesCountries: String(row.sales_countries || ''),
    fulfillmentModel: String(row.fulfillment_model || 'self_fulfilled'),
    termsAcceptedAt: optionalString(row.terms_accepted_at),
    createdAt: String(row.created_at),
    updatedAt: String(row.updated_at)
  };
}

function mapPerson(row: Record<string, unknown>): KycPerson {
  return {
    id: String(row.id),
    caseId: String(row.case_id),
    role: String(row.role) as KycPersonRole,
    name: String(row.name || ''),
    dateOfBirth: optionalString(row.date_of_birth),
    nationality: String(row.nationality || ''),
    residenceCountry: String(row.residence_country || ''),
    residentialAddress: String(row.residential_address || ''),
    title: optionalString(row.title),
    ownershipPercentage: row.ownership_percentage === null || row.ownership_percentage === undefined
      ? null
      : Number(row.ownership_percentage),
    isPep: Boolean(Number(row.is_pep || 0)),
    sanctionsDeclaration: Boolean(Number(row.sanctions_declaration || 0)),
    createdAt: String(row.created_at),
    updatedAt: String(row.updated_at)
  };
}

function mapDocument(row: Record<string, unknown>): KycDocument {
  return {
    id: String(row.id),
    caseId: String(row.case_id),
    merchantId: String(row.merchant_id),
    personId: optionalString(row.person_id),
    personName: optionalString(row.person_name),
    documentType: String(row.document_type),
    originalFilename: String(row.original_filename),
    storageKey: String(row.storage_key),
    mimeType: String(row.mime_type),
    sizeBytes: Number(row.size_bytes || 0),
    sha256: String(row.sha256),
    status: String(row.status) as KycDocumentStatus,
    uploadedAt: String(row.uploaded_at),
    reviewedAt: optionalString(row.reviewed_at),
    reviewNote: optionalString(row.review_note)
  };
}

function mapEvent(row: Record<string, unknown>): KycEvent {
  const metadata = parseJson(optionalString(row.metadata_json));
  return {
    id: String(row.id),
    caseId: String(row.case_id),
    merchantId: String(row.merchant_id),
    actorType: String(row.actor_type),
    actorId: optionalString(row.actor_id),
    actorName: optionalString(row.actor_name),
    action: String(row.action),
    fromStatus: optionalString(row.from_status) as KycStatus | null,
    toStatus: optionalString(row.to_status) as KycStatus | null,
    merchantVisibleReason: optionalString(row.merchant_visible_reason),
    internalNote: optionalString(row.internal_note),
    metadata: metadata && typeof metadata === 'object' ? metadata as Record<string, unknown> : null,
    createdAt: String(row.created_at)
  };
}

function mapSubmission(row: Record<string, unknown>): KycSubmission {
  const snapshot = parseJson(optionalString(row.snapshot_json));
  return {
    id: String(row.id),
    caseId: String(row.case_id),
    merchantId: String(row.merchant_id),
    version: Number(row.version || 1),
    decision: String(row.decision) as KycSubmission['decision'],
    snapshot: snapshot && typeof snapshot === 'object' ? snapshot as KycSubmissionSnapshot : null,
    submittedByUserId: optionalString(row.submitted_by_user_id),
    submittedAt: String(row.submitted_at),
    reviewedAt: optionalString(row.reviewed_at),
    reviewedByAdminId: optionalString(row.reviewed_by_admin_id),
    reviewerName: optionalString(row.reviewer_name),
    merchantVisibleReason: optionalString(row.merchant_visible_reason),
    internalNote: optionalString(row.internal_note)
  };
}

async function ensureKycCase(merchantId: string): Promise<KycCase> {
  const database = await getDatabase();
  const existing = queryOne(database, 'SELECT * FROM merchant_kyc_cases WHERE merchant_id = ? LIMIT 1', [merchantId]);
  if (existing) return mapCase(existing);

  const now = new Date().toISOString();
  const caseId = id('kyc');
  database.run('BEGIN');
  try {
    database.run(`
      INSERT INTO merchant_kyc_cases (
        id, merchant_id, version, status, created_at, updated_at
      ) VALUES (?, ?, 1, 'draft', ?, ?)
    `, [caseId, merchantId, now, now]);
    database.run(`
      INSERT INTO merchant_kyc_business_profiles (
        id, case_id, legal_name, trading_name, entity_type, registration_country,
        registration_number, registered_address, operating_address, contact_name,
        contact_email, contact_phone, industry, business_description,
        expected_monthly_volume_cents, average_order_value_cents, settlement_currency,
        sales_countries, fulfillment_model, created_at, updated_at
      ) VALUES (?, ?, '', '', 'llc', 'US', '', '', '', '', '', '', '', '', 0, 0, 'USD', '', 'self_fulfilled', ?, ?)
    `, [id('kyb'), caseId, now, now]);
    database.run('COMMIT');
    persistDatabase(database);
  } catch (error) {
    database.run('ROLLBACK');
    const concurrent = queryOne(database, 'SELECT * FROM merchant_kyc_cases WHERE merchant_id = ? LIMIT 1', [merchantId]);
    if (concurrent) return mapCase(concurrent);
    throw error;
  }

  const created = queryOne(database, 'SELECT * FROM merchant_kyc_cases WHERE id = ? LIMIT 1', [caseId]);
  if (!created) throw new Error('无法创建 KYC 案例');
  return mapCase(created);
}

function getPeople(database: Database, caseId: string) {
  return queryAll(database, `
    SELECT * FROM merchant_kyc_people WHERE case_id = ? ORDER BY created_at ASC
  `, [caseId]).map(mapPerson);
}

function getDocuments(database: Database, caseId: string, includeReplaced = false) {
  const filter = includeReplaced ? '' : "AND d.status <> 'replaced'";
  return queryAll(database, `
    SELECT d.*, p.name AS person_name
    FROM merchant_kyc_documents d
    LEFT JOIN merchant_kyc_people p ON p.id = d.person_id
    WHERE d.case_id = ? ${filter}
    ORDER BY d.uploaded_at DESC
  `, [caseId]).map(mapDocument);
}

function getEvents(database: Database, caseId: string, includeInternal: boolean) {
  return queryAll(database, `
    SELECT e.*, a.name AS actor_name
    FROM merchant_kyc_events e
    LEFT JOIN admin_users a ON a.id = e.actor_id AND e.actor_type = 'admin'
    WHERE e.case_id = ?
    ORDER BY e.created_at DESC
  `, [caseId]).map(mapEvent).map(event => includeInternal ? event : { ...event, internalNote: null });
}

function getSubmissions(database: Database, caseId: string, includeInternal: boolean) {
  return queryAll(database, `
    SELECT s.*, a.name AS reviewer_name
    FROM merchant_kyc_submissions s
    LEFT JOIN admin_users a ON a.id = s.reviewed_by_admin_id
    WHERE s.case_id = ?
    ORDER BY s.submitted_at DESC
  `, [caseId]).map(mapSubmission).map(submission => includeInternal ? submission : { ...submission, internalNote: null });
}

function getProfile(database: Database, caseId: string): KycBusinessProfile | null {
  const row = queryOne(database, 'SELECT * FROM merchant_kyc_business_profiles WHERE case_id = ? LIMIT 1', [caseId]);
  return row ? mapBusinessProfile(row) : null;
}

function validateDetail(
  profile: KycBusinessProfile,
  documents: KycDocument[]
) {
  const missing: string[] = [];
  if (!['llc', 'corporation', 'sole_proprietorship', 'other'].includes(profile.entityType)) missing.push('企业类型');
  if (profile.registrationCountry !== 'US') missing.push('美国注册国家');
  if (!profile.legalName.trim()) missing.push('企业法定名称');
  if (!profile.registrationNumber.trim()) missing.push('企业注册编号');
  if (!profile.registeredAddress.trim()) missing.push('注册地址');
  if (!profile.operatingAddress.trim()) missing.push('经营地址');
  if (!profile.contactName.trim()) missing.push('联系人姓名');
  if (!profile.contactEmail.trim()) missing.push('联系人邮箱');
  if (!profile.contactPhone.trim()) missing.push('联系人电话');
  if (!profile.industry.trim()) missing.push('所属行业');
  if (profile.businessDescription.trim().length < 20) missing.push('业务说明（至少 20 个字符）');
  if (profile.expectedMonthlyVolumeCents <= 0) missing.push('预计月交易额');
  if (profile.averageOrderValueCents <= 0) missing.push('平均客单价');
  if (profile.settlementCurrency !== 'USD') missing.push('结算币种 USD');
  if (!profile.salesCountries.trim()) missing.push('销售国家 / 地区');
  if (!profile.fulfillmentModel.trim()) missing.push('履约模式');

  if (!documents.some(document => document.documentType === 'business_registration'
    && !document.personId && document.status !== 'replaced' && document.status !== 'rejected')) {
    missing.push(KYC_DOCUMENT_TYPE_LABELS.business_registration);
  }

  return Array.from(new Set(missing));
}

export async function getOrCreateMerchantKycCase(merchantId: string) {
  return ensureKycCase(merchantId);
}

// Only the approved platform business record may seed Stripe; never export the whole KYC snapshot.
export async function getApprovedBusinessForStripe(merchantId: string) {
  const database = await getDatabase();
  const row = queryOne(database, `SELECT s.id, s.snapshot_json FROM merchant_kyc_cases c
    JOIN merchant_kyc_submissions s ON s.case_id = c.id AND s.merchant_id = c.merchant_id AND s.version = c.version
    WHERE c.merchant_id = ? AND c.status = 'approved' AND s.decision = 'approved' LIMIT 1`, [merchantId]);
  const snapshot = parseJson(optionalString(row?.snapshot_json)) as KycSubmissionSnapshot | null;
  return row && snapshot?.merchantId === merchantId && snapshot.businessProfile
    ? { id: String(row.id), profile: snapshot.businessProfile } : null;
}

export async function getMerchantKycSummary(merchantId: string) {
  const kycCase = await ensureKycCase(merchantId);
  return {
    id: kycCase.id,
    status: kycCase.status,
    version: kycCase.version,
    submittedAt: kycCase.submittedAt,
    reviewedAt: kycCase.reviewedAt,
    merchantVisibleReason: kycCase.merchantVisibleReason,
    approvedAt: kycCase.approvedAt
  };
}

export async function getMerchantKycEligibility(merchantId: string): Promise<MerchantKycEligibility> {
  const database = await getDatabase();
  const row = queryOne(database, `
    SELECT id, status, expires_at, merchant_visible_reason
    FROM merchant_kyc_cases
    WHERE merchant_id = ?
    LIMIT 1
  `, [merchantId]);

  if (!row) {
    return {
      caseId: null,
      status: 'not_started',
      approved: false,
      expiresAt: null,
      merchantVisibleReason: null
    };
  }

  const storedStatus = String(row.status) as KycStatus;
  const expiresAt = row.expires_at ? String(row.expires_at) : null;
  const expirationTime = expiresAt ? Date.parse(expiresAt) : Number.NaN;
  const expiredByDate = storedStatus === 'approved'
    && Number.isFinite(expirationTime)
    && expirationTime <= Date.now();
  const status: KycEligibilityStatus = expiredByDate ? 'expired' : storedStatus;
  const expiredReason = '支付资质已过期，请重新提交资料并等待平台审核。';

  if (expiredByDate) {
    const now = new Date().toISOString();
    database.run('BEGIN');
    try {
      database.run(`
        UPDATE merchant_kyc_cases
        SET status = 'expired', merchant_visible_reason = ?, updated_at = ?
        WHERE id = ? AND merchant_id = ? AND status = 'approved'
      `, [expiredReason, now, String(row.id), merchantId]);
      insertKycEvent(database, {
        caseId: String(row.id),
        merchantId,
        actorType: 'system',
        action: 'expired',
        fromStatus: 'approved',
        toStatus: 'expired',
        merchantVisibleReason: expiredReason,
        metadata: { expiresAt }
      });
      insertMerchantNotification(database, {
        merchantId,
        type: 'kyc_expired',
        title: '支付资质已过期',
        body: expiredReason,
        link: '/merchant/settings/stripe/kyc'
      });
      offlinePublishedProductsForKyc(database, {
        merchantId,
        reason: expiredReason
      });
      database.run('COMMIT');
      persistDatabase(database);
    } catch (error) {
      database.run('ROLLBACK');
      throw error;
    }
  }

  return {
    caseId: String(row.id),
    status,
    approved: status === 'approved',
    expiresAt,
    merchantVisibleReason: expiredByDate
      ? expiredReason
      : row.merchant_visible_reason
        ? String(row.merchant_visible_reason)
        : null
  };
}

export async function getMerchantKycDetail(merchantId: string): Promise<MerchantKycDetail> {
  const kycCase = await ensureKycCase(merchantId);
  const database = await getDatabase();
  const profile = getProfile(database, kycCase.id);
  if (!profile) throw new Error('KYC 企业资料不存在');
  const people = getPeople(database, kycCase.id);
  const documents = getDocuments(database, kycCase.id);
  const missingItems = validateDetail(profile, documents);
  return {
    case: kycCase,
    businessProfile: profile,
    people,
    documents,
    events: getEvents(database, kycCase.id, false),
    submissions: getSubmissions(database, kycCase.id, false),
    missingItems,
    editable: editableStatuses.has(kycCase.status),
    canSubmit: editableStatuses.has(kycCase.status) && missingItems.length === 0,
    activeDocumentCount: documents.filter(document => document.status !== 'replaced' && document.status !== 'rejected').length
  };
}

export type KycBusinessInput = {
  legalName: string;
  tradingName?: string;
  entityType: string;
  registrationNumber: string;
  taxId?: string;
  incorporationDate?: string | null;
  registeredAddress: string;
  operatingAddress: string;
  contactName: string;
  contactEmail: string;
  contactPhone: string;
  website?: string;
  industry: string;
  businessDescription: string;
  expectedMonthlyVolumeCents: number;
  averageOrderValueCents: number;
  salesCountries: string;
  fulfillmentModel: string;
};

export type SaveKycResult = 'saved' | 'not_editable' | 'not_found';

export async function saveMerchantKycBusiness(
  merchantId: string,
  input: KycBusinessInput
): Promise<SaveKycResult> {
  const kycCase = await ensureKycCase(merchantId);
  if (!editableStatuses.has(kycCase.status)) return 'not_editable';
  const database = await getDatabase();
  const existing = getProfile(database, kycCase.id);
  if (!existing) return 'not_found';
  const now = new Date().toISOString();
  // Historical tax IDs remain unchanged. This intake never collects new tax IDs.
  const taxId = existing.taxId;
  database.run(`
    UPDATE merchant_kyc_business_profiles
    SET legal_name = ?, trading_name = ?, entity_type = ?, registration_country = 'US',
        registration_number = ?, tax_id = ?, tax_id_masked = ?, incorporation_date = ?,
        registered_address = ?, operating_address = ?, contact_name = ?, contact_email = ?,
        contact_phone = ?, website = ?, industry = ?, business_description = ?,
        expected_monthly_volume_cents = ?, average_order_value_cents = ?,
        settlement_currency = 'USD', sales_countries = ?, fulfillment_model = ?,
        updated_at = ?
    WHERE case_id = ?
  `, [
    input.legalName.trim(),
    input.tradingName?.trim() || '',
    input.entityType,
    input.registrationNumber.trim(),
    taxId,
    taxId ? maskTaxId(taxId) : null,
    input.incorporationDate || null,
    input.registeredAddress.trim(),
    input.operatingAddress.trim(),
    input.contactName.trim(),
    input.contactEmail.trim(),
    input.contactPhone.trim(),
    input.website?.trim() || null,
    input.industry.trim(),
    input.businessDescription.trim(),
    Math.max(0, Math.round(input.expectedMonthlyVolumeCents)),
    Math.max(0, Math.round(input.averageOrderValueCents)),
    input.salesCountries.trim(),
    input.fulfillmentModel,
    now,
    kycCase.id
  ]);
  database.run('UPDATE merchant_kyc_cases SET updated_at = ? WHERE id = ?', [now, kycCase.id]);
  persistDatabase(database);
  return 'saved';
}

export type KycPersonInput = {
  role: KycPersonRole;
  name: string;
  dateOfBirth?: string | null;
  nationality: string;
  residenceCountry: string;
  residentialAddress: string;
  title?: string;
  ownershipPercentage?: number | null;
  isPep: boolean;
  sanctionsDeclaration: boolean;
};

export async function addMerchantKycPerson(merchantId: string, input: KycPersonInput) {
  const kycCase = await ensureKycCase(merchantId);
  if (!editableStatuses.has(kycCase.status)) return 'not_editable' as const;
  const database = await getDatabase();
  const now = new Date().toISOString();
  database.run(`
    INSERT INTO merchant_kyc_people (
      id, case_id, role, name, date_of_birth, nationality, residence_country,
      residential_address, title, ownership_percentage, is_pep, sanctions_declaration,
      created_at, updated_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `, [
    id('kyp'),
    kycCase.id,
    input.role,
    input.name.trim(),
    input.dateOfBirth || null,
    input.nationality.trim(),
    input.residenceCountry.trim(),
    input.residentialAddress.trim(),
    input.title?.trim() || null,
    input.ownershipPercentage ?? null,
    input.isPep ? 1 : 0,
    input.sanctionsDeclaration ? 1 : 0,
    now,
    now
  ]);
  database.run('UPDATE merchant_kyc_cases SET updated_at = ? WHERE id = ?', [now, kycCase.id]);
  persistDatabase(database);
  return 'added' as const;
}

export async function updateMerchantKycPerson(
  merchantId: string,
  personId: string,
  input: KycPersonInput
) {
  const kycCase = await ensureKycCase(merchantId);
  if (!editableStatuses.has(kycCase.status)) return 'not_editable' as const;
  const database = await getDatabase();
  const existing = queryOne(database, `
    SELECT id FROM merchant_kyc_people WHERE id = ? AND case_id = ? LIMIT 1
  `, [personId, kycCase.id]);
  if (!existing) return 'not_found' as const;
  const now = new Date().toISOString();
  database.run(`
    UPDATE merchant_kyc_people
    SET role = ?, name = ?, date_of_birth = ?, nationality = ?, residence_country = ?,
        residential_address = ?, title = ?, ownership_percentage = ?, is_pep = ?,
        sanctions_declaration = ?, updated_at = ?
    WHERE id = ? AND case_id = ?
  `, [
    input.role,
    input.name.trim(),
    input.dateOfBirth || null,
    input.nationality.trim(),
    input.residenceCountry.trim(),
    input.residentialAddress.trim(),
    input.title?.trim() || null,
    input.ownershipPercentage ?? null,
    input.isPep ? 1 : 0,
    input.sanctionsDeclaration ? 1 : 0,
    now,
    personId,
    kycCase.id
  ]);
  database.run('UPDATE merchant_kyc_cases SET updated_at = ? WHERE id = ?', [now, kycCase.id]);
  persistDatabase(database);
  return 'updated' as const;
}

export async function deleteMerchantKycPerson(merchantId: string, personId: string) {
  const kycCase = await ensureKycCase(merchantId);
  if (!editableStatuses.has(kycCase.status)) return 'not_editable' as const;
  const database = await getDatabase();
  const existing = queryOne(database, `
    SELECT id FROM merchant_kyc_people WHERE id = ? AND case_id = ? LIMIT 1
  `, [personId, kycCase.id]);
  if (!existing) return 'not_found' as const;
  const document = queryOne(database, `
    SELECT id FROM merchant_kyc_documents
    WHERE person_id = ? AND case_id = ? AND status <> 'replaced'
    LIMIT 1
  `, [personId, kycCase.id]);
  if (document) return 'has_documents' as const;
  const now = new Date().toISOString();
  database.run('DELETE FROM merchant_kyc_people WHERE id = ? AND case_id = ?', [personId, kycCase.id]);
  database.run('UPDATE merchant_kyc_cases SET updated_at = ? WHERE id = ?', [now, kycCase.id]);
  persistDatabase(database);
  return 'deleted' as const;
}

export type AddKycDocumentInput = {
  personId?: string | null;
  documentType: string;
  originalFilename: string;
  storageKey: string;
  mimeType: string;
  sizeBytes: number;
  sha256: string;
};

export async function addMerchantKycDocument(merchantId: string, input: AddKycDocumentInput) {
  if (!isFeworiCompanyDocument(input.documentType) || input.personId) return 'invalid_document' as const;
  const kycCase = await ensureKycCase(merchantId);
  const database = await getDatabase();
  const current = queryOne(database, 'SELECT status FROM merchant_kyc_cases WHERE id = ?', [kycCase.id]);
  if (!current || !editableStatuses.has(String(current.status) as KycStatus)) return 'not_editable' as const;

  const now = new Date().toISOString();
  database.run('BEGIN');
  try {
    database.run(`
      UPDATE merchant_kyc_documents
      SET status = 'replaced'
      WHERE case_id = ? AND document_type = ?
        AND COALESCE(person_id, '') = COALESCE(?, '')
        AND status IN ('uploaded', 'submitted', 'rejected', 'approved')
    `, [kycCase.id, input.documentType, input.personId || null]);
    database.run(`
      INSERT INTO merchant_kyc_documents (
        id, case_id, merchant_id, person_id, document_type, original_filename,
        storage_key, mime_type, size_bytes, sha256, status, uploaded_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'uploaded', ?)
    `, [
      id('kyd'),
      kycCase.id,
      merchantId,
      input.personId || null,
      input.documentType,
      input.originalFilename,
      input.storageKey,
      input.mimeType,
      input.sizeBytes,
      input.sha256,
      now
    ]);
    database.run('UPDATE merchant_kyc_cases SET updated_at = ? WHERE id = ?', [now, kycCase.id]);
    database.run('COMMIT');
    persistDatabase(database);
  } catch (error) {
    database.run('ROLLBACK');
    throw error;
  }
  return 'uploaded' as const;
}

export async function deleteMerchantKycDocument(merchantId: string, documentId: string) {
  const kycCase = await ensureKycCase(merchantId);
  if (!editableStatuses.has(kycCase.status)) return { result: 'not_editable' as const, storageKey: null };
  const database = await getDatabase();
  const document = queryOne(database, `
    SELECT storage_key, status FROM merchant_kyc_documents
    WHERE id = ? AND merchant_id = ? AND case_id = ?
    LIMIT 1
  `, [documentId, merchantId, kycCase.id]);
  if (!document) return { result: 'not_found' as const, storageKey: null };
  const now = new Date().toISOString();
  const submitted = document.status !== 'uploaded';
  if (submitted) {
    database.run("UPDATE merchant_kyc_documents SET status = 'replaced' WHERE id = ? AND merchant_id = ?", [documentId, merchantId]);
  } else {
    database.run('DELETE FROM merchant_kyc_documents WHERE id = ? AND merchant_id = ?', [documentId, merchantId]);
  }
  database.run('UPDATE merchant_kyc_cases SET updated_at = ? WHERE id = ?', [now, kycCase.id]);
  persistDatabase(database);
  return { result: 'deleted' as const, storageKey: submitted ? null : String(document.storage_key) };
}

export async function getKycDocumentForAccess(documentId: string) {
  const database = await getDatabase();
  const row = queryOne(database, `
    SELECT id, merchant_id, original_filename, storage_key, mime_type, size_bytes, sha256, status
    FROM merchant_kyc_documents WHERE id = ? LIMIT 1
  `, [documentId]);
  if (!row) return null;
  return {
    id: String(row.id),
    merchantId: String(row.merchant_id),
    originalFilename: String(row.original_filename),
    storageKey: String(row.storage_key),
    mimeType: String(row.mime_type),
    sizeBytes: Number(row.size_bytes || 0),
    sha256: String(row.sha256),
    status: String(row.status)
  };
}

export type SubmitKycResult =
  | { ok: true; version: number }
  | { ok: false; reason: 'not_editable' | 'incomplete'; missingItems?: string[] };

export async function submitMerchantKyc(
  merchantId: string,
  merchantUserId: string,
  retentionAcknowledged: boolean
): Promise<SubmitKycResult> {
  if (!retentionAcknowledged) return { ok: false, reason: 'incomplete', missingItems: ['平台资料留存声明'] };
  const kycCase = await ensureKycCase(merchantId);
  if (!editableStatuses.has(kycCase.status)) return { ok: false, reason: 'not_editable' };

  const database = await getDatabase();
  const current = queryOne(database, 'SELECT status, version FROM merchant_kyc_cases WHERE id = ?', [kycCase.id]);
  if (!current || !editableStatuses.has(String(current.status) as KycStatus)) return { ok: false, reason: 'not_editable' };
  const profile = getProfile(database, kycCase.id);
  if (!profile) return { ok: false, reason: 'incomplete', missingItems: ['企业资料'] };
  const documents = getDocuments(database, kycCase.id);
  const missingItems = validateDetail(profile, documents);
  if (missingItems.length > 0) return { ok: false, reason: 'incomplete', missingItems };

  const submissionCount = Number(queryOne(database, `
    SELECT COUNT(*) AS count FROM merchant_kyc_submissions WHERE case_id = ?
  `, [kycCase.id])?.count || 0);
  const version = submissionCount === 0 ? 1 : Number(current.version) + 1;
  const now = new Date().toISOString();
  const snapshot: KycSubmissionSnapshot = {
    caseId: kycCase.id,
    merchantId,
    version,
    capturedAt: now,
    businessProfile: { ...profile, taxId: null, taxIdMasked: null, termsAcceptedAt: now },
    people: [],
    documents: documents.filter(document => !document.personId && isFeworiCompanyDocument(document.documentType)
      && document.status !== 'replaced' && document.status !== 'rejected')
      .map(({ storageKey: _storageKey, ...document }) => document)
  };

  database.run('BEGIN');
  try {
    database.run('UPDATE merchant_kyc_business_profiles SET terms_accepted_at = ?, updated_at = ? WHERE case_id = ?', [now, now, kycCase.id]);
    database.run(`
      INSERT INTO merchant_kyc_submissions (
        id, case_id, merchant_id, version, decision, snapshot_json,
        submitted_by_user_id, submitted_at
      ) VALUES (?, ?, ?, ?, 'pending', ?, ?, ?)
    `, [
      id('kys'),
      kycCase.id,
      merchantId,
      version,
      JSON.stringify(snapshot),
      merchantUserId,
      now
    ]);
    database.run(`
      UPDATE merchant_kyc_documents
      SET status = 'submitted'
      WHERE case_id = ? AND status = 'uploaded' AND person_id IS NULL
        AND document_type IN ('business_registration', 'business_license')
    `, [kycCase.id]);
    database.run(`
      UPDATE merchant_kyc_cases
      SET version = ?, status = 'pending_review', submitted_at = ?, in_review_at = NULL,
          reviewed_at = NULL, reviewed_by_admin_id = NULL, merchant_visible_reason = NULL,
          internal_note = NULL, approved_at = NULL, updated_at = ?
      WHERE id = ?
    `, [version, now, now, kycCase.id]);
    insertKycEvent(database, {
      caseId: kycCase.id,
      merchantId,
      actorType: 'merchant',
      actorId: merchantUserId,
      action: 'submitted',
      fromStatus: kycCase.status,
      toStatus: 'pending_review',
      metadata: { version }
    });
    insertMerchantNotification(database, {
      merchantId,
      type: 'kyc_submitted',
      title: '支付资质资料已提交',
      body: `第 ${version} 版资料已进入平台审核队列，审核结果会通过通知告知。`,
      link: '/merchant/settings/stripe/kyc'
    });
    database.run('COMMIT');
    persistDatabase(database);
  } catch (error) {
    database.run('ROLLBACK');
    throw error;
  }

  return { ok: true, version };
}

function insertKycEvent(
  database: Database,
  input: {
    caseId: string;
    merchantId: string;
    actorType: 'merchant' | 'admin' | 'system';
    actorId?: string | null;
    action: string;
    fromStatus: KycStatus | null;
    toStatus: KycStatus | null;
    merchantVisibleReason?: string | null;
    internalNote?: string | null;
    metadata?: Record<string, unknown>;
  }
) {
  database.run(`
    INSERT INTO merchant_kyc_events (
      id, case_id, merchant_id, actor_type, actor_id, action, from_status,
      to_status, merchant_visible_reason, internal_note, metadata_json, created_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `, [
    id('kye'),
    input.caseId,
    input.merchantId,
    input.actorType,
    input.actorId || null,
    input.action,
    input.fromStatus,
    input.toStatus,
    input.merchantVisibleReason || null,
    input.internalNote || null,
    input.metadata ? JSON.stringify(input.metadata) : null,
    new Date().toISOString()
  ]);
}

function insertMerchantNotification(
  database: Database,
  input: {
    merchantId: string;
    type: string;
    title: string;
    body: string;
    link: string;
  }
) {
  database.run(`
    INSERT INTO merchant_notifications (
      id, merchant_id, product_id, type, title, body, link, created_at
    ) VALUES (?, ?, NULL, ?, ?, ?, ?, ?)
  `, [
    id('ntf'),
    input.merchantId,
    input.type,
    input.title,
    input.body,
    input.link,
    new Date().toISOString()
  ]);
}

export async function getKycQueueCounts(): Promise<KycQueueCounts> {
  const database = await getDatabase();
  const row = queryOne(database, `
    SELECT
      SUM(CASE WHEN status = 'pending_review' THEN 1 ELSE 0 END) AS pending_review,
      SUM(CASE WHEN status = 'in_review' THEN 1 ELSE 0 END) AS in_review,
      SUM(CASE WHEN status = 'info_required' THEN 1 ELSE 0 END) AS info_required,
      SUM(CASE WHEN status = 'approved' THEN 1 ELSE 0 END) AS approved,
      SUM(CASE WHEN status = 'rejected' THEN 1 ELSE 0 END) AS rejected,
      SUM(CASE WHEN status = 'suspended' THEN 1 ELSE 0 END) AS suspended,
      SUM(CASE WHEN status = 'expired' THEN 1 ELSE 0 END) AS expired,
      COUNT(*) AS total
    FROM merchant_kyc_cases
  `);
  return {
    pendingReview: Number(row?.pending_review || 0),
    inReview: Number(row?.in_review || 0),
    infoRequired: Number(row?.info_required || 0),
    approved: Number(row?.approved || 0),
    rejected: Number(row?.rejected || 0),
    suspended: Number(row?.suspended || 0),
    expired: Number(row?.expired || 0),
    total: Number(row?.total || 0)
  };
}

export async function listAdminKycCases(filters?: { status?: string; q?: string }) {
  const database = await getDatabase();
  const params: (string | number | null)[] = [];
  const where: string[] = [];
  const status = filters?.status && filters.status !== 'all' ? filters.status : null;
  if (status) {
    where.push('c.status = ?');
    params.push(status);
  }
  if (filters?.q?.trim()) {
    where.push('(m.name LIKE ? OR u.email LIKE ? OR b.legal_name LIKE ? OR c.id LIKE ?)');
    const query = `%${filters.q.trim()}%`;
    params.push(query, query, query, query);
  }
  const rows = queryAll(database, `
    SELECT c.*, m.name AS merchant_name, m.status AS merchant_status,
           COALESCE(u.email, '') AS merchant_email,
           COALESCE(b.legal_name, '') AS legal_name,
           COALESCE(b.entity_type, '') AS entity_type
    FROM merchant_kyc_cases c
    JOIN merchants m ON m.id = c.merchant_id
    LEFT JOIN merchant_users u ON u.merchant_id = m.id
    LEFT JOIN merchant_kyc_business_profiles b ON b.case_id = c.id
    ${where.length ? `WHERE ${where.join(' AND ')}` : ''}
    ORDER BY
      CASE c.status
        WHEN 'pending_review' THEN 0
        WHEN 'in_review' THEN 1
        WHEN 'info_required' THEN 2
        WHEN 'suspended' THEN 3
        WHEN 'rejected' THEN 4
        ELSE 5
      END,
      COALESCE(c.submitted_at, c.updated_at) DESC
    LIMIT 300
  `, params);
  return rows.map(row => ({
    ...mapCase(row),
    merchantName: String(row.merchant_name || ''),
    merchantEmail: String(row.merchant_email || ''),
    merchantStatus: String(row.merchant_status || 'active') as 'active' | 'suspended',
    legalName: String(row.legal_name || ''),
    entityType: String(row.entity_type || '')
  })) satisfies AdminKycListItem[];
}

export async function getAdminKycDetail(caseId: string): Promise<AdminKycDetail | null> {
  const database = await getDatabase();
  const row = queryOne(database, `
    SELECT c.*, m.name AS merchant_name, m.status AS merchant_status,
           COALESCE(u.email, '') AS merchant_email
    FROM merchant_kyc_cases c
    JOIN merchants m ON m.id = c.merchant_id
    LEFT JOIN merchant_users u ON u.merchant_id = m.id
    WHERE c.id = ?
    LIMIT 1
  `, [caseId]);
  if (!row) return null;
  const kycCase = mapCase(row);
  const profile = getProfile(database, kycCase.id);
  if (!profile) return null;
  return {
    case: kycCase,
    businessProfile: profile,
    people: getPeople(database, kycCase.id),
    documents: getDocuments(database, kycCase.id, true),
    events: getEvents(database, kycCase.id, true),
    submissions: getSubmissions(database, kycCase.id, true),
    merchantName: String(row.merchant_name || ''),
    merchantEmail: String(row.merchant_email || ''),
    merchantStatus: String(row.merchant_status || 'active') as 'active' | 'suspended'
  };
}

export type KycReviewResult =
  | { ok: true; status: KycStatus; offlinedProducts?: KycOfflinedProduct[] }
  | { ok: false; reason: 'not_found' | 'invalid_state' | 'invalid_reason' };

function updateLatestPendingSubmission(
  database: Database,
  caseId: string,
  decision: 'info_required' | 'approved' | 'rejected',
  adminId: string,
  reason: string,
  internalNote: string | null
) {
  const latest = queryOne(database, `
    SELECT id FROM merchant_kyc_submissions
    WHERE case_id = ? AND decision = 'pending'
    ORDER BY submitted_at DESC LIMIT 1
  `, [caseId]);
  if (!latest) return;
  const now = new Date().toISOString();
  database.run(`
    UPDATE merchant_kyc_submissions
    SET decision = ?, reviewed_at = ?, reviewed_by_admin_id = ?,
        merchant_visible_reason = ?, internal_note = ?
    WHERE id = ?
  `, [decision, now, adminId, reason, internalNote, String(latest.id)]);
}

export async function startKycReview(caseId: string, adminId: string): Promise<KycReviewResult> {
  const database = await getDatabase();
  const row = queryOne(database, 'SELECT * FROM merchant_kyc_cases WHERE id = ? LIMIT 1', [caseId]);
  if (!row) return { ok: false, reason: 'not_found' };
  const kycCase = mapCase(row);
  if (kycCase.status !== 'pending_review') return { ok: false, reason: 'invalid_state' };
  const now = new Date().toISOString();
  database.run('BEGIN');
  try {
    database.run(`
      UPDATE merchant_kyc_cases
      SET status = 'in_review', in_review_at = ?, reviewed_by_admin_id = ?, updated_at = ?
      WHERE id = ? AND status = 'pending_review'
    `, [now, adminId, now, caseId]);
    insertKycEvent(database, {
      caseId,
      merchantId: kycCase.merchantId,
      actorType: 'admin',
      actorId: adminId,
      action: 'review_started',
      fromStatus: 'pending_review',
      toStatus: 'in_review'
    });
    insertMerchantNotification(database, {
      merchantId: kycCase.merchantId,
      type: 'kyc_review_started',
      title: '支付资质审核已开始',
      body: '平台已开始审核你提交的支付资质资料，审核结果会通过通知告知。',
      link: '/merchant/settings/stripe/kyc'
    });
    database.run('COMMIT');
    persistDatabase(database);
  } catch (error) {
    database.run('ROLLBACK');
    throw error;
  }
  return { ok: true, status: 'in_review' };
}

export async function requestKycInfo(
  caseId: string,
  adminId: string,
  reason: string,
  internalNote?: string
): Promise<KycReviewResult> {
  if (reason.trim().length < 2) return { ok: false, reason: 'invalid_reason' };
  const database = await getDatabase();
  const row = queryOne(database, 'SELECT * FROM merchant_kyc_cases WHERE id = ? LIMIT 1', [caseId]);
  if (!row) return { ok: false, reason: 'not_found' };
  const kycCase = mapCase(row);
  if (!reviewableStatuses.has(kycCase.status)) return { ok: false, reason: 'invalid_state' };
  const now = new Date().toISOString();
  database.run('BEGIN');
  try {
    updateLatestPendingSubmission(database, caseId, 'info_required', adminId, reason.trim(), internalNote?.trim() || null);
    database.run(`
      UPDATE merchant_kyc_cases
      SET status = 'info_required', reviewed_at = ?, reviewed_by_admin_id = ?,
          merchant_visible_reason = ?, internal_note = ?, updated_at = ?
      WHERE id = ?
    `, [now, adminId, reason.trim(), internalNote?.trim() || null, now, caseId]);
    insertKycEvent(database, {
      caseId,
      merchantId: kycCase.merchantId,
      actorType: 'admin',
      actorId: adminId,
      action: 'info_requested',
      fromStatus: kycCase.status,
      toStatus: 'info_required',
      merchantVisibleReason: reason.trim(),
      internalNote: internalNote?.trim() || null
    });
    insertMerchantNotification(database, {
      merchantId: kycCase.merchantId,
      type: 'kyc_info_required',
      title: '支付资质需要补充资料',
      body: reason.trim(),
      link: '/merchant/settings/stripe/kyc'
    });
    database.run('COMMIT');
    persistDatabase(database);
  } catch (error) {
    database.run('ROLLBACK');
    throw error;
  }
  return { ok: true, status: 'info_required' };
}

export async function approveKyc(
  caseId: string,
  adminId: string,
  reason?: string,
  internalNote?: string
): Promise<KycReviewResult> {
  const database = await getDatabase();
  const row = queryOne(database, 'SELECT * FROM merchant_kyc_cases WHERE id = ? LIMIT 1', [caseId]);
  if (!row) return { ok: false, reason: 'not_found' };
  const kycCase = mapCase(row);
  if (!reviewableStatuses.has(kycCase.status)) return { ok: false, reason: 'invalid_state' };
  const autoProvision = merchantDirectEnabled();
  const visibleReason = reason?.trim() || (autoProvision
    ? 'Fewori 审核已通过。系统将创建或复用 Stripe 测试子账户，请在 Stripe 收款页查看进度。'
    : '支付资质审核已通过，可继续完成 Stripe 开户。');
  const now = new Date().toISOString();
  database.run('BEGIN');
  try {
    updateLatestPendingSubmission(database, caseId, 'approved', adminId, visibleReason, internalNote?.trim() || null);
    database.run(`
      UPDATE merchant_kyc_cases
      SET status = 'approved', reviewed_at = ?, reviewed_by_admin_id = ?,
          merchant_visible_reason = ?, internal_note = ?, approved_at = ?, updated_at = ?
      WHERE id = ?
    `, [now, adminId, visibleReason, internalNote?.trim() || null, now, now, caseId]);
    database.run(`
      UPDATE merchant_kyc_documents
      SET status = 'approved', reviewed_at = ?, review_note = ?
      WHERE case_id = ? AND status = 'submitted'
    `, [now, internalNote?.trim() || null, caseId]);
    insertKycEvent(database, {
      caseId,
      merchantId: kycCase.merchantId,
      actorType: 'admin',
      actorId: adminId,
      action: 'approved',
      fromStatus: kycCase.status,
      toStatus: 'approved',
      merchantVisibleReason: visibleReason,
      internalNote: internalNote?.trim() || null
    });
    insertMerchantNotification(database, {
      merchantId: kycCase.merchantId,
      type: 'kyc_approved',
      title: '支付资质审核已通过',
      body: visibleReason,
      link: '/merchant/settings/stripe'
    });
    if (autoProvision) database.run(`INSERT INTO sandbox_merchant_provisioning (merchant_id,case_id,status,updated_at)
      VALUES (?,?,'pending',?) ON CONFLICT(merchant_id) DO UPDATE SET case_id=excluded.case_id,status='pending',failure_code=NULL,updated_at=excluded.updated_at`,
      [kycCase.merchantId, caseId, now]);
    database.run('COMMIT');
    persistDatabase(database);
  } catch (error) {
    database.run('ROLLBACK');
    throw error;
  }
  return { ok: true, status: 'approved' };
}

export async function rejectKyc(
  caseId: string,
  adminId: string,
  reason: string,
  internalNote?: string
): Promise<KycReviewResult> {
  if (reason.trim().length < 2) return { ok: false, reason: 'invalid_reason' };
  const database = await getDatabase();
  const row = queryOne(database, 'SELECT * FROM merchant_kyc_cases WHERE id = ? LIMIT 1', [caseId]);
  if (!row) return { ok: false, reason: 'not_found' };
  const kycCase = mapCase(row);
  if (!reviewableStatuses.has(kycCase.status)) return { ok: false, reason: 'invalid_state' };
  const now = new Date().toISOString();
  database.run('BEGIN');
  try {
    updateLatestPendingSubmission(database, caseId, 'rejected', adminId, reason.trim(), internalNote?.trim() || null);
    database.run(`
      UPDATE merchant_kyc_cases
      SET status = 'rejected', reviewed_at = ?, reviewed_by_admin_id = ?,
          merchant_visible_reason = ?, internal_note = ?, updated_at = ?
      WHERE id = ?
    `, [now, adminId, reason.trim(), internalNote?.trim() || null, now, caseId]);
    insertKycEvent(database, {
      caseId,
      merchantId: kycCase.merchantId,
      actorType: 'admin',
      actorId: adminId,
      action: 'rejected',
      fromStatus: kycCase.status,
      toStatus: 'rejected',
      merchantVisibleReason: reason.trim(),
      internalNote: internalNote?.trim() || null
    });
    insertMerchantNotification(database, {
      merchantId: kycCase.merchantId,
      type: 'kyc_rejected',
      title: '支付资质审核未通过',
      body: reason.trim(),
      link: '/merchant/settings/stripe/kyc'
    });
    database.run('COMMIT');
    persistDatabase(database);
  } catch (error) {
    database.run('ROLLBACK');
    throw error;
  }
  return { ok: true, status: 'rejected' };
}

export async function suspendKyc(
  caseId: string,
  adminId: string,
  reason: string,
  internalNote?: string
): Promise<KycReviewResult> {
  if (reason.trim().length < 2) return { ok: false, reason: 'invalid_reason' };
  const database = await getDatabase();
  const row = queryOne(database, 'SELECT * FROM merchant_kyc_cases WHERE id = ? LIMIT 1', [caseId]);
  if (!row) return { ok: false, reason: 'not_found' };
  const kycCase = mapCase(row);
  if (kycCase.status !== 'approved') return { ok: false, reason: 'invalid_state' };
  const now = new Date().toISOString();
  database.run('BEGIN');
  let offlinedProducts: KycOfflinedProduct[] = [];
  try {
    database.run(`
      UPDATE merchant_kyc_cases
      SET status = 'suspended', reviewed_at = ?, reviewed_by_admin_id = ?,
          merchant_visible_reason = ?, internal_note = ?, updated_at = ?
      WHERE id = ?
    `, [now, adminId, reason.trim(), internalNote?.trim() || null, now, caseId]);
    insertKycEvent(database, {
      caseId,
      merchantId: kycCase.merchantId,
      actorType: 'admin',
      actorId: adminId,
      action: 'suspended',
      fromStatus: 'approved',
      toStatus: 'suspended',
      merchantVisibleReason: reason.trim(),
      internalNote: internalNote?.trim() || null
    });
    insertMerchantNotification(database, {
      merchantId: kycCase.merchantId,
      type: 'kyc_suspended',
      title: '支付资质已被暂停',
      body: reason.trim(),
      link: '/merchant/settings/stripe/kyc'
    });
    offlinedProducts = offlinePublishedProductsForKyc(database, {
      merchantId: kycCase.merchantId,
      adminId,
      reason: `支付资质暂停：${reason.trim()}`
    });
    database.run('COMMIT');
    persistDatabase(database);
  } catch (error) {
    database.run('ROLLBACK');
    throw error;
  }
  return { ok: true, status: 'suspended', offlinedProducts };
}

export async function restoreSuspendedKyc(
  caseId: string,
  adminId: string,
  reason?: string,
  internalNote?: string
): Promise<KycReviewResult> {
  const database = await getDatabase();
  const row = queryOne(database, 'SELECT * FROM merchant_kyc_cases WHERE id = ? LIMIT 1', [caseId]);
  if (!row) return { ok: false, reason: 'not_found' };
  const kycCase = mapCase(row);
  if (kycCase.status !== 'suspended') return { ok: false, reason: 'invalid_state' };
  const visibleReason = reason?.trim() || '支付资质暂停已解除。已下架商品不会自动重新发布，请重新提交商品审核。';
  const now = new Date().toISOString();
  database.run('BEGIN');
  try {
    database.run(`
      UPDATE merchant_kyc_cases
      SET status = 'approved', reviewed_at = ?, reviewed_by_admin_id = ?,
          merchant_visible_reason = ?, internal_note = ?, approved_at = COALESCE(approved_at, ?),
          updated_at = ?
      WHERE id = ?
    `, [now, adminId, visibleReason, internalNote?.trim() || null, now, now, caseId]);
    insertKycEvent(database, {
      caseId,
      merchantId: kycCase.merchantId,
      actorType: 'admin',
      actorId: adminId,
      action: 'restored',
      fromStatus: 'suspended',
      toStatus: 'approved',
      merchantVisibleReason: visibleReason,
      internalNote: internalNote?.trim() || null
    });
    insertMerchantNotification(database, {
      merchantId: kycCase.merchantId,
      type: 'kyc_restored',
      title: '支付资质暂停已解除',
      body: visibleReason,
      link: '/merchant/settings/stripe/kyc'
    });
    database.run('COMMIT');
    persistDatabase(database);
  } catch (error) {
    database.run('ROLLBACK');
    throw error;
  }
  return { ok: true, status: 'approved' };
}

export function isKycApprovedForPayments(status: KycStatus) {
  return status === 'approved';
}

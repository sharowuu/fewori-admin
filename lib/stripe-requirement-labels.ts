/**
 * Maps Stripe Connect requirement field names to merchant-facing Chinese labels.
 * Prefer a specific document/data name; fall back to one of five categories.
 * Never show raw Stripe field paths to merchants.
 */

export const REQUIREMENT_CATEGORIES = [
  '测试结算账户资料',
  '服务条款确认',
  '测试商家业务资料',
  '测试身份或代表人资料',
  '其他账户资料'
] as const;

export type RequirementCategory = (typeof REQUIREMENT_CATEGORIES)[number];

const SPECIFIC_LABELS: Record<string, string> = {
  external_account: '测试结算银行账户',
  'external_account.account_number': '测试银行账号',
  'external_account.routing_number': '测试银行路由号',
  'external_account.currency': '结算账户币种',
  'external_account.country': '结算账户国家 / 地区',
  tos_acceptance: '服务条款确认',
  'tos_acceptance.date': '服务条款确认',
  'tos_acceptance.ip': '服务条款确认',
  business_type: '企业类型',
  'business_profile.name': '经营名称',
  'business_profile.url': '商家网站',
  'business_profile.mcc': '业务类别',
  'business_profile.product_description': '商品或服务说明',
  'business_profile.support_phone': '客服电话',
  'business_profile.support_email': '客服邮箱',
  'company.name': '企业法定名称',
  'company.phone': '企业电话',
  'company.tax_id': '企业税号',
  'company.address': '企业地址',
  'company.address.line1': '企业地址',
  'company.address.city': '企业城市',
  'company.address.state': '企业州 / 省',
  'company.address.postal_code': '企业邮编',
  'company.address.country': '企业国家 / 地区',
  'company.owners_provided': '企业所有人信息',
  'company.directors_provided': '企业董事信息',
  'company.executives_provided': '企业高管信息',
  'company.verification.document': '企业证明文件',
  'company.structure': '企业结构',
  'individual.first_name': '个人姓名',
  'individual.last_name': '个人姓名',
  'individual.email': '个人邮箱',
  'individual.phone': '个人电话',
  'individual.dob': '出生日期',
  'individual.dob.day': '出生日期',
  'individual.dob.month': '出生日期',
  'individual.dob.year': '出生日期',
  'individual.address': '个人地址',
  'individual.address.line1': '个人地址',
  'individual.address.city': '个人城市',
  'individual.address.state': '个人州 / 省',
  'individual.address.postal_code': '个人邮编',
  'individual.address.country': '个人国家 / 地区',
  'individual.ssn_last_4': '身份识别信息',
  'individual.id_number': '身份识别信息',
  'individual.verification.document': '身份证明文件',
  'individual.verification.additional_document': '补充身份证明文件',
  'representative.first_name': '代表人姓名',
  'representative.last_name': '代表人姓名',
  'representative.email': '代表人邮箱',
  'representative.phone': '代表人电话',
  'representative.dob': '代表人出生日期',
  'representative.dob.day': '代表人出生日期',
  'representative.dob.month': '代表人出生日期',
  'representative.dob.year': '代表人出生日期',
  'representative.address': '代表人地址',
  'representative.relationship.title': '代表人职位',
  'representative.verification.document': '代表人身份证明'
};

function categoryForField(field: string): RequirementCategory {
  if (field === 'external_account' || field.startsWith('external_account.')) return '测试结算账户资料';
  if (field === 'tos_acceptance' || field.startsWith('tos_acceptance.')) return '服务条款确认';
  if (field === 'business_type' || /^(business_profile|company)\./.test(field)) return '测试商家业务资料';
  if (/^(individual|representative|person|owners|directors)([._]|$)/.test(field)) return '测试身份或代表人资料';
  return '其他账户资料';
}

/** Merchant-facing label for one Stripe requirement field. */
export function labelStripeRequirementField(field: string): string {
  if (SPECIFIC_LABELS[field]) return SPECIFIC_LABELS[field];
  for (const [key, label] of Object.entries(SPECIFIC_LABELS)) {
    if (field.startsWith(key + '.')) return label;
  }
  return categoryForField(field);
}

/** Unique merchant-facing labels, preserving category fallbacks for unknown fields. */
export function labelStripeRequirementFields(fields: string[] | null | undefined): string[] {
  const labels = new Set<string>();
  for (const field of fields || []) {
    if (!field || typeof field !== 'string') continue;
    labels.add(labelStripeRequirementField(field));
  }
  return [...labels];
}

/** Coarser categories used by sandbox checkout readiness copy. */
export function categorizeStripeRequirementFields(fields: string[] | null | undefined): RequirementCategory[] {
  const categories = new Set<RequirementCategory>();
  for (const field of fields || []) {
    if (!field || typeof field !== 'string') continue;
    categories.add(categoryForField(field));
  }
  return [...categories];
}

export function serializeRequirementLabels(labels: string[]): string {
  return JSON.stringify(labels);
}

export function parseRequirementLabels(raw: unknown): string[] {
  if (raw == null || raw === '') return [];
  try {
    const parsed = typeof raw === 'string' ? JSON.parse(raw) : raw;
    if (!Array.isArray(parsed)) return [];
    return parsed.filter((item): item is string => typeof item === 'string' && item.trim().length > 0);
  } catch {
    return [];
  }
}

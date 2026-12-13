import Link from 'next/link';
import { Notice, MetricCard, PageHeader, StatusBadge, FileTypeIcon } from '@/components/morrow-ui';
import { notFound } from 'next/navigation';
import { requireAdmin } from '@/lib/admin-auth';
import {
  getAdminKycDetail,
  getKycDocumentStatusLabel,
  KYC_DOCUMENT_TYPE_LABELS,
  KYC_ROLE_LABELS,
  KYC_STATUS_LABELS,
  maskTaxId,
  type KycStatus
} from '@/lib/kyc';
import { KycReviewActionBar } from './kyc-review-actions';
import { getMerchantStripeAccount, getStripeOnboardingStatus } from '@/lib/stripe-connect';
import { SANDBOX_CHECKOUT_PLATFORM_ID } from '@/lib/stripe-sandbox-checkout-config';
import { retryStripeProvisioningAction } from '../../kyc-actions';
import { getMerchantProvisioning } from '@/lib/stripe-merchant-provisioning';
import { merchantDirectEnabled } from '@/lib/merchant-direct-config';

export const dynamic = 'force-dynamic';

const dateFormatter = new Intl.DateTimeFormat('zh-CN', {
  year: 'numeric',
  month: 'short',
  day: 'numeric',
  hour: '2-digit',
  minute: '2-digit'
});

const shortDateFormatter = new Intl.DateTimeFormat('zh-CN', {
  month: 'short',
  day: 'numeric'
});

const money = new Intl.NumberFormat('zh-CN', {
  style: 'currency',
  currency: 'USD',
  maximumFractionDigits: 2
});

const entityTypeLabels: Record<string, string> = {
  llc: '有限责任公司（LLC）',
  corporation: '股份有限公司',
  sole_proprietorship: '个人独资企业',
  other: '其他企业类型'
};

const fulfillmentLabels: Record<string, string> = {
  self_fulfilled: '商家自行履约',
  platform_3pl: '平台 / 第三方仓配',
  dropshipping: '供应商直发',
  digital: '数字商品 / 服务'
};

const submissionDecisionLabels: Record<string, string> = {
  pending: '待审核',
  info_required: '需补充资料',
  approved: '已通过',
  rejected: '未通过',
  withdrawn: '已撤回'
};

const eventActionLabels: Record<string, string> = {
  submitted: '商家提交审核',
  review_started: '平台开始审核',
  info_requested: '平台要求补充资料',
  approved: '平台审核通过',
  rejected: '平台审核未通过',
  suspended: '平台暂停支付资质',
  restored: '平台恢复支付资质'
};

const RESULT_MESSAGES: Record<string, string> = {
  review_started: '已开始审核，该商家会收到审核开始通知。',
  info_requested: '已要求商家补充资料，审核记录已重新开放编辑。',
  approved: 'Morrow 资料审核已通过。请查看下方 Stripe 测试开户状态。',
  stripe_bound: 'Stripe 测试子账户已绑定或同步，收款状态以 Stripe 核验为准。',
  stripe_retry: 'Stripe 开户尚未完成。Morrow 的审核结果不变，请查看下方状态。',
  rejected: '支付资质申请已拒绝，商家会收到审核说明。',
  suspended: '支付资质已暂停，商家会收到暂停原因。',
  restored: '支付资质已恢复，商家的 Stripe 开户入口已重新解锁。'
};

const EVENT_PAGE_SIZE = 8;

function firstParam(value: string | string[] | undefined) {
  return Array.isArray(value) ? value[0] : value;
}

function safeDecode(value: string) {
  try {
    return decodeURIComponent(value);
  } catch {
    return value;
  }
}

function parseEventPage(value: string | string[] | undefined) {
  const page = Number.parseInt(firstParam(value) || '1', 10);
  return Number.isFinite(page) && page > 0 ? page : 1;
}

function formatFileSize(bytes: number) {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / 1024 / 1024).toFixed(1)} MB`;
}

function statusLabel(status: KycStatus | null) {
  return status ? KYC_STATUS_LABELS[status] : '—';
}

export default async function OpsKycDetailPage({
  params,
  searchParams
}: {
  params: { id: string };
  searchParams?: Record<string, string | string[] | undefined>;
}) {
  await requireAdmin();
  const detail = await getAdminKycDetail(params.id);
  if (!detail) notFound();

  const {
    case: kycCase,
    businessProfile: profile,
    people,
    documents,
    events,
    submissions,
    merchantName,
    merchantEmail,
    merchantStatus
  } = detail;
  const eventPage = parseEventPage(searchParams?.eventPage);
  const eventTotalPages = Math.max(1, Math.ceil(events.length / EVENT_PAGE_SIZE));
  const safeEventPage = Math.min(eventPage, eventTotalPages);
  const visibleEvents = events.slice((safeEventPage - 1) * EVENT_PAGE_SIZE, safeEventPage * EVENT_PAGE_SIZE);
  const result = firstParam(searchParams?.result);
  const notice = result ? RESULT_MESSAGES[result] || '' : '';
  const errorParam = firstParam(searchParams?.error);
  const error = errorParam ? safeDecode(errorParam) : '';
  const visibleDocuments = documents.filter(document => document.status !== 'replaced');
  const validDocumentCount = visibleDocuments.filter(document => document.status !== 'rejected').length;
  const latestSubmission = submissions[0] || null;
  const stripeAccount = process.env.MORROW_STRIPE_SANDBOX === '1' ? await getMerchantStripeAccount(kycCase.merchantId) : null;
  const stripeOnboarding = await getStripeOnboardingStatus(stripeAccount?.stripeAccountId);
  const provisioning = await getMerchantProvisioning(kycCase.merchantId);
  const stripeAccountId = stripeAccount?.stripeAccountId;
  const stripeDashboard = stripeAccountId && /^acct_[A-Za-z0-9]+$/.test(stripeAccountId)
    ? `https://dashboard.stripe.com/${SANDBOX_CHECKOUT_PLATFORM_ID}/test/connect/accounts/${stripeAccountId}/activity` : null;
  const taxId = profile.taxIdMasked || maskTaxId(profile.taxId || '') || '未提供';

  const eventPageHref = (page: number) => {
    const path = `/ops/kyc/${encodeURIComponent(kycCase.id)}`;
    return page > 1 ? `${path}?eventPage=${page}` : path;
  };

  return (
    <>
      <div className="mui-breadcrumbs" style={{ marginBottom: 12 }}>
        <Link href="/ops/kyc">支付资质审核</Link>
        <span>/</span>
        <span>{merchantName}</span>
      </div>
      <PageHeader
        title={
          <span className="mui-page-header__title-row">
            <span>{merchantName}</span>
            <StatusBadge tone={
              kycCase.status === 'approved' ? 'success'
                : kycCase.status === 'rejected' || kycCase.status === 'suspended' ? 'error'
                  : kycCase.status === 'pending_review' || kycCase.status === 'in_review' || kycCase.status === 'info_required' ? 'warning'
                    : 'neutral'
            }>
              {KYC_STATUS_LABELS[kycCase.status]}
            </StatusBadge>
          </span>
        }
        actions={
          <KycReviewActionBar key={kycCase.status} caseId={kycCase.id} status={kycCase.status} autoProvision={merchantDirectEnabled()} />
        }
      />
      <p className="mui-muted" style={{ marginTop: 0, marginBottom: 16 }}>
        {profile.legalName || '企业资料未填写'} · 审核记录 {kycCase.id} · 最后更新 {dateFormatter.format(new Date(kycCase.updatedAt))}
      </p>

      {notice ? <Notice tone="success"><p>{notice}</p></Notice> : null}
      {error ? <Notice tone="error"><p>{error}</p></Notice> : null}

      <section className="mui-metrics" aria-label="支付资质指标">
        <MetricCard title="资料版本" value={`v${kycCase.version}`} />
        <MetricCard title="人员记录" value={people.length} />
        <MetricCard title="有效文件" value={validDocumentCount} />
        <MetricCard title="最近提交" value={kycCase.submittedAt ? shortDateFormatter.format(new Date(kycCase.submittedAt)) : '—'} />
      </section>

      <div className="ops-review-detail-grid kyc-ops-detail-grid">
        <div className="ops-review-main-stack">
          <section className="mui-panel">
            <div className="mui-panel__head"><div><h2 className="mui-identity__title">企业信息</h2></div>
              <span className="mui-tiny">美国注册主体</span>
            </div>
            <div className="mui-panel__body kyc-info-grid">
              <div><span>企业法定名称</span><strong>{profile.legalName || '未填写'}</strong></div>
              <div><span>经营名称</span><strong>{profile.tradingName || '未填写'}</strong></div>
              <div><span>企业类型</span><strong>{entityTypeLabels[profile.entityType] || profile.entityType || '未填写'}</strong></div>
              <div><span>注册国家</span><strong>{profile.registrationCountry || '未填写'}</strong></div>
              <div><span>注册编号</span><strong>{profile.registrationNumber || '未填写'}</strong></div>
              <div><span>企业税号</span><strong>{taxId}</strong></div>
              <div><span>成立日期</span><strong>{profile.incorporationDate || '未填写'}</strong></div>
              <div><span>官方网站</span><strong>{profile.website || '未填写'}</strong></div>
              <div className="wide"><span>注册地址</span><strong>{profile.registeredAddress || '未填写'}</strong></div>
              <div className="wide"><span>经营地址</span><strong>{profile.operatingAddress || '未填写'}</strong></div>
            </div>
          </section>

          <section className="mui-panel">
            <div className="mui-panel__head"><div><h2 className="mui-identity__title">联系人与业务信息</h2></div>
              <span className="mui-tiny">结算币种 {profile.settlementCurrency || 'USD'}</span>
            </div>
            <div className="mui-panel__body kyc-info-grid">
              <div><span>联系人</span><strong>{profile.contactName || '未填写'}</strong></div>
              <div><span>联系邮箱</span><strong>{profile.contactEmail || '未填写'}</strong></div>
              <div><span>联系电话</span><strong>{profile.contactPhone || '未填写'}</strong></div>
              <div><span>所属行业</span><strong>{profile.industry || '未填写'}</strong></div>
              <div><span>预计月交易额</span><strong>{money.format(profile.expectedMonthlyVolumeCents / 100)}</strong></div>
              <div><span>平均客单价</span><strong>{money.format(profile.averageOrderValueCents / 100)}</strong></div>
              <div><span>销售国家 / 地区</span><strong>{profile.salesCountries || '未填写'}</strong></div>
              <div><span>履约模式</span><strong>{fulfillmentLabels[profile.fulfillmentModel] || profile.fulfillmentModel || '未填写'}</strong></div>
              <div className="wide"><span>业务说明</span><p>{profile.businessDescription || '未填写业务说明。'}</p></div>
            </div>
          </section>

          <section className="mui-panel">
            <div className="mui-panel__head"><div><h2 className="mui-identity__title">人员与受益所有人</h2></div>
              <span className="mui-tiny">{people.length} 位</span>
            </div>
            <div className="mui-panel__body">
              <div className="kyc-admin-people mui-scroll-list--md">
                {people.map(person => (
                  <article className="kyc-admin-person" key={person.id}>
                    <div className="kyc-admin-person-head">
                      <span className={`kyc-role-badge ${person.role}`}>{KYC_ROLE_LABELS[person.role]}</span>
                      <strong>{person.name}</strong>
                      {person.isPep ? <span className="kyc-mini-warning">PEP</span> : null}
                    </div>
                    <div className="kyc-admin-person-meta">
                      <span>职位：{person.title || '未填写'}</span>
                      <span>出生日期：{person.dateOfBirth || '未填写'}</span>
                      <span>国籍：{person.nationality || '未填写'}</span>
                      <span>居住国家：{person.residenceCountry || '未填写'}</span>
                      {person.role === 'beneficial_owner' ? <span>持股比例：{person.ownershipPercentage ?? 0}%</span> : null}
                      <span>制裁声明：{person.sanctionsDeclaration ? '已确认' : '未确认'}</span>
                    </div>
                    <p>{person.residentialAddress || '未填写居住地址'}</p>
                  </article>
                ))}
                {people.length === 0 ? <div className="mui-muted">商家尚未填写人员信息。</div> : null}
              </div>
            </div>
          </section>

          <section className="mui-panel">
            <div className="mui-panel__head"><div><h2 className="mui-identity__title">证件与支持文件</h2></div>
              <span className="mui-tiny">{validDocumentCount} 个有效文件</span>
            </div>
            <div className="mui-panel__body">
              <div className="kyc-admin-documents mui-scroll-list--md">
                {documents.map(document => (
                  <article className={`kyc-admin-document ${document.status}`} key={document.id}>
                    <span className="kyc-document-icon">
                      <FileTypeIcon mimeType={document.mimeType} filename={document.originalFilename} size={40} />
                    </span>
                    <div className="kyc-admin-document-main">
                      <div>
                        <strong>{KYC_DOCUMENT_TYPE_LABELS[document.documentType] || document.documentType}</strong>
                        <span className={`kyc-document-status ${document.status}`}>{getKycDocumentStatusLabel(document.status)}</span>
                      </div>
                      <Link href={`/api/kyc/documents/${document.id}`} target="_blank" rel="noreferrer">{document.originalFilename}</Link>
                      <p>
                        {document.personName ? `关联人员：${document.personName} · ` : ''}
                        {formatFileSize(document.sizeBytes)} · 上传于 {dateFormatter.format(new Date(document.uploadedAt))}
                      </p>
                      {document.reviewNote ? <small>审核备注：{document.reviewNote}</small> : null}
                    </div>
                  </article>
                ))}
                {documents.length === 0 ? <div className="mui-muted">商家尚未上传证件或支持文件。</div> : null}
              </div>
            </div>
          </section>
        </div>

        <aside className="ops-review-side-stack mui-side-sticky--ops">
          <section className="mui-panel">
            <div className="mui-panel__head"><h2 className="mui-identity__title">审核概览</h2></div>
            <div className="mui-panel__body">
              <div className="ops-info-list kyc-ops-info-list">
                <div><span>审核状态</span><strong>{KYC_STATUS_LABELS[kycCase.status]}</strong></div>
                <div><span>商家账号</span><strong>{merchantStatus === 'active' ? '正常' : '已暂停'}</strong></div>
                <div><span>商家邮箱</span><strong>{merchantEmail || '—'}</strong></div>
                <div><span>资料版本</span><strong>v{kycCase.version}</strong></div>
                <div><span>提交时间</span><strong>{kycCase.submittedAt ? dateFormatter.format(new Date(kycCase.submittedAt)) : '尚未提交'}</strong></div>
                <div><span>开始审核</span><strong>{kycCase.inReviewAt ? dateFormatter.format(new Date(kycCase.inReviewAt)) : '尚未开始'}</strong></div>
                <div><span>审核时间</span><strong>{kycCase.reviewedAt ? dateFormatter.format(new Date(kycCase.reviewedAt)) : '尚未处理'}</strong></div>
                <div><span>通过时间</span><strong>{kycCase.approvedAt ? dateFormatter.format(new Date(kycCase.approvedAt)) : '—'}</strong></div>
                <div><span>有效期至</span><strong>{kycCase.expiresAt ? dateFormatter.format(new Date(kycCase.expiresAt)) : '未设置'}</strong></div>
                <div><span>条款确认</span><strong>{profile.termsAcceptedAt ? dateFormatter.format(new Date(profile.termsAcceptedAt)) : '未确认'}</strong></div>
              </div>
            </div>
          </section>

          {process.env.MORROW_STRIPE_SANDBOX === '1' ? <section className="mui-panel">
            <div className="mui-panel__head"><h2 className="mui-identity__title">Stripe 测试开户</h2></div>
            <div className="mui-panel__body mui-stack">
              <div className="ops-info-list kyc-ops-info-list">
                <div><span>关联账户</span><strong>{stripeAccountId || (provisioning?.status === 'failed' ? '自动开户失败' : provisioning?.status === 'pending' ? '待完成自动开户' : '未创建')}</strong></div>
                {provisioning?.status === 'failed' ? <div><span>开户失败原因</span><strong>{provisioning.failure_code === 'retry_review' || provisioning.failure_code === 'profile_changed' ? '上次请求待人工核对；不会重复建户' : `Stripe 创建或同步未完成（${String(provisioning.failure_code || '待核对')}）`}</strong></div> : null}
                <div><span>Stripe 资料状态</span><strong>{stripeAccount?.detailsSubmitted ? 'Stripe 已收到资料' : stripeAccountId ? '等待商家完成资料' : '尚未提交 Stripe'}</strong></div>
                <div><span>收款 / 打款能力</span><strong>{stripeAccount?.chargesEnabled ? '收款已启用' : '收款未启用'} / {stripeAccount?.payoutsEnabled ? '打款已启用' : '打款未启用'}</strong></div>
                <div><span>待补件 / 核验中</span><strong>{stripeOnboarding ? `${stripeOnboarding.dueCount} 项 / ${stripeOnboarding.pendingCount} 项` : '未同步'}</strong></div>
                <div><span>最近同步</span><strong>{stripeAccount?.syncedAt ? dateFormatter.format(new Date(stripeAccount.syncedAt)) : '未同步'}</strong></div>
              </div>
              {merchantDirectEnabled() && kycCase.status === 'approved' && merchantStatus === 'active' && (!stripeAccountId || provisioning?.status === 'failed') ? <form action={retryStripeProvisioningAction}>
                <input type="hidden" name="caseId" value={kycCase.id} />
                <button className="mui-btn mui-btn--secondary">{provisioning ? '核对并重试 Stripe 开户' : '为已通过商家补建测试账户'}</button>
              </form> : null}
              {stripeDashboard ? <a className="mui-btn mui-btn--secondary" href={stripeDashboard} target="_blank" rel="noreferrer">在 Stripe 沙箱查看账户 ↗</a> : null}
            </div>
          </section> : null}

          {kycCase.merchantVisibleReason || kycCase.internalNote ? (
            <section className="mui-panel">
              <div className="mui-panel__head"><h2 className="mui-identity__title">审核说明</h2></div>
              <div className="mui-panel__body">
                <div className="kyc-review-notes">
                  {kycCase.merchantVisibleReason ? <div><span>商家可见说明</span><p>{kycCase.merchantVisibleReason}</p></div> : null}
                  {kycCase.internalNote ? <div className="internal"><span>内部备注</span><p>{kycCase.internalNote}</p></div> : null}
                </div>
              </div>
            </section>
          ) : null}

          <section className="mui-panel">
            <div className="mui-panel__head"><div><h2 className="mui-identity__title">提交历史</h2></div><span className="mui-tiny">{submissions.length} 版</span></div>
            <div className="mui-panel__body">
              <div className="kyc-submission-list kyc-ops-submissions">
                {submissions.map(submission => (
                  <article key={submission.id}>
                    <div>
                      <strong>v{submission.version}</strong>
                      <span className={`kyc-submission-decision ${submission.decision}`}>{submissionDecisionLabels[submission.decision]}</span>
                    </div>
                    <p>{dateFormatter.format(new Date(submission.submittedAt))} 提交</p>
                    {submission.merchantVisibleReason ? <small>{submission.merchantVisibleReason}</small> : null}
                    <footer>
                      <span>审核人：{submission.reviewerName || submission.reviewedByAdminId || '—'}</span>
                      <span>处理时间：{submission.reviewedAt ? dateFormatter.format(new Date(submission.reviewedAt)) : '—'}</span>
                    </footer>
                  </article>
                ))}
                {submissions.length === 0 ? <div className="mui-muted">商家尚未提交审核。</div> : null}
              </div>
            </div>
          </section>

          <section className="mui-panel">
            <div className="mui-panel__head"><div><h2 className="mui-identity__title">操作记录</h2></div><span className="mui-tiny">{events.length} 条</span></div>
            <div className="mui-panel__body mui-stack">
              {visibleEvents.map(event => (
                <article key={event.id}>
                  <time>{dateFormatter.format(new Date(event.createdAt))}</time>
                  <div>
                    <strong>{eventActionLabels[event.action] || event.action}</strong>
                    <span>{event.actorName || (event.actorType === 'merchant' ? '商家' : event.actorType === 'admin' ? '平台审核人员' : '系统')} · {statusLabel(event.fromStatus)} → {statusLabel(event.toStatus)}</span>
                    {event.merchantVisibleReason ? <p>{event.merchantVisibleReason}</p> : null}
                    {event.internalNote ? <small>内部备注：{event.internalNote}</small> : null}
                  </div>
                </article>
              ))}
              {events.length === 0 ? <div className="mui-muted">还没有审核操作记录。</div> : null}
              {eventTotalPages > 1 ? (
                <nav className="moderation-pagination" aria-label="支付资质操作记录分页">
                  <span>第 {safeEventPage} / {eventTotalPages} 页</span>
                  <div className="moderation-pagination-actions">
                    {safeEventPage > 1 ? (
                      <Link className="moderation-pagination-link" href={eventPageHref(safeEventPage - 1)} scroll={false}>← 上一页</Link>
                    ) : (
                      <span className="moderation-pagination-link disabled" aria-disabled="true">← 上一页</span>
                    )}
                    {safeEventPage < eventTotalPages ? (
                      <Link className="moderation-pagination-link" href={eventPageHref(safeEventPage + 1)} scroll={false}>下一页</Link>
                    ) : (
                      <span className="moderation-pagination-link disabled" aria-disabled="true">下一页</span>
                    )}
                  </div>
                </nav>
              ) : null}
            </div>
          </section>

          <section className="kyc-compliance-note">
            <h2>平台预审边界</h2>
            <p>Morrow 审核经营档案及企业资质。Stripe 单独接收支付验证资料和服务条款确认；两边的审核结果分别展示。</p>
            <div><span>当前支付能力</span><strong>模拟支付</strong></div>
            <div><span>真实支付状态</span><strong>尚未接入</strong></div>
          </section>
        </aside>
      </div>
    </>
  );
}

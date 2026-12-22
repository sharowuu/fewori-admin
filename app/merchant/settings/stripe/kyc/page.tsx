import Link from 'next/link';
import { ConfirmSubmitButton } from '@/app/confirm-submit-button';
import { DateInput } from '@/app/date-input';
import { MerchantShell } from '@/app/merchant/merchant-shell';
import {
  deleteKycDocumentAction,
  saveKycBusinessAction
} from '@/app/actions/kyc';
import { requireMerchant } from '@/lib/auth';
import {
  isFeworiCompanyDocument,
  getMerchantKycDetail
} from '@/lib/kyc';
import { getUnreadNotificationCount } from '@/lib/product-moderation';
import { Notice, PageHeader, Select, Icon, EphemeralToast, FieldLabel } from '@/components/fewori-ui';
import { Trash2 } from 'lucide-react';
import { KycDocumentUploader } from './kyc-documents';
import { KycFileCard } from './kyc-file-card';
import { KycFormWizard } from './kyc-form-wizard';
import { KycStepActions } from './kyc-step-actions';
import { KycSubmitPanel } from './kyc-submit-panel';
import { SalesRegionSelect } from './sales-region-select';
import { KycOverviewBar } from './kyc-overview-bar';

export const dynamic = 'force-dynamic';

const entityTypeOptions = [
  { value: 'llc', label: '有限责任公司（LLC）' },
  { value: 'corporation', label: '股份有限公司（Corporation）' },
  { value: 'sole_proprietorship', label: '个人独资企业' },
  { value: 'other', label: '其他企业类型' }
];

const fulfillmentOptions = [
  { value: 'self_fulfilled', label: '商家自行履约' },
  { value: 'platform_3pl', label: '平台 / 第三方仓配' },
  { value: 'dropshipping', label: '供应商直发' },
  { value: 'digital', label: '数字商品 / 服务' }
];

const eventActionLabels: Record<string, string> = {
  submitted: '商家提交审核',
  review_started: '平台开始审核',
  info_requested: '平台要求补充资料',
  approved: '平台审核通过',
  rejected: '平台审核未通过',
  suspended: '平台暂停支付资质',
  restored: '平台恢复支付资质'
};

const submissionDecisionLabels: Record<string, string> = {
  pending: '待审核',
  info_required: '需补充资料',
  approved: '已通过',
  rejected: '未通过',
  withdrawn: '已撤回'
};

const dateFormatter = new Intl.DateTimeFormat('zh-CN', {
  year: 'numeric',
  month: 'short',
  day: 'numeric',
  hour: '2-digit',
  minute: '2-digit'
});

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

function noticeFor(saved: string | undefined, submitted: string | undefined) {
  if (submitted === '1') return '支付资质资料已提交，平台会尽快开始审核。';
  if (saved === 'business') return '企业资料已保存。';
  if (saved === 'person') return '人员信息已保存。';
  if (saved === 'person-deleted') return '人员信息已删除。';
  if (saved === 'document') return '文件已上传。';
  if (saved === 'document-deleted') return '草稿附件已删除。';
  if (saved === 'document-archived') return '附件已从本次申请移除，已提交版本仍可供平台复核。';
  return '';
}

export default async function MerchantKycPage({
  searchParams
}: {
  searchParams?: Record<string, string | string[] | undefined>;
}) {
  const merchant = await requireMerchant();
  const [detail, notificationCount] = await Promise.all([
    getMerchantKycDetail(merchant.merchantId),
    getUnreadNotificationCount(merchant.merchantId)
  ]);
  const { case: kycCase, businessProfile: profile, documents, events, submissions, editable, canSubmit, missingItems } = detail;
  const notice = noticeFor(firstParam(searchParams?.saved), firstParam(searchParams?.submitted));
  const errorParam = firstParam(searchParams?.error);
  const error = errorParam ? safeDecode(errorParam) : '';
  const submittedFlag = firstParam(searchParams?.submitted) === '1';
  const visibleDocuments = documents.filter(document => document.status !== 'replaced' && !document.personId && isFeworiCompanyDocument(document.documentType));
  const validDocumentCount = visibleDocuments.filter(document => document.status !== 'rejected').length;
  const termAccepted = Boolean(profile.termsAcceptedAt);
  const isApproved = kycCase.status === 'approved';
  const showReviewReason = Boolean(kycCase.merchantVisibleReason) && ['info_required', 'rejected', 'suspended', 'approved'].includes(kycCase.status);
  const hasSavedBusinessDetails = Boolean(
    profile.legalName.trim() ||
    profile.registrationNumber.trim() ||
    profile.contactName.trim() ||
    profile.businessDescription.trim()
  );

  const kycRecords = (
    <>
      <section className="mui-panel kyc-submission-history">
                    <div className="mui-panel__head">
                      <h2 className="mui-identity__title">提交记录</h2>
                      <span className="mui-tiny">{submissions.length} 版</span>
                    </div>
                    <div className="mui-panel__body mui-scroll-list--sm">
                      {submissions.length > 0 ? (
                        <div className="kyc-submission-list">
                          {submissions.map(submission => (
                            <article key={submission.id}>
                              <div>
                                <strong>v{submission.version}</strong>
                                <span className={`kyc-submission-decision ${submission.decision}`}>{submissionDecisionLabels[submission.decision]}</span>
                              </div>
                              <p>{dateFormatter.format(new Date(submission.submittedAt))} 提交</p>
                              {submission.merchantVisibleReason ? <small>{submission.merchantVisibleReason}</small> : null}
                            </article>
                          ))}
                        </div>
                      ) : (
                        <div className="kyc-empty-state compact"><strong>尚未提交</strong><p>保存并完成资料后即可提交第一版审核。</p></div>
                      )}
                    </div>
                  </section>
      
                  <section className="mui-panel kyc-event-history">
                    <div className="mui-panel__head">
                      <h2 className="mui-identity__title">审核动态</h2>
                    </div>
                    <div className="mui-panel__body mui-scroll-list--sm">
                      {events.length > 0 ? (
                        <div className="kyc-event-list">
                          {events.map(event => (
                            <article key={event.id}>
                              <i className={event.action} />
                              <div>
                                <strong>{eventActionLabels[event.action] || event.action}</strong>
                                <time>{dateFormatter.format(new Date(event.createdAt))}</time>
                                {event.merchantVisibleReason ? <p>{event.merchantVisibleReason}</p> : null}
                                <small>{event.actorType === 'admin' ? event.actorName || '平台审核人员' : event.actorType === 'merchant' ? '商家' : '系统'}</small>
                              </div>
                            </article>
                          ))}
                        </div>
                      ) : (
                        <div className="kyc-empty-state compact"><strong>暂无审核动态</strong><p>保存资料后可以在这里查看操作记录。</p></div>
                      )}
                    </div>
                  </section>
      
                  <section className="kyc-compliance-note mui-panel">
                    <div className="mui-panel__body">
                      <h2 className="mui-identity__title">两道独立审核</h2>
                      <p className="mui-muted">平台预审通过后才可进入 Stripe 开户。</p>
                      <div><span className="mui-tiny">声明确认</span><strong>{termAccepted ? `已于 ${dateFormatter.format(new Date(profile.termsAcceptedAt!))} 确认` : '提交时确认'}</strong></div>
                      <div><span className="mui-tiny">当前支付</span><strong>模拟支付</strong></div>
                    </div>
                  </section>
    </>
  );

  return (
    <MerchantShell
      merchantName={merchant.name}
      merchantEmail={merchant.email}
      active="settings"
      notificationCount={notificationCount}
    >
      <PageHeader title="支付资质" />

      <nav className="settings-tabs mui-settings-nav" aria-label="设置分类">
        <Link href="/merchant/settings/shipping">配送与售后</Link>
        <Link href="/merchant/settings/stripe">Stripe 收款</Link>
        <Link className="active" href="/merchant/settings/stripe/kyc">支付资质</Link>
      </nav>

      {merchant.email === 'sandbox-merchant@example.com' ? (
        <Notice tone="warning">
          <p>当前商家的审核通过状态来自测试夹具，不是实际审核结论。</p>
        </Notice>
      ) : null}
      {submittedFlag || kycCase.status === 'pending_review' || kycCase.status === 'in_review' ? (
        <Notice tone={submittedFlag ? 'success' : 'warning'}>
          <p>支付资质资料已提交，平台会尽快开始审核；审核期间不可编辑，需补件时平台会重新开放。</p>
        </Notice>
      ) : null}
      {error ? (
        <Notice tone="error">
          <p>{error}</p>
        </Notice>
      ) : null}
      {!submittedFlag && notice ? <EphemeralToast message={notice} tone="success" /> : null}

      <KycOverviewBar
        showRecordsAction={!isApproved}
        metrics={[
          { title: '资料版本', value: `v${kycCase.version}` },
          { title: '提交记录', value: submissions.length },
          { title: '有效文件', value: validDocumentCount },
          {
            title: '缺失必填项',
            value: editable ? missingItems.length : '—',
            // Round4 #7: warn only when there is something missing to notice
            warning: editable && missingItems.length > 0
          }
        ]}
        records={kycRecords}
      />

      {showReviewReason ? (
        <Notice tone={kycCase.status === 'approved' ? 'success' : 'warning'}>
          <p><strong>平台审核说明：</strong>{kycCase.merchantVisibleReason}</p>
        </Notice>
      ) : null}

      <div className={isApproved ? 'kyc-approved-layout' : undefined}>
      <div className={isApproved ? 'kyc-approved-flat' : undefined}>
      <KycFormWizard>

        <form id="kyc-business-form" action={saveKycBusinessAction} className="kyc-business-form">
          <fieldset className="kyc-fieldset" disabled={!editable}>
            <section className="mui-panel kyc-form-section kyc-tab-pane" data-kyc-pane="business">
              <div className="mui-panel__head">
                <h2 className="mui-identity__title">企业基础信息</h2>
                <span className={`kyc-section-state ${profile.legalName ? 'complete' : ''}`}>{profile.legalName ? '已填写' : '待填写'}</span>
              </div>
              <div className="mui-panel__body">
                <div className="field-grid">
                  <label className="mui-field">
                    <FieldLabel>企业法定名称 *</FieldLabel>
                    <input name="legalName" defaultValue={profile.legalName} maxLength={160} required disabled={!editable} placeholder="与注册证书一致" className="mui-input"/>
                  </label>
                  <label className="mui-field">
                    <FieldLabel>经营名称</FieldLabel>
                    <input name="tradingName" defaultValue={profile.tradingName} maxLength={160} disabled={!editable} placeholder="店铺或品牌名称，可选" className="mui-input"/>
                  </label>
                  <Select name="entityType" label="企业类型 *" options={entityTypeOptions} defaultValue={hasSavedBusinessDetails ? profile.entityType : ''} disabled={!editable} required placeholder="请选择企业类型" />
                  <label className="mui-field">
                    <FieldLabel>注册国家 / 地区</FieldLabel>
                    <input value="美国（US）" disabled readOnly className="mui-input"/>
                  </label>
                  <label className="mui-field">
                    <FieldLabel>企业注册编号 *</FieldLabel>
                    <input name="registrationNumber" defaultValue={profile.registrationNumber} maxLength={100} required disabled={!editable} placeholder="州注册编号或 File Number" className="mui-input"/>
                  </label>
                  <label className="mui-field">
                    <FieldLabel>成立日期</FieldLabel>
                    <DateInput name="incorporationDate" defaultValue={profile.incorporationDate || ''} disabled={!editable} placeholder="请选择成立日期" />
                  </label>
                  <label className="mui-field">
                    <FieldLabel>官方网站</FieldLabel>
                    <input name="website" defaultValue={profile.website || ''} maxLength={300} disabled={!editable} placeholder="https://example.com" className="mui-input"/>
                  </label>
                </div>

                <div className="field-grid kyc-address-grid">
                  <label className="mui-field">
                    <FieldLabel>注册地址 *</FieldLabel>
                    <textarea name="registeredAddress" defaultValue={profile.registeredAddress} maxLength={500} rows={3} required disabled={!editable} placeholder="街道、城市、州、邮编、国家" className="mui-input"/>
                  </label>
                  <label className="mui-field">
                    <FieldLabel>实际经营地址 *</FieldLabel>
                    <textarea name="operatingAddress" defaultValue={profile.operatingAddress} maxLength={500} rows={3} required disabled={!editable} placeholder="如与注册地址不同，请填写真实经营地址" className="mui-input"/>
                  </label>
                </div>
              </div>
            </section>

            <section className="mui-panel kyc-form-section kyc-tab-pane" data-kyc-pane="contact">
              <div className="mui-panel__head">
                <h2 className="mui-identity__title">联系人与业务说明</h2>
                <span className={`kyc-section-state ${profile.contactName ? 'complete' : ''}`}>{profile.contactName ? '已填写' : '待填写'}</span>
              </div>
              <div className="mui-panel__body">
                <div className="field-grid">
                  <label className="mui-field">
                    <FieldLabel>联系人姓名 *</FieldLabel>
                    <input name="contactName" defaultValue={profile.contactName} maxLength={100} required disabled={!editable} autoComplete="name" placeholder="例如：张三" className="mui-input"/>
                  </label>
                  <label className="mui-field">
                    <FieldLabel>联系人邮箱 *</FieldLabel>
                    <input type="email" name="contactEmail" defaultValue={profile.contactEmail} maxLength={200} required disabled={!editable} autoComplete="email" placeholder="例如：name@example.com" className="mui-input"/>
                  </label>
                  <label className="mui-field">
                    <FieldLabel>联系人电话 *</FieldLabel>
                    <input name="contactPhone" defaultValue={profile.contactPhone} maxLength={60} required disabled={!editable} autoComplete="tel" placeholder="例如：+1 415 555 0132" className="mui-input"/>
                  </label>
                  <label className="mui-field">
                    <FieldLabel>所属行业 *</FieldLabel>
                    <input name="industry" defaultValue={profile.industry} maxLength={120} required disabled={!editable} placeholder="例如：服饰零售、家居用品" className="mui-input"/>
                  </label>
                </div>

                <label className="field kyc-full-field">
                  <FieldLabel>业务说明 *</FieldLabel>
                  <textarea name="businessDescription" defaultValue={profile.businessDescription} maxLength={2000} rows={5} required disabled={!editable} placeholder="说明销售的商品或服务、目标客户、货源和业务模式，至少 20 个字符" className="mui-input"/>
                </label>

                <div className="field-grid">
                  <label className="mui-field">
                    <FieldLabel>预计月交易额（USD）*</FieldLabel>
                    <input type="number" name="expectedMonthlyVolume" className="mui-input" defaultValue={profile.expectedMonthlyVolumeCents > 0 ? (profile.expectedMonthlyVolumeCents / 100).toFixed(2) : ''} min="0.01" step="0.01" required disabled={!editable} placeholder="例如：50000.00" />
                  </label>
                  <label className="mui-field">
                    <FieldLabel>平均客单价（USD）*</FieldLabel>
                    <input type="number" name="averageOrderValue" className="mui-input" defaultValue={profile.averageOrderValueCents > 0 ? (profile.averageOrderValueCents / 100).toFixed(2) : ''} min="0.01" step="0.01" required disabled={!editable} placeholder="例如：120.00" />
                  </label>
                  <SalesRegionSelect
                    name="salesCountries"
                    defaultValue={profile.salesCountries}
                    required
                    disabled={!editable}
                  />
                  <Select name="fulfillmentModel" label="履约模式 *" options={fulfillmentOptions} defaultValue={hasSavedBusinessDetails ? profile.fulfillmentModel : ''} disabled={!editable} required placeholder="请选择履约模式" />
                </div>

                <div className="kyc-settlement-note">
                  <span>结算币种</span>
                  <strong>USD</strong>
                </div>
              </div>
            </section>
          </fieldset>
        </form>

        <KycStepActions pane="business" editable={editable} />
        <KycStepActions pane="contact" editable={editable} />

        <section className="mui-panel kyc-section-card kyc-tab-pane" data-kyc-pane="documents">
          <div className="mui-panel__head">
            <div>
              <h2 className="mui-identity__title">企业资质附件</h2>
              <p className="mui-muted">只上传企业注册文件。</p>
            </div>
            <span className="mui-tiny">{validDocumentCount} 个有效文件</span>
          </div>
          <div className="mui-panel__body">
            <KycDocumentUploader editable={editable} />
            <div className="mui-file-card-grid">
              {visibleDocuments.map(document => (
                <KycFileCard
                  key={document.id}
                  mimeType={document.mimeType}
                  filename={document.originalFilename}
                  href={`/api/kyc/documents/${document.id}`}
                  sizeBytes={document.sizeBytes}
                  error={document.status === 'rejected' ? document.reviewNote || '未通过' : null}
                  removeForm={
                    editable ? (
                      <form action={deleteKycDocumentAction}>
                        <input type="hidden" name="documentId" value={document.id} />
                        <ConfirmSubmitButton
                          className="mui-btn mui-btn--ghost mui-btn--icon-only"
                          title={document.status === 'uploaded' ? '删除草稿附件？' : '从本次申请移除附件？'}
                          description={document.status === 'uploaded' ? '这份尚未提交的附件将被删除。' : '已提交版本仍保留，供平台复核。'}
                          warning="如有需要，请在再次提交前补传有效附件。"
                          confirmLabel={document.status === 'uploaded' ? '确认删除' : '确认移除'}
                          danger
                        >
                          <Icon icon={Trash2} size="filter" label={document.status === 'uploaded' ? '删除' : '移除'} />
                        </ConfirmSubmitButton>
                      </form>
                    ) : null
                  }
                />
              ))}
            </div>
            {visibleDocuments.length === 0 ? (
              <div className="kyc-empty-state">
                <strong>还没有上传文件</strong>
                <p className="mui-tiny">沙箱请使用测试文件。</p>
              </div>
            ) : null}
          </div>
        </section>

        <KycStepActions pane="documents" editable={editable} />

        <div className="kyc-tab-pane" data-kyc-pane="submit">
          <KycSubmitPanel editable={editable} canSubmit={canSubmit} missingItems={missingItems} submitted={submittedFlag} />
          <section className="mui-panel kyc-section-card">
            <div className="mui-panel__head">
              <h2 className="mui-identity__title">由 Stripe 验证的信息</h2>
            </div>
            <div className="mui-panel__body">
              <p className="mui-muted">个人证件与银行资料在 Stripe 表单提交。</p>
            </div>
          </section>
        </div>
      </KycFormWizard>
      </div>

      {isApproved ? (
      <section className="mui-kyc-records-module" aria-label="审核与提交记录" style={{ marginTop: 0 }}>
        <h2 className="mui-identity__title" style={{ marginBottom: 16 }}>审核与提交记录</h2>
        <div className="mui-kyc-records">
          {kycRecords}
        </div>
      </section>
      ) : null}
      </div>
    </MerchantShell>
  );
}

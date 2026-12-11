import Link from 'next/link';
import { ConfirmSubmitButton } from '@/app/confirm-submit-button';
import { DateInput } from '@/app/date-input';
import { FormSelect } from '@/app/form-select';
import { MerchantSidebar } from '@/app/merchant/merchant-sidebar';
import {
  deleteKycDocumentAction,
  saveKycBusinessAction
} from '@/app/actions/kyc';
import { requireMerchant } from '@/lib/auth';
import {
  getKycDocumentStatusLabel,
  isMorrowCompanyDocument,
  getMerchantKycDetail,
  KYC_DOCUMENT_TYPE_LABELS,
  KYC_STATUS_LABELS,
  type KycStatus
} from '@/lib/kyc';
import { getUnreadNotificationCount } from '@/lib/product-moderation';
import { KycDocumentUploader } from './kyc-documents';
import { KycSubmitPanel } from './kyc-submit-panel';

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

const statusDescriptions: Record<KycStatus, { title: string; description: string }> = {
  draft: {
    title: '完善支付资质资料',
    description: '填写经营信息并上传企业资质。保存草稿不会提交审核，也不会影响现有店铺运营。'
  },
  pending_review: {
    title: '资料已提交，等待平台审核',
    description: '平台已收到本版本资料。审核开始后会通过通知告知，审核期间资料暂时锁定。'
  },
  in_review: {
    title: '平台正在审核资料',
    description: '审核人员正在核对经营档案和企业资质。如需补充资料，平台会通过通知告知具体原因。'
  },
  info_required: {
    title: '平台需要你补充资料',
    description: '请根据审核说明修改或重新上传文件，然后再次提交。历史提交版本不会被覆盖。'
  },
  approved: {
    title: '平台支付资质已通过',
    description: 'Morrow 资料审核已通过。请到「Stripe 收款」查看子账户进度；Stripe 会单独核验收款所需的资料。'
  },
  rejected: {
    title: '本次审核未通过',
    description: '请根据审核说明修正资料后重新提交。审核通过前不能发起 Stripe 开户。'
  },
  suspended: {
    title: '支付资质已被暂停',
    description: '平台暂时关闭了支付资质。请查看审核说明并联系平台处理，恢复前不能继续收款开户。'
  },
  expired: {
    title: '支付资质已过期',
    description: '当前资料需要重新核验，请联系平台了解重新提交要求。'
  }
};

type KycStepState = 'done' | 'current' | 'attention' | 'upcoming';

const kycStepStates: Record<KycStatus, KycStepState[]> = {
  draft: ['current', 'upcoming', 'upcoming', 'upcoming'],
  pending_review: ['done', 'current', 'upcoming', 'upcoming'],
  in_review: ['done', 'done', 'current', 'upcoming'],
  info_required: ['attention', 'upcoming', 'upcoming', 'upcoming'],
  approved: ['done', 'done', 'done', 'done'],
  rejected: ['attention', 'upcoming', 'upcoming', 'upcoming'],
  suspended: ['done', 'done', 'done', 'attention'],
  expired: ['attention', 'upcoming', 'upcoming', 'upcoming']
};

const kycSteps = [
  { title: '填写并保存资料', description: '经营档案与企业资质附件' },
  { title: '提交平台审核', description: '生成资料版本快照' },
  { title: '人工核验', description: '平台核对经营档案和企业资质' },
  { title: 'Stripe 收款验证', description: '开户进度可在「Stripe 收款」查看' }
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

const money = new Intl.NumberFormat('zh-CN', {
  style: 'currency',
  currency: 'USD',
  maximumFractionDigits: 2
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

function formatFileSize(bytes: number) {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / 1024 / 1024).toFixed(1)} MB`;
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
  const statusCopy = statusDescriptions[kycCase.status];
  const notice = noticeFor(firstParam(searchParams?.saved), firstParam(searchParams?.submitted));
  const errorParam = firstParam(searchParams?.error);
  const error = errorParam ? safeDecode(errorParam) : '';
  const visibleDocuments = documents.filter(document => document.status !== 'replaced' && !document.personId && isMorrowCompanyDocument(document.documentType));
  const validDocumentCount = visibleDocuments.filter(document => document.status !== 'rejected').length;
  const termAccepted = Boolean(profile.termsAcceptedAt);
  const showReviewReason = Boolean(kycCase.merchantVisibleReason) && ['info_required', 'rejected', 'suspended', 'approved'].includes(kycCase.status);
  const hasSavedBusinessDetails = Boolean(
    profile.legalName.trim() ||
    profile.registrationNumber.trim() ||
    profile.contactName.trim() ||
    profile.businessDescription.trim()
  );

  return (
    <div className="app-shell">
      <MerchantSidebar
        merchantName={merchant.name}
        merchantEmail={merchant.email}
        active="settings"
        notificationCount={notificationCount}
      />

      <main className="main settings-page">
        <header className="page-header">
          <div>
            <p className="eyebrow">Merchant verification</p>
            <h1>支付资质</h1>
            <p className="page-subtitle">留存经营档案与指定企业资质供 Morrow 风控审核。个人证件、活体与银行资料只在 Stripe 验证表单中提交。</p>
          </div>
        </header>

        <nav className="settings-tabs" aria-label="设置分类">
          <Link href="/merchant/settings/shipping">配送与售后</Link>
          <Link href="/merchant/settings/stripe">Stripe 收款</Link>
          <Link className="active" href="/merchant/settings/stripe/kyc">支付资质</Link>
        </nav>

        <div className="notice-banner warning"><span aria-hidden="true">i</span><p>本地 MVP 只接受虚构测试资料。不要上传真实的企业文件、个人证件、税号或银行信息。{merchant.email === 'sandbox-merchant@example.com' ? '当前商家的审核通过状态来自测试夹具，不是实际审核结论。' : ''}</p></div>
        {notice ? <div className="notice-banner"><span>✓</span><p>{notice}</p></div> : null}
        {error ? <div className="notice-banner error"><span>!</span><p>{error}</p></div> : null}

        <section className={`kyc-status-hero ${kycCase.status}`}>
          <div className="kyc-status-copy">
            <span className={`kyc-status-pill ${kycCase.status}`}><i />{KYC_STATUS_LABELS[kycCase.status]}</span>
            <h2>{statusCopy.title}</h2>
            <p>{statusCopy.description}</p>
          </div>
          <div className="kyc-status-metrics">
            <div><span>资料版本</span><strong>v{kycCase.version}</strong></div>
            <div><span>提交记录</span><strong>{submissions.length}</strong></div>
            <div><span>有效文件</span><strong>{validDocumentCount}</strong></div>
            <div><span>缺失必填项</span><strong>{editable ? missingItems.length : '—'}</strong></div>
          </div>
        </section>

        {showReviewReason ? (
          <div className={`notice-banner kyc-review-reason ${kycCase.status === 'approved' ? '' : 'warning'}`}>
            <span>{kycCase.status === 'approved' ? '✓' : '!'}</span>
            <p><strong>平台审核说明：</strong>{kycCase.merchantVisibleReason}</p>
          </div>
        ) : null}

        {kycCase.status === 'pending_review' || kycCase.status === 'in_review' ? (
          <div className="notice-banner warning">
            <span>i</span>
            <p>资料审核期间暂时不能编辑。需要补充内容时，平台会把资料重新开放为“需补充资料”。</p>
          </div>
        ) : null}

        <section className="settings-card kyc-status-guide">
          <div className="kyc-status-guide-head">
            <div>
              <p className="eyebrow">What happens next</p>
              <h2>审核流程</h2>
              <p>完成当前步骤后，平台才会进入下一环节。</p>
            </div>
          </div>
          <ol className="kyc-step-list">
            {kycSteps.map((step, index) => {
              const state = kycStepStates[kycCase.status][index];
              return (
                <li className={state} key={step.title} aria-current={state === 'current' ? 'step' : undefined}>
                  <span className="kyc-step-marker">{state === 'done' ? '✓' : state === 'attention' ? '!' : index + 1}</span>
                  <div className="kyc-step-copy">
                    <strong>{step.title}</strong>
                    <p>{step.description}</p>
                  </div>
                </li>
              );
            })}
          </ol>
        </section>

        <div className="kyc-layout">
          <div className="kyc-main-column">
            <form action={saveKycBusinessAction} className="kyc-business-form">
              <fieldset className="kyc-fieldset" disabled={!editable}>
                <section className="settings-card kyc-form-section">
                  <div className="settings-card-head">
                    <div>
                      <p className="eyebrow">01 · Legal entity</p>
                      <h2>企业基础信息</h2>
                      <p>请与政府注册文件上的法定信息保持一致。当前 MVP 仅支持美国注册企业。</p>
                    </div>
                    <span className={`kyc-section-state ${profile.legalName ? 'complete' : ''}`}>{profile.legalName ? '已填写' : '待填写'}</span>
                  </div>

                  <div className="field-grid">
                    <label className="field">
                      <span>企业法定名称 *</span>
                      <input name="legalName" defaultValue={profile.legalName} maxLength={160} required disabled={!editable} placeholder="与注册证书一致" />
                    </label>
                    <label className="field">
                      <span>经营名称</span>
                      <input name="tradingName" defaultValue={profile.tradingName} maxLength={160} disabled={!editable} placeholder="店铺或品牌名称，可选" />
                    </label>
                    <label className="field">
                      <span>企业类型 *</span>
                      <FormSelect name="entityType" options={entityTypeOptions} defaultValue={hasSavedBusinessDetails ? profile.entityType : ''} disabled={!editable} required placeholder="请选择企业类型" />
                    </label>
                    <label className="field">
                      <span>注册国家 / 地区</span>
                      <input value="美国（US）" disabled readOnly />
                    </label>
                    <label className="field">
                      <span>企业注册编号 *</span>
                      <input name="registrationNumber" defaultValue={profile.registrationNumber} maxLength={100} required disabled={!editable} placeholder="州注册编号或 File Number" />
                    </label>
                    <label className="field">
                      <span>成立日期</span>
                      <DateInput name="incorporationDate" defaultValue={profile.incorporationDate || ''} disabled={!editable} placeholder="请选择成立日期" />
                    </label>
                    <label className="field">
                      <span>官方网站</span>
                      <input name="website" defaultValue={profile.website || ''} maxLength={300} disabled={!editable} placeholder="https://example.com" />
                    </label>
                  </div>

                  <div className="field-grid kyc-address-grid">
                    <label className="field">
                      <span>注册地址 *</span>
                      <textarea name="registeredAddress" defaultValue={profile.registeredAddress} maxLength={500} rows={3} required disabled={!editable} placeholder="街道、城市、州、邮编、国家" />
                    </label>
                    <label className="field">
                      <span>实际经营地址 *</span>
                      <textarea name="operatingAddress" defaultValue={profile.operatingAddress} maxLength={500} rows={3} required disabled={!editable} placeholder="如与注册地址不同，请填写真实经营地址" />
                    </label>
                  </div>
                </section>

                <section className="settings-card kyc-form-section">
                  <div className="settings-card-head">
                    <div>
                      <p className="eyebrow">02 · Contact</p>
                      <h2>联系人与业务说明</h2>
                      <p>用于平台审核、风险核验和支付账户异常处理，请确保邮箱与电话可联系。</p>
                    </div>
                    <span className={`kyc-section-state ${profile.contactName ? 'complete' : ''}`}>{profile.contactName ? '已填写' : '待填写'}</span>
                  </div>

                  <div className="field-grid">
                    <label className="field">
                      <span>联系人姓名 *</span>
                      <input name="contactName" defaultValue={profile.contactName} maxLength={100} required disabled={!editable} autoComplete="name" placeholder="例如：张三" />
                    </label>
                    <label className="field">
                      <span>联系人邮箱 *</span>
                      <input type="email" name="contactEmail" defaultValue={profile.contactEmail} maxLength={200} required disabled={!editable} autoComplete="email" placeholder="例如：name@example.com" />
                    </label>
                    <label className="field">
                      <span>联系人电话 *</span>
                      <input name="contactPhone" defaultValue={profile.contactPhone} maxLength={60} required disabled={!editable} autoComplete="tel" placeholder="例如：+1 415 555 0132" />
                    </label>
                    <label className="field">
                      <span>所属行业 *</span>
                      <input name="industry" defaultValue={profile.industry} maxLength={120} required disabled={!editable} placeholder="例如：服饰零售、家居用品" />
                    </label>
                  </div>

                  <label className="field kyc-full-field">
                    <span>业务说明 *</span>
                    <textarea name="businessDescription" defaultValue={profile.businessDescription} maxLength={2000} rows={5} required disabled={!editable} placeholder="说明销售的商品或服务、目标客户、货源和业务模式，至少 20 个字符" />
                    <small>平台会据此评估业务模式与支付风险。</small>
                  </label>

                  <div className="field-grid">
                    <label className="field">
                      <span>预计月交易额（USD）*</span>
                      <input type="number" name="expectedMonthlyVolume" defaultValue={profile.expectedMonthlyVolumeCents > 0 ? (profile.expectedMonthlyVolumeCents / 100).toFixed(2) : ''} min="0.01" step="0.01" required disabled={!editable} placeholder="例如：50000.00" />
                    </label>
                    <label className="field">
                      <span>平均客单价（USD）*</span>
                      <input type="number" name="averageOrderValue" defaultValue={profile.averageOrderValueCents > 0 ? (profile.averageOrderValueCents / 100).toFixed(2) : ''} min="0.01" step="0.01" required disabled={!editable} placeholder="例如：120.00" />
                    </label>
                    <label className="field">
                      <span>销售国家 / 地区 *</span>
                      <input name="salesCountries" defaultValue={profile.salesCountries} maxLength={500} required disabled={!editable} placeholder="例如：美国、加拿大、欧洲" />
                    </label>
                    <label className="field">
                      <span>履约模式 *</span>
                      <FormSelect name="fulfillmentModel" options={fulfillmentOptions} defaultValue={hasSavedBusinessDetails ? profile.fulfillmentModel : ''} disabled={!editable} required placeholder="请选择履约模式" />
                    </label>
                  </div>

                  <div className="kyc-settlement-note">
                    <span>结算币种</span>
                    <strong>USD</strong>
                    <p>这是美国测试主体的开户资料口径，不会改变现有订单、币种或结算流程。</p>
                  </div>
                </section>
              </fieldset>

              {editable ? (
                <div className="kyc-business-actions">
                  <span>保存后仍可继续修改，提交审核前不会锁定资料。</span>
                  <button className="primary-button" type="submit">保存企业资料</button>
                </div>
              ) : null}
            </form>

            <section className="settings-card kyc-section-card">
              <div className="settings-card-head"><div>
                <h2>由 Stripe 验证的信息</h2>
                <p>负责人、受益所有人、个人证件、银行资料和 Stripe 条款由商家直接在 Stripe 表单中提交，Morrow 不留存副本。</p>
              </div></div>
            </section>

            <section className="settings-card kyc-section-card kyc-documents-card">
              <div className="settings-card-head">
                <div>
                  <p className="eyebrow">Documents</p>
                  <h2>企业资质附件</h2>
                  <p>上传企业注册文件；行业经营许可证按需补充。此处只用于 Morrow 审核与风控，不会转发给 Stripe。请勿上传个人证件或银行资料。</p>
                </div>
                <span className="kyc-document-count">{validDocumentCount} 个有效文件</span>
              </div>

              <KycDocumentUploader editable={editable} />

              <div className="kyc-document-list">
                {visibleDocuments.map(document => (
                  <article className={`kyc-document-row ${document.status}`} key={document.id}>
                    <span className="kyc-document-icon" aria-hidden="true">{document.mimeType === 'application/pdf' ? 'PDF' : 'IMG'}</span>
                    <div className="kyc-document-main">
                      <div className="kyc-document-title">
                        <strong>{KYC_DOCUMENT_TYPE_LABELS[document.documentType] || document.documentType}</strong>
                        <span className={`kyc-document-status ${document.status}`}>{getKycDocumentStatusLabel(document.status)}</span>
                      </div>
                      <Link href={`/api/kyc/documents/${document.id}`} target="_blank" rel="noreferrer">
                        {document.originalFilename}
                      </Link>
                      <p>
                        {document.personName ? `关联人员：${document.personName} · ` : ''}
                        {formatFileSize(document.sizeBytes)} · 上传于 {dateFormatter.format(new Date(document.uploadedAt))}
                      </p>
                      {document.status === 'rejected' && document.reviewNote ? (
                        <div className="kyc-document-note"><strong>未通过原因</strong><span>{document.reviewNote}</span></div>
                      ) : null}
                    </div>
                    {editable ? (
                      <form action={deleteKycDocumentAction} className="kyc-document-actions">
                        <input type="hidden" name="documentId" value={document.id} />
                        <ConfirmSubmitButton
                          className="template-delete-button"
                          title={document.status === 'uploaded' ? '删除草稿附件？' : '从本次申请移除附件？'}
                          description={document.status === 'uploaded' ? '这份尚未提交的附件将被删除。' : '已提交版本仍保留，供平台复核。'}
                          warning="如有需要，请在再次提交前补传有效附件。"
                          confirmLabel={document.status === 'uploaded' ? '确认删除' : '确认移除'}
                          danger
                        >
                          {document.status === 'uploaded' ? '删除' : '移除'}
                        </ConfirmSubmitButton>
                      </form>
                    ) : null}
                  </article>
                ))}
                {visibleDocuments.length === 0 ? (
                  <div className="kyc-empty-state">
                    <strong>还没有上传文件</strong>
                    <p>请上传虚构的企业注册文件。个人证件请在 Stripe 表单中提交。</p>
                  </div>
                ) : null}
              </div>
            </section>

            <KycSubmitPanel editable={editable} canSubmit={canSubmit} missingItems={missingItems} />
          </div>

          <aside className="kyc-side-column">
            <section className="settings-card kyc-submission-history">
              <div className="settings-card-head">
                <div><p className="eyebrow">Versions</p><h2>提交记录</h2></div>
                <span className="kyc-document-count">{submissions.length} 版</span>
              </div>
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
            </section>

            <section className="settings-card kyc-event-history">
              <div className="settings-card-head">
                <div><p className="eyebrow">Activity</p><h2>审核动态</h2></div>
              </div>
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
            </section>

            <section className="kyc-compliance-note">
              <p className="eyebrow">Compliance note</p>
              <h2>两道独立审核</h2>
              <p>Morrow 平台预审通过后，才会进入 Stripe 开户和验证阶段。Stripe 会独立核验身份、企业和银行资料，平台通过不等于 Stripe 已启用收款。</p>
              <div><span>声明确认</span><strong>{termAccepted ? `已于 ${dateFormatter.format(new Date(profile.termsAcceptedAt!))} 确认` : '提交时确认'}</strong></div>
              <div><span>当前支付</span><strong>模拟支付</strong></div>
            </section>
          </aside>
        </div>

        <footer className="footer"><span>Morrow · Payment verification</span><span>当前商家：{merchant.name}</span></footer>
      </main>
    </div>
  );
}

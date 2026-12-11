import Link from 'next/link';
import { FormSelect } from '@/app/form-select';
import {
  createRefundPolicyAction,
  createShippingTemplateAction,
  deleteRefundPolicyAction,
  deleteShippingTemplateAction,
  setDefaultRefundPolicyAction,
  setDefaultShippingTemplateAction,
  updateRefundPolicyAction,
  updateShippingTemplateAction
} from '@/app/actions/shipping';
import { MerchantSidebar } from '@/app/merchant/merchant-sidebar';
import { DeleteTemplateButton } from '@/app/merchant/settings/shipping/delete-template-button';
import { requireMerchant } from '@/lib/auth';
import { getUnreadNotificationCount } from '@/lib/product-moderation';
import {
  describeShippingRule,
  getMerchantRefundPolicies,
  getMerchantShippingTemplates,
  getRefundPolicyUsageCounts,
  getShippingTemplateUsageCounts
} from '@/lib/shipping';

export const dynamic = 'force-dynamic';

const money = new Intl.NumberFormat('zh-CN', {
  style: 'currency',
  currency: 'CNY',
  maximumFractionDigits: 2
});

const SHIPPING_RATE_OPTIONS = [
  { value: 'free', label: '包邮' },
  { value: 'flat', label: '固定运费' },
  { value: 'free_over', label: '满额包邮' }
] as const;

export default async function ShippingSettingsPage({
  searchParams
}: {
  searchParams?: { saved?: string; error?: string };
}) {
  const merchant = await requireMerchant();
  const [templates, refundPolicies, shippingUsage, refundUsage, notificationCount] = await Promise.all([
    getMerchantShippingTemplates(merchant.merchantId),
    getMerchantRefundPolicies(merchant.merchantId),
    getShippingTemplateUsageCounts(merchant.merchantId),
    getRefundPolicyUsageCounts(merchant.merchantId),
    getUnreadNotificationCount(merchant.merchantId)
  ]);
  const notice = searchParams?.saved === 'template'
    ? '运费模板已保存'
    : searchParams?.saved === 'default'
      ? '默认运费模板已更新'
      : searchParams?.saved === 'refund-created'
        ? '退款政策已创建，可在商品中选择'
        : searchParams?.saved === 'refund-updated'
          ? '退款政策已更新，引用该政策的商品页会同步展示'
          : searchParams?.saved === 'refund-default'
            ? '默认退款政策已更新'
            : searchParams?.saved === 'shipping-deleted'
              ? '运费模板已删除，使用该模板的商品已自动迁移'
              : searchParams?.saved === 'refund-deleted'
                ? '退款政策已删除，历史订单仍保留原政策快照'
            : '';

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
            <p className="eyebrow">Delivery & returns</p>
            <h1>配送与售后</h1>
            <p className="page-subtitle">配置商家级运费模板和多份退款政策，商品创建或编辑时可分别选择。</p>
          </div>
          <Link className="quiet-button back-navigation-button" href="/merchant/products">返回商品</Link>
        </header>

        <nav className="settings-tabs" aria-label="设置分类">
          <Link className="active" href="/merchant/settings/shipping">配送与售后</Link>
          <Link href="/merchant/settings/stripe">Stripe 收款</Link>
          <Link href="/merchant/settings/stripe/kyc">支付资质</Link>
        </nav>

        {searchParams?.error ? <div className="order-error detail-error">{searchParams.error}</div> : null}
        {notice ? <div className="notice-banner"><span>✓</span><p>{notice}</p></div> : null}

        <div className="settings-grid">
          <div className="settings-main-column">
            <section className="settings-card shipping-settings-card">
            <div className="settings-card-head">
              <div>
                <p className="eyebrow">Shipping templates</p>
                <h2>运费模板</h2>
                <p>运费由服务端在结算时按模板重新计算，买家不能修改金额。</p>
              </div>
              <span className="database-badge shipping-template-count"><i />{templates.length} 个模板</span>
            </div>

            <div className="shipping-template-list">
              {templates.map(template => (
                <details className={`shipping-template-card${template.isDefault ? ' default' : ''}`} key={template.id}>
                  <summary>
                    <div>
                      <div className="shipping-template-title">
                        <strong>{template.name}</strong>
                        {template.isDefault ? <span>默认</span> : null}
                      </div>
                      <p>{describeShippingRule(template)}</p>
                    </div>
                    <span className="shipping-template-edit-label">编辑</span>
                  </summary>

                  <form className="shipping-template-form" action={updateShippingTemplateAction}>
                    <input type="hidden" name="templateId" value={template.id} />
                    <div className="shipping-form-grid">
                      <label className="field">
                        <span>模板名称</span>
                        <input name="name" type="text" required maxLength={40} defaultValue={template.name} />
                      </label>
                      <label className="field">
                        <span>运费规则</span>
                        <FormSelect
                          name="rateType"
                          defaultValue={template.rateType}
                          options={SHIPPING_RATE_OPTIONS}
                        />
                      </label>
                      <label className="field">
                        <span>固定运费（元）</span>
                        <input
                          name="fee"
                          type="number"
                          inputMode="decimal"
                          min="0"
                          step="0.01"
                          defaultValue={(template.feeCents / 100).toFixed(2)}
                        />
                        <small>包邮模板会忽略此金额。</small>
                      </label>
                      <label className="field">
                        <span>满额包邮门槛（元）</span>
                        <input
                          name="freeOver"
                          type="number"
                          inputMode="decimal"
                          min="0"
                          step="0.01"
                          defaultValue={template.freeOverCents === null ? '' : (template.freeOverCents / 100).toFixed(2)}
                          placeholder="仅“满额包邮”需要填写"
                        />
                      </label>
                    </div>
                    <div className="shipping-template-actions">
                      {!template.isDefault ? (
                        <button className="quiet-button" type="submit" formAction={setDefaultShippingTemplateAction}>设为默认</button>
                      ) : (
                        <span className="shipping-default-note">当前默认模板</span>
                      )}
                      <div className="shipping-template-action-buttons">
                        <DeleteTemplateButton
                          action={deleteShippingTemplateAction}
                          title={`确认删除运费模板「${template.name}」？`}
                          description={`${shippingUsage[template.id] ? `该模板正被 ${shippingUsage[template.id]} 个商品使用，` : '当前没有商品使用该模板。'}${template.isDefault ? '删除后系统会自动选择另一份模板作为默认模板。' : '使用该模板的商品会切换到当前默认模板。'}`}
                          disabled={templates.length === 1}
                          disabledReason="至少需要保留一个运费模板"
                        />
                        <button className="primary-button" type="submit">保存模板 <span>→</span></button>
                      </div>
                    </div>
                  </form>
                </details>
              ))}
            </div>

            <details className="shipping-template-card new-template-card">
              <summary>
                <div>
                  <div className="shipping-template-title"><strong>新建运费模板</strong></div>
                  <p>创建后可被任意商品选择，也可以设为默认模板。</p>
                </div>
                <span className="shipping-template-edit-label">展开</span>
              </summary>
              <form key={`create-shipping-template-${templates.length}`} className="shipping-template-form" action={createShippingTemplateAction}>
                <div className="shipping-form-grid">
                  <label className="field">
                    <span>模板名称</span>
                    <input name="name" type="text" required maxLength={40} placeholder="例如：中国大陆标准快递" />
                  </label>
                  <label className="field">
                    <span>运费规则</span>
                    <FormSelect
                      name="rateType"
                      defaultValue="flat"
                      options={SHIPPING_RATE_OPTIONS}
                    />
                  </label>
                  <label className="field">
                    <span>固定运费（元）</span>
                    <input name="fee" type="number" inputMode="decimal" min="0" step="0.01" placeholder="例如：12.00" />
                  </label>
                  <label className="field">
                    <span>满额包邮门槛（元）</span>
                    <input name="freeOver" type="number" inputMode="decimal" min="0" step="0.01" placeholder="例如：199.00" />
                  </label>
                </div>
                <div className="shipping-template-actions">
                  <label className="checkbox-field">
                    <input name="makeDefault" type="checkbox" value="1" />
                    <span>创建后设为默认模板</span>
                  </label>
                  <button className="primary-button" type="submit">创建模板 <span>→</span></button>
                </div>
              </form>
            </details>
            </section>

            <section className="settings-card refund-policy-card">
              <div className="settings-card-head">
                <div>
                  <p className="eyebrow">Refund policies</p>
                  <h2>退款政策</h2>
                  <p>可维护多份售后政策，并在商品创建或编辑时选择；未选择时展示安全默认文案。</p>
                </div>
                <span className={`policy-status${refundPolicies.length > 0 ? ' configured' : ''}`}>
                  <i />{refundPolicies.length > 0 ? `${refundPolicies.length} 份` : '待配置'}
                </span>
              </div>

              <div className="shipping-template-list">
                {refundPolicies.map(policy => (
                  <details className={`shipping-template-card${policy.isDefault ? ' default' : ''}`} key={policy.id}>
                    <summary>
                      <div>
                        <div className="shipping-template-title">
                          <strong>{policy.title}</strong>
                          {policy.isDefault ? <span>默认</span> : null}
                        </div>
                        <p>{policy.returnWindowDays === null ? '未设置固定退货期限' : `${policy.returnWindowDays} 天退货期限`}</p>
                      </div>
                      <span className="shipping-template-edit-label">编辑</span>
                    </summary>

                    <form className="shipping-template-form" action={updateRefundPolicyAction}>
                      <input type="hidden" name="policyId" value={policy.id ?? ''} />
                      <div className="refund-policy-form">
                        <label className="field">
                          <span>政策标题</span>
                          <input name="title" type="text" required maxLength={80} defaultValue={policy.title} />
                        </label>
                        <label className="field">
                          <span>政策正文</span>
                          <textarea name="content" required minLength={10} maxLength={10000} rows={7} defaultValue={policy.content} />
                          <small>支持换行，商品页会保留段落格式。</small>
                        </label>
                        <label className="field">
                          <span>退货期限（天）</span>
                          <input
                            name="returnWindowDays"
                            type="number"
                            inputMode="numeric"
                            min="0"
                            max="3650"
                            step="1"
                            defaultValue={policy.returnWindowDays ?? ''}
                            placeholder="选填，例如：30"
                          />
                        </label>
                      </div>
                      <div className="shipping-template-actions">
                        {!policy.isDefault ? (
                          <button className="quiet-button" type="submit" formAction={setDefaultRefundPolicyAction}>设为默认</button>
                        ) : (
                          <span className="shipping-default-note">当前默认政策</span>
                        )}
                        <div className="shipping-template-action-buttons">
                          <DeleteTemplateButton
                            action={deleteRefundPolicyAction}
                            title={`确认删除退款政策「${policy.title}」？`}
                            description={`${refundUsage[policy.id ?? ''] ? `该政策正被 ${refundUsage[policy.id ?? '']} 个商品使用，` : '当前没有商品使用该政策。'}${refundPolicies.length > 1 ? '删除后系统会自动选择另一份政策作为默认政策。' : '删除后，商品将使用系统提供的安全默认退款文案。'}`}
                          />
                          <button className="primary-button" type="submit">保存政策 <span>→</span></button>
                        </div>
                      </div>
                    </form>
                  </details>
                ))}
              </div>

              {refundPolicies.length === 0 ? (
                <div className="refund-policy-empty">
                  <strong>尚未配置退款政策</strong>
                  <p>当前商品会展示安全默认文案。创建第一份政策后，可在商品编辑页选择它。</p>
                </div>
              ) : null}

              <details className="shipping-template-card new-template-card">
                <summary>
                  <div>
                    <div className="shipping-template-title"><strong>新建退款政策</strong></div>
                    <p>创建后可被任意商品选择，也可以设为默认政策。</p>
                  </div>
                  <span className="shipping-template-edit-label">展开</span>
                </summary>
                <form key={`create-refund-policy-${refundPolicies.length}`} className="shipping-template-form" action={createRefundPolicyAction}>
                  <div className="refund-policy-form">
                    <label className="field">
                      <span>政策标题</span>
                      <input name="title" type="text" required maxLength={80} placeholder="例如：7 天无理由退货" />
                    </label>
                    <label className="field">
                      <span>政策正文</span>
                      <textarea name="content" required minLength={10} maxLength={10000} rows={7} placeholder="说明可退货条件、商品状态、退款方式和运费承担方式。" />
                    </label>
                    <label className="field">
                      <span>退货期限（天）</span>
                      <input name="returnWindowDays" type="number" inputMode="numeric" min="0" max="3650" step="1" placeholder="选填，例如：30" />
                    </label>
                  </div>
                  <div className="shipping-template-actions">
                    <label className="checkbox-field">
                      <input name="makeDefault" type="checkbox" value="1" />
                      <span>创建后设为默认政策</span>
                    </label>
                    <button className="primary-button" type="submit">创建政策 <span>→</span></button>
                  </div>
                </form>
              </details>
            </section>
          </div>

          <aside className="settings-side">

            <section className="settings-help-card">
              <p className="eyebrow">Rules</p>
              <h2>当前计算方式</h2>
              <div><span>商品数量</span><strong>固定 1 件</strong></div>
              <div><span>满额门槛</span><strong>按商品小计判断</strong></div>
              <div><span>订单金额</span><strong>小计 + 运费</strong></div>
              <div><span>历史订单</span><strong>不重新计算</strong></div>
              <p>修改模板后只影响新订单；订单会保存创建时的运费规则和退款政策快照。</p>
            </section>
          </aside>
        </div>

      </main>
    </div>
  );
}

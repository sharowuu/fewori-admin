import Link from 'next/link';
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
import { MerchantShell } from '@/app/merchant/merchant-shell';
import { NewShippingPanel, ShippingItemCard } from '@/app/merchant/settings/shipping/shipping-item-card';
import { Button, Checkbox, EmptyState, Input, Notice, PageHeader, Select, Textarea } from '@/components/morrow-ui';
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
    <MerchantShell
      merchantName={merchant.name}
      merchantEmail={merchant.email}
      active="settings"
      notificationCount={notificationCount}
    >
      <PageHeader title="配送与售后" />

      <nav className="settings-tabs mui-settings-nav" aria-label="设置分类">
        <Link className="active" href="/merchant/settings/shipping">配送与售后</Link>
        <Link href="/merchant/settings/stripe">Stripe 收款</Link>
        <Link href="/merchant/settings/stripe/kyc">支付资质</Link>
      </nav>

      {searchParams?.error ? (
        <Notice tone="error">
          <p>{searchParams.error}</p>
        </Notice>
      ) : null}
      {notice ? (
        <Notice tone="success">
          <p>{notice}</p>
        </Notice>
      ) : null}

      <div className="settings-grid shipping-settings-grid">
        <div className="settings-main-column">
          <section className="mui-panel shipping-settings-card">
            <div className="mui-panel__head">
              <h2 className="mui-identity__title">运费模板</h2>
              <NewShippingPanel label="新建运费模板" variant="header">
                <form key={`create-shipping-template-${templates.length}`} className="shipping-template-form" action={createShippingTemplateAction}>
                  <div className="shipping-form-grid">
                    <Input
                      id="new-shipping-name"
                      label="模板名称"
                      name="name"
                      type="text"
                      required
                      maxLength={40}
                      placeholder="例如：中国大陆标准快递"
                    />
                    <Select
                      id="new-shipping-rateType"
                      name="rateType"
                      label="计费方式"
                      defaultValue="flat"
                      options={[...SHIPPING_RATE_OPTIONS]}
                    />
                    <Input
                      id="new-shipping-fee"
                      label="固定运费（元）"
                      name="fee"
                      type="number"
                      inputMode="decimal"
                      min="0"
                      step="0.01"
                      placeholder="例如：12.00"
                    />
                    <Input
                      id="new-shipping-freeOver"
                      label="满额包邮门槛（元）"
                      name="freeOver"
                      type="number"
                      inputMode="decimal"
                      min="0"
                      step="0.01"
                      placeholder="例如：199.00"
                    />
                  </div>
                  <div className="shipping-template-actions">
                    <Checkbox id="shipping-template-make-default" name="makeDefault" value="1" label="创建后设为默认模板" />
                    <Button variant="primary" type="submit">
                      创建模板
                    </Button>
                  </div>
                </form>
              </NewShippingPanel>
            </div>
            <div className="mui-panel__body">
              <div className="shipping-template-list mui-scroll-list">
                {templates.map(template => (
                  <ShippingItemCard
                    key={template.id}
                    title={template.name}
                    subtitle={describeShippingRule(template)}
                    badge={template.isDefault ? <span className="shipping-item-card__badge">默认</span> : null}
                    deleteHiddenFields={<input type="hidden" name="templateId" value={template.id} />}
                    deleteAction={deleteShippingTemplateAction}
                    deleteTitle={`确认删除运费模板「${template.name}」？`}
                    deleteDescription={`${shippingUsage[template.id] ? `该模板正被 ${shippingUsage[template.id]} 个商品使用，` : '当前没有商品使用该模板。'}${template.isDefault ? '删除后系统会自动选择另一份模板作为默认模板。' : '使用该模板的商品会切换到当前默认模板。'}`}
                    deleteDisabled={templates.length === 1}
                    deleteDisabledReason="至少需要保留一个运费模板"
                  >
                    <form className="shipping-template-form" action={updateShippingTemplateAction}>
                      <input type="hidden" name="templateId" value={template.id} />
                      <div className="shipping-form-grid">
                        <Input
                          id={`shipping-name-${template.id}`}
                          label="模板名称"
                          name="name"
                          type="text"
                          required
                          maxLength={40}
                          defaultValue={template.name}
                        />
                        <Select
                          id={`shipping-rateType-${template.id}`}
                          name="rateType"
                          label="计费方式"
                          defaultValue={template.rateType}
                          options={[...SHIPPING_RATE_OPTIONS]}
                        />
                        <Input
                          id={`shipping-fee-${template.id}`}
                          label="固定运费（元）"
                          name="fee"
                          type="number"
                          inputMode="decimal"
                          min="0"
                          step="0.01"
                          defaultValue={(template.feeCents / 100).toFixed(2)}
                          hint="包邮模板会忽略此金额。"
                        />
                        <Input
                          id={`shipping-freeOver-${template.id}`}
                          label="满额包邮门槛（元）"
                          name="freeOver"
                          type="number"
                          inputMode="decimal"
                          min="0"
                          step="0.01"
                          defaultValue={template.freeOverCents === null ? '' : (template.freeOverCents / 100).toFixed(2)}
                          placeholder="仅“满额包邮”需要填写"
                        />
                      </div>
                      <div className="shipping-template-actions">
                        {!template.isDefault ? (
                          <Button variant="ghost" type="submit" formAction={setDefaultShippingTemplateAction}>
                            设为默认
                          </Button>
                        ) : (
                          <span className="shipping-default-note">当前默认模板</span>
                        )}
                        <Button variant="primary" type="submit">
                          保存模板
                        </Button>
                      </div>
                    </form>
                  </ShippingItemCard>
                ))}
              </div>
            </div>
          </section>

          <section className="mui-panel refund-policy-card">
            <div className="mui-panel__head">
              <h2 className="mui-identity__title">退款政策</h2>
              <span className="mui-tiny">{refundPolicies.length > 0 ? `${refundPolicies.length} 份` : '待配置'}</span>
            </div>
            <div className="mui-panel__body">
              <div className="shipping-template-list mui-scroll-list">
                {refundPolicies.map(policy => (
                  <ShippingItemCard
                    key={policy.id}
                    title={policy.title}
                    subtitle={policy.returnWindowDays === null ? '未设置固定退货期限' : `${policy.returnWindowDays} 天退货期限`}
                    badge={policy.isDefault ? <span className="shipping-item-card__badge">默认</span> : null}
                    deleteHiddenFields={<input type="hidden" name="policyId" value={policy.id ?? ''} />}
                    deleteAction={deleteRefundPolicyAction}
                    deleteTitle={`确认删除退款政策「${policy.title}」？`}
                    deleteDescription={`${refundUsage[policy.id ?? ''] ? `该政策正被 ${refundUsage[policy.id ?? '']} 个商品使用，` : '当前没有商品使用该政策。'}${refundPolicies.length > 1 ? '删除后系统会自动选择另一份政策作为默认政策。' : '删除后，商品将使用系统提供的安全默认退款文案。'}`}
                  >
                    <form className="shipping-template-form" action={updateRefundPolicyAction}>
                      <input type="hidden" name="policyId" value={policy.id ?? ''} />
                      <div className="refund-policy-form">
                        <Input
                          id={`refund-title-${policy.id}`}
                          label="政策标题"
                          name="title"
                          type="text"
                          required
                          maxLength={80}
                          defaultValue={policy.title}
                        />
                        <Textarea
                          id={`refund-content-${policy.id}`}
                          label="政策正文"
                          name="content"
                          required
                          minLength={10}
                          maxLength={10000}
                          rows={7}
                          defaultValue={policy.content}
                        />
                        <Input
                          id={`refund-window-${policy.id}`}
                          label="退货期限（天）"
                          name="returnWindowDays"
                          type="number"
                          inputMode="numeric"
                          min="0"
                          max="3650"
                          step="1"
                          defaultValue={policy.returnWindowDays ?? ''}
                          placeholder="选填，例如：30"
                        />
                      </div>
                      <div className="shipping-template-actions">
                        {!policy.isDefault ? (
                          <Button variant="ghost" type="submit" formAction={setDefaultRefundPolicyAction}>
                            设为默认
                          </Button>
                        ) : (
                          <span className="shipping-default-note">当前默认政策</span>
                        )}
                        <Button variant="primary" type="submit">
                          保存政策
                        </Button>
                      </div>
                    </form>
                  </ShippingItemCard>
                ))}
              </div>

              {refundPolicies.length === 0 ? (
                <EmptyState title="尚未配置退款政策" description="当前商品会展示安全默认文案。" />
              ) : null}

              <NewShippingPanel label="新建退款政策">
                <form key={`create-refund-policy-${refundPolicies.length}`} className="shipping-template-form" action={createRefundPolicyAction}>
                  <div className="refund-policy-form">
                    <Input
                      id="new-refund-title"
                      label="政策标题"
                      name="title"
                      type="text"
                      required
                      maxLength={80}
                      placeholder="例如：7 天无理由退货"
                    />
                    <Textarea
                      id="new-refund-content"
                      label="政策正文"
                      name="content"
                      required
                      minLength={10}
                      maxLength={10000}
                      rows={7}
                      placeholder="说明可退货条件、商品状态、退款方式和运费承担方式。"
                    />
                    <Input
                      id="new-refund-window"
                      label="退货期限（天）"
                      name="returnWindowDays"
                      type="number"
                      inputMode="numeric"
                      min="0"
                      max="3650"
                      step="1"
                      placeholder="选填，例如：30"
                    />
                  </div>
                  <div className="shipping-template-actions">
                    <Checkbox id="refund-policy-make-default" name="makeDefault" value="1" label="创建后设为默认政策" />
                    <Button variant="primary" type="submit">
                      创建政策
                    </Button>
                  </div>
                </form>
              </NewShippingPanel>
            </div>
          </section>
        </div>

        <aside className="settings-side">
          <section className="mui-panel settings-help-card">
            <div className="mui-panel__head">
              <h2 className="mui-identity__title">当前计算方式</h2>
            </div>
            <div className="mui-panel__body mui-stack">
              <div><span className="mui-tiny">商品数量</span><p className="mui-identity__title">固定 1 件</p></div>
              <div><span className="mui-tiny">满额门槛</span><p className="mui-identity__title">按商品小计判断</p></div>
              <div><span className="mui-tiny">订单金额</span><p className="mui-identity__title">小计 + 运费</p></div>
              <div><span className="mui-tiny">历史订单</span><p className="mui-identity__title">不重新计算</p></div>
              <p className="mui-muted">修改模板后只影响新订单；订单会保存创建时的运费规则和退款政策快照。</p>
            </div>
          </section>
        </aside>
      </div>
    </MerchantShell>
  );
}

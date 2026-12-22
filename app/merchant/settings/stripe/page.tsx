import { Notice, PageHeader, StatusBadge } from '@/components/fewori-ui';
import Link from 'next/link';
import { MerchantShell } from '@/app/merchant/merchant-shell';
import { checkStripeSandboxConnectionAction, refreshStripeSandboxAccountAction, startStripeOnboardingAction } from '@/app/actions/stripe';
import { StripeSandboxSubmitButton } from './sandbox-submit-button';
import { EmbeddedOnboarding } from './embedded-onboarding';
import { getOnboardingPublishableKey, getVerifiedOnboardingAccount } from '@/lib/stripe-embedded-onboarding';
import { requireMerchant } from '@/lib/auth';
import { getMerchantKycEligibility, getMerchantKycSummary, KYC_STATUS_LABELS } from '@/lib/kyc';
import { getUnreadNotificationCount } from '@/lib/product-moderation';
import { getAppUrl } from '@/lib/stripe';
import { getMerchantStripeAccount, getStripeOnboardingStatus } from '@/lib/stripe-connect';
import { isSandboxCheckoutEnabled, SANDBOX_CHECKOUT_PATH, SANDBOX_CHECKOUT_PRODUCT } from '@/lib/stripe-sandbox-checkout-config';
import { getStripeSandboxConfiguration, hasUnexpiredKyc, logStripeSandboxError } from '@/lib/stripe-sandbox';
import { merchantDirectEnabled } from '@/lib/merchant-direct-config';
import { getMerchantProvisioning } from '@/lib/stripe-merchant-provisioning';

export const dynamic = 'force-dynamic';

type ProgressState = 'complete' | 'current' | 'upcoming' | 'failed';

function joinLabels(labels: string[]) {
  if (labels.length === 0) return '';
  if (labels.length === 1) return labels[0];
  if (labels.length === 2) return `${labels[0]}和${labels[1]}`;
  return `${labels.slice(0, -1).join('、')}和${labels[labels.length - 1]}`;
}

export default async function StripeSettingsPage({
  searchParams
}: {
  searchParams?: { error?: string; return?: string; refresh?: string; synced?: string; connection?: string };
}) {
  const merchant = await requireMerchant();
  const [storedAccount, notificationCount, kyc, eligibility] = await Promise.all([
    getMerchantStripeAccount(merchant.merchantId),
    getUnreadNotificationCount(merchant.merchantId),
    getMerchantKycSummary(merchant.merchantId),
    getMerchantKycEligibility(merchant.merchantId)
  ]);
  let account = storedAccount;
  const direct = merchantDirectEnabled();
  const config = getStripeSandboxConfiguration();
  const showTestCheckout = isSandboxCheckoutEnabled() && merchant.merchantId === SANDBOX_CHECKOUT_PRODUCT.merchantId;
  const configured = config.status === 'ready';
  let syncFailed = false;
  if (configured && account?.stripeAccountId && searchParams?.return) {
    try {
      await getVerifiedOnboardingAccount(merchant.merchantId, false);
      account = await getMerchantStripeAccount(merchant.merchantId);
    } catch (error) {
      logStripeSandboxError('return_sync', error);
      syncFailed = true;
    }
  }
  let callbackUrl: string | null = null;
  try { callbackUrl = getAppUrl(); } catch { /* Show only a safe config status below. */ }
  const connected = Boolean(account?.stripeAccountId);
  let onboarding = await getStripeOnboardingStatus(account?.stripeAccountId);
  if (direct && configured && connected && !syncFailed && onboarding?.cardPaymentsActive == null) {
    try {
      await getVerifiedOnboardingAccount(merchant.merchantId, false);
      account = await getMerchantStripeAccount(merchant.merchantId);
      onboarding = await getStripeOnboardingStatus(account?.stripeAccountId);
    } catch (error) {
      logStripeSandboxError('legacy_card_status_sync', error);
      syncFailed = true;
    }
  }
  const publishableKey = configured ? getOnboardingPublishableKey() : null;
  const provisioning = await getMerchantProvisioning(merchant.merchantId);
  const stripeReady = Boolean(account?.detailsSubmitted && account?.chargesEnabled && (direct
    ? onboarding?.cardPaymentsActive
    : account?.payoutsEnabled && onboarding && !onboarding.dueCount && !onboarding.overdueCount && !onboarding.pendingCount && !onboarding.restricted));
  const kycApproved = hasUnexpiredKyc(eligibility);
  const paymentsReady = configured && kycApproved && stripeReady && !syncFailed && merchant.merchantStatus === 'active';
  const dueItems = onboarding?.dueItems ?? [];
  const pendingItems = onboarding?.pendingItems ?? [];
  const dueCount = onboarding?.dueCount ?? 0;
  const overdueCount = onboarding?.overdueCount ?? 0;
  const pendingCount = onboarding?.pendingCount ?? 0;
  const needsMaterials = dueCount > 0 || overdueCount > 0;
  const verificationPending = !needsMaterials && pendingCount > 0 && !stripeReady;
  const provisionFailed = direct && !connected && provisioning?.status === 'failed';
  const provisionPending = direct && !connected && !provisionFailed;
  const errorMessages: Record<string, string> = {
    kyc_required: '平台支付资质须已通过且未过期，才能开始沙箱开户。',
    not_configured: '尚未配置服务端测试密钥。请在本机配置后重启沙箱服务。',
    test_key_required: '仅允许 Stripe 测试密钥，真实密钥或无效格式已被阻止。',
    sandbox_required: '此服务未启用沙箱连接；当前仅可查看模拟界面。',
    invalid_app_url: '沙箱回调须使用本机 HTTP 地址且与当前端口一致。',
    account_mismatch: '账户不属于当前沙箱商家，或密钥已切换至其他沙箱。未更改账户绑定。',
    binding_conflict: '该商家已有不同的沙箱账户绑定，未覆盖原有绑定。',
    account_create_failed: 'Stripe 测试账户创建未成功，请检查测试权限、Connect 设置及本机网络。',
    connect_setup_required: 'Stripe 提示需要先启用 Connect。请在当前测试平台完成 Connect 设置。',
    connect_country_not_supported: 'Stripe 提示当前平台不支持所选商家国家。请确认平台地区、Connect 模式及测试商家地区，再决定是否调整。',
    platform_profile_required: 'Stripe 提示平台业务资料尚未完成。请在测试 Dashboard 完成平台初始设置。',
    test_auth_failed: 'Stripe 拒绝了测试密钥，请在本机检查有效性及所属沙箱，不要发送密钥。',
    test_permission_required: '当前测试密钥没有所需账户权限，请在 Stripe 检查 Connect 测试权限。',
    stripe_connection_failed: '本机服务未能连接 Stripe API。请检查本机网络；浏览器能打开 Stripe 不代表 Node 服务也能连接。',
    onboarding_link_failed: '测试账户已创建，但开户链接暂时无法生成，可以重试继续开户。',
    account_sync_failed: '账户状态同步失败，保留了上次同步结果，请重试。',
    profile_required: '尚无已审核的美国企业资料，请先完成 Fewori 资质审核。',
    profile_changed: '开户发起后资料版本发生变化，请联系平台核对后再继续。',
    retry_review: '上次开户结果需要人工核对，未重复创建账户。'
  };
  const errorMessage = searchParams?.error ? errorMessages[searchParams.error] || '沙箱操作未完成，请稍后重试。' : '';

  const steps: { id: string; label: string; detail: string; state: ProgressState }[] = [
    {
      id: 'kyc',
      label: '平台支付资质',
      detail: KYC_STATUS_LABELS[kyc.status],
      state: kycApproved ? 'complete' : 'current'
    },
    {
      id: 'account',
      label: 'Stripe 测试子账户',
      detail: connected
        ? `${direct ? '已由平台自动创建' : '测试子账户已创建'} · ${account?.stripeAccountId}`
        : provisionFailed
          ? '自动开户未完成'
          : kycApproved
            ? (provisionPending ? '等待平台创建' : '尚未创建')
            : '需先完成平台支付资质',
      state: !kycApproved ? 'upcoming' : connected ? 'complete' : provisionFailed ? 'failed' : 'current'
    },
    {
      id: 'verify',
      label: 'Stripe 验证',
      detail: !connected
        ? '账户创建后开始'
        : stripeReady
          ? '验证已完成'
          : verificationPending
            ? '资料已提交，Stripe 核验中'
            : needsMaterials
              ? '待补充测试资料'
              : account?.detailsSubmitted
                ? '验证进行中'
                : '待在 Stripe 表单完成',
      state: !connected ? 'upcoming' : stripeReady ? 'complete' : 'current'
    },
    {
      id: 'payments',
      label: '收款是否开通',
      detail: paymentsReady ? '测试收款已开通' : stripeReady ? '能力已就绪，确认商家账号状态' : '验证通过后开通',
      state: !stripeReady ? 'upcoming' : paymentsReady ? 'complete' : 'current'
    }
  ];

  const currentStep = steps.find(step => step.state === 'current' || step.state === 'failed') ?? steps[steps.length - 1];

  let guide = '';
  if (!kycApproved) {
    guide = '请先完成平台支付资质审核；通过后平台会创建 Stripe 测试子账户。';
  } else if (provisionFailed) {
    guide = '平台自动创建测试子账户未成功。请联系 Fewori 平台管理员核对，无需自行开户或重复提交资料。';
  } else if (!connected) {
    guide = provisioning?.status === 'pending'
      ? '平台支付资质已通过，正在等待平台创建或核对 Stripe 测试子账户。'
      : '平台支付资质已通过，请等待平台创建 Stripe 测试子账户；商家无需自行开户。';
  } else if (paymentsReady) {
    guide = '测试收款已开通。可前往商品页用测试卡验证收款；此处不办理退款或提现。';
  } else if (verificationPending) {
    const pendingText = pendingItems.length > 0
      ? joinLabels(pendingItems)
      : pendingCount > 0
        ? `共 ${pendingCount} 项`
        : '相关资料';
    guide = `资料已提交，Stripe 仍在核验（${pendingText}）。请稍后再读取状态；一般无需重复填写。`;
  } else if (needsMaterials) {
    if (dueItems.length > 0) {
      guide = `平台已创建测试子账户，还不能收款，因为还需要补充${joinLabels(dueItems)}。`;
    } else {
      guide = `平台已创建测试子账户，还不能收款，因为还需要补充资料（共 ${Math.max(dueCount, overdueCount)} 项）。请打开 Stripe 表单查看具体缺项。`;
    }
  } else if (syncFailed) {
    guide = '账户状态同步失败，保留了上次结果。可稍后重试同步，或打开 Stripe 表单确认。';
  } else {
    guide = '平台已创建测试子账户。请在 Stripe 测试表单完成验证资料后返回，系统会自动读取状态。';
  }

  const showMissingList = connected && needsMaterials;
  const showOtherHint = showMissingList && dueItems.includes('其他账户资料');
  const showWaitSync = connected && verificationPending;
  const toneFor = (state: ProgressState) => state === 'complete' ? 'success' as const : state === 'failed' ? 'error' as const : state === 'current' ? 'warning' as const : 'neutral' as const;
  const labelFor = (state: ProgressState) => state === 'complete' ? '已完成' : state === 'failed' ? '未完成' : state === 'current' ? '进行中' : '未开始';

  return (
    <MerchantShell
        merchantName={merchant.name}
        merchantEmail={merchant.email}
        active="settings"
        notificationCount={notificationCount}
    >
        <PageHeader title="Stripe 收款" />

        <nav className="settings-tabs mui-settings-nav" aria-label="设置分类">
          <Link href="/merchant/settings/shipping">配送与售后</Link>
          <Link className="active" href="/merchant/settings/stripe">Stripe 收款</Link>
          <Link href="/merchant/settings/stripe/kyc">支付资质</Link>
        </nav>

        <Notice aria-label="Stripe 测试环境说明">
<p><strong>{config.enabled ? 'Stripe 沙箱 · 无真实资金' : '本地模拟 · 尚未连接 Stripe'}</strong> {config.enabled ? '与模拟预览使用不同数据库和登录 Cookie。' : 'Stripe 外部接口已禁用。'}请只填写 Stripe 官方测试资料，不上传真实证件或银行卡。{config.enabled && merchant.email === 'sandbox-merchant@example.com' ? '当前商家的“平台已通过”是专用虚构数据，不是实际审核结论。' : ''}</p>
</Notice>
        {config.enabled && !configured ? <Notice tone="warning"><p>{config.status === 'missing' ? errorMessages.not_configured : errorMessages.test_key_required}</p></Notice> : null}
        {configured && !callbackUrl ? <Notice tone="error"><p>{errorMessages.invalid_app_url}</p></Notice> : null}
        {syncFailed ? <Notice tone="error"><p>{errorMessages.account_sync_failed}</p></Notice> : null}
        {searchParams?.error ? <Notice tone="error"><p>{errorMessage}</p></Notice> : null}
        {searchParams?.return && !syncFailed ? <Notice tone="success"><p>已返回 Fewori，已读取最新沙箱账户状态；返回本身不代表验证完成。</p></Notice> : null}
        {searchParams?.connection === 'ok' ? <Notice tone="success"><p>测试密钥已通过 Stripe API 的只读连接检查。这不代表 Connect 已启用或商家开户完成。</p></Notice> : null}
        {searchParams?.synced ? <Notice tone="success"><p>已同步沙箱账户状态。</p></Notice> : null}
        {searchParams?.refresh ? <Notice tone="warning"><p>开户链接已过期，请点击下方按钮继续完成 Stripe 开户。</p></Notice> : null}

        <section className="mui-panel stripe-progress-panel" style={{ marginBottom: 24 }}>
          <div className="mui-panel__head">
            <h2 className="mui-identity__title">开通进度</h2>
            <StatusBadge tone={paymentsReady ? 'success' : currentStep.state === 'failed' ? 'error' : 'warning'}>
              {paymentsReady ? '测试收款已开通' : `当前：${currentStep.label}`}
            </StatusBadge>
          </div>
          <div className="mui-panel__body">
            <ol className="stripe-progress" aria-label="收款开通四步进度">
              {steps.map((step, index) => (
                <li key={step.id} className={`stripe-progress__item stripe-progress__item--${step.state}`}>
                  <span className="stripe-progress__index" aria-hidden="true">{step.state === 'complete' ? '✓' : index + 1}</span>
                  <div className="stripe-progress__copy">
                    <div className="stripe-progress__title-row">
                      <strong className="stripe-progress__label">{step.label}</strong>
                      <StatusBadge tone={toneFor(step.state)}>{labelFor(step.state)}</StatusBadge>
                    </div>
                    <p className="stripe-progress__detail mui-muted">{step.detail}</p>
                  </div>
                </li>
              ))}
            </ol>
          </div>
        </section>

        <section className="mui-panel" style={{ marginBottom: 24 }}>
          <div className="mui-panel__head">
            <h2 className="mui-identity__title">下一步</h2>
          </div>
          <div className="mui-panel__body mui-stack">
            <p className="stripe-guide-sentence">{guide}</p>

            {showMissingList ? (
              <div className="stripe-missing-items" aria-label="待补充资料">
                <strong>待补充</strong>
                {dueItems.length > 0 ? (
                  <ul>
                    {dueItems.map(item => <li key={item}>{item}</li>)}
                  </ul>
                ) : (
                  <p className="mui-muted">共 {Math.max(dueCount, overdueCount)} 项（旧同步结果未保存具体缺项名称）。请打开 Stripe 表单查看要填哪些资料。{overdueCount ? `其中 ${overdueCount} 项已逾期。` : ''}</p>
                )}
                {showOtherHint ? <p className="mui-muted">「其他账户资料」无法在此列出更具体名称，请打开 Stripe 表单查看。</p> : null}
              </div>
            ) : null}

            {!kycApproved ? (
              <div className="stripe-config-warning">
                <strong>Stripe 开户入口尚未解锁</strong>
                <span>请先完成平台支付资质审核。</span>
                <Link className="mui-btn mui-btn--primary" href="/merchant/settings/stripe/kyc">前往支付资质</Link>
              </div>
            ) : !configured || !callbackUrl ? (
              <div className="stripe-config-warning">测试配置尚未就绪，请检查上方说明。密钥不会显示在页面或日志中。</div>
            ) : provisionFailed ? (
              <div className="stripe-config-warning" role="status">
                <strong>Stripe 自动开户未完成</strong>
                <span>请联系 Fewori 平台管理员核对。商家无需自行开户，也不要重复提交平台资料。</span>
              </div>
            ) : provisionPending ? (
              <div className="stripe-config-warning" role="status">
                <strong>等待 Stripe 测试子账户</strong>
                <span>平台正在创建或核对测试账户。商家无需自行开户。</span>
              </div>
            ) : paymentsReady ? (
              <>
                <Link className="mui-btn mui-btn--primary" href="/merchant/products">前往商品测试收款</Link>
                {showTestCheckout ? <Link className="mui-btn mui-btn--secondary" href={SANDBOX_CHECKOUT_PATH}>打开 10 美元测试订单</Link> : null}
              </>
            ) : showWaitSync ? (
              <>
                <p className="mui-muted">核验通常需要一点时间。若状态长时间未更新，可手动同步一次。</p>
                <form action={refreshStripeSandboxAccountAction}>
                  <StripeSandboxSubmitButton className="mui-btn mui-btn--secondary" pendingText="正在同步…">同步测试账户状态</StripeSandboxSubmitButton>
                </form>
                <p className="mui-tiny">资料补完后如果状态没更新，再点这里。从 Stripe 返回时也会自动读取状态。</p>
              </>
            ) : (
              <>
                {publishableKey ? (
                  <EmbeddedOnboarding publishableKey={publishableKey} connected={connected} />
                ) : (
                  <p className="stripe-help-note">尚未配置测试公钥；可使用下方 Stripe 托管入口。</p>
                )}
                <details className="mui-collapse">
                  <summary>表单加载失败？使用 Stripe 托管入口</summary>
                  <div className="mui-collapse__body">
                    <p>使用同一个关联账户，不会更换绑定。</p>
                    <form action={startStripeOnboardingAction}>
                      <StripeSandboxSubmitButton className="mui-btn mui-btn--secondary">转到 Stripe 测试验证 ↗</StripeSandboxSubmitButton>
                    </form>
                  </div>
                </details>
                {connected ? (
                  <div className="stripe-aux-sync">
                    <form action={refreshStripeSandboxAccountAction}>
                      <StripeSandboxSubmitButton className="mui-btn mui-btn--secondary" pendingText="正在同步…">同步测试账户状态</StripeSandboxSubmitButton>
                    </form>
                    <p className="mui-tiny">资料补完后如果状态没更新，再点这里。从 Stripe 返回时也会自动读取状态。</p>
                  </div>
                ) : null}
              </>
            )}

            <details className="mui-collapse">
              <summary>调试信息</summary>
              <div className="mui-collapse__body mui-stack">
                <div><span>商家账号</span><strong>{merchant.merchantStatus === 'active' ? '正常' : '已暂停'}</strong></div>
                <div><span>平台支付资质</span><strong>{KYC_STATUS_LABELS[kyc.status]} · v{kyc.version}</strong></div>
                <div><span>Stripe 账户</span><code>{account?.stripeAccountId || '尚未创建'}</code></div>
                <div><span>身份资料</span><strong>{account?.detailsSubmitted ? '已提交' : '未完成'}</strong></div>
                <div><span>收款能力</span><strong>{account?.chargesEnabled ? '已启用' : '未启用'}</strong></div>
                <div><span>提现能力</span><strong>{account?.payoutsEnabled ? '已启用' : '未启用'}</strong></div>
                <div><span>测试提现计划</span><strong>{account?.payoutSchedule === 'manual' ? 'Manual（已核验）' : account?.payoutSchedule && account.payoutSchedule !== 'unknown' ? '非手动计划' : '尚未核验'}</strong></div>
                <div><span>状态同步时间</span><strong>{account?.syncedAt ? new Date(account.syncedAt).toLocaleString('zh-CN') : '尚未同步'}</strong></div>
                {onboarding ? <>
                  <div><span>待补充 / 逾期 / 核验中</span><strong>{dueCount} / {overdueCount} / {pendingCount}</strong></div>
                  {onboarding.restricted ? <div><span>账户限制</span><strong>请在 Stripe 表单查看待办</strong></div> : null}
                </> : null}
                <div><span>本机回调</span><code>{callbackUrl ? `${callbackUrl}/api/stripe/webhook` : '未配置'}</code></div>
                <div><span>Webhook</span><strong>{config.webhookConfigured ? '已配置签名密钥' : '尚未配置（可先手动同步）'}</strong></div>
                <Link className="mui-btn mui-btn--secondary" href="/merchant/settings/stripe/kyc">{kyc.status === 'approved' ? '查看支付资质' : '填写支付资质'}</Link>
                <form action={checkStripeSandboxConnectionAction}>
                  <StripeSandboxSubmitButton className="mui-btn mui-btn--secondary" pendingText="正在检查连接…">检查测试连接（只读）</StripeSandboxSubmitButton>
                </form>
              </div>
            </details>
          </div>
        </section>
      </MerchantShell>
  );
}

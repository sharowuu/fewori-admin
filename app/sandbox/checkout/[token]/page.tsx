import Link from 'next/link';
import { notFound } from 'next/navigation';
import { startSandboxPaymentAction } from '@/app/actions/stripe-sandbox-checkout';
import { StripeSandboxSubmitButton } from '@/app/merchant/settings/stripe/sandbox-submit-button';
import { getSandboxCheckoutOrder, getSandboxCheckoutOverview, inspectSandboxCommissionFees } from '@/lib/stripe-sandbox-checkout';
import { SANDBOX_CHECKOUT_PATH, SANDBOX_COMMISSION_PATH } from '@/lib/stripe-sandbox-checkout-config';
import { checkoutErrorMessage } from '../copy';
import styles from '../checkout.module.css';
import { FeworiUi } from '@/components/fewori-ui';

export const dynamic = 'force-dynamic';
export const metadata = { title: 'Fewori · 沙箱订单状态', robots: { index: false, follow: false }, referrer: 'no-referrer' };

export default async function SandboxOrderPage({ params, searchParams }: {
  params: { token: string };
  searchParams?: { checkout?: string; error?: string; fee?: string };
}) {
  const order = await getSandboxCheckoutOrder(params.token);
  if (!order) notFound();
  const { configuration } = await getSandboxCheckoutOverview();
  const accountBound = order.accountBound;
  const paid = order.status === 'paid';
  const expired = order.status === 'expired';
  const returned = searchParams?.checkout === 'returned';
  const cancelled = searchParams?.checkout === 'cancelled';
  const pending = !paid && !expired;
  const awaitingVerification = pending && returned;
  const canPay = pending && !order.expiredByTime && !awaitingVerification
    && configuration.status === 'ready' && configuration.webhookConfigured && accountBound;
  const title = paid ? '沙箱付款成功' : expired ? '测试订单已过期' : awaitingVerification ? '等待 Stripe 确认结果' : '测试订单待付款';
  const error = checkoutErrorMessage(searchParams?.error);
  const orderPath = `${SANDBOX_CHECKOUT_PATH}/${params.token}`;
  let fees: Awaited<ReturnType<typeof inspectSandboxCommissionFees>> | null = null;
  if (paid && order.commission && searchParams?.fee === 'check') {
    try { fees = await inspectSandboxCommissionFees(params.token); } catch { fees = { status: 'pending' }; }
  }
  const dollars = (cents: number) => `${(cents / 100).toFixed(2)} USD`;

  return (
    <FeworiUi as="div">
    <main className={styles.main}>
      <nav className={styles.nav} aria-label="沙箱导航">
        <Link className={styles.brand} href={SANDBOX_CHECKOUT_PATH}>FEWORI</Link>
        <span className={styles.flag}>Stripe 沙箱 · 无真实扣款</span>
      </nav>
      <header className={styles.intro}>
        <h1>{title}</h1>
        <p>{paid ? '已收到并核验 Stripe 的测试付款结果。测试库存和付款流水已更新。'
          : expired ? 'Stripe 已确认该结账会话过期，没有完成付款。'
            : awaitingVerification ? '从收银台返回不代表付款成功。订单仅在收到并核验 Stripe 回调后更新。'
              : '本订单仅供联调，不发货、不进入原有资金余额。'}</p>
      </header>
      <section className={styles.card} aria-label="测试订单明细">
        <h2>{order.title} × 1</h2>
        <dl className={styles.rows}>
          <div><dt>测试订单号</dt><dd>{order.id}</dd></div>
          <div><dt>支付状态</dt><dd>{paid ? '已付款（沙箱）' : expired ? '已过期' : awaitingVerification ? '等待回调' : '待付款'}</dd></div>
          <div><dt>运费</dt><dd>0.00 USD</dd></div>
          <div><dt>订单合计</dt><dd className={styles.total}>10.00 USD</dd></div>
          {order.commission && <>
            <div><dt>Fewori 应收服务费（2%）</dt><dd>{dollars(order.commission.expectedCents)}</dd></div>
            <div><dt>Stripe 手续费承担方</dt><dd>商家</dd></div>
            <div><dt>商家无法追回负余额责任方</dt><dd>Stripe（账户配置已核验）</dd></div>
          </>}
          {order.paidAt && <div><dt>确认时间</dt><dd>{new Date(order.paidAt).toLocaleString('zh-CN', { timeZone: 'Asia/Shanghai' })}</dd></div>}
        </dl>
        {paid && order.commission && <div role="status" className={`${styles.notice} ${fees?.status === 'mismatch' || order.commission.feeMismatch ? styles.warning : ''}`}>
          {fees?.status === 'matched' ? <>
            <p>Fewori 费用已核对：平台实收 {dollars(fees.platformFeeCents)}；Stripe 处理费 {dollars(fees.stripeFeeCents)}；商家净额 {dollars(fees.merchantNetCents)}。</p>
            <p>{fees.platformFundsAvailable ? '应用费已进入平台可用 Stripe 余额。' : '应用费已记入平台 Stripe 待结算余额，尚不可提现。'}</p>
          </> : <p>{order.commission.feeMismatch || fees?.status === 'mismatch' ? '费用核验异常，但买家已付款。请人工核对，不再次付款或补扣。' : '买家已付款；平台实收费用和 Stripe 成本待核对。应收不等于已到账，未获取的费用不记为零。'}</p>}
        </div>}
        {pending && cancelled && <div role="status" className={styles.notice}><p>已退出收银台。订单仍待付款，可以在本订单继续；不会另建一笔付款。</p></div>}
        {pending && order.expiredByTime && <div role="status" className={`${styles.notice} ${styles.warning}`}><p>已到链接有效期，等待 Stripe 确认最终结果；请不要在旧链接付款。</p></div>}
        {pending && !configuration.webhookConfigured && <div className={`${styles.notice} ${styles.warning}`}><p>尚未配置付款回调签名密钥，暂不能付款。</p></div>}
        {pending && (!accountBound || configuration.status !== 'ready') && <div className={`${styles.notice} ${styles.warning}`}><p>当前沙箱连接不可用，请先检查商家绑定和测试配置。</p></div>}
        {error && !paid && <div role="alert" className={`${styles.notice} ${styles.warning}`}><p>{error}</p></div>}
        <div className={styles.actions}>
          {canPay && <form action={startSandboxPaymentAction.bind(null, params.token)}>
            <StripeSandboxSubmitButton pendingText="正在打开测试收银台…">前往 Stripe 测试付款</StripeSandboxSubmitButton>
          </form>}
          {pending && <a className="quiet-button" href={awaitingVerification ? `${orderPath}?checkout=returned` : orderPath}>刷新订单状态</a>}
          {paid && order.commission && <Link className="quiet-button" href={`${orderPath}?fee=check`} prefetch={false}>只读核对平台实收与商家净额</Link>}
          <Link className="quiet-button" href={order.commission ? SANDBOX_COMMISSION_PATH : SANDBOX_CHECKOUT_PATH}>返回测试商品</Link>
        </div>
      </section>
      <p className={styles.support}>请勿输入真实银行卡。不进行退款、转账或提现。</p>
    </main>
    </FeworiUi>
  );
}

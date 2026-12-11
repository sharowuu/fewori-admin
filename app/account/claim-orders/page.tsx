import Link from 'next/link';
import { buyerLogoutAction } from '@/app/actions/buyer-auth';
import { requireBuyer } from '@/lib/buyer-auth';
import { maskPhone } from '@/lib/phone';
import { getTestVerificationCode, isTestVerificationEnabled } from '@/lib/test-verification';
import { ClaimOrdersForm } from './claim-orders-form';

export const dynamic = 'force-dynamic';

export default async function ClaimOrdersPage() {
  const buyer = await requireBuyer();
  const showTestCode = process.env.NODE_ENV !== 'production' && isTestVerificationEnabled();

  return (
    <main className="account-page">
      <header className="account-nav">
        <Link className="public-logo" href="/account">MORROW<span>®</span></Link>
        <div className="account-nav-right">
          <span>{buyer.email}</span>
          <form action={buyerLogoutAction}><button type="submit">退出</button></form>
        </div>
      </header>

      <div className="account-layout">
        <aside className="account-sidebar">
          <div className="account-avatar">{buyer.name.slice(0, 1).toUpperCase()}</div>
          <h1>{buyer.name}</h1>
          <p>{buyer.email}</p>
          {buyer.phoneE164 ? <p className="account-phone-note">手机号 {maskPhone(buyer.phoneE164)} 已绑定</p> : null}
          <nav>
            <Link href="/account">账户概览</Link>
            <Link href="/account/orders">我的订单</Link>
            <span className="active">关联历史订单</span>
          </nav>
        </aside>

        <section className="account-content">
          <div className="account-heading">
            <p className="eyebrow">Link guest orders</p>
            <h2>关联历史订单</h2>
            <p>使用下单时的手机号验证，将此前未登录时创建的订单关联到当前买家账号。</p>
          </div>

          <div className="account-panel claim-orders-panel">
            <div className="claim-orders-intro">
              <div>
                <span>安全规则</span>
                <strong>只关联尚未归属任何买家的订单</strong>
              </div>
              <p>已经绑定到其他买家账号的订单不会转移。关联后，订单会出现在“我的订单”中。</p>
            </div>

            <ClaimOrdersForm
              initialPhone={buyer.phoneE164 || ''}
              showTestCode={showTestCode}
              testCode={showTestCode ? getTestVerificationCode() : ''}
            />
          </div>
        </section>
      </div>
    </main>
  );
}

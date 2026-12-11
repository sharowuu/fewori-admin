import Link from 'next/link';
import { redirect } from 'next/navigation';
import { getCurrentBuyer } from '@/lib/buyer-auth';
import { BuyerAuthForm } from './buyer-auth-form';

export const dynamic = 'force-dynamic';

export default async function BuyerLoginPage() {
  const buyer = await getCurrentBuyer();
  if (buyer) redirect('/account');

  return (
    <main className="auth-page">
      <div className="auth-layout">
        <section className="auth-brand-panel">
          <Link className="brand auth-brand" href="/buyer/login"><span className="brand-mark">m</span><span>morrow</span></Link>
          <div className="auth-brand-copy">
            <p className="eyebrow">Buyer account</p>
            <h1>订单、地址和物流，<br /><em>都在一个地方。</em></h1>
            <p>登录后查看自己的订单，并在下次结算时复用收货信息。</p>
          </div>
          <div className="auth-feature-list"><span>我的订单</span><span>物流状态</span><span>快速结算</span></div>
        </section>
        <section className="auth-form-panel">
          <div className="auth-form-wrap">
            <p className="eyebrow">Welcome back</p>
            <h2>登录买家账号</h2>
            <p className="auth-subtitle">还没有账号？<Link href="/buyer/register">创建买家账号</Link></p>
            <BuyerAuthForm mode="login" />
            <p className="auth-subtitle guest-lookup-link">只想查看此前的游客订单？<Link href="/orders/lookup">通过手机号查询</Link></p>
          </div>
        </section>
      </div>
    </main>
  );
}

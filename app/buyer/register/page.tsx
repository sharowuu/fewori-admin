import Link from 'next/link';
import { redirect } from 'next/navigation';
import { getCurrentBuyer } from '@/lib/buyer-auth';
import { BuyerAuthForm } from '../login/buyer-auth-form';
import { FeworiUi } from '@/components/fewori-ui';

export const dynamic = 'force-dynamic';

export default async function BuyerRegisterPage() {
  const buyer = await getCurrentBuyer();
  if (buyer) redirect('/account');

  return (
    <FeworiUi as="div">
    <main className="auth-page mui-auth-shell">
      <div className="auth-layout">
        <section className="auth-brand-panel register-panel mui-auth-brand">
          <Link className="brand auth-brand" href="/buyer/login"><span className="brand-mark">m</span><span>fewori</span></Link>
          <div className="auth-brand-copy">
                        <h1>留下来，<br /><em>下次更快。</em></h1>
            <p>创建买家账号后，可以查看历史订单和物流信息。</p>
          </div>
          <div className="auth-feature-list"><span>订单记录</span><span>物流跟踪</span><span>快速地址</span></div>
        </section>
        <section className="auth-form-panel mui-auth-form-panel">
          <div className="auth-form-wrap mui-auth-card">
                        <h2>创建买家账号</h2>
            <p className="auth-subtitle">已经有账号？<Link href="/buyer/login">直接登录</Link></p>
            <BuyerAuthForm mode="register" />
          </div>
        </section>
      </div>
    </main>
    </FeworiUi>
  );
}

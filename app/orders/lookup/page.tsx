import Link from 'next/link';
import { getTestVerificationCode, isTestVerificationEnabled } from '@/lib/test-verification';
import { OrderLookupForm } from './order-lookup-form';

export const dynamic = 'force-dynamic';

export default function OrderLookupPage() {
  const showTestCode = process.env.NODE_ENV !== 'production' && isTestVerificationEnabled();

  return (
    <main className="checkout-page order-lookup-page">
      <header className="checkout-nav">
        <span className="public-logo">MORROW<span>®</span></span>
        <div className="checkout-nav-right">
          <Link href="/buyer/login">买家登录</Link>
          <span>·</span>
          <Link href="/buyer/register">创建账号</Link>
        </div>
      </header>

      <div className="order-lookup-layout">
        <div className="checkout-heading">
          <p className="eyebrow">Order lookup</p>
          <h1>查询历史订单</h1>
          <p>无需登录。使用下单时填写的中国大陆手机号验证后，即可查看关联订单。</p>
        </div>

        <div className="order-access-note">
          <span>本地 MVP</span>
          <p>当前不发送真实短信。验证码只用于本地流程测试，订单列表不会展示完整地址或邮箱。</p>
        </div>

        <OrderLookupForm
          showTestCode={showTestCode}
          testCode={showTestCode ? getTestVerificationCode() : ''}
        />
      </div>
    </main>
  );
}

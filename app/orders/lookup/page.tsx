import Link from 'next/link';
import { getTestVerificationCode, isTestVerificationEnabled } from '@/lib/test-verification';
import { OrderLookupForm } from './order-lookup-form';
import { Notice, MorrowUi } from '@/components/morrow-ui';

export const dynamic = 'force-dynamic';

export default function OrderLookupPage() {
  const showTestCode = process.env.NODE_ENV !== 'production' && isTestVerificationEnabled();

  return (
    <MorrowUi as="div">
    <main className="checkout-page order-lookup-page">
      <header className="checkout-nav mui-public-top">
        <span className="public-logo mui-public-logo">MORROW<span>®</span></span>
        <div className="checkout-nav-right">
          <Link href="/buyer/login">买家登录</Link>
          <span>·</span>
          <Link href="/buyer/register">创建账号</Link>
        </div>
      </header>

      <div className="order-lookup-layout">
        <div className="checkout-heading mui-stack">
          <h1>查询历史订单</h1>
          <p>无需登录。使用下单时填写的手机号（含海外 + 区号）或邮箱验证后，即可查看关联订单。</p>
        </div>

        <Notice>
<p><strong>本地 MVP</strong> · 当前不发送真实短信或邮件。验证码只用于本地流程测试，订单列表不会展示完整地址。</p>
</Notice>

        <OrderLookupForm
          showTestCode={showTestCode}
          testCode={showTestCode ? getTestVerificationCode() : ''}
        />
      </div>
    </main>
    </MorrowUi>
  );
}

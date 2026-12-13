import { AccountShell } from '@/app/account/account-shell';
import { Notice, PageHeader } from '@/components/morrow-ui';
import { requireBuyer } from '@/lib/buyer-auth';
import { listOrdersForBuyer } from '@/lib/orders';
import { getTestVerificationCode, isTestVerificationEnabled } from '@/lib/test-verification';
import { ClaimOrdersForm } from './claim-orders-form';

export const dynamic = 'force-dynamic';

export default async function ClaimOrdersPage() {
  const buyer = await requireBuyer();
  const orders = await listOrdersForBuyer(buyer.id);
  const showTestCode = process.env.NODE_ENV !== 'production' && isTestVerificationEnabled();

  return (
    <AccountShell buyerName={buyer.name} buyerEmail={buyer.email} orderCount={orders.length}>
<PageHeader title="关联历史订单" subtitle="用下单手机号或邮箱验证，关联未登录时创建的订单。" />
      <div className="mui-panel">
        <div className="mui-panel__body">
          <Notice style={{ marginBottom: 16 }}>
<p>
              <strong>只关联尚未归属任何买家的订单。</strong>
              已经绑定到其他买家账号的订单不会转移。关联后，订单会出现在“我的订单”中。
            </p>
</Notice>
          <ClaimOrdersForm
            initialPhone={buyer.phoneE164 || ''}
            showTestCode={showTestCode}
            testCode={showTestCode ? getTestVerificationCode() : ''}
          />
        </div>
      </div>
    </AccountShell>
  );
}

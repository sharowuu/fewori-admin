import Link from 'next/link';
import { requireMerchant } from '@/lib/auth';
import {
  getMerchantKycEligibility,
  getProductKycGateMessage,
  KYC_ELIGIBILITY_LABELS
} from '@/lib/kyc';
import { getMerchantRefundPolicies, getMerchantShippingTemplates } from '@/lib/shipping';
import { ProductForm } from './product-form';
import { MerchantShell } from '@/app/merchant/merchant-shell';
import { PageHeader } from '@/components/morrow-ui';
import { getUnreadNotificationCount } from '@/lib/product-moderation';
import { platformPaymentsEnabled } from '@/lib/platform-payments';
import { getProductAiConfigStatus } from '@/lib/product-ai';

export default async function NewProductPage() {
  const merchant = await requireMerchant();
  const [shippingTemplates, refundPolicies, kyc, notificationCount] = await Promise.all([
    getMerchantShippingTemplates(merchant.merchantId),
    getMerchantRefundPolicies(merchant.merchantId),
    getMerchantKycEligibility(merchant.merchantId),
    getUnreadNotificationCount(merchant.merchantId)
  ]);
  const kycGate = {
    approved: kyc.approved,
    statusLabel: KYC_ELIGIBILITY_LABELS[kyc.status],
    message: getProductKycGateMessage(kyc),
    href: '/merchant/settings/stripe/kyc'
  };
  return (
    <MerchantShell merchantName={merchant.name} merchantEmail={merchant.email} active="products" notificationCount={notificationCount}>
      <div className="mui-breadcrumbs" style={{ marginBottom: 12 }}>
        <Link href="/merchant/products">商品</Link>
        <span>/</span>
        <span>新建商品</span>
      </div>
      <PageHeader title="新建商品" />
      <ProductForm
        shippingTemplates={shippingTemplates}
        refundPolicies={refundPolicies}
        kyc={kycGate}
        sandboxUsd={platformPaymentsEnabled()}
        aiConfig={getProductAiConfigStatus()}
      />
    </MerchantShell>
  );
}

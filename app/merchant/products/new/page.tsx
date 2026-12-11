import Link from 'next/link';
import { requireMerchant } from '@/lib/auth';
import {
  getMerchantKycEligibility,
  getProductKycGateMessage,
  KYC_ELIGIBILITY_LABELS
} from '@/lib/kyc';
import { getMerchantRefundPolicies, getMerchantShippingTemplates } from '@/lib/shipping';
import { ProductForm } from './product-form';

export default async function NewProductPage() {
  const merchant = await requireMerchant();
  const [shippingTemplates, refundPolicies, kyc] = await Promise.all([
    getMerchantShippingTemplates(merchant.merchantId),
    getMerchantRefundPolicies(merchant.merchantId),
    getMerchantKycEligibility(merchant.merchantId)
  ]);
  const kycGate = {
    approved: kyc.approved,
    statusLabel: KYC_ELIGIBILITY_LABELS[kyc.status],
    message: getProductKycGateMessage(kyc),
    href: '/merchant/settings/stripe/kyc'
  };
  return (
    <main className="form-page product-editor-page">
      <header className="form-topbar">
        <Link className="brand" href="/merchant/products">
          <span className="brand-mark">m</span>
          <span>morrow</span>
        </Link>
        <div className="breadcrumbs">
          <Link href="/merchant/products">商品</Link>
          <span>/</span>
          <span>新建商品</span>
        </div>
        <Link className="quiet-button back-navigation-button" href="/merchant/products">返回列表</Link>
      </header>

      <ProductForm
        shippingTemplates={shippingTemplates}
        refundPolicies={refundPolicies}
        kyc={kycGate}
      />
    </main>
  );
}

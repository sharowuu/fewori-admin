'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';

export function OpsNav({
  pendingCount,
  kycPendingCount,
  withdrawalPendingCount
}: {
  pendingCount: number;
  kycPendingCount: number;
  withdrawalPendingCount: number;
}) {
  const pathname = usePathname();
  const isOverview = pathname === '/ops';
  const isMerchants = pathname.startsWith('/ops/merchants');
  const isProducts = pathname.startsWith('/ops/products');
  const isKyc = pathname.startsWith('/ops/kyc');
  const isFinance = pathname.startsWith('/ops/finance');

  return (
    <nav className="ops-nav" aria-label="平台管理导航">
      <Link className={isOverview ? 'active' : ''} href="/ops">平台概览</Link>
      <Link className={isMerchants ? 'active' : ''} href="/ops/merchants">商家管理</Link>
      <Link className={isProducts ? 'active' : ''} href="/ops/products">
        商品审核
        {pendingCount > 0 ? <small className="ops-nav-count">{pendingCount}</small> : null}
      </Link>
      <Link className={isKyc ? 'active' : ''} href="/ops/kyc">
        支付资质审核
        {kycPendingCount > 0 ? <small className="ops-nav-count">{kycPendingCount}</small> : null}
      </Link>
      <Link className={isFinance ? 'active' : ''} href="/ops/finance">
        财务对账
        {withdrawalPendingCount > 0 ? <small className="ops-nav-count">{withdrawalPendingCount}</small> : null}
      </Link>
      <span className="disabled">买家管理 <small>下一步</small></span>
      <span className="disabled">订单管理 <small>下一步</small></span>
    </nav>
  );
}

import Link from 'next/link';
import { EmptyState, PageHeader, StatusBadge, DataTableRow } from '@/components/fewori-ui';
import { requireAdmin } from '@/lib/admin-auth';
import { listMerchantSummaries } from '@/lib/ops';

export const dynamic = 'force-dynamic';
const money = new Intl.NumberFormat('zh-CN', { style: 'currency', currency: 'CNY', maximumFractionDigits: 2 });
const dateFormatter = new Intl.DateTimeFormat('zh-CN', { year: 'numeric', month: 'short', day: 'numeric' });

export default async function OpsMerchantsPage({
  searchParams
}: {
  searchParams?: { q?: string };
}) {
  await requireAdmin();
  const query = searchParams?.q?.trim() ?? '';
  const merchants = await listMerchantSummaries(query);

  return (
    <>
      <PageHeader title="商家管理" />
      <div className="mui-panel">
        <div className="mui-panel__body">
          <form className="ops-search" action="/ops/merchants" style={{ display: 'flex', gap: 8, marginBottom: 16 }}>
            <input name="q" type="search" defaultValue={query} placeholder="搜索商家名称或邮箱" className="mui-input" />
            <button type="submit" className="mui-btn mui-btn--secondary">搜索</button>
          </form>
        </div>
        {merchants.length === 0 ? (
          <EmptyState title="没有找到匹配的商家。" description={query ? '试试其他关键词。' : '还没有商家注册。'} />
        ) : (
          <div className="mui-data-table-wrap">
            <table className="mui-data-table ops-merchants-table">
              <thead>
                <tr>
                  <th>商家</th>
                  <th>状态</th>
                  <th>商品</th>
                  <th>订单</th>
                  <th className="mui-money">CNY 模拟成交额</th>
                  <th>注册时间</th>
                  <th />
                </tr>
              </thead>
              <tbody>
                {merchants.map(merchant => (
                  <DataTableRow key={merchant.id} href={`/ops/merchants/${merchant.id}`}>
                    <td>
                      <Link className="mui-link-plain" href={`/ops/merchants/${merchant.id}`}>
                        <div className="mui-identity">
                          <div className="mui-identity__media">{merchant.name.slice(0, 1).toUpperCase()}</div>
                          <div>
                            <p className="mui-identity__title">{merchant.name}</p>
                            <p className="mui-identity__sub">{merchant.email}</p>
                          </div>
                        </div>
                      </Link>
                    </td>
                    <td>
                      <StatusBadge tone={merchant.status === 'active' ? 'success' : 'error'}>
                        {merchant.status === 'active' ? '正常' : '已暂停'}
                      </StatusBadge>
                    </td>
                    <td>{merchant.productCount}</td>
                    <td>{merchant.orderCount}</td>
                    <td className="mui-money">{money.format(merchant.grossRevenueCents / 100)}</td>
                    <td className="mui-tiny">{dateFormatter.format(new Date(merchant.createdAt))}</td>
                    <td><Link className="mui-link" href={`/ops/merchants/${merchant.id}`}>详情</Link></td>
                  </DataTableRow>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </>
  );
}

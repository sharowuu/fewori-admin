import Link from 'next/link';
import { ConfirmSubmitButton } from '@/app/confirm-submit-button';
import { getPlatformOrder, listPlatformOrders, listPlatformLedger, listPlatformAudits, settlementState, usd, getMerchantRate, platformPaymentsEnabled } from '@/lib/platform-payments';
import { platformReconcileAction, platformSettleAction, platformHoldAction } from '@/app/actions/platform-payments';
import { merchantDirectEnabled } from '@/lib/merchant-direct-config';

const ledgerLabels: Record<string,string> = {
  payment:'平台收款', service_fee:'服务费计提', processing_fee:'实际支付处理费',
  refund:'支付退款', transfer:'结算到子账户', transfer_reversal:'结算转账撤销'
};
const auditLabels: Record<string,string> = {
  rate_change:'调整服务费率', hold:'冻结待结算款', release_hold:'解除人工冻结', settlement_request:'发起结算转账'
};
const nullableCents = (value: unknown) => value == null ? null : Number(value);
const date = (value: unknown) => value ? new Date(String(value)).toLocaleString('zh-CN') : '—';

export async function PlatformOrderCard({ orderId, merchantId }: { orderId: string; merchantId: string }) {
  const order = await getPlatformOrder(orderId, merchantId);
  if (!order) return null;
  const isPaid = order.status === 'paid';
  return <section className="ops-card platform-finance">
    <h2>USD 平台代收与结算</h2>
    <p className="platform-description">买家付款后由 Fewori 代收。确认收货后起算 20 个自然日；转入子账户不等于银行到账。</p>
    <dl className="platform-values">
      <div><dt>{isPaid ? '买家实付' : '订单金额'}</dt><dd>{usd(Number(order.amount_cents))}</dd></div>
      <div><dt>实际支付费</dt><dd>{isPaid ? usd(nullableCents(order.processing_fee_cents)) : '—'}</dd></div>
      <div><dt>{isPaid ? '服务费计提' : '预计服务费'} · {Number(order.rate_bps)/100}%</dt><dd>{usd(Number(order.service_fee_cents))}</dd></div>
      <div><dt>商家结算净额</dt><dd>{isPaid ? usd(nullableCents(order.net_cents)) : '—'}</dd></div>
      <div><dt>结算状态</dt><dd>{settlementState(order)}</dd></div>
      <div><dt>账期到期时间</dt><dd>{order.settlement_available_at ? date(order.settlement_available_at) : '确认收货后计算'}</dd></div>
    </dl>
  </section>;
}

export async function PlatformFinancePanel({ merchantId, admin=false, queue=false }: { merchantId?: string; admin?: boolean; queue?: boolean }) {
  if (!platformPaymentsEnabled() || (!admin && !merchantId)) return null;
  const [rows, events, audits, rate] = await Promise.all([
    listPlatformOrders(merchantId), listPlatformLedger(merchantId),
    admin ? listPlatformAudits(merchantId) : Promise.resolve([]),
    merchantId ? getMerchantRate(merchantId) : Promise.resolve(null)
  ]);
  const paid = rows.filter(row=>row.status==='paid');
  const sum = (key:string) => paid.reduce((total,row)=>total+Number(row[key]||0),0);
  const states = rows.map(row=>({ row, status: settlementState(row) }));
  const eligible = states.filter(item=>item.status==='可结算');
  const matched = paid.filter(row=>row.reconciliation_status==='matched');
  const submitted = rows.filter(row=>row.transfer_status==='transferred'||row.transfer_status==='reversed');
  const transferred = submitted.reduce((total, row)=>total+Math.max(0, Number(row.transfer_amount_cents||0)-Number(row.reversed_cents||0)),0);
  return <section className="platform-finance" aria-label="USD 沙箱平台代收账本">
    <header className="platform-header">
      <div>
        <h2>{admin ? '平台代收与商家结算' : 'USD 沙箱资金'}</h2>
        <p className="platform-description">{merchantDirectEnabled() ? '平台代收已暂停。新订单走 Stripe 商家直收，不计入此处。' : `${rate==null ? '按每笔订单的费率快照计费' : `当前新订单服务费 ${rate/100}%`} · 实际支付费另扣 · 确认收货后 20 个自然日 · 与 CNY 模拟账分开`}</p>
      </div>
      {admin && !queue ? <Link className="mui-btn mui-btn--secondary" href="/ops/finance/settlements">结算队列</Link> : null}
    </header>
    <div className="finance-kpis">
      <div className="finance-kpi"><span>平台收款总额</span><strong>{usd(sum('amount_cents'))}</strong><small>{paid.length} 笔已核验付款</small></div>
      <div className="finance-kpi"><span>服务费计提</span><strong>{usd(sum('service_fee_cents'))}</strong><small>不是平台净利润</small></div>
      <div className="finance-kpi"><span>可结算净额</span><strong>{usd(eligible.reduce((n,item)=>n+Number(item.row.net_cents),0))}</strong><small>转账前复核可用余额及风险</small></div>
      <div className="finance-kpi"><span>已转入子账户</span><strong>{usd(transferred)}</strong><small>已减撤销金额；不是银行到账</small></div>
    </div>
    <p className="platform-description">已核对的支付费 {usd(matched.reduce((total,row)=>total+Number(row.processing_fee_cents),0))} · {paid.length-matched.length} 笔费用待核对。指标按最近最多 200 笔平台代收订单统计。</p>
    {rows.length === 0 ? <div className="finance-empty"><strong>还没有平台代收订单</strong><p>{merchantDirectEnabled() ? '商家直收订单请到对应商家的订单详情查看。' : '在商品编辑页保存 USD 测试价，通过商品审核后，从原商品页进入结算。'}</p></div> :
      <div className="platform-table-scroll" tabIndex={0} aria-label="USD 订单结算明细，可横向滚动">
        <table className="platform-table">
          <thead><tr>{['订单 / 商家','订单金额','支付费','服务费','净额','结算状态','操作'].map(label=><th key={label} scope="col">{label}</th>)}</tr></thead>
          <tbody>{states.map(({row,status})=>{
            const orderId = String(row.order_id);
            const isPaid = row.status==='paid';
            return <tr key={orderId}>
              <td><Link href={admin ? `/ops/merchants/${row.merchant_id}` : `/merchant/orders/${orderId}`}>{String(row.order_number)}</Link><p>{String(row.product_title)}{admin ? ` · ${row.merchant_name}` : ''}</p></td>
              <td>{usd(Number(row.amount_cents))}{!isPaid ? <p>未收款</p> : null}</td>
              <td>{isPaid ? usd(nullableCents(row.processing_fee_cents)) : '—'}</td>
              <td>{usd(Number(row.service_fee_cents))}<p>{Number(row.rate_bps)/100}%{!isPaid?' · 预计':''}</p></td>
              <td>{isPaid ? usd(nullableCents(row.net_cents)) : '—'}</td>
              <td>
                <strong>{status}</strong>
                {row.settlement_available_at ? <p>账期到期 {date(row.settlement_available_at)}</p> : null}
                {row.transfer_id ? <small>转账状态不等于银行到账</small> : null}
                {admin && row.manual_hold ? <p>{String(row.manual_hold)}</p> : null}
              </td>
              <td>{admin ? <div className="platform-row-actions">
                <form action={platformReconcileAction}>
                  <input type="hidden" name="orderId" value={orderId}/><button className="mui-btn mui-btn--secondary" disabled={!row.charge_id}>核对费用/风险</button>
                </form>
                <form action={platformSettleAction}>
                  <input type="hidden" name="orderId" value={orderId}/>
                  <input type="hidden" name="mode" value={row.transfer_status || merchantDirectEnabled() ? 'verify' : 'create'}/>
                  {!row.transfer_status && status==='可结算' ? <input type="hidden" name="confirmedAmount" value={String(row.net_cents)}/> : null}
                  {row.transfer_status ? <button className="mui-btn mui-btn--secondary" disabled={row.transfer_status==='mismatch'}>核对转账结果</button>
                    : status==='可结算' && !merchantDirectEnabled() ? <ConfirmSubmitButton title="结算到商家子账户？" description={`订单 ${row.order_number} · 净额 ${usd(Number(row.net_cents))}。只发起沙箱 Transfer，不执行银行提现。`} confirmLabel="确认结算">结算到子账户</ConfirmSubmitButton>
                    : <button className="mui-btn mui-btn--secondary" disabled>暂不可结算</button>}
                </form>
                {!row.transfer_status && isPaid ? <details><summary>冻结 / 解除</summary><form action={platformHoldAction}>
                  <input type="hidden" name="orderId" value={orderId}/><input type="hidden" name="hold" value={row.manual_hold?'0':'1'}/>
                  <label>原因<input name="reason" required minLength={2} maxLength={300}/></label>
                  <button className="mui-btn mui-btn--secondary">{row.manual_hold?'解除平台冻结':'冻结待结算款'}</button>
                </form></details> : null}
              </div> : <Link href={`/merchant/orders/${orderId}`}>查看订单 →</Link>}</td>
            </tr>;
          })}</tbody>
        </table>
      </div>}
    <details className="platform-ledger">
      <summary>USD 资金流水（只增不改） · {events.length} 条</summary>
      {events.map(event=><div className="finance-event-row" key={String(event.id)}>
        <div><strong>{String(event.order_number)} · {ledgerLabels[String(event.kind)]||String(event.kind)}</strong><p>{admin ? String(event.reference) : date(event.created_at)}</p></div>
        <b>{usd(Number(event.amount_cents))}</b>
      </div>)}
    </details>
    {admin ? <details className="platform-ledger">
      <summary>费率、冻结和结算审计 · {audits.length} 条</summary>
      {audits.map(audit=><div className="finance-audit-row" key={String(audit.id)}>
        <div><strong>{auditLabels[String(audit.action)]||String(audit.action)}</strong><p>{String(audit.reason)}{audit.action==='rate_change'?` · ${Number(audit.before_value)/100}% → ${Number(audit.after_value)/100}%`:''}</p></div>
        <time>{date(audit.created_at)}</time>
      </div>)}
    </details> : null}
  </section>;
}

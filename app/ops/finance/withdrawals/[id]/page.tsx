import Link from 'next/link';
import { notFound } from 'next/navigation';
import { requireAdmin } from '@/lib/admin-auth';
import {
  WITHDRAWAL_STATUS_LABELS,
  getWithdrawalById,
  listFinanceAuditLogsForTarget
} from '@/lib/finance';
import {
  formatFinanceDate,
  formatFinanceMoney,
  WITHDRAWAL_STATUS_CLASS,
  withdrawalTimelineStatusLabel
} from '@/lib/finance-ui';
import { WithdrawalActionBar } from './withdrawal-actions';

export const dynamic = 'force-dynamic';

const auditActionLabels: Record<string, string> = {
  withdrawal_approve: '通过提现',
  withdrawal_reject: '驳回提现',
  withdrawal_process: '标记处理中',
  withdrawal_pay: '确认模拟到账',
  withdrawal_fail: '标记处理失败'
};

function firstParam(value: string | string[] | undefined) {
  return Array.isArray(value) ? value[0] : value;
}

function safeDecode(value: string | undefined) {
  if (!value) return '';
  try { return decodeURIComponent(value); } catch { return value; }
}

export default async function OpsWithdrawalDetailPage({
  params,
  searchParams
}: {
  params: { id: string };
  searchParams?: Record<string, string | string[] | undefined>;
}) {
  await requireAdmin();
  const [withdrawal, auditLogs] = await Promise.all([
    getWithdrawalById(params.id),
    listFinanceAuditLogsForTarget(params.id)
  ]);
  if (!withdrawal) notFound();

  const updated = Boolean(firstParam(searchParams?.updated));
  const error = safeDecode(firstParam(searchParams?.error));
  const reason = withdrawal.rejectionReason || withdrawal.failureReason;

  return (
    <main className="ops-page finance-ops-page finance-withdrawal-detail-ops">
      <header className="ops-header detail">
        <div>
          <Link className="back-link" href="/ops/finance/withdrawals">← 返回提现队列</Link>
          <p className="eyebrow">Withdrawal review</p>
          <h1>{withdrawal.withdrawalNumber}</h1>
          <p>商家 {withdrawal.merchantName} · 申请于 {formatFinanceDate(withdrawal.requestedAt, true)}</p>
        </div>
        <div className="ops-withdrawal-detail-actions">
          <span className={`finance-status-pill large ${WITHDRAWAL_STATUS_CLASS[withdrawal.status]}`}>
            <i />{WITHDRAWAL_STATUS_LABELS[withdrawal.status]}
          </span>
          <WithdrawalActionBar
            key={withdrawal.updatedAt}
            withdrawalId={withdrawal.id}
            withdrawalNumber={withdrawal.withdrawalNumber}
            status={withdrawal.status}
          />
        </div>
      </header>

      {updated ? <div className="notice-banner"><span>✓</span><p>提现状态已更新，并已写入处理记录和审计日志。</p></div> : null}
      {error ? <div className="notice-banner error"><span>!</span><p>{error}</p></div> : null}
      {reason ? <div className="notice-banner warning"><span>!</span><p>{withdrawal.rejectionReason ? '驳回原因' : '失败原因'}：{reason}</p></div> : null}

      <section className="finance-detail-summary">
        <div><span>提现金额</span><strong>{formatFinanceMoney(withdrawal.amountCents, withdrawal.currency)}</strong></div>
        <div><span>手续费</span><strong>{formatFinanceMoney(withdrawal.feeCents, withdrawal.currency)}</strong></div>
        <div><span>到账金额</span><strong>{formatFinanceMoney(withdrawal.netAmountCents, withdrawal.currency)}</strong></div>
        <div><span>当前状态</span><strong>{WITHDRAWAL_STATUS_LABELS[withdrawal.status]}</strong></div>
      </section>

      <div className="finance-detail-grid">
        <div className="finance-detail-main">
          <section className="settings-card">
            <div className="settings-card-head">
              <div><p className="eyebrow">Merchant</p><h2>商家信息</h2><p>提现申请归属于当前商家，不能跨商家处理。</p></div>
            </div>
            <dl className="finance-description-list">
              <div><dt>商家名称</dt><dd>{withdrawal.merchantName}</dd></div>
              <div><dt>商家邮箱</dt><dd>{withdrawal.merchantEmail || '—'}</dd></div>
              <div><dt>商家 ID</dt><dd><code>{withdrawal.merchantId}</code></dd></div>
              <div><dt>提现编号</dt><dd><code>{withdrawal.withdrawalNumber}</code></dd></div>
            </dl>
          </section>

          <section className="settings-card">
            <div className="settings-card-head">
              <div><p className="eyebrow">Payout account</p><h2>收款账户</h2><p>仅保存账户摘要，不展示完整卡号。</p></div>
            </div>
            <dl className="finance-description-list">
              <div><dt>银行名称</dt><dd>{withdrawal.bankName}</dd></div>
              <div><dt>户名</dt><dd>{withdrawal.bankAccountHolder}</dd></div>
              <div><dt>账户标签</dt><dd>{withdrawal.bankAccountLabel}</dd></div>
              <div><dt>卡号后四位</dt><dd>•••• {withdrawal.bankAccountLast4}</dd></div>
              <div><dt>商家备注</dt><dd>{withdrawal.merchantNote || '—'}</dd></div>
              <div><dt>平台备注</dt><dd>{withdrawal.reviewNote || '—'}</dd></div>
            </dl>
          </section>

          <section className="settings-card">
            <div className="settings-card-head">
              <div><p className="eyebrow">Timeline</p><h2>处理进度</h2></div>
              <span className="finance-state-note">所有状态变化都会追加记录</span>
            </div>
            <ol className="finance-timeline">
              {withdrawal.events.map(event => (
                <li key={event.id} className={event.status === withdrawal.status ? 'current' : ''}>
                  <span className="finance-timeline-dot" aria-hidden="true" />
                  <div>
                    <strong>{withdrawalTimelineStatusLabel(event.status)}</strong>
                    <time>{formatFinanceDate(event.createdAt, true)}</time>
                    {event.note ? <p>{event.note}</p> : null}
                  </div>
                </li>
              ))}
            </ol>
          </section>

          <section className="settings-card">
            <div className="settings-card-head">
              <div><p className="eyebrow">Audit trail</p><h2>财务审计记录</h2></div>
              <span className="finance-state-note">{auditLogs.length} 条</span>
            </div>
            <div className="finance-detail-audit-list">
              {auditLogs.map(log => (
                <article className="finance-detail-audit-row" key={log.id}>
                  <div>
                    <strong>{auditActionLabels[log.action] || log.action}</strong>
                    <span>{log.adminName} · {log.previousStatus ? WITHDRAWAL_STATUS_LABELS[log.previousStatus as keyof typeof WITHDRAWAL_STATUS_LABELS] : '—'} → {log.nextStatus ? WITHDRAWAL_STATUS_LABELS[log.nextStatus as keyof typeof WITHDRAWAL_STATUS_LABELS] : '—'}</span>
                    {log.note ? <p>{log.note}</p> : null}
                  </div>
                  <time>{formatFinanceDate(log.createdAt, true)}</time>
                </article>
              ))}
              {auditLogs.length === 0 ? <div className="finance-empty compact"><strong>暂无审计记录</strong><p>管理员操作提现后会在这里留痕。</p></div> : null}
            </div>
          </section>
        </div>

        <aside className="finance-detail-side">
          <section className="finance-rule-card">
            <p className="eyebrow">Status</p>
            <h2>{WITHDRAWAL_STATUS_LABELS[withdrawal.status]}</h2>
            <div><span>申请时间</span><strong>{formatFinanceDate(withdrawal.requestedAt, true)}</strong></div>
            <div><span>审核时间</span><strong>{formatFinanceDate(withdrawal.reviewedAt, true)}</strong></div>
            <div><span>处理开始</span><strong>{formatFinanceDate(withdrawal.processingAt, true)}</strong></div>
            <div><span>完成时间</span><strong>{formatFinanceDate(withdrawal.completedAt, true)}</strong></div>
            <p>状态按“待审核 → 已通过 → 处理中 → 已到账”流转；驳回或处理失败会释放冻结金额。</p>
          </section>
          <section className="finance-rule-card muted">
            <p className="eyebrow">Simulation notice</p>
            <h2>模拟资金</h2>
            <p>当前操作不会调用 Stripe Payout 或银行接口，只用于验证审核和资金状态流转。</p>
          </section>
          <section className="finance-rule-card muted">
            <p className="eyebrow">Reconciliation</p>
            <h2>对账提示</h2>
            <p>每次操作都会生成提现事件、商家通知、财务流水和审计日志，便于追溯这笔资金。</p>
          </section>
        </aside>
      </div>
    </main>
  );
}

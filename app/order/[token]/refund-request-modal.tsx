'use client';

import { useState } from 'react';
import { applyDirectRefundRequestAction } from '@/app/actions/orders';
import { Button, Modal } from '@/components/morrow-ui';

type RefundRequestModalProps = {
  orderId: string;
  token: string;
  kind: 'refund' | 'return';
  maxAmountDollars: number;
  defaultAmountDollars?: string;
};

export function RefundRequestModal({
  orderId,
  token,
  kind,
  maxAmountDollars,
  defaultAmountDollars
}: RefundRequestModalProps) {
  const [open, setOpen] = useState(false);
  const isReturn = kind === 'return';
  const title = isReturn ? '申请退货 / 部分退款' : '申请退款';
  const buttonLabel = isReturn ? '申请退货 / 部分退款' : '申请退款';

  return (
    <>
      <Button variant="secondary" type="button" onClick={() => setOpen(true)}>
        {buttonLabel}
      </Button>

      {open ? (
        <Modal
          open
          onClose={() => setOpen(false)}
          title={title}
          size="sm"
          footer={
            <div style={{ display: 'flex', gap: 8, justifyContent: 'flex-end' }}>
              <Button variant="secondary" type="button" onClick={() => setOpen(false)}>
                取消
              </Button>
              <Button variant="primary" type="submit" form="order-refund-request-form">
                {isReturn ? '提交申请' : '提交退款申请'}
              </Button>
            </div>
          }
        >
          <form id="order-refund-request-form" className="mui-stack" action={applyDirectRefundRequestAction}>
            <input type="hidden" name="orderId" value={orderId} />
            <input type="hidden" name="token" value={token} />
            <input type="hidden" name="kind" value={kind} />
            <p className="mui-muted" style={{ margin: 0 }}>
              {isReturn
                ? '已发货订单可申请退货。同意后仍由商家完成退款；部分退款不加库存。'
                : '未发货订单可申请全额或部分退款。商家同意后需完成退款；读回成功后才更新状态。部分退款不加库存。'}
            </p>
            <label className="mui-field">
              <span>退款金额（USD）</span>
              <input
                className="mui-input"
                name="amountDollars"
                type="number"
                min={0.5}
                max={maxAmountDollars}
                step={0.01}
                required
                defaultValue={defaultAmountDollars}
                placeholder={isReturn ? '例如 10.00' : undefined}
              />
            </label>
            {!isReturn ? (
              <p className="mui-tiny" style={{ margin: 0 }}>
                最多可申请 {maxAmountDollars.toFixed(2)} USD（累计不超过实付）。
              </p>
            ) : null}
            <label className="mui-field">
              <span>{isReturn ? '原因' : '退款原因'}</span>
              <textarea
                className="mui-input"
                name="reason"
                required
                rows={3}
                placeholder={isReturn ? '请说明退货/退款原因' : '请说明退款原因'}
              />
            </label>
          </form>
        </Modal>
      ) : null}
    </>
  );
}

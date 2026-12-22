'use client';

import { applyDirectRefundRequestAction } from '@/app/actions/orders';
import { Button, ButtonLink } from '@/components/fewori-ui';

const RETURN_REASONS = [
  '不想要了',
  '尺寸／规格不合适',
  '质量问题',
  '收到错误的商品',
  '商品与描述不符',
  '其他'
] as const;

type ReturnRequestFormProps = {
  orderId: string;
  token: string;
  kind: 'refund' | 'return';
  productTitle: string;
  productImageUrl: string | null;
  quantity: number;
  unitPriceLabel: string;
  cancelHref: string;
};

export function ReturnRequestForm({
  orderId,
  token,
  kind,
  productTitle,
  productImageUrl,
  quantity,
  unitPriceLabel,
  cancelHref
}: ReturnRequestFormProps) {
  const isReturn = kind === 'return';

  // Left: product, reason, optional note. Right (desktop): submit / cancel. No amount field.
  return (
    <form className="mui-order-return-layout" action={applyDirectRefundRequestAction}>
      <input type="hidden" name="orderId" value={orderId} />
      <input type="hidden" name="token" value={token} />
      <input type="hidden" name="kind" value={kind} />

      <section className="mui-panel mui-order-return-layout__main">
        <div className="mui-panel__body mui-stack">
          <div className="mui-order-line">
            {productImageUrl
              ? <img className="mui-order-line__thumb" src={productImageUrl} alt={productTitle} />
              : <div className="mui-order-line__thumb mui-order-line__thumb--empty">{productTitle.slice(0, 1)}</div>}
            <div>
              <p className="mui-identity__title">{productTitle}</p>
              <p className="mui-tiny">数量 {quantity}</p>
            </div>
            <strong className="mui-money">{unitPriceLabel}</strong>
          </div>

          <label className="mui-field">
            <span>原因</span>
            <select className="mui-input" name="reasonCode" required defaultValue="">
              <option value="" disabled>请选择原因</option>
              {RETURN_REASONS.map(reason => (
                <option key={reason} value={reason}>{reason}</option>
              ))}
            </select>
          </label>

          <label className="mui-field">
            <span>备注（可选）</span>
            <textarea
              className="mui-input"
              name="note"
              rows={3}
              maxLength={500}
              placeholder="补充说明（可选）"
            />
          </label>
        </div>
      </section>

      <aside className="mui-order-return-layout__aside">
        <section className="mui-panel">
          <div className="mui-panel__body mui-stack">
            <p className="mui-tiny" style={{ margin: 0 }}>{quantity} 件商品</p>
            <p className="mui-muted" style={{ margin: 0 }}>
              {isReturn
                ? '提交后等待商家处理。同意后仍由商家完成退款；Fewori 只读回状态。'
                : '提交后等待商家处理。商家同意后需完成退款；读回成功后才更新状态。'}
            </p>
            <div className="mui-order-return-form__actions">
              <Button variant="primary" type="submit">
                提交申请
              </Button>
              <ButtonLink href={cancelHref} variant="secondary">
                取消
              </ButtonLink>
            </div>
          </div>
        </section>
      </aside>
    </form>
  );
}

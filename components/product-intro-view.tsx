import Link from 'next/link';
import {
  hasStructuredIntro,
  normalizeIntroTemplate,
  type ProductIntroContent,
  type ProductIntroTemplate
} from '@/lib/product-intro';

export type ProductIntroViewProps = {
  template: ProductIntroTemplate | string | null | undefined;
  title: string;
  description: string;
  priceText: string;
  priceNote: string;
  stockText: string;
  imageUrl: string | null;
  shippingDescription: string;
  refundPolicyTitle: string;
  refundPolicyWindow: string;
  refundPolicyContent: string;
  intro: ProductIntroContent | null;
  cta: {
    mode: 'link' | 'disabled' | 'preview';
    label: string;
    href?: string;
    note?: string;
    suspendedNotice?: string;
  };
  compact?: boolean;
};

function ProductImageBox({ imageUrl, title, className = '' }: { imageUrl: string | null; title: string; className?: string }) {
  return (
    <div className={`mui-intro-media ${className}`.trim()}>
      {imageUrl ? (
        <img src={imageUrl} alt={title} />
      ) : (
        <div className="mui-public-product__placeholder">{title.slice(0, 1) || '商'}</div>
      )}
    </div>
  );
}

function ProductBuyAction({ cta }: { cta: ProductIntroViewProps['cta'] }) {
  return (
    <div className="mui-intro-cta">
      {cta.mode === 'link' && cta.href ? (
        <Link className="mui-btn mui-btn--primary mui-btn--lg" href={cta.href}>
          {cta.label}
        </Link>
      ) : (
        <button className="mui-btn mui-btn--primary mui-btn--lg" type="button" disabled={cta.mode === 'disabled'}>
          {cta.label}
        </button>
      )}
      {cta.suspendedNotice ? <p className="mui-tiny">{cta.suspendedNotice}</p> : null}
      {cta.note ? <p className="mui-tiny">{cta.note}</p> : null}
    </div>
  );
}

function ProductFactsStrip({
  shippingDescription,
  refundPolicyTitle,
  refundPolicyWindow
}: {
  shippingDescription: string;
  refundPolicyTitle: string;
  refundPolicyWindow: string;
}) {
  return (
    <div className="mui-metrics mui-public-product__facts" aria-label="配送与售后">
      <div className="mui-panel">
        <div className="mui-panel__body">
          <span className="mui-tiny">配送</span>
          <p className="mui-identity__title">配送规则</p>
          <p className="mui-muted">{shippingDescription}</p>
        </div>
      </div>
      <div className="mui-panel">
        <div className="mui-panel__body">
          <span className="mui-tiny">售后</span>
          <p className="mui-identity__title">{refundPolicyWindow}</p>
          <p className="mui-muted">{refundPolicyTitle}</p>
        </div>
      </div>
      <div className="mui-panel">
        <div className="mui-panel__body">
          <span className="mui-tiny">客服</span>
          <p className="mui-identity__title">客服支持</p>
          <p className="mui-muted">hello@fewori.example</p>
        </div>
      </div>
    </div>
  );
}

function RefundPolicyPanel({
  title,
  windowText,
  content
}: {
  title: string;
  windowText: string;
  content: string;
}) {
  return (
    <section className="mui-panel">
      <div className="mui-panel__head">
        <h2 className="mui-identity__title">{title}</h2>
        <span className="mui-tiny">{windowText}</span>
      </div>
      <div className="mui-panel__body">
        <details className="mui-collapse">
          <summary>查看政策全文</summary>
          <div className="mui-collapse__body">
            <p>{content}</p>
          </div>
        </details>
      </div>
    </section>
  );
}

function UseCasesBlock({ useCases }: { useCases: string[] }) {
  if (useCases.length === 0) return null;
  return (
    <section className="mui-panel">
      <div className="mui-panel__head">
        <h2 className="mui-identity__title">适用场景</h2>
      </div>
      <div className="mui-panel__body">
        <ul className="mui-intro-usecases">
          {useCases.map((item, idx) => (
            <li key={`${item}-${idx}`}>{item}</li>
          ))}
        </ul>
      </div>
    </section>
  );
}

function SpecsTableBlock({ specs }: { specs: ProductIntroContent['specs'] }) {
  if (specs.length === 0) return null;
  return (
    <section className="mui-panel mui-intro-specs-panel" aria-label="商品规格参数">
      <div className="mui-panel__head">
        <h2 className="mui-identity__title">规格参数</h2>
        <span className="mui-tiny">{specs.length} 项</span>
      </div>
      <div className="mui-panel__body mui-intro-specs-body">
        <table className="mui-intro-specs-table">
          <tbody>
            {specs.map((spec, idx) => (
              <tr key={`${spec.label}-${idx}`}>
                <th scope="row">{spec.label}</th>
                <td>{spec.value}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </section>
  );
}

export function ProductIntroView(props: ProductIntroViewProps) {
  const template = normalizeIntroTemplate(props.template);
  const structured = hasStructuredIntro(props.intro) ? props.intro : null;
  const rootClass = `mui-intro-layout mui-intro-layout--${template}${props.compact ? ' mui-intro-layout--compact' : ''}`;

  // 2. 图文卖点页（纵向分段，参考淘宝/天猫详情页）
  if (template === 'visual_highlights') {
    return (
      <div className={rootClass} data-intro-template="visual_highlights">
        <section className="mui-intro-vh-hero">
          <ProductImageBox imageUrl={props.imageUrl} title={props.title} className="mui-intro-vh-hero__media" />
          <div className="mui-panel mui-intro-vh-hero__buy">
            <div className="mui-panel__body mui-intro-vh-hero__buy-body">
              <div className="mui-intro-vh-hero__head">
                <h1 className="mui-public-product__title">{props.title}</h1>
                <p className="mui-muted">{structured?.summary || props.description}</p>
              </div>
              <div className="mui-intro-vh-hero__price-row">
                <div className="mui-public-product__price">
                  <strong>{props.priceText}</strong>
                  <span className="mui-tiny">{props.priceNote}</span>
                </div>
                <span className="mui-tiny">{props.stockText}</span>
              </div>
              <ProductBuyAction cta={props.cta} />
              <div className="mui-intro-vh-quick-facts">
                <span><strong>配送：</strong>{props.shippingDescription}</span>
                <span><strong>售后：</strong>{props.refundPolicyWindow} · {props.refundPolicyTitle}</span>
              </div>
            </div>
          </div>
        </section>

        {structured && structured.highlights.length > 0 ? (
          <section className="mui-intro-vh-segments" aria-label="核心卖点">
            {structured.highlights.map((item, idx) => (
              <article className="mui-panel mui-intro-vh-segment" key={`vh-hl-${idx}`}>
                <div className="mui-intro-vh-segment__copy">
                  <span className="mui-intro-vh-index">{String(idx + 1).padStart(2, '0')}</span>
                  <h2>{item.title || `卖点 ${idx + 1}`}</h2>
                  {item.body ? <p>{item.body}</p> : null}
                </div>
                {props.imageUrl ? (
                  <div className="mui-intro-vh-segment__visual" aria-hidden="true">
                    <img src={props.imageUrl} alt="" />
                  </div>
                ) : null}
              </article>
            ))}
          </section>
        ) : null}

        {structured && structured.detailSections.length > 0 ? (
          <section className="mui-intro-vh-details" aria-label="商品详情">
            {structured.detailSections.map((sec, idx) => (
              <article className="mui-panel" key={`vh-sec-${idx}`}>
                {sec.heading ? (
                  <div className="mui-panel__head">
                    <h2 className="mui-identity__title">{sec.heading}</h2>
                  </div>
                ) : null}
                <div className="mui-panel__body">
                  <p className="mui-intro-paragraph">{sec.body}</p>
                </div>
              </article>
            ))}
          </section>
        ) : !structured ? (
          <section className="mui-panel">
            <div className="mui-panel__head">
              <h2 className="mui-identity__title">商品信息</h2>
            </div>
            <div className="mui-panel__body">
              <p className="mui-intro-paragraph">{props.description}</p>
            </div>
          </section>
        ) : null}

        {structured ? <UseCasesBlock useCases={structured.useCases} /> : null}

        <RefundPolicyPanel
          title={props.refundPolicyTitle}
          windowText={props.refundPolicyWindow}
          content={props.refundPolicyContent}
        />
      </div>
    );
  }

  // 3. 规格详情页（卖点 + 详情 + 规格参数表）
  if (template === 'specs_detail') {
    const quickSpecs = structured?.specs.slice(0, 3) || [];
    return (
      <div className={rootClass} data-intro-template="specs_detail">
        <div className="mui-public-product mui-intro-top-grid">
          <section className="mui-public-product__media" aria-label="商品图片">
            <ProductImageBox imageUrl={props.imageUrl} title={props.title} />
          </section>

          <section className="mui-public-product__copy">
            <h1 className="mui-public-product__title">{props.title}</h1>
            <p className="mui-muted">{structured?.summary || props.description}</p>

            {quickSpecs.length > 0 ? (
              <dl className="mui-intro-quick-specs" aria-label="关键规格摘要">
                {quickSpecs.map((spec, idx) => (
                  <div key={`qs-${idx}`}>
                    <dt>{spec.label}</dt>
                    <dd>{spec.value}</dd>
                  </div>
                ))}
              </dl>
            ) : null}

            <div className="mui-public-product__price">
              <strong>{props.priceText}</strong>
              <span className="mui-tiny">{props.priceNote}</span>
            </div>
            <p className="mui-tiny">{props.stockText}</p>

            <ProductBuyAction cta={props.cta} />

            <ProductFactsStrip
              shippingDescription={props.shippingDescription}
              refundPolicyTitle={props.refundPolicyTitle}
              refundPolicyWindow={props.refundPolicyWindow}
            />
          </section>
        </div>

        <div className="mui-intro-body-stack">
          {structured && structured.highlights.length > 0 ? (
            <section className="mui-panel">
              <div className="mui-panel__head">
                <h2 className="mui-identity__title">核心卖点</h2>
              </div>
              <div className="mui-panel__body">
                <div className="mui-intro-highlights-grid">
                  {structured.highlights.map((item, idx) => (
                    <div className="mui-intro-highlight-card" key={`sp-hl-${idx}`}>
                      <h3>{item.title || `卖点 ${idx + 1}`}</h3>
                      {item.body ? <p>{item.body}</p> : null}
                    </div>
                  ))}
                </div>
              </div>
            </section>
          ) : null}

          {structured && structured.detailSections.length > 0 ? (
            <section className="mui-panel">
              <div className="mui-panel__head">
                <h2 className="mui-identity__title">商品详情</h2>
              </div>
              <div className="mui-panel__body mui-intro-detail-list">
                {structured.detailSections.map((sec, idx) => (
                  <div className="mui-intro-detail-item" key={`sp-sec-${idx}`}>
                    {sec.heading ? <h3>{sec.heading}</h3> : null}
                    <p className="mui-intro-paragraph">{sec.body}</p>
                  </div>
                ))}
              </div>
            </section>
          ) : !structured ? (
            <section className="mui-panel">
              <div className="mui-panel__head">
                <h2 className="mui-identity__title">商品信息</h2>
              </div>
              <div className="mui-panel__body">
                <p className="mui-intro-paragraph">{props.description}</p>
              </div>
            </section>
          ) : null}

          {structured ? <UseCasesBlock useCases={structured.useCases} /> : null}
          {structured ? <SpecsTableBlock specs={structured.specs} /> : null}

          <RefundPolicyPanel
            title={props.refundPolicyTitle}
            windowText={props.refundPolicyWindow}
            content={props.refundPolicyContent}
          />
        </div>
      </div>
    );
  }

  // 1. 标准商品页（默认，参考 Shopify 默认商品页）
  return (
    <div className={rootClass} data-intro-template="standard">
      <div className="mui-public-product mui-intro-top-grid">
        <section className="mui-public-product__media" aria-label="商品图片">
          <ProductImageBox imageUrl={props.imageUrl} title={props.title} />
        </section>

        <section className="mui-public-product__copy">
          <h1 className="mui-public-product__title">{props.title}</h1>
          <p className="mui-muted">{structured?.summary || props.description}</p>

          <div className="mui-public-product__price">
            <strong>{props.priceText}</strong>
            <span className="mui-tiny">{props.priceNote}</span>
          </div>
          <p className="mui-tiny">{props.stockText}</p>

          <ProductBuyAction cta={props.cta} />

          <ProductFactsStrip
            shippingDescription={props.shippingDescription}
            refundPolicyTitle={props.refundPolicyTitle}
            refundPolicyWindow={props.refundPolicyWindow}
          />
        </section>
      </div>

      <div className="mui-intro-body-stack">
        {structured ? (
          <>
            {structured.highlights.length > 0 ? (
              <section className="mui-panel">
                <div className="mui-panel__head">
                  <h2 className="mui-identity__title">核心卖点</h2>
                </div>
                <div className="mui-panel__body">
                  <ul className="mui-intro-highlights-list">
                    {structured.highlights.map((item, idx) => (
                      <li key={`std-hl-${idx}`}>
                        <strong>{item.title}</strong>
                        {item.body ? <p>{item.body}</p> : null}
                      </li>
                    ))}
                  </ul>
                </div>
              </section>
            ) : null}

            {structured.detailSections.length > 0 ? (
              <section className="mui-panel">
                <div className="mui-panel__head">
                  <h2 className="mui-identity__title">商品详情</h2>
                </div>
                <div className="mui-panel__body mui-intro-detail-list">
                  {structured.detailSections.map((sec, idx) => (
                    <div className="mui-intro-detail-item" key={`std-sec-${idx}`}>
                      {sec.heading ? <h3>{sec.heading}</h3> : null}
                      <p className="mui-intro-paragraph">{sec.body}</p>
                    </div>
                  ))}
                </div>
              </section>
            ) : (
              <section className="mui-panel">
                <div className="mui-panel__head">
                  <h2 className="mui-identity__title">商品信息</h2>
                </div>
                <div className="mui-panel__body">
                  <p className="mui-intro-paragraph">{props.description}</p>
                </div>
              </section>
            )}

            <UseCasesBlock useCases={structured.useCases} />
          </>
        ) : (
          <section className="mui-panel">
            <div className="mui-panel__head">
              <h2 className="mui-identity__title">商品信息</h2>
            </div>
            <div className="mui-panel__body">
              <p className="mui-intro-paragraph">{props.description}</p>
            </div>
          </section>
        )}

        <RefundPolicyPanel
          title={props.refundPolicyTitle}
          windowText={props.refundPolicyWindow}
          content={props.refundPolicyContent}
        />
      </div>
    </div>
  );
}

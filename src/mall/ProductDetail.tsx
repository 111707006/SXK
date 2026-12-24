/**
 * 一件商品的詳情。商城頁與居家訓練打開的是同一個元件（外框各自給：商城頁有「返回商城」，訓練頁是一層頁面）。
 * 怎麼買照 `purchaseOf` 分流；站內下單接上時在 `Buy` 多一種，這一頁其他地方不用動。
 */
import { SITE_DIMENSION_NAME } from '../t2/dimensionMap';
import { MALL_COPY } from './copy';
import { priceLabel, purchaseOf, type PublicProduct } from './shape';

export function PriceLine({ product, large = false }: { product: Pick<PublicProduct, 'priceFen' | 'originalPriceFen'>; large?: boolean }) {
  return (
    <span className="flex flex-wrap items-baseline gap-2">
      <span className={`font-black tabular-nums text-ledo-ink ${large ? 'text-2xl' : 'text-base'}`}>{priceLabel(product.priceFen)}</span>
      {product.originalPriceFen !== null && <s className="text-xs tabular-nums text-ledo-ink-2">{priceLabel(product.originalPriceFen)}</s>}
    </span>
  );
}

function Buy({ product }: { product: PublicProduct }) {
  const buy = purchaseOf(product);
  const frame = 'flex h-12 w-full items-center justify-center rounded-full text-[15px] font-bold';
  if (buy.kind === 'none') {
    return <button type="button" disabled className={`${frame} cursor-not-allowed bg-ledo-field text-ledo-ink-2`}>{MALL_COPY.notForSale}</button>;
  }
  const outside = !buy.href.startsWith('/');
  return (
    <div>
      <a href={buy.href} {...(outside ? { target: '_blank', rel: 'noopener noreferrer' } : {})} className={`${frame} bg-ledo-ink text-white`}>{MALL_COPY.buy}</a>
      {outside && <p className="mt-1.5 text-center text-xs text-ledo-ink-2">{MALL_COPY.buyOutside}</p>}
    </div>
  );
}

export default function ProductDetail({ product }: { product: PublicProduct }) {
  return (
    <article className="grid gap-5 text-left md:grid-cols-2 md:gap-7" data-testid="product-detail">
      <div className="aspect-square overflow-hidden rounded-3xl border border-ledo-line bg-white">
        <img src={product.imageUrl} alt={product.name} className="h-full w-full object-contain" />
      </div>
      <div className="min-w-0 space-y-4">
        <div className="space-y-2">
          <h3 className="text-xl font-black leading-snug text-ledo-ink text-balance">{product.name}</h3>
          {product.summary && <p className="text-sm leading-relaxed text-ledo-ink-2">{product.summary}</p>}
          <PriceLine product={product} large />
        </div>
        <Buy product={product} />
        {product.dimensions.length > 0 && (
          <section>
            <h4 className="text-xs font-bold text-ledo-ink">{MALL_COPY.dimensions}</h4>
            <ul className="mt-1.5 flex flex-wrap gap-1.5">
              {product.dimensions.map(d => (
                <li key={d} className="rounded-full bg-ledo-accent-soft px-2.5 py-1 text-xs font-bold text-ledo-accent-soft-ink">{SITE_DIMENSION_NAME[d]}</li>
              ))}
            </ul>
          </section>
        )}
        {product.details && (
          <section>
            <h4 className="text-xs font-bold text-ledo-ink">{MALL_COPY.details}</h4>
            <p className="mt-1.5 whitespace-pre-line text-sm leading-relaxed text-ledo-ink">{product.details}</p>
          </section>
        )}
        {product.specs.length > 0 && (
          <section>
            <h4 className="text-xs font-bold text-ledo-ink">{MALL_COPY.specs}</h4>
            <ul className="mt-1.5 divide-y divide-ledo-line rounded-2xl border border-ledo-line bg-white px-3.5">
              {product.specs.map((s, i) => <li key={`${i}-${s}`} className="py-2 text-sm text-ledo-ink">{s}</li>)}
            </ul>
          </section>
        )}
      </div>
    </article>
  );
}

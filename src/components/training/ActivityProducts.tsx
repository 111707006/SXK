/**
 * 「可能还需要的装备」（`MALL_V2`）：「要准备」下面與打卡成功頁的最底下，最多 3 件。沒有就整塊不出現。
 * 點一件開商品詳情，是堆疊上新的一頁（`product`）：按返回回到這一頁，打卡的心情與進步都還在。
 */
import { ChevronRight } from 'lucide-react';
import { MALL_COPY } from '../../mall/copy';
import { priceLabel, type PublicProduct } from '../../mall/shape';
import { useTraining } from './TrainingContext';
import { useActivityProducts } from './useActivityProducts';

export default function ActivityProducts({ id }: { id: string }) {
  const { nav } = useTraining();
  return <ProductRows products={useActivityProducts(id)} onOpen={pid => nav.openPage({ name: 'product', id: pid })} />;
}

export function ProductRows({ products, onOpen }: { products: ReadonlyArray<PublicProduct>; onOpen: (id: number) => void }) {
  if (products.length === 0) return null;
  return (
    <section aria-label={MALL_COPY.forActivity} className="mt-6 text-left" data-testid="activity-products">
      <h3 className="text-[15px] font-bold text-brand-forest">{MALL_COPY.forActivity}</h3>
      <ul className="mt-2.5 space-y-2">
        {products.map(p => {
          const photo = p.imageUrl;
          return (
            <li key={p.id}>
              <button
                type="button"
                onClick={() => onOpen(p.id)}
                className="w-full rounded-xl border border-brand-stone bg-white p-2.5 flex items-center gap-3 text-left cursor-pointer"
              >
                <img src={photo} alt="" loading="lazy" className="w-14 h-14 rounded-lg object-cover shrink-0 bg-brand-cream" />
                <span className="min-w-0 flex-1">
                  <span className="block text-[14px] font-bold text-brand-charcoal leading-snug">{p.name}</span>
                  <span className="mt-0.5 block text-[12px] text-brand-charcoal/80 tabular-nums">{priceLabel(p.priceFen)}</span>
                </span>
                <ChevronRight size={18} className="shrink-0 text-brand-charcoal/80" aria-hidden="true" />
              </button>
            </li>
          );
        })}
      </ul>
    </section>
  );
}

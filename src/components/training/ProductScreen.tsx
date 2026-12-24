/** 從訓練頁打開的商品詳情（`MALL_V2`）：內容與商城頁同一個元件，外框是堆疊的一頁，返回回到原本那一頁。 */
import { MALL_COPY } from '../../mall/copy';
import ProductDetail from '../../mall/ProductDetail';
import { useMall } from '../../mall/useMall';
import { useTraining } from './TrainingContext';
import { LightNav } from './ui';

export default function ProductScreen({ id }: { id: number }) {
  const { nav } = useTraining();
  const { products, ready } = useMall();
  const product = products.find(p => p.id === id);
  return (
    <div className="h-full bg-white flex flex-col" data-testid="training-product">
      <LightNav title={MALL_COPY.detailTitle} onBack={nav.back} />
      <div className="flex-1 overflow-y-auto training-no-scrollbar px-5 pt-3 pb-[calc(24px+env(safe-area-inset-bottom))]">
        {product ? <ProductDetail product={product} /> : <p className="py-16 text-center text-[14px] text-brand-charcoal/80">{ready ? MALL_COPY.gone : MALL_COPY.loading}</p>}
      </div>
    </div>
  );
}

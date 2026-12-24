/**
 * 商城頁（2026-12-25，`MALL_V2`）：清單 → 點一件看詳情。取代 `WearablesMall`（那一頁的付款與物流是假的，開關開著時走不到）。
 *
 * 【返回鍵】打開一件就在歷史上多推一格（保留 App 記的主畫面，`utils/viewHistory.ts`），手機按返回回到清單、停在剛才的位置，
 * 不是整個離開商城；畫面上的「返回商城」走同一條路。
 */
import { useEffect, useRef, useState } from 'react';
import { ChevronLeft } from 'lucide-react';
import { RoundArrow } from '../components/ledo/ui';
import { MALL_COPY } from './copy';
import ProductDetail, { PriceLine } from './ProductDetail';
import type { PublicProduct } from './shape';
import { useMall } from './useMall';

const STATE_KEY = 'sxkMallProduct';

/** 這一格歷史打開的是哪一件；沒有就是清單。 */
export function productOfState(state: unknown): number | null {
  const id = typeof state === 'object' && state !== null ? (state as Record<string, unknown>)[STATE_KEY] : undefined;
  return typeof id === 'number' ? id : null;
}

function useOpenProduct() {
  const [id, setId] = useState<number | null>(() => (typeof window === 'undefined' ? null : productOfState(window.history.state)));
  /** 打開詳情之前清單捲到哪裡。 */
  const listTop = useRef(0);
  useEffect(() => {
    const onPop = (e: PopStateEvent) => setId(productOfState(e.state));
    window.addEventListener('popstate', onPop);
    return () => window.removeEventListener('popstate', onPop);
  }, []);
  const first = useRef(true);
  useEffect(() => {
    if (first.current) { first.current = false; return; }
    window.scrollTo(0, id === null ? listTop.current : 0);
  }, [id]);
  const open = (next: number) => {
    listTop.current = window.scrollY;
    window.history.pushState({ ...(window.history.state ?? {}), [STATE_KEY]: next }, '');
    setId(next);
  };
  return { id, open, close: () => window.history.back() };
}

export default function MallPage() {
  const { products, ready } = useMall();
  const { id, open, close } = useOpenProduct();
  const selected = id === null ? undefined : products.find(p => p.id === id);
  return <MallView products={products} ready={ready} selected={selected} onOpen={open} onBack={close} />;
}

export function MallView({ products, ready, selected, onOpen, onBack }: {
  products: ReadonlyArray<PublicProduct>;
  ready: boolean;
  selected?: PublicProduct;
  onOpen: (id: number) => void;
  onBack: () => void;
}) {
  if (selected) {
    return (
      <div className="mx-auto max-w-5xl space-y-4 pb-20">
        <button type="button" onClick={onBack} className="flex h-10 cursor-pointer items-center gap-0.5 rounded-full border border-ledo-line bg-white pl-2 pr-3.5 text-sm font-bold text-ledo-ink">
          <ChevronLeft size={18} aria-hidden="true" />
          {MALL_COPY.back}
        </button>
        <ProductDetail product={selected} />
      </div>
    );
  }
  return (
    <div className="mx-auto max-w-5xl space-y-5 pb-20 text-left" data-testid="mall-page">
      <header className="space-y-1.5">
        <h2 className="text-[22px] font-black leading-snug text-ledo-ink">{MALL_COPY.title}</h2>
        <p className="max-w-xl text-sm leading-relaxed text-ledo-ink-2">{MALL_COPY.intro}</p>
      </header>
      {products.length === 0 ? (
        <p role="status" className="rounded-3xl border border-ledo-line bg-white p-8 text-center text-sm text-ledo-ink-2">{ready ? MALL_COPY.empty : MALL_COPY.loading}</p>
      ) : (
        <ul className="grid grid-cols-1 gap-3 sm:grid-cols-2 sm:gap-4 lg:grid-cols-3">
          {products.map(p => (
            <li key={p.id}>
              <button
                type="button"
                onClick={() => onOpen(p.id)}
                className="flex h-full w-full cursor-pointer gap-3.5 rounded-3xl border border-ledo-line bg-white p-3 text-left transition active:scale-[0.99] sm:flex-col sm:gap-3"
              >
                <span className="block h-28 w-28 shrink-0 overflow-hidden rounded-2xl bg-ledo-field sm:aspect-square sm:h-auto sm:w-full">
                  <img src={p.imageUrl} alt="" loading="lazy" className="h-full w-full object-cover" />
                </span>
                <span className="flex min-w-0 flex-1 flex-col gap-1 sm:px-1 sm:pb-1">
                  <b className="text-[15px] font-bold leading-snug text-ledo-ink">{p.name}</b>
                  {p.summary && <span className="line-clamp-2 text-xs leading-relaxed text-ledo-ink-2">{p.summary}</span>}
                  <span className="mt-auto flex items-center justify-between gap-2 pt-1">
                    <PriceLine product={p} />
                    <RoundArrow />
                  </span>
                </span>
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

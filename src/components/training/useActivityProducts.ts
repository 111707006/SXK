/**
 * 這一支活動要出現哪幾件商品（`MALL_V2`）。配對在伺服器做，這裡只拿編號，內容從 `useMall` 那一份取。
 *
 * 開關關著、或沒有任何啟用中的商品：不發請求。讀不到、逾時：當成沒有，整塊不出現，不擋訓練畫面；下次再試。
 * 詳情頁一打開就先讀，家長點「要准备」時已經有了，那一塊不會晚一步才冒出來。
 */
import { useEffect, useState } from 'react';
import { useMall } from '../../mall/useMall';
import type { PublicProduct } from '../../mall/shape';
import { fetchActivityProducts } from './trainingApi';

const cache = new Map<string, number[]>();
const loads = new Map<string, Promise<number[]>>();

function load(id: string): Promise<number[]> {
  let pending = loads.get(id);
  if (!pending) {
    pending = fetchActivityProducts(id)
      .then(ids => {
        cache.set(id, ids);
        return ids;
      })
      .finally(() => loads.delete(id));
    loads.set(id, pending);
  }
  return pending;
}

export function useActivityProducts(id: string): PublicProduct[] {
  const { on, products } = useMall();
  const [, setLoaded] = useState(0);
  const wanted = on && products.length > 0;
  useEffect(() => {
    if (!wanted || cache.has(id)) return;
    let live = true;
    load(id).then(
      () => live && setLoaded(n => n + 1),
      err => console.warn('Failed to load activity products:', err),
    );
    return () => {
      live = false;
    };
  }, [id, wanted]);
  if (!wanted) return [];
  return (cache.get(id) ?? []).flatMap(pid => products.find(p => p.id === pid) ?? []);
}

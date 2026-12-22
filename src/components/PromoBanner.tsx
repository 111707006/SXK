import { useEffect, useState } from 'react';
import { PRODUCT } from '../productConfig';
import { authFetch } from '../utils/api';
import { peekCompanySlug } from '../utils/attribution';
import { readPublicAds, type PublicAd } from '../homeMedia/shape';
import { trFor, useLang } from '../i18n/lang';

/**
 * 廣告橫幅（客戶 12/21，ADR-0024；只在篩查系統、伺服器開關 `B_HOME_MEDIA`）。
 *
 * 放兩個地方：家長登入後的評估面板底下、家長自己的報告頁（`ReportBody` 的 `adSlot`，只有 `AnalysisReport` 給）。
 * **掃碼頁、後台的只讀報告、列印都不放**（`test/promoBanner.structure.test.ts`）；外層 `print:hidden`，家長在報告頁按列印也不印。
 *
 * - 問 `GET /api/home/promos`：伺服器照帳號的歸屬（沒有就看 `?c=`）挑 —— 那家公司自己的，沒有就預設那一組。
 *   端點、檔名、這裡的 id／class 都不寫 ad／banner：擋廣告的外掛照字樣擋。
 * - 沒登入不掛（掛它的兩個地方擋）；沒有廣告、讀不到、開關關著（404）整塊不畫，不佔位置。
 * - 好幾張：5 秒換一張（同首頁輪播），底下的點可以點。
 * - 站內連結原地換頁；外面的網址另開分頁、`rel="noopener noreferrer"`。沒有連結就只是一張圖。
 * - 左上角角落固定標一個小小的「AD」（客戶 2026-12-21：縮到角落、改用 AD 字樣；字級仍守家長端最小 12px）。不記點擊。
 */
export const PROMO_INTERVAL_MS = 5000;

const SHARE_MS = 60_000;
const pending = new Map<string, { at: number; result: Promise<PublicAd[]> }>();

/** 同一個網址 60 秒內只問一次（評估面板與報告頁來回切不重打）。 */
function askPromos(url: string): Promise<PublicAd[]> {
  const hit = pending.get(url);
  if (hit && Date.now() - hit.at < SHARE_MS) return hit.result;
  const result = authFetch(url)
    .then(resp => (resp.ok ? resp.json() : null))
    .then(body => readPublicAds(body))
    .catch(() => [] as PublicAd[]);
  pending.set(url, { at: Date.now(), result });
  return result;
}

export function usePromos(): PublicAd[] {
  const [items, setItems] = useState<PublicAd[]>([]);
  useEffect(() => {
    // 只有篩查系統有。登入了沒由掛它的地方看（`App.tsx`、`AnalysisReport` 都只在登入後掛）。
    if (PRODUCT.mode !== 't1only') return;
    let alive = true;
    const slug = peekCompanySlug();
    void askPromos(slug ? `/api/home/promos?c=${encodeURIComponent(slug)}` : '/api/home/promos').then(list => {
      if (alive) setItems(list);
    });
    return () => {
      alive = false;
    };
  }, []);
  return items;
}

/** 外面的網址另開分頁；站內路徑原地換頁。 */
export function promoLinkProps(link: string | null): { href: string; target?: '_blank'; rel?: string } | null {
  if (!link) return null;
  return link.startsWith('/') ? { href: link } : { href: link, target: '_blank', rel: 'noopener noreferrer' };
}

export default function PromoBanner({ place }: { place: 'home' | 'report' }) {
  const items = usePromos();
  const tr = trFor(useLang());
  const [at, setAt] = useState(0);
  const count = items.length;

  useEffect(() => {
    if (count < 2) return;
    const timer = setInterval(() => {
      if (typeof document !== 'undefined' && document.hidden) return;
      setAt(i => (i + 1) % count);
    }, PROMO_INTERVAL_MS);
    return () => clearInterval(timer);
  }, [count]);

  if (count === 0) return null;
  const item = items[at % count];
  const link = promoLinkProps(item.link);
  const picture = (
    <>
      <img src={item.url} alt="" decoding="async" className="absolute inset-0 h-full w-full object-cover" />
      <span className="absolute left-1 top-1 rounded bg-black/35 px-1 py-px text-xs font-semibold leading-none tracking-wide text-white/90">AD</span>
    </>
  );
  const frame = 'relative block aspect-[4/1] w-full overflow-hidden rounded-2xl bg-brand-cream';
  return (
    <aside id={`promo-strip-${place}`} aria-label={tr('广告', 'Advertisement')} className={`w-full print:hidden${place === 'report' ? ' mx-auto max-w-3xl' : ''}`}>
      {link ? (
        <a {...link} className={frame}>{picture}</a>
      ) : (
        <div className={frame}>{picture}</div>
      )}
      {count > 1 && (
        <div className="mt-1.5 flex justify-center gap-1.5">
          {items.map((it, i) => (
            <button
              key={it.id}
              type="button"
              aria-label={tr(`第 ${i + 1} 张，共 ${count} 张`, `${i + 1} of ${count}`)}
              aria-current={i === at % count}
              onClick={() => setAt(i)}
              className={`h-1.5 rounded-full transition-all ${i === at % count ? 'w-4 bg-brand-forest' : 'w-1.5 bg-brand-stone'}`}
            />
          ))}
        </div>
      )}
    </aside>
  );
}

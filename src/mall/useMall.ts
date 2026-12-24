/**
 * 家長端的商城商品（`MALL_V2`）：整個分頁讀一次，商城頁、居家訓練、T1 報告、後台與掃碼的報告共用。
 *
 * - 先看 `GET /api/report-config` 的 `mallV2`：沒開（或專案 B）就停在這裡，**一個請求都不多**。
 * - 開著才讀 `GET /api/mall/products`。讀不到、逾時＝當成沒有商品（三個地方都不出現），下一個掛上來的畫面再試一次。
 */
import { useSyncExternalStore } from 'react';
import { loadReportLayout, reportLayoutSnapshot } from '../utils/reportLayout';
import { readPublicProducts, type PublicProduct } from './shape';

export interface MallState {
  /** `MALL_V2` 開著：原來的商城（付款是假的）不出現。 */
  on: boolean;
  /** 啟用中的商品，依排序。 */
  products: ReadonlyArray<PublicProduct>;
  /** 問完了（不論結果）。 */
  ready: boolean;
}

const PENDING: MallState = { on: false, products: [], ready: false };
export const MALL_TIMEOUT_MS = 5000;

let current: MallState = PENDING;
let started: Promise<void> | null = null;
const listeners = new Set<() => void>();

const set = (next: MallState) => {
  current = next;
  listeners.forEach(l => l());
};

export function loadMall(fetchImpl: typeof fetch = fetch): Promise<void> {
  if (!started) {
    started = (async () => {
      await loadReportLayout(fetchImpl);
      if (reportLayoutSnapshot().mallV2 !== true) {
        // 不記成「問過了」：設定那一次是斷線的話，`loadReportLayout` 下次會再問，這裡跟著它走（問到了就不會再發請求）。
        started = null;
        if (!current.ready || current.on) set({ on: false, products: [], ready: true });
        return;
      }
      const controller = typeof AbortController === 'function' ? new AbortController() : null;
      const timer = setTimeout(() => controller?.abort(), MALL_TIMEOUT_MS);
      try {
        const resp = await fetchImpl('/api/mall/products', controller ? { signal: controller.signal } : undefined);
        if (!resp.ok) throw new Error(`HTTP ${resp.status}`);
        set({ on: true, products: readPublicProducts(await resp.json()), ready: true });
      } catch (err) {
        console.warn('Failed to load mall products:', err);
        started = null;
        set({ on: true, products: [], ready: true });
      } finally {
        clearTimeout(timer);
      }
    })();
  }
  return started;
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  void loadMall();
  return () => { listeners.delete(listener); };
}

export function useMall(): MallState {
  return useSyncExternalStore(subscribe, mallSnapshot, mallSnapshot);
}

/**
 * T1 報告「相关产品」用哪一份（傳給 `ReportBody`）：開著＝這份清單；關著＝`null`，照舊用原來的示範清單；
 * 還沒問完＝空的，先不畫，不讓舊的那一份閃一下又換掉。
 */
export function reportProducts(mall: MallState): ReadonlyArray<PublicProduct> | null {
  return mall.ready && !mall.on ? null : mall.products;
}

/** 只給測試。 */
export function resetMallForTest() {
  current = PENDING;
  started = null;
  listeners.clear();
}
export function mallSnapshot(): MallState {
  return current;
}

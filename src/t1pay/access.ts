import { useCallback, useEffect, useState } from 'react';
import { PRODUCT } from '../productConfig';
import { authFetch } from '../utils/api';
import { DEFAULT_T1_PRICE_FEN } from './rules';

/**
 * 家長端：T1 要不要先付（`GET /api/t1/access`，只在篩查系統問）。讀不到就當作不用付 ——
 * 真正擋的是伺服器（`/api/report` 回 403 `T1_LOCKED` 時 `markLocked`），畫面不該因為一次斷線就跟人要錢。
 */
export interface T1AccessState {
  locked: boolean;
  priceFen: number;
  payReady: boolean;
  companySlug: string | null;
  /** 微信外可以用付款連結（二維碼／複製連結，`T1_PAY_LINK`）。 */
  payLink: boolean;
}

const OPEN: T1AccessState = { locked: false, priceFen: DEFAULT_T1_PRICE_FEN, payReady: false, companySlug: null, payLink: false };

export function useT1Access(authToken: string | null) {
  const [state, setState] = useState<T1AccessState>(OPEN);
  const read = useCallback(async (): Promise<T1AccessState | null> => {
    const resp = await authFetch('/api/t1/access').catch(() => null);
    const body = resp?.ok ? await resp.json().catch(() => null) : null;
    if (!body?.enabled) return null;
    return {
      locked: body.locked === true,
      priceFen: typeof body.priceFen === 'number' ? body.priceFen : DEFAULT_T1_PRICE_FEN,
      payReady: body.payReady === true,
      companySlug: typeof body.companySlug === 'string' ? body.companySlug : null,
      payLink: body.payLink === true,
    };
  }, []);

  useEffect(() => {
    // 換帳號：先清掉上一個人的狀態
    setState(OPEN);
    if (PRODUCT.mode !== 't1only' || !authToken) return;
    let alive = true;
    void read().then(next => { if (alive && next) setState(next); });
    return () => { alive = false; };
  }, [authToken, read]);

  const markUnlocked = useCallback(() => setState(s => ({ ...s, locked: false })), []);
  /** 伺服器擋下來了：先擋住，再問價錢與付不付得了（作答中途才開收費時，登入那次問到的是舊的）。 */
  const markLocked = useCallback(() => {
    setState(s => ({ ...s, locked: true }));
    void read().then(next => { if (next) setState(next); });
  }, [read]);
  /** 等付款時再問一次：不用付了回 true（呼叫端接著開始作答）；還要付就更新價錢。 */
  const refresh = useCallback(async (): Promise<boolean> => {
    const next = await read();
    if (next?.locked) setState(next);
    return next !== null && !next.locked;
  }, [read]);
  return { ...state, markUnlocked, markLocked, refresh };
}

const RESUME_KEY = 'sxk_t1_pay_resume';

/** 去微信授權、或把付款連結帶去微信之前記一下，整頁重載回來才知道要回收費頁（或付好了直接開始）。 */
export function setT1PayResume(on: boolean): void {
  try {
    if (on) sessionStorage.setItem(RESUME_KEY, '1');
    else sessionStorage.removeItem(RESUME_KEY);
  } catch { /* 存不進去：回來停在首頁，再按一次就好 */ }
}

export function takeT1PayResume(): boolean {
  try {
    const on = sessionStorage.getItem(RESUME_KEY) === '1';
    sessionStorage.removeItem(RESUME_KEY);
    return on;
  } catch {
    return false;
  }
}

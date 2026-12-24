/** 線上體適能的家長端請求（`/api/fitness/*`）與「這個站開了沒」。 */
import { authFetch } from '../utils/api';
import { PRODUCT } from '../productConfig';
import { FITNESS_MONTHS } from './pass';

export interface FitnessStatus {
  active: boolean;
  endsOn: string | null;
  daysLeft: number | null;
  plans: Array<{ months: number; priceFen: number }>;
  payAvailable: boolean;
  alipay: boolean;
}

const isDay = (v: unknown): v is string => typeof v === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(v);

/** 伺服器的回應 → 畫面要的；沒開（或形狀不對）是 null。 */
export function readFitnessStatus(body: unknown): FitnessStatus | null {
  const b = typeof body === 'object' && body !== null ? (body as Record<string, unknown>) : {};
  if (b.enabled !== true) return null;
  const plans = Array.isArray(b.plans)
    ? (b.plans as any[]).filter(p => (FITNESS_MONTHS as readonly number[]).includes(p?.months) && typeof p.priceFen === 'number' && p.priceFen > 0)
        .map(p => ({ months: p.months as number, priceFen: p.priceFen as number }))
    : [];
  const endsOn = isDay(b.endsOn) ? b.endsOn : null;
  return {
    active: b.active === true && endsOn !== null,
    endsOn,
    daysLeft: typeof b.daysLeft === 'number' ? b.daysLeft : null,
    plans,
    payAvailable: b.payAvailable === true,
    alipay: b.alipay === true,
  };
}

/** 登入的家長現在的狀態；讀不到丟錯。登入失效時 `authFetch` 已經帶去登入頁，回 `unauthenticated`。 */
export async function loadFitnessStatus(): Promise<FitnessStatus | null | 'unauthenticated'> {
  const resp = await authFetch('/api/fitness/status');
  if (resp.status === 401) return 'unauthenticated';
  if (!resp.ok) throw new Error(`HTTP ${resp.status}`);
  return readFitnessStatus(await resp.json());
}

/** 換一條一次性的網址。票據 2 分鐘有效，拿到就要導過去。失敗丟錯，訊息可以直接給家長看（可能是空的）。 */
export async function fitnessEntryLink(): Promise<string> {
  const resp = await authFetch('/api/fitness/start', { method: 'POST' });
  const body = await resp.json().catch(() => null);
  if (!resp.ok || typeof body?.url !== 'string' || !body.url.startsWith('https://')) throw new Error(typeof body?.error === 'string' ? body.error : '');
  return body.url;
}

/** 在微信裡付完問伺服器查單：最多 5 次、每次隔 1.5 秒（同訓練計劃）。 */
export async function waitFitnessPaid(outTradeNo: string, gapMs = 1500): Promise<boolean> {
  for (let i = 0; i < 5; i += 1) {
    if (i > 0) await new Promise(r => setTimeout(r, gapMs));
    const resp = await authFetch(`/api/payment/status?outTradeNo=${encodeURIComponent(outTradeNo)}`).catch(() => null);
    const body = resp?.ok ? await resp.json().catch(() => null) : null;
    if (body?.status === 'success') return true;
  }
  return false;
}

// ── 這個站開了沒：整個分頁問一次，跟登入的是誰無關（所以不帶通行證）──
let enabled = false;
let asked: Promise<void> | null = null;
const listeners = new Set<() => void>();

export const fitnessEnabled = (): boolean => enabled;

export function subscribeFitnessEnabled(listener: () => void): () => void {
  listeners.add(listener);
  return () => { listeners.delete(listener); };
}

/** 問不到就照「即将开放」畫，下一次有畫面用到時再問。專案 B 與成人篩查沒有這一支，不問。 */
export function checkFitnessEnabled(): Promise<void> {
  if (PRODUCT.mode !== 'full') return Promise.resolve();
  asked ??= fetch('/api/fitness/status')
    .then(async resp => {
      if (!resp.ok) throw new Error(`HTTP ${resp.status}`);
      const next = readFitnessStatus(await resp.json()) !== null;
      if (next === enabled) return;
      enabled = next;
      listeners.forEach(l => l());
    })
    .catch(() => { asked = null; });
  return asked;
}

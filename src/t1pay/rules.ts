/**
 * T1 篩查站收費（使用者 2026-12-30，規格 `docs/specs/t1-paywall-2026-12-30.md`，開關 `T1_PAYWALL`，只在專案 B）：純規則。
 *
 * 一個價錢（預設 ¥9.9）或一組兌換碼，付一次永久、重測不再收。開不開由全域管理員一家一家決定
 * （沒有歸屬的家長是另外一格）。畫面與伺服器共用；資料層在 `src/db/t1Pay.ts`。
 */
export const DEFAULT_T1_PRICE_FEN = 990;

/** 1 分到 ¥1000 的整數（分）。 */
export const isT1Price = (n: unknown): n is number => Number.isSafeInteger(n) && (n as number) >= 1 && (n as number) <= 100_000;

/** 後台輸入的「元」→ 分；空的＝用預設（null），看不懂或超出範圍回 undefined。不用浮點乘法，`9.9` 不會變成 989。 */
export function yuanInputToFen(raw: string): number | null | undefined {
  const s = raw.trim();
  if (s === '') return null;
  const m = /^(\d{1,4})(?:\.(\d{1,2}))?$/.exec(s);
  if (!m) return undefined;
  const fen = Number(m[1]) * 100 + Number((m[2] ?? '').padEnd(2, '0'));
  return isT1Price(fen) ? fen : undefined;
}

/** `T1_PRICE_FEN`：1 分到 ¥1000 的整數；認不得就丟錯（程序起不來），不猜。 */
export function readT1PriceFen(raw: string | undefined): number {
  if (raw === undefined || raw.trim() === '') return DEFAULT_T1_PRICE_FEN;
  const n = Number(raw);
  if (!/^\d+$/.test(raw.trim()) || !isT1Price(n)) {
    throw new Error(`T1_PRICE_FEN is not recognised: ${JSON.stringify(raw)}. Expected whole fen between 1 and 100000.`);
  }
  return n;
}

/** 怎麼解鎖的：付款、兌換碼、開收費之前就做過、我們手動開通。 */
export const T1_UNLOCK_SOURCES = ['payment', 'code', 'earlier', 'grant'] as const;
export type T1UnlockSource = (typeof T1_UNLOCK_SOURCES)[number];

export interface T1AccessFacts {
  /** 這位家長那一格（所屬公司，或「沒有歸屬」）開了收費沒。 */
  charged: boolean;
  /** `t1_unlocks` 那一列；沒有是 null。 */
  unlock: { revoked: boolean } | null;
  /** 有一筆成功的 T1 付款。解鎖那一列萬一沒寫進去（結算到一半斷線），付了錢的人照樣能做。 */
  paid: boolean;
}

/** 要不要擋。收回（退款）那一列比付款紀錄大。 */
export function isT1Locked(f: T1AccessFacts): boolean {
  if (!f.charged) return false;
  if (f.unlock) return f.unlock.revoked;
  return !f.paid;
}

/** 收費開關的那一格：公司一家一格，沒有歸屬的家長共用一格。 */
export function targetKeyOf(companyId: number | null): string {
  return companyId === null ? 'unassigned' : `c:${companyId}`;
}

export function formatYuan(fen: number): string {
  const yuan = fen / 100;
  return Number.isInteger(yuan) ? String(yuan) : yuan.toFixed(2).replace(/0$/, '');
}

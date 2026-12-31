/**
 * T1 付款連結的憑證（使用者 2026-12-31，`T1_PAY_LINK`，規格 `docs/specs/t1-paywall-2026-12-30.md` 第 11 節）。**伺服器專用**。
 *
 * 三種憑證同一個格式（AES-256-GCM：看不出內容、改一個位元就解不開），鑰匙各用各的用途字串導出，互相不能頂替，
 * 也都不是登入通行證（那一種是 `payload.sig`）：
 * - `link`：網址 `/pay#…` 後面那一段。只能「替這個帳號付 T1 這一筆」。放在 `#` 後面，不會送到伺服器、不進日誌。
 * - `state`：帶去微信授權再帶回來的那一段（會進日誌，所以不直接用 `link`）。只有授權回呼收，還要配一個有效的 code。
 * - `payer`：付款人的 openid，放在 HttpOnly cookie。付款人不一定是帳號本人，**不寫進 `wechat_openids`**，也不能登入。
 */
import crypto from 'crypto';

export const PAY_LINK_TTL_MS = 30 * 60 * 1000;
/** 過期之後還認得出是哪個帳號多久：付完才重新整理的人看到「不用再付」，不是「過期」；過期的不能再開單。 */
export const PAY_LINK_GRACE_MS = 24 * 60 * 60 * 1000;

const PURPOSE = {
  link: 'sxk:t1-pay-link:v1',
  state: 'sxk:t1-pay-state:v1',
  payer: 'sxk:t1-payer:v1',
} as const;
export type PayTokenKind = keyof typeof PURPOSE;

export interface PayToken {
  userId: number;
  /** 到期（毫秒）。三種憑證跟著同一條連結的到期時間，授權一趟不會把它延長。 */
  expiresAt: number;
  /** 只有 `payer` 有。 */
  openid?: string;
}

const IV_BYTES = 12;
const TAG_BYTES = 16;
const PLAIN = /^([0-9a-z]+)\.([0-9a-z]+)(?:\.([A-Za-z0-9_-]{1,128}))?$/;

const keyOf = (kind: PayTokenKind, secret: string) => crypto.createHmac('sha256', secret).update(PURPOSE[kind]).digest();

/** 內容寫得很短：連結要做成二維碼，字越少格子越大、越好掃。 */
export function sealPayToken(kind: PayTokenKind, token: PayToken, secret: string): string {
  const plain = [token.userId.toString(36), Math.floor(token.expiresAt / 1000).toString(36), ...(token.openid ? [token.openid] : [])].join('.');
  for (;;) {
    const iv = crypto.randomBytes(IV_BYTES);
    const cipher = crypto.createCipheriv('aes-256-gcm', keyOf(kind, secret), iv);
    const sealed = Buffer.concat([iv, cipher.update(plain, 'utf8'), cipher.final(), cipher.getAuthTag()]).toString('base64url');
    // 網址不以 `-`、`_` 結尾：聊天軟體認網址時可能把最後那一個符號漏掉
    if (/[A-Za-z0-9]$/.test(sealed)) return sealed;
  }
}

/** 鑰匙對、沒被改過、沒過期（可以寬限 `graceMs`）→ 內容；其餘一律 null，不丟例外。 */
export function openPayToken(kind: PayTokenKind, raw: unknown, secret: string, opts: { graceMs?: number; now?: number } = {}): PayToken | null {
  if (typeof raw !== 'string' || raw.length > 400 || !/^[A-Za-z0-9_-]+$/.test(raw)) return null;
  const buf = Buffer.from(raw, 'base64url');
  if (buf.toString('base64url') !== raw || buf.length <= IV_BYTES + TAG_BYTES) return null;
  let plain: string;
  try {
    const decipher = crypto.createDecipheriv('aes-256-gcm', keyOf(kind, secret), buf.subarray(0, IV_BYTES));
    decipher.setAuthTag(buf.subarray(buf.length - TAG_BYTES));
    plain = Buffer.concat([decipher.update(buf.subarray(IV_BYTES, buf.length - TAG_BYTES)), decipher.final()]).toString('utf8');
  } catch {
    return null;
  }
  const m = PLAIN.exec(plain);
  if (!m || (kind === 'payer') !== (m[3] !== undefined)) return null;
  const userId = parseInt(m[1], 36);
  const expiresAt = parseInt(m[2], 36) * 1000;
  const now = opts.now ?? Date.now();
  if (!Number.isSafeInteger(userId) || userId <= 0) return null;
  if (now >= expiresAt + (opts.graceMs ?? 0) || expiresAt - now > PAY_LINK_TTL_MS) return null;
  return { userId, expiresAt, ...(m[3] ? { openid: m[3] } : {}) };
}

// ── 付款人的 cookie ──

const COOKIE = 't1_payer';
/** 只有付款連結那幾支端點收得到這個 cookie。 */
export const PAY_LINK_API = '/api/t1/pay-link';

export function payerCookie(token: PayToken, secret: string, now: number = Date.now()): string {
  const seconds = Math.max(0, Math.floor((token.expiresAt - now) / 1000));
  return `${COOKIE}=${sealPayToken('payer', token, secret)}; Path=${PAY_LINK_API}; Max-Age=${seconds}; HttpOnly; Secure; SameSite=Lax`;
}

/** 這個瀏覽器替這個帳號付款時用的 openid；沒授權過、過期、是別的帳號的連結留下的，都是 null。 */
export function payerOpenidOf(cookieHeader: string | undefined, userId: number, secret: string): string | null {
  const raw = (cookieHeader ?? '').split(';').map(s => s.trim()).find(s => s.startsWith(`${COOKIE}=`))?.slice(COOKIE.length + 1);
  const token = openPayToken('payer', raw, secret);
  return token?.userId === userId ? token.openid! : null;
}

/** 付款頁的路徑。`back`＝剛從微信授權回來：還是沒有付款人就停下來給按鈕，不再自動跳，免得一直轉。 */
export const payPagePath = (linkToken: string, back = false) => `/pay${back ? '?back=1' : ''}#${linkToken}`;

/**
 * 同一個帳號的開單一個一個來：兩個人同時掃同一個碼，後面那個要等前面的單開好，才查得到、關得掉，
 * 不會留下兩張都付得了的單。（正式站只跑一個行程，`deploy/ecosystem.config.cjs` 的 instances: 1。）
 */
export function createUserQueue() {
  const tail = new Map<number, Promise<unknown>>();
  return <T>(userId: number, job: () => Promise<T>): Promise<T> => {
    const next = (tail.get(userId) ?? Promise.resolve()).then(job, job);
    tail.set(userId, next);
    const done = () => { if (tail.get(userId) === next) tail.delete(userId); };
    next.then(done, done);
    return next;
  };
}

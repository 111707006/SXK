/**
 * 跨站免重新登入（A → 成人篩查）的純函式：設定、碼、待同意的憑據（docs/specs/client-changes-2026-12-25-four-items.md 第 1 節）。
 * 伺服器專用（用到 node 的 crypto），前端不 import。
 *
 * 名詞：發出端＝專案 A（產生碼、兌換時交出手機號）；接收端＝成人篩查（拿碼換手機號、發自己的登入狀態）。
 * 產碼、雜湊、密鑰比對、遮手機號沿用 B→A 交接那一份（`src/handoff/core.ts`），規則一樣。
 */
import crypto from 'crypto';
import { generateHandoffCode, hashHandoffCode, maskPhone, secretMatches } from '../handoff/core';
import { HOME_PSYCH_LINKS } from '../home/homeNav';
import { SSO_LANDING_PATH, type SsoTarget } from './link';

export { maskPhone, secretMatches };
export const generateSsoCode = generateHandoffCode;
export const hashSsoCode = hashHandoffCode;

/** 碼的有效期：夠瀏覽器開一頁、伺服器問一次；短到留在歷史紀錄裡也沒用。 */
export const SSO_CODE_TTL_SEC = 120;

/** 中國大陸手機號，與登入（`server.ts` 的 `PHONE_PATTERN`）同一組規則。 */
const PHONE = /^1[3-9]\d{9}$/;

export function isSsoPhone(value: unknown): value is string {
  return typeof value === 'string' && PHONE.test(value);
}

// ── 設定 ──────────────────────────────────────────────────────────

export interface SsoSourceConfig {
  secret: string;
  /** 每一站的對外網址，碼的連結指去那裡。 */
  origins: Record<SsoTarget, string>;
}

export interface SsoTargetConfig {
  secret: string;
  /** A 的內部網址（`http://127.0.0.1:5000`）：從這裡兌換，不經公網。 */
  sourceOrigin: string;
}

const MIN_SECRET_LENGTH = 32;
/** 只在這台機器上走得到的主機名：可以是 http（本機測試、同一台主機上的兩個程序）。 */
const isLocalHost = (host: string) =>
  host === '127.0.0.1' || host === 'localhost' || host.endsWith('.localhost') || host === 'host.docker.internal';

/** 沒設密鑰＝`null`（關）；其他 `SSO_*` 卻設了＝設一半，丟錯。 */
function readSecret(env: NodeJS.ProcessEnv, others: readonly string[]): string | null {
  const secret = env.SSO_SECRET?.trim();
  if (!secret) {
    const half = others.find(name => env[name]?.trim());
    if (half) throw new Error(`设了 ${half} 却没有设 SSO_SECRET：跨站免登录要两样一起设，都不设就是关闭。`);
    return null;
  }
  if (secret.length < MIN_SECRET_LENGTH) {
    throw new Error(`SSO_SECRET 至少 ${MIN_SECRET_LENGTH} 个字元（它是两个站之间唯一的一道锁）。`);
  }
  if (secret === env.HANDOFF_SECRET?.trim()) {
    throw new Error('SSO_SECRET 不能与 HANDOFF_SECRET 相同：两条线各自一把锁，其中一把外流时另一条才不受影响。');
  }
  return secret;
}

/** 只收「協定＋主機（＋埠）」。 */
function readOrigin(name: string, value: string): string {
  let url: URL;
  try {
    url = new URL(value);
  } catch {
    throw new Error(`${name} 不是一个网址：${JSON.stringify(value)}`);
  }
  if (url.protocol !== 'https:' && !(url.protocol === 'http:' && isLocalHost(url.hostname))) {
    throw new Error(`${name} 必须是 https://（本机的 http://127.0.0.1 也可以）：${JSON.stringify(value)}`);
  }
  if (url.username || url.password || url.search || url.hash || url.pathname !== '/') {
    throw new Error(`${name} 只写协定与主机：${JSON.stringify(value)}`);
  }
  return url.origin;
}

/** 首頁「心理情绪」那兩個連結就是兩站的網址，不另外抄一份。 */
function defaultOrigin(target: SsoTarget): string {
  return new URL(HOME_PSYCH_LINKS.find(l => l.target === target)!.url).origin;
}

/** 發出端（A）。`SSO_ADHD_ORIGIN`、`SSO_PSY_ORIGIN` 選填（本機測試用），不設就是首頁連結那兩個網址。 */
export function resolveSsoSourceConfig(env: NodeJS.ProcessEnv): SsoSourceConfig | null {
  const secret = readSecret(env, ['SSO_ADHD_ORIGIN', 'SSO_PSY_ORIGIN']);
  if (!secret) return null;
  const origin = (name: string, target: SsoTarget) => {
    const raw = env[name]?.trim();
    return raw ? readOrigin(name, raw) : defaultOrigin(target);
  };
  return { secret, origins: { adhd: origin('SSO_ADHD_ORIGIN', 'adhd'), psy: origin('SSO_PSY_ORIGIN', 'psy') } };
}

/** 接收端（成人篩查）。 */
export function resolveSsoTargetConfig(env: NodeJS.ProcessEnv): SsoTargetConfig | null {
  const secret = readSecret(env, ['SSO_SOURCE_ORIGIN']);
  if (!secret) return null;
  const raw = env.SSO_SOURCE_ORIGIN?.trim();
  if (!raw) throw new Error('设了 SSO_SECRET 就要设 SSO_SOURCE_ORIGIN（家庭评估与训练平台的内部网址，例 http://127.0.0.1:5000）。');
  return { secret, sourceOrigin: readOrigin('SSO_SOURCE_ORIGIN', raw) };
}

export function ssoUrl(origin: string, code: string): string {
  return `${origin}${SSO_LANDING_PATH}#code=${code}`;
}

// ── 待同意的憑據 ──────────────────────────────────────────────────

/**
 * 這支手機在成人篩查還沒有帳號時，碼已經用掉了、但要等使用者勾了條款才能建帳號 —— 中間這一段靠 `pending`。
 *
 * AES-256-GCM（同 `src/t2/icsLink.ts`）：同時是簽章（改一個位元就解不開）與不透明（看不出手機號）。
 * 鑰匙由 `SESSION_SECRET` 加自己的用途字串導出，所以它解不開 `.ics` 連結、`.ics` 連結也冒充不了它；
 * 形狀裡沒有「.」，拿去當登入通行證（`<payload>.<sig>`）也認不得。
 */
export const SSO_PENDING_TTL_MS = 10 * 60 * 1000;

const KEY_PURPOSE = 'sxk:sso-pending:v1';
const IV_BYTES = 12;
const TAG_BYTES = 16;

function keyOf(sessionSecret: string): Buffer {
  return crypto.createHmac('sha256', sessionSecret).update(KEY_PURPOSE).digest();
}

export function createSsoPending(phone: string, sessionSecret: string, now: number = Date.now()): string {
  const iv = crypto.randomBytes(IV_BYTES);
  const cipher = crypto.createCipheriv('aes-256-gcm', keyOf(sessionSecret), iv);
  const plain = Buffer.from(JSON.stringify({ p: phone, e: now + SSO_PENDING_TTL_MS }), 'utf8');
  const body = Buffer.concat([cipher.update(plain), cipher.final()]);
  return Buffer.concat([iv, body, cipher.getAuthTag()]).toString('base64url');
}

/** 鑰匙對、沒被改過、還沒過期 → 手機號；其餘一律 `null`，不丟例外。 */
export function readSsoPending(token: unknown, sessionSecret: string, now: number = Date.now()): string | null {
  if (typeof token !== 'string' || token.length > 400 || !/^[A-Za-z0-9_-]+$/.test(token)) return null;
  const raw = Buffer.from(token, 'base64url');
  // base64url 解碼會略過多餘的尾巴；再編回去不一樣就是被改過
  if (raw.toString('base64url') !== token || raw.length <= IV_BYTES + TAG_BYTES) return null;
  try {
    const decipher = crypto.createDecipheriv('aes-256-gcm', keyOf(sessionSecret), raw.subarray(0, IV_BYTES));
    decipher.setAuthTag(raw.subarray(raw.length - TAG_BYTES));
    const plain = Buffer.concat([decipher.update(raw.subarray(IV_BYTES, raw.length - TAG_BYTES)), decipher.final()]);
    const data = JSON.parse(plain.toString('utf8'));
    if (!isSsoPhone(data?.p) || typeof data.e !== 'number' || now >= data.e) return null;
    return data.p;
  } catch {
    return null;
  }
}

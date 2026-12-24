/**
 * 線上體適能會員的伺服器設定、會員編號與跳轉網址。伺服器專用（node 的 crypto），前端不 import。
 *
 * 票據（ticket）與密鑰比對沿用交接碼那一套（`src/handoff/core.ts`：192 位元亂數、只存雜湊、常數時間比對），
 * 差別在這裡是 2 分鐘、只能用一次（`src/db/fitness.ts`）。
 */
import crypto from 'crypto';
import { FITNESS_MONTHS, type FitnessMonths } from './pass';

export interface FitnessConfig {
  /** 合作方網頁的網址；票據接在 `#ticket=` 後面。 */
  h5Url: string;
  /** 合作方伺服器打 `/partner/fitness/*` 用的密鑰。 */
  secret: string;
}

const MIN_SECRET_LENGTH = 32;

/** 只在我們自己幾台伺服器之間用的密鑰：體適能那一串要交給外面的公司，不能是同一串。 */
const INTERNAL_SECRETS = ['SESSION_SECRET', 'HANDOFF_SECRET', 'SSO_SECRET'] as const;

/** 兩個都沒設＝還沒開放（`null`）；設一半、網址不是 https、密鑰太短或與內部密鑰相同，丟錯讓程序起不來。 */
export function resolveFitnessConfig(env: NodeJS.ProcessEnv): FitnessConfig | null {
  const rawUrl = env.FITNESS_H5_URL?.trim() ?? '';
  const secret = env.FITNESS_PARTNER_SECRET?.trim() ?? '';
  if (!rawUrl && !secret) return null;
  if (!rawUrl || !secret) {
    throw new Error('FITNESS_H5_URL 与 FITNESS_PARTNER_SECRET 要一起设（缺一个，家长付了钱也进不去）。');
  }
  if (secret.length < MIN_SECRET_LENGTH) throw new Error(`FITNESS_PARTNER_SECRET 至少 ${MIN_SECRET_LENGTH} 个字元。`);
  const same = INTERNAL_SECRETS.find(name => env[name]?.trim() === secret);
  if (same) throw new Error(`FITNESS_PARTNER_SECRET 不能与 ${same} 相同：这一串要交给合作方。`);
  let url: URL;
  try {
    url = new URL(rawUrl);
  } catch {
    throw new Error(`FITNESS_H5_URL 不是一个网址：${JSON.stringify(rawUrl)}`);
  }
  if (url.protocol !== 'https:' || url.username || url.password || rawUrl.includes('#')) {
    throw new Error(`FITNESS_H5_URL 必须是 https:// 开头、不带帐号密码、不带 #（票据接在 # 后面）：${JSON.stringify(rawUrl)}`);
  }
  return { h5Url: url.href, secret };
}

export type FitnessPrices = Partial<Record<FitnessMonths, number>>;

/** `FITNESS_PRICES_FEN`（`1:9900,3:26900`，分）：月數是 1／3／6／9／12 任意幾個。沒設＝價格待定；認不得起不來。 */
export function resolveFitnessPrices(raw: string | undefined): FitnessPrices | null {
  const value = raw?.trim();
  if (!value) return null;
  const out: Partial<Record<number, number>> = {};
  for (const part of value.split(',')) {
    const m = /^\s*(\d+)\s*:\s*(\d+)\s*$/.exec(part);
    const months = Number(m?.[1]);
    const fen = Number(m?.[2]);
    if (!m || !(FITNESS_MONTHS as readonly number[]).includes(months) || out[months] !== undefined || !(fen > 0) || fen > 10_000_000) {
      throw new Error(`FITNESS_PRICES_FEN=${JSON.stringify(raw)} 认不得：写成 1:9900,3:26900（分），月数只能是 1／3／6／9／12、各一次，价钱是正整数。`);
    }
    out[months] = fen;
  }
  return out as FitnessPrices;
}

/** 給合作方看的會員編號：純亂數，跟使用者編號、手機號沒有任何換算關係。小寫十六進位：資料庫的字串比對不分大小寫。 */
export function newFitnessMemberId(): string {
  return `fm_${crypto.randomBytes(16).toString('hex')}`;
}

export const isFitnessMemberId = (value: unknown): value is string => typeof value === 'string' && /^fm_[0-9a-f]{32}$/.test(value);

/** 票據放在網址片段：不送到對方的伺服器日誌、不隨 Referer 外流。 */
export const fitnessEntryUrl = (h5Url: string, ticket: string): string => `${h5Url}#ticket=${ticket}`;

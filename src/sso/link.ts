/**
 * 跨站免重新登入（A → 成人篩查）的連結形狀：`https://<目標站>/sso#code=<碼>`。前端與伺服器共用，不 import node 的東西。
 * 碼放在網址片段：不送到伺服器、不進 nginx 日誌、不隨 Referer 外流。
 */

/** 發給哪一站：`adhd`＝adhd.arscreen.cn（注意力與執行功能）、`psy`＝psy.arscreen.cn（情緒行為）。 */
export type SsoTarget = 'adhd' | 'psy';
export const SSO_TARGETS: readonly SsoTarget[] = ['adhd', 'psy'];

export const SSO_LANDING_PATH = '/sso';

export function isSsoTarget(value: unknown): value is SsoTarget {
  return typeof value === 'string' && (SSO_TARGETS as readonly string[]).includes(value);
}

/** 24 位元組（192 位元）亂數的 base64url：32 字。 */
export function isSsoCodeShape(value: unknown): value is string {
  return typeof value === 'string' && /^[A-Za-z0-9_-]{32}$/.test(value);
}

/**
 * 成人篩查開頁時讀：不是 `/sso` 是 `null`（照一般開頁）；是 `/sso` 但碼不見了或形狀不對是 `{code: null}`
 *（一樣要把網址換掉、跟使用者說一句，不能默默停在一個奇怪的網址上）。
 */
export function readSsoLink(pathname: string, hash: string): { code: string | null } | null {
  if (pathname.replace(/\/+$/, '') !== SSO_LANDING_PATH) return null;
  const code = new URLSearchParams(hash.replace(/^#/, '')).get('code');
  return { code: isSsoCodeShape(code) ? code : null };
}

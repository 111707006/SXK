/**
 * 首頁「心理情绪」連結的點擊（專案 A，跨站免重新登入，docs/specs/client-changes-2026-12-25-four-items.md 第 1 節）。
 *
 * 換碼要等伺服器，而瀏覽器只在**點擊的當下**放行開新視窗 —— 等回來再 `window.open` 會被當成彈出視窗擋掉。
 * 所以怎麼開在點下去那一刻就決定：
 * - 一般瀏覽器：先開一個空白分頁，換到碼再把它導過去。空白分頁開不出來就什麼都不攔，`<a target="_blank">` 照舊開原網址。
 * - 微信：沒有分頁，空白頁可能停在那裡回不來；在同一頁換到碼再走（`target="_blank"` 在微信裡本來也是同一頁）。
 * 不管哪一種，換碼失敗、逾時、通行證失效都照舊開原網址，不會變成按不動。
 */
import type { MouseEvent } from 'react';
import { isWeChatBrowser } from '../components/training/device';
import { authFetch } from '../utils/api';
import type { SsoTarget } from './link';

/** 最多等這麼久：超過就照舊開原網址（多登入一次，好過一直看著空白頁）。 */
const START_TIMEOUT_MS = 4000;

export interface SsoOpenEnv {
  loggedIn: () => boolean;
  sameTab: boolean;
  /** 開一個空白分頁；被擋是 `null`。 */
  openBlank: () => Window | null;
  /** 這一頁自己走過去。 */
  assign: (url: string) => void;
  /** 換到碼的網址；任何失敗都是 `null`。 */
  start: (target: SsoTarget) => Promise<string | null>;
}

async function requestSsoUrl(target: SsoTarget): Promise<string | null> {
  const abort = new AbortController();
  const timer = setTimeout(() => abort.abort(), START_TIMEOUT_MS);
  try {
    const resp = await authFetch('/api/sso/start', { method: 'POST', body: JSON.stringify({ target }), signal: abort.signal });
    if (!resp.ok) return null;
    const url = (await resp.json())?.url;
    return typeof url === 'string' && /^https?:\/\//.test(url) ? url : null;
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

function openBlankTab(): Window | null {
  const win = window.open('about:blank', '_blank');
  if (!win) return null;
  try {
    // 不能用 `noopener` 開（那樣拿不到這個分頁）；改成開好之後切斷，對面拿不到我們這一頁。
    win.opener = null;
    win.document.title = '正在打开…';
    win.document.body.textContent = '正在打开…';
  } catch {
    // 寫不進去只是少一句字，照樣導過去。
  }
  return win;
}

const browserEnv = (): SsoOpenEnv => ({
  loggedIn: () => {
    try {
      return localStorage.getItem('senxinkang_token') !== null;
    } catch {
      return false;
    }
  },
  sameTab: isWeChatBrowser(navigator.userAgent),
  openBlank: openBlankTab,
  assign: url => window.location.assign(url),
  start: requestSsoUrl,
});

type ClickLike = Pick<MouseEvent, 'button' | 'ctrlKey' | 'metaKey' | 'shiftKey' | 'altKey' | 'preventDefault'>;

/** 不攔（交給 `<a>` 自己開原網址）回 `false`；攔下來處理完回 `true`。 */
export async function openLinkWithSso(
  event: ClickLike,
  link: { url: string; target: SsoTarget },
  env: SsoOpenEnv = browserEnv(),
): Promise<boolean> {
  // 使用者自己選了怎麼開（Ctrl＋點、中鍵）就照他的。
  if (event.button !== 0 || event.ctrlKey || event.metaKey || event.shiftKey || event.altKey) return false;
  if (!env.loggedIn()) return false;

  if (env.sameTab) {
    event.preventDefault();
    env.assign((await env.start(link.target)) ?? link.url);
    return true;
  }
  const win = env.openBlank();
  if (!win) return false;
  event.preventDefault();
  const url = (await env.start(link.target)) ?? link.url;
  // 等的時候被關掉了就算了，不再另外開一個。
  if (!win.closed) win.location.replace(url);
  return true;
}

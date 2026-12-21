/**
 * 家長端讀首頁素材（公開端點 `GET /api/home/media`，#87／#88）。整頁只問一次（開屏與輪播共用同一次），
 * 讀失敗＝沒有素材：首頁照舊是固定示範片、開屏不出現；開屏另外只等 1.5 秒（暫採），輪播讀到了才換上。
 * 只有專案 A 有首頁（`PRODUCT.features.home`）。篩查系統（B）2026-12-21 起也問（ADR-0024：評估面板與登录页的圖；
 * 伺服器開關 `B_HOME_MEDIA` 關著是 404＝沒有素材）；成人篩查不問。
 */
import { useEffect, useState } from 'react';
import { PRODUCT } from '../productConfig';
import { EMPTY_HOME_MEDIA, readPublicHomeMedia, type PublicHomeMedia } from '../homeMedia/shape';

export const HOME_MEDIA_TIMEOUT_MS = 1500;

let pending: Promise<PublicHomeMedia> | null = null;
/** 已經讀到的那一份：後來才掛上的畫面（例如從首頁走到線上家庭訓練頁，計劃大卡讀 `cards.plan`）第一次畫就有，不先閃一下內建的圖。 */
let loaded: PublicHomeMedia | null = null;

/** 這個產品會不會問素材：A（有首頁）與篩查系統。 */
export function asksHomeMedia(): boolean {
  return PRODUCT.features.home || PRODUCT.mode === 't1only';
}

/**
 * 可以由後台換掉的內建圖（評估面板的圖、登录页的圖）：設了就用那一張，沒設用內建的。
 * 還在問的時候回 `undefined`（先不畫，免得內建的圖閃一下又換掉）；不會問的產品直接是內建的圖。
 */
export function replaceableArt(media: PublicHomeMedia | null, pick: (m: PublicHomeMedia) => { url: string } | null | undefined, fallback: string): string | undefined {
  if (!asksHomeMedia()) return fallback;
  if (media === null) return undefined;
  return pick(media)?.url ?? fallback;
}

/** 整頁只問一次；不設逾時（讀失敗＝沒有素材）。 */
function fetchHomeMedia(): Promise<PublicHomeMedia> {
  if (!asksHomeMedia()) return Promise.resolve(EMPTY_HOME_MEDIA);
  if (!pending) {
    pending = fetch('/api/home/media')
      .then(resp => (resp.ok ? resp.json() : null))
      .then(body => readPublicHomeMedia(body))
      .catch(() => EMPTY_HOME_MEDIA)
      .then(media => (loaded = media));
  }
  return pending;
}

/**
 * 開屏用：1.5 秒內沒讀到就當沒有（開屏晚好幾秒才跳出來，比沒有更擾人）。
 * 輪播不走這一支（`useHomeMedia`）：網路慢時先畫固定示範片，讀到了再換成輪播（使用者 2026-10-27 在正式站看到慢的那一次整頁停在示範片）。
 */
export function loadHomeMedia(): Promise<PublicHomeMedia> {
  return Promise.race([
    fetchHomeMedia(),
    new Promise<PublicHomeMedia>(resolve => setTimeout(() => resolve(EMPTY_HOME_MEDIA), HOME_MEDIA_TIMEOUT_MS)),
  ]);
}

/** 讀到之前是 null（首頁先畫固定示範片的位置，不閃空白）；讀到了才換成輪播，多慢都等。整頁讀過一次之後，後來的畫面一開始就拿到。 */
export function useHomeMedia(): PublicHomeMedia | null {
  const [media, setMedia] = useState<PublicHomeMedia | null>(loaded);
  useEffect(() => {
    let alive = true;
    void fetchHomeMedia().then(m => {
      if (alive) setMedia(m);
    });
    return () => {
      alive = false;
    };
  }, []);
  return media;
}

/**
 * 首頁卡片的圖（11/03 第 7 頁；訓練頁計劃大卡的 `cards.plan` 不走這一支，見 `PlanHeroArt`）：後台「首页素材」設了 `card_t1`／`card_training` 就用那一張，
 * 沒設、還沒讀到、或不是這兩張卡（例如 T2 卡）用內建的圖。
 */
export function homeCardImage(media: PublicHomeMedia | null, cardId: string, fallback: string): string {
  const item = cardId === 't1' ? media?.cards.t1 : cardId === 'training' ? media?.cards.training : null;
  return item?.url ?? fallback;
}

/** 點素材：站內路徑與 https 網址都整頁換過去（SPA 只認 `/`、`/r/…`、`/handoff`，換頁由伺服器的兜底接）。 */
export function openMediaLink(link: string | null): void {
  if (!link) return;
  window.location.assign(link);
}

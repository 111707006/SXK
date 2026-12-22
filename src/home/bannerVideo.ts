/**
 * 首頁大圖的短片什麼時候才開始下載（使用者 2026-12-22：首頁太重）：先只畫封面，等頁面載完、畫面上的圖都到了才給 `src`，
 * 短片不跟文字、圖片搶頻寬。家長開了省流量或網路是 2G 就一直停在封面。
 */
import { useEffect, useState } from 'react';

/** 有圖一直載不完（壞圖、逾時）也不要永遠停在封面：最多等這麼久（暫採）。 */
export const IMAGES_WAIT_MS = 6000;

interface ConnectionInfo {
  saveData?: boolean;
  effectiveType?: string;
}

/** 這個連線要不要載短片。Safari、Firefox 沒有這個資訊（undefined）＝照載。 */
export function connectionAllowsVideo(conn: ConnectionInfo | undefined): boolean {
  if (!conn) return true;
  return conn.saveData !== true && conn.effectiveType !== 'slow-2g' && conn.effectiveType !== '2g';
}

/** 頁面載完（`load`）而且目前畫面上的圖都載完或失敗之後叫一次 `done`；回傳取消用的函式。 */
export function whenPageSettled(done: () => void, doc: Document = document, win: Window = window): () => void {
  let finished = false;
  let timer: ReturnType<typeof setTimeout> | undefined;
  const finish = () => {
    if (finished) return;
    finished = true;
    clearTimeout(timer);
    done();
  };
  const waitImages = () => {
    if (finished) return;
    const waiting = Array.from(doc.images).filter(img => !img.complete);
    if (waiting.length === 0) return finish();
    timer = setTimeout(finish, IMAGES_WAIT_MS);
    let left = waiting.length;
    const one = () => {
      left -= 1;
      if (left === 0) finish();
    };
    for (const img of waiting) {
      // load 與 error 只會來一個。
      img.addEventListener('load', one, { once: true });
      img.addEventListener('error', one, { once: true });
    }
  };
  if (doc.readyState === 'complete') waitImages();
  else win.addEventListener('load', waitImages, { once: true });
  return () => {
    finished = true;
    clearTimeout(timer);
    win.removeEventListener('load', waitImages);
  };
}

/** `enabled` 之後、頁面載完了才變成 true（之後不收回）；省流量或 2G 一直是 false。 */
export function useBannerVideoReady(enabled = true): boolean {
  const [ready, setReady] = useState(false);
  useEffect(() => {
    if (!enabled || !connectionAllowsVideo((navigator as Navigator & { connection?: ConnectionInfo }).connection)) return;
    return whenPageSettled(() => setReady(true));
  }, [enabled]);
  return ready;
}

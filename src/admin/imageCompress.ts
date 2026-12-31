/**
 * 後台上傳首頁素材之前，先在瀏覽器把圖縮小、壓成 JPEG（使用者 2026-12-31：首圖下載太慢；主機不保證有影像工具，
 * 同 `videoFrame.ts` 的理由放在瀏覽器做）。伺服器照樣擋格式與大小。
 *
 * - 寬度上限照位置（`MAX_WIDTH`）：手機 3 倍螢幕約 1170 px，再大家長也看不出來；只縮不放大。
 * - 有透明的 png 維持 png（轉 JPEG 會變黑底）；其餘一律 JPEG。
 * - 壓完沒有比較小、或瀏覽器讀不了這張圖，就用原檔。
 */
import type { HomeMediaSlot } from '../homeMedia/shape';

export const JPEG_QUALITY = 0.8;
/** 原檔可以多大：壓完才算 2 MB 上限，手機直接拍的照片（5–10 MB）也收得進來。 */
export const MAX_SOURCE_IMAGE_BYTES = 20 * 1024 * 1024;

const DEFAULT_MAX_WIDTH = 1200;
const MAX_WIDTH: Partial<Record<HomeMediaSlot, number>> = { splash: 1080, banner: 1600 };

/** 縮到寬度上限以內，比例不變；本來就不超過的原樣。 */
export function targetSize(width: number, height: number, slot: HomeMediaSlot): { width: number; height: number } {
  const max = MAX_WIDTH[slot] ?? DEFAULT_MAX_WIDTH;
  if (width <= max) return { width, height };
  return { width: max, height: Math.max(1, Math.round((height * max) / width)) };
}

/** RGBA 像素裡有沒有任何一點透明。 */
export function hasTransparency(rgba: ArrayLike<number>): boolean {
  for (let i = 3; i < rgba.length; i += 4) if (rgba[i] < 255) return true;
  return false;
}

/** 壓完比較小才用壓過的。 */
export function pickSmaller(original: Blob, compressed: Blob | null): Blob {
  return compressed && compressed.size > 0 && compressed.size < original.size ? compressed : original;
}

export function sizeText(bytes: number): string {
  return bytes >= 1024 * 1024 ? `${(bytes / 1024 / 1024).toFixed(1)} MB` : `${Math.max(1, Math.round(bytes / 1024))} KB`;
}

/** 上傳後跟後台的人說一句壓了多少；沒壓就不說。 */
export function compressionNote(original: Blob, sent: Blob): string | null {
  return sent === original ? null : `图片已自动压缩：${sizeText(original.size)} → ${sizeText(sent.size)}`;
}

/** 用 `<img>` 讀（會照手機照片的方向轉正）；讀不了回 null。 */
function decode(file: Blob): Promise<HTMLImageElement | null> {
  return new Promise(resolve => {
    const url = URL.createObjectURL(file);
    const img = new Image();
    const done = (ok: boolean) => {
      URL.revokeObjectURL(url);
      resolve(ok && img.naturalWidth > 0 ? img : null);
    };
    img.onload = () => done(true);
    img.onerror = () => done(false);
    img.src = url;
  });
}

export async function compressHomeImage(file: Blob, slot: HomeMediaSlot): Promise<Blob> {
  try {
    const img = await decode(file);
    if (!img) return file;
    const { width, height } = targetSize(img.naturalWidth, img.naturalHeight, slot);
    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext('2d');
    if (!ctx) return file;
    ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(img, 0, 0, width, height);
    const type = file.type === 'image/png' && hasTransparency(ctx.getImageData(0, 0, width, height).data) ? 'image/png' : 'image/jpeg';
    const out = await new Promise<Blob | null>(resolve => canvas.toBlob(resolve, type, JPEG_QUALITY));
    return pickSmaller(file, out);
  } catch {
    // 圖太大畫不進 canvas 之類的：用原檔，超過上限由呼叫端說。
    return file;
  }
}

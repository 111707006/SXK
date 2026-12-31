import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { compressionNote, hasTransparency, pickSmaller, sizeText, targetSize } from '../src/admin/imageCompress';

/** 後台上傳首頁素材前的自動壓縮（使用者 2026-12-31）：尺寸、挑哪一份、透明圖、說明文字。實際壓縮要瀏覽器，另外在畫面上驗。 */
describe('targetSize', () => {
  it('超過寬度上限才縮，比例不變', () => {
    expect(targetSize(1242, 2688, 'splash')).toEqual({ width: 1080, height: 2337 });
    expect(targetSize(4000, 3000, 'card_t1')).toEqual({ width: 1200, height: 900 });
    expect(targetSize(4000, 2250, 'banner')).toEqual({ width: 1600, height: 900 });
  });
  it('不放大', () => {
    expect(targetSize(640, 360, 'card_t2')).toEqual({ width: 640, height: 360 });
  });
});

describe('挑哪一份', () => {
  const big = new Blob(['x'.repeat(3000)]);
  const small = new Blob(['x'.repeat(1000)]);
  it('壓完比較小才用，不然用原檔', () => {
    expect(pickSmaller(big, small)).toBe(small);
    expect(pickSmaller(small, big)).toBe(small);
    expect(pickSmaller(big, null)).toBe(big);
    expect(pickSmaller(big, new Blob([]))).toBe(big);
  });
  it('壓了才說一句', () => {
    expect(compressionNote(big, small)).toBe('图片已自动压缩：3 KB → 1 KB');
    expect(compressionNote(big, big)).toBeNull();
    expect(sizeText(5 * 1024 * 1024)).toBe('5.0 MB');
  });
});

it('有一點透明就算透明圖', () => {
  expect(hasTransparency([1, 2, 3, 255, 4, 5, 6, 255])).toBe(false);
  expect(hasTransparency([1, 2, 3, 255, 4, 5, 6, 254])).toBe(true);
});

it('後台上傳圖片走壓縮，壓完再看 2 MB 上限', () => {
  const src = readFileSync('src/admin/panels/HomeMediaPanel.tsx', 'utf8');
  const at = src.indexOf('await compressHomeImage(file, slot)');
  expect(at).toBeGreaterThan(0);
  expect(src.indexOf('body.size > MAX_HOME_IMAGE_BYTES')).toBeGreaterThan(at);
  expect(src).toContain('adminApi.uploadHomeMedia(slot, check.kind, body)');
});

it('新增广告也走壓縮；商品圖不壓縮，照舊用 2 MB 上限', () => {
  const ad = readFileSync('src/admin/panels/NewAdDialog.tsx', 'utf8');
  const at = ad.indexOf("await compressHomeImage(file, 'ad')");
  expect(at).toBeGreaterThan(0);
  expect(ad.indexOf('body.size > MAX_HOME_IMAGE_BYTES')).toBeGreaterThan(at);
  expect(ad).toContain('createAd(adminApi, { audience, file: body, link })');
  expect(readFileSync('src/admin/panels/ProductDialog.tsx', 'utf8')).toContain("precheckHomeMediaFile(next, 'login');");
});

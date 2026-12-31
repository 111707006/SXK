import { readFileSync } from 'node:fs';
import { describe, it, expect } from 'vitest';
import type { HomeMediaItem } from '../src/homeMedia/shape';
import { imageReady, isSplashFreePath, readSplashSeen, shouldShowSplash, splashPossible, splashStill, SPLASH_SEEN_KEY, writeSplashSeen } from '../src/home/splash';

/**
 * 開屏「該不該顯示」（#88，`HOME_MEDIA`）：開關（素材讀不到就是 null）、素材、工作階段、路徑；storage 壞掉不擋家長。
 */

const splash: HomeMediaItem = { id: 1, slot: 'splash', kind: 'image', url: '/media/home/s.jpg?v=1', posterUrl: null, link: '/', sortOrder: 1, active: true, createdAt: null };
const base = { hasHome: true, pathname: '/', seen: false };

describe('shouldShowSplash', () => {
  it('有素材、沒看過、在首頁 → 顯示', () => {
    expect(shouldShowSplash({ ...base, splash })).toBe(true);
  });

  it('沒有素材（開關關著、讀失敗、逾時）→ 不', () => {
    expect(shouldShowSplash({ ...base, splash: null })).toBe(false);
  });

  it('這個分頁看過了 → 不', () => {
    expect(shouldShowSplash({ ...base, seen: true, splash })).toBe(false);
  });

  it('沒有首頁的產品（B）→ 不', () => {
    expect(shouldShowSplash({ ...base, hasHome: false, splash })).toBe(false);
  });

  it.each(['/r/abc123', '/handoff', '/admin', '/admin/x'])('路徑 %s → 不', pathname => {
    expect(shouldShowSplash({ ...base, pathname, splash })).toBe(false);
    expect(splashPossible({ ...base, pathname })).toBe(false);
  });

  it.each(['/', '/anything'])('路徑 %s 照常', pathname => {
    expect(isSplashFreePath(pathname)).toBe(false);
  });
});

describe('工作階段的記號', () => {
  it('寫了讀得回來', () => {
    const map = new Map<string, string>();
    const storage = { getItem: (k: string) => map.get(k) ?? null, setItem: (k: string, v: string) => void map.set(k, v) };
    expect(readSplashSeen(storage)).toBe(false);
    writeSplashSeen(storage);
    expect(map.get(SPLASH_SEEN_KEY)).toBe('1');
    expect(readSplashSeen(storage)).toBe(true);
  });

  it('storage 讀寫丟例外：當成沒看過、寫不進去不丟', () => {
    const broken = {
      getItem: () => { throw new Error('SecurityError'); },
      setItem: () => { throw new Error('QuotaExceeded'); },
    };
    expect(readSplashSeen(broken)).toBe(false);
    expect(() => writeSplashSeen(broken)).not.toThrow();
    expect(readSplashSeen(null)).toBe(false);
  });
});

describe('圖載好才出現（使用者 2026-12-31）', () => {
  const fake = () => ({ onload: null, onerror: null, src: '' }) as unknown as HTMLImageElement;

  it('等的是圖片本身、短片等封面、沒有封面就不等', () => {
    expect(splashStill(splash)).toBe(splash.url);
    expect(splashStill({ kind: 'video', url: '/a.mp4', posterUrl: '/a.jpg' })).toBe('/a.jpg');
    expect(splashStill({ kind: 'video', url: '/a.mp4', posterUrl: null })).toBeNull();
  });

  it('載好 → true；載不到 → false', async () => {
    const ok = fake();
    const loaded = imageReady('/a.jpg', 1000, () => ok);
    expect(ok.src).toBe('/a.jpg');
    ok.onload!(new Event('load'));
    expect(await loaded).toBe(true);
    const bad = fake();
    const failed = imageReady('/a.jpg', 1000, () => bad);
    (bad.onerror as (e: Event) => void)(new Event('error'));
    expect(await failed).toBe(false);
  });

  it('太慢、或時間已經用完 → false（不出現）', async () => {
    expect(await imageReady('/a.jpg', 20, fake)).toBe(false);
    expect(await imageReady('/a.jpg', 0, () => { throw new Error('不該再去載'); })).toBe(false);
  });

  it('畫面先等圖、再記「看過了」與開始倒數', () => {
    const src = readFileSync('src/home/SplashScreen.tsx', 'utf8');
    const wait = src.indexOf('await imageReady(');
    expect(wait).toBeGreaterThan(0);
    expect(src.indexOf('writeSplashSeen(storage)')).toBeGreaterThan(wait);
    expect(src.indexOf('setSplash(item)')).toBeGreaterThan(wait);
  });
});

describe('接線', () => {
  it('開屏只掛在家長端的 App、有首頁的產品', () => {
    expect(readFileSync('src/App.tsx', 'utf8')).toContain('{PRODUCT.features.home && <SplashScreen />}');
  });

  it('3 秒、右上角跳过、點畫面去連結', () => {
    const src = readFileSync('src/home/SplashScreen.tsx', 'utf8');
    expect(src).toContain('id="splash-skip"');
    expect(src).toContain('onClick={() => openMediaLink(splash.link)}');
    expect(readFileSync('src/home/splash.ts', 'utf8')).toContain('export const SPLASH_SECONDS = 3;');
  });
});

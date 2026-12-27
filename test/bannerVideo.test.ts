import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { connectionAllowsVideo, IMAGES_WAIT_MS, whenPageSettled } from '../src/home/bannerVideo';
import HomeCarousel from '../src/home/HomeCarousel';
import LedoHomePage from '../src/home/LedoHomePage';
import type { HomeMediaItem } from '../src/homeMedia/shape';

/** 首頁大圖的短片：先只畫封面，頁面與圖都載完才下載（使用者 2026-12-22）。 */

const video = (id: number): HomeMediaItem => ({
  id, slot: 'banner', kind: 'video', url: `/media/home/b${id}.mp4`, posterUrl: `/media/home/p${id}.jpg`, link: null, sortOrder: id, active: true, createdAt: null,
});

function fakeImage(complete: boolean) {
  return Object.assign(new EventTarget(), { complete });
}
function fakePage(readyState: string, images: ReturnType<typeof fakeImage>[]) {
  return { doc: { readyState, images } as unknown as Document, win: new EventTarget() as unknown as Window };
}

beforeEach(() => {
  vi.useFakeTimers();
});
afterEach(() => {
  vi.useRealTimers();
});

describe('第一次畫出來', () => {
  it('輪播：每一支都有封面、沒有一支有 src', () => {
    const html = renderToStaticMarkup(createElement(HomeCarousel, { items: [video(1), video(2)] }));
    expect(html.match(/<video/g)).toHaveLength(2);
    expect(html).toContain('poster="/media/home/p1.jpg"');
    expect(html).toContain('poster="/media/home/p2.jpg"');
    expect(html).not.toContain('.mp4');
  });

  it('電腦版（fill）的框比 16:9 扁，從上緣對齊，不切到人的頭；手機版不變', () => {
    const wide = renderToStaticMarkup(createElement(HomeCarousel, { items: [video(1), video(2)], fill: true }));
    expect(wide.match(/object-top/g)).toHaveLength(2);
    expect(renderToStaticMarkup(createElement(HomeCarousel, { items: [video(1)] }))).not.toContain('object-top');
  });

  it('還不知道有沒有輪播時，固定示範片只畫封面', () => {
    const html = renderToStaticMarkup(createElement(LedoHomePage, { onOpen: () => {} }));
    expect(html).toMatch(/<video[^>]*id="home-banner-video"[^>]*poster=/);
    expect(html).not.toContain('.mp4');
  });
});

describe('什麼時候開始載', () => {
  it('頁面還沒載完就等 load；載完、圖也都好了才叫，只叫一次', () => {
    const { doc, win } = fakePage('interactive', [fakeImage(true)]);
    const done = vi.fn();
    whenPageSettled(done, doc, win);
    expect(done).not.toHaveBeenCalled();
    win.dispatchEvent(new Event('load'));
    expect(done).toHaveBeenCalledTimes(1);
  });

  it('等每一張還在載的圖；載失敗的也算完', () => {
    const [a, b] = [fakeImage(false), fakeImage(false)];
    const { doc, win } = fakePage('complete', [a, b]);
    const done = vi.fn();
    whenPageSettled(done, doc, win);
    a.dispatchEvent(new Event('load'));
    expect(done).not.toHaveBeenCalled();
    b.dispatchEvent(new Event('error'));
    expect(done).toHaveBeenCalledTimes(1);
    vi.advanceTimersByTime(IMAGES_WAIT_MS * 2);
    expect(done).toHaveBeenCalledTimes(1);
  });

  it('有圖一直載不完：等到上限照樣開始', () => {
    const { doc, win } = fakePage('complete', [fakeImage(false)]);
    const done = vi.fn();
    whenPageSettled(done, doc, win);
    vi.advanceTimersByTime(IMAGES_WAIT_MS - 1);
    expect(done).not.toHaveBeenCalled();
    vi.advanceTimersByTime(1);
    expect(done).toHaveBeenCalledTimes(1);
  });

  it('離開首頁（取消）之後不再叫', () => {
    const { doc, win } = fakePage('interactive', []);
    const done = vi.fn();
    whenPageSettled(done, doc, win)();
    win.dispatchEvent(new Event('load'));
    vi.advanceTimersByTime(IMAGES_WAIT_MS * 2);
    expect(done).not.toHaveBeenCalled();
  });

  it('省流量、2G 不載；其他與沒有資訊的瀏覽器照載', () => {
    expect(connectionAllowsVideo({ saveData: true, effectiveType: '4g' })).toBe(false);
    expect(connectionAllowsVideo({ effectiveType: '2g' })).toBe(false);
    expect(connectionAllowsVideo({ effectiveType: 'slow-2g' })).toBe(false);
    expect(connectionAllowsVideo({ saveData: false, effectiveType: '3g' })).toBe(true);
    expect(connectionAllowsVideo(undefined)).toBe(true);
  });
});

import { readFileSync } from 'node:fs';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { adhdRouteVerdict } from '../src/adhd/routeGate';

/** 跨站免重新登入的畫面（docs/specs/client-changes-2026-12-25-four-items.md 第 1 節）：首頁連結、成人篩查的落地與同意頁。 */

async function renderHome(sso?: boolean) {
  vi.resetModules();
  vi.stubEnv('VITE_UI_1022', '1');
  const { default: LedoHomePage } = await import('../src/home/LedoHomePage');
  return renderToStaticMarkup(createElement(LedoHomePage, { onOpen: () => {}, ...(sso === undefined ? {} : { sso }) }));
}
afterEach(() => {
  vi.unstubAllEnvs();
  vi.resetModules();
});

describe('首頁「心理情绪」', () => {
  it('開關關著一字不變；開著只換那一句說明，連結本身（網址、新分頁）不變', async () => {
    const plain = await renderHome();
    expect(await renderHome(false)).toBe(plain);
    const on = await renderHome(true);
    expect(on).toContain('已绑定手机号的账号不用重新登录');
    expect(on).not.toContain('需要另外登录');
    expect(on.replace('在新页面打开，已绑定手机号的账号不用重新登录', '在新页面打开，需要另外登录')).toBe(plain);
  }, 60_000);

  it('App 只在登入後的首頁給 sso；沒登入那一個不給', () => {
    const app = readFileSync('src/App.tsx', 'utf8');
    expect(app).toContain("setSsoOn(body?.sso === true)");
    expect(app.match(/sso=\{ssoOn\}/g)).toHaveLength(1);
    expect(app).toContain('<LedoHomePage onOpen={openHomeTarget} wide={desktopWide} />');
  });
});

describe('成人篩查：同意頁', () => {
  it('「用 138****8000 继续」、一個沒勾的勾選、兩份條款、可以改用別的手機號', async () => {
    const { default: SsoConsent } = await import('../src/adhd/SsoConsent');
    const html = renderToStaticMarkup(createElement(SsoConsent, { phoneMasked: '138****8000', busy: false, error: null, onAccept: () => {}, onDecline: () => {} }));
    expect(html).toContain('用 138****8000 继续');
    expect(html).toMatch(/<input type="checkbox"(?![^>]*checked)[^>]*>/);
    expect(html).toContain('服务及免责条款');
    expect(html).toContain('隐私保护条款');
    expect(html).toContain('用其他手机号登录');
  }, 60_000);
});

describe('成人篩查：落地（AdhdShell）', () => {
  const shell = readFileSync('src/adhd/AdhdShell.tsx', 'utf8').replace(/\r\n/g, '\n');

  it('先把網址換成 / 再問伺服器', () => {
    const at = shell.indexOf("window.history.replaceState(null, '', '/')");
    expect(at).toBeGreaterThan(-1);
    expect(shell.indexOf('redeemSso(ssoLink.code)')).toBeGreaterThan(at);
  });

  it('換人：上一個帳號的通行證與本機草稿先清掉（同登出那一支），再記新的', () => {
    const store = shell.slice(shell.indexOf('function storeSession('), shell.indexOf('type SsoStage'));
    expect(store).toContain('if (previous && uidOf(previous) !== uidOf(token)) clearSession();');
    expect(store.indexOf('clearSession()')).toBeLessThan(store.indexOf('localStorage.setItem(USER_TOKEN_KEY'));
  });

  it('落地後從「儿少／成人」選擇頁開始，不沿用這個分頁上次選的', () => {
    expect(shell).toContain('return ssoLink ? null : readGroup();');
    expect(shell.indexOf('if (sso) {')).toBeLessThan(shell.indexOf('if (!group) return <AgeHome'));
  });

  it('/sso 這一頁放行、接收端兩支放行；發出端與 /internal/ 照舊 404', () => {
    for (const p of ['/sso', '/api/sso/redeem', '/api/sso/accept']) expect(adhdRouteVerdict(p), p).toBe('pass');
    for (const p of ['/api/sso/start', '/api/sso', '/api/sso/redeem/x', '/internal/sso/redeem']) expect(adhdRouteVerdict(p), p).toBe('not_found');
  });
});

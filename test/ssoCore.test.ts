import { describe, it, expect, vi } from 'vitest';
import {
  createSsoPending,
  generateSsoCode,
  hashSsoCode,
  readSsoPending,
  resolveSsoSourceConfig,
  resolveSsoTargetConfig,
  SSO_CODE_TTL_SEC,
  SSO_PENDING_TTL_MS,
  ssoUrl,
} from '../src/sso/core';
import { isSsoCodeShape, readSsoLink } from '../src/sso/link';
import { acceptSso, redeemSso } from '../src/sso/ssoClient';
import { openLinkWithSso, type SsoOpenEnv } from '../src/sso/openSsoLink';
import { createIcsLinkToken, readIcsLinkToken } from '../src/t2/icsLink';

/** 跨站免重新登入（A → 成人篩查）的純函式：docs/specs/client-changes-2026-12-25-four-items.md 第 1 節。 */

const SECRET = 's'.repeat(40);

describe('設定', () => {
  it('都沒設＝關（null）', () => {
    expect(resolveSsoSourceConfig({})).toBeNull();
    expect(resolveSsoTargetConfig({})).toBeNull();
    expect(resolveSsoSourceConfig({ SSO_SECRET: '  ' })).toBeNull();
  });

  it('A：網址預設就是首頁那兩個連結，可以個別覆蓋（本機測試）', () => {
    expect(resolveSsoSourceConfig({ SSO_SECRET: SECRET })).toEqual({
      secret: SECRET,
      origins: { adhd: 'https://adhd.arscreen.cn', psy: 'https://psy.arscreen.cn' },
    });
    expect(resolveSsoSourceConfig({ SSO_SECRET: SECRET, SSO_PSY_ORIGIN: 'http://psy.localhost:8081/' })!.origins).toEqual({
      adhd: 'https://adhd.arscreen.cn',
      psy: 'http://psy.localhost:8081',
    });
  });

  it('設一半、太短、跟交接用同一把，都丟錯（程序起不來）', () => {
    expect(() => resolveSsoSourceConfig({ SSO_SECRET: 'short' })).toThrow(/SSO_SECRET 至少 32/);
    expect(() => resolveSsoTargetConfig({ SSO_SECRET: 'x'.repeat(31), SSO_SOURCE_ORIGIN: 'http://127.0.0.1:5000' })).toThrow(/至少 32/);
    expect(() => resolveSsoTargetConfig({ SSO_SECRET: SECRET })).toThrow(/SSO_SOURCE_ORIGIN/);
    expect(() => resolveSsoTargetConfig({ SSO_SOURCE_ORIGIN: 'http://127.0.0.1:5000' })).toThrow(/没有设 SSO_SECRET/);
    expect(() => resolveSsoSourceConfig({ SSO_ADHD_ORIGIN: 'https://a.example' })).toThrow(/没有设 SSO_SECRET/);
    expect(() => resolveSsoSourceConfig({ SSO_SECRET: SECRET, HANDOFF_SECRET: SECRET })).toThrow(/不能与 HANDOFF_SECRET 相同/);
  });

  it('網址只收 https（或本機的 http），只寫協定與主機', () => {
    const target = (origin: string) => () => resolveSsoTargetConfig({ SSO_SECRET: SECRET, SSO_SOURCE_ORIGIN: origin });
    expect(target('http://127.0.0.1:5000')()).toEqual({ secret: SECRET, sourceOrigin: 'http://127.0.0.1:5000' });
    for (const bad of ['http://sxkscreen.com', 'https://a.example/path', 'https://a.example/?x=1', 'https://u:p@a.example', 'nope']) {
      expect(target(bad), bad).toThrow(/SSO_SOURCE_ORIGIN/);
    }
  });
});

describe('碼與連結', () => {
  it('192 位元亂數、每次不同、雜湊看不出原碼；2 分鐘', () => {
    const a = generateSsoCode();
    const b = generateSsoCode();
    expect(Buffer.from(a.code, 'base64url')).toHaveLength(24);
    expect(isSsoCodeShape(a.code)).toBe(true);
    expect(a.code).not.toBe(b.code);
    expect(a.hash).toBe(hashSsoCode(a.code));
    expect(a.hash).toMatch(/^[0-9a-f]{64}$/);
    expect(SSO_CODE_TTL_SEC).toBe(120);
  });

  it('碼放在片段；落地讀得回來', () => {
    const { code } = generateSsoCode();
    const url = new URL(ssoUrl('https://adhd.arscreen.cn', code));
    expect(url.pathname + url.search).toBe('/sso');
    expect(readSsoLink(url.pathname, url.hash)).toEqual({ code });
    expect(readSsoLink('/sso/', url.hash)).toEqual({ code });
  });

  it('別的路徑是 null；/sso 但碼壞了是 {code: null}（一樣要換掉網址、說一句）', () => {
    expect(readSsoLink('/', '#code=' + 'a'.repeat(32))).toBeNull();
    expect(readSsoLink('/ssoo', '')).toBeNull();
    expect(readSsoLink('/sso', '')).toEqual({ code: null });
    expect(readSsoLink('/sso', '#code=short')).toEqual({ code: null });
  });
});

describe('pending（等使用者勾條款的那一段）', () => {
  const PHONE = '13800138000';
  const now = 1_800_000_000_000;

  it('10 分鐘內讀得回手機號，到了就不行；看不出手機號', () => {
    const t = createSsoPending(PHONE, SECRET, now);
    expect(SSO_PENDING_TTL_MS).toBe(10 * 60 * 1000);
    expect(readSsoPending(t, SECRET, now + SSO_PENDING_TTL_MS - 1)).toBe(PHONE);
    expect(readSsoPending(t, SECRET, now + SSO_PENDING_TTL_MS)).toBeNull();
    expect(Buffer.from(t, 'base64url').toString('latin1')).not.toContain(PHONE);
  });

  it('改任何一個位元組、加長、截短、換鑰匙都不行', () => {
    const raw = Buffer.from(createSsoPending(PHONE, SECRET, now), 'base64url');
    for (let i = 0; i < raw.length; i++) {
      const bad = Buffer.from(raw);
      bad[i] ^= 1;
      expect(readSsoPending(bad.toString('base64url'), SECRET, now), `第 ${i} 個位元組`).toBeNull();
    }
    const t = raw.toString('base64url');
    expect(readSsoPending(t + 'A', SECRET, now)).toBeNull();
    expect(readSsoPending(t.slice(0, -4), SECRET, now)).toBeNull();
    expect(readSsoPending(t, 'z'.repeat(40), now)).toBeNull();
    for (const v of ['', 'abc', null, undefined, 1, {}]) expect(readSsoPending(v, SECRET, now)).toBeNull();
  });

  it('跟同一把 SESSION_SECRET 導出的 .ics 連結互相冒充不了', () => {
    expect(readSsoPending(createIcsLinkToken('7', SECRET, now), SECRET, now)).toBeNull();
    expect(readIcsLinkToken(createSsoPending(PHONE, SECRET, now), SECRET, now)).toBeNull();
  });
});

describe('首頁連結的點擊（怎麼開在點下去那一刻就決定）', () => {
  const link = { url: 'https://adhd.arscreen.cn/', target: 'adhd' as const };
  const SSO_URL = 'https://adhd.arscreen.cn/sso#code=' + 'a'.repeat(32);

  function setup(over: Partial<SsoOpenEnv> = {}, click: Record<string, unknown> = {}) {
    const calls: string[] = [];
    const win = { closed: false, location: { replace: (u: string) => calls.push(`tab:${u}`) } };
    const env: SsoOpenEnv = {
      loggedIn: () => true,
      sameTab: false,
      openBlank: () => (calls.push('blank'), win as unknown as Window),
      assign: u => calls.push(`same:${u}`),
      start: async t => (calls.push(`start:${t}`), SSO_URL),
      ...over,
    };
    const event = { button: 0, ctrlKey: false, metaKey: false, shiftKey: false, altKey: false, preventDefault: () => calls.push('prevent'), ...click };
    return { calls, win, run: () => openLinkWithSso(event as any, link, env) };
  }

  it('先開空白分頁（在等伺服器之前），換到碼再導過去', async () => {
    const t = setup();
    const done = t.run();
    // 還沒等任何東西：分頁已經開了、預設動作已經擋下
    expect(t.calls).toEqual(['blank', 'prevent', 'start:adhd']);
    expect(await done).toBe(true);
    expect(t.calls.at(-1)).toBe(`tab:${SSO_URL}`);
  });

  it('換碼失敗：同一個分頁開原網址', async () => {
    const t = setup({ start: async () => null });
    await t.run();
    expect(t.calls).toEqual(['blank', 'prevent', `tab:${link.url}`]);
  });

  it('空白分頁被擋：不攔，交給連結自己開（不換碼）', async () => {
    const t = setup({ openBlank: () => null });
    expect(await t.run()).toBe(false);
    expect(t.calls).toEqual([]);
  });

  it('沒登入、Ctrl＋點、中鍵：不攔', async () => {
    for (const t of [setup({ loggedIn: () => false }), setup({}, { ctrlKey: true }), setup({}, { metaKey: true }), setup({}, { button: 1 })]) {
      expect(await t.run()).toBe(false);
      expect(t.calls).toEqual([]);
    }
  });

  it('微信：不開分頁，同一頁走；失敗也走原網址', async () => {
    const ok = setup({ sameTab: true });
    await ok.run();
    expect(ok.calls).toEqual(['prevent', 'start:adhd', `same:${SSO_URL}`]);
    const bad = setup({ sameTab: true, start: async () => null });
    await bad.run();
    expect(bad.calls).toEqual(['prevent', `same:${link.url}`]);
  });

  it('等的時候分頁被關掉：不再另外開', async () => {
    const t = setup();
    t.win.closed = true;
    await t.run();
    expect(t.calls).toEqual(['blank', 'prevent', 'start:adhd']);
  });
});

describe('成人篩查那一端的請求結果', () => {
  const reply = (status: number, body: unknown) =>
    vi.fn(async () => new Response(typeof body === 'string' ? body : JSON.stringify(body), { status })) as unknown as typeof fetch;

  it('登入、要先同意、無效、暫時不通', async () => {
    expect(await redeemSso('c', reply(200, { success: true, token: 't.s', phone: '13800138000' }))).toEqual({ kind: 'login', token: 't.s', phone: '13800138000' });
    expect(await redeemSso('c', reply(200, { needsConsent: true, phoneMasked: '138****8000', pending: 'p' }))).toEqual({ kind: 'consent', phoneMasked: '138****8000', pending: 'p' });
    expect(await redeemSso('c', reply(410, { code: 'SSO_INVALID' }))).toEqual({ kind: 'failed' });
    expect(await redeemSso('c', reply(404, { error: 'Not found' }))).toEqual({ kind: 'failed' });
    for (const status of [429, 500, 502, 503]) expect(await redeemSso('c', reply(status, '<html>'))).toEqual({ kind: 'unavailable' });
    expect(await acceptSso('p', (async () => { throw new Error('offline'); }) as unknown as typeof fetch)).toEqual({ kind: 'unavailable' });
  });

  it('沒有碼就不問伺服器；同意那一次送 consent: true', async () => {
    const f = reply(200, {});
    expect(await redeemSso(null, f)).toEqual({ kind: 'failed' });
    expect(f).not.toHaveBeenCalled();
    await acceptSso('p', f);
    const [path, init] = (f as any).mock.calls[0];
    expect(path).toBe('/api/sso/accept');
    expect(JSON.parse(init.body)).toEqual({ pending: 'p', consent: true });
  });
});

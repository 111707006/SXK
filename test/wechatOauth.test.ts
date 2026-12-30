import { describe, it, expect } from 'vitest';
import { OAUTH_STATE_TTL_MS, buildAuthorizeUrl, callbackOrigin, loadOauthConfig, readOauthState, safeReturnPath, shortReturnPath, signOauthState } from '../src/wechatOauth';
import { buildJsapiPayMessage } from '../src/wechatPay';
import { isInWechat } from '../src/utils/wechatPayClient';

describe('服務號網頁授權的 state', () => {
  const secret = 's'.repeat(32);
  it('簽了讀得回來；過期、換了秘密、太長都讀不到', () => {
    const now = 1_700_000_000_000;
    const state = signOauthState(7, '/home', secret, now);
    expect(state.length).toBeLessThanOrEqual(128);
    expect(readOauthState(state, secret, now + 1000)).toEqual({ userId: 7, returnPath: '/home' });
    expect(readOauthState(state, secret, now + OAUTH_STATE_TTL_MS + 1)).toBeNull();
    expect(readOauthState(state, 'x'.repeat(32), now)).toBeNull();
    expect(readOauthState('a'.repeat(129), secret, now)).toBeNull();
  });

  it('太長的回去路徑不從查詢字串中間切：先丟查詢字串，路徑本身太長就回首頁', () => {
    const now = 1_700_000_000_000;
    const longQuery = `/plan?c=${'a'.repeat(30)}&view=training_plan&from=report`;
    expect(shortReturnPath(longQuery)).toBe('/plan');
    expect(shortReturnPath(`/${'p'.repeat(70)}`)).toBe('/');
    expect(shortReturnPath('/?c=abc')).toBe('/?c=abc');
    const state = signOauthState(7, longQuery, secret, now);
    expect(state.length).toBeLessThanOrEqual(128);
    expect(readOauthState(state, secret, now)).toEqual({ userId: 7, returnPath: '/plan' });
  });

  it('從微信聊天點進來的網址（多一串參數）：state 仍在 128 內、讀得回來', () => {
    const now = 1_700_000_000_000;
    for (const p of ['/?c=meizhao&from=singlemessage&isappinstalled=0', '/?c=a', `/${'p'.repeat(59)}`]) {
      const state = signOauthState(4_000_000_000, p, secret, now);
      expect(state.length, p).toBeLessThanOrEqual(128);
      expect(readOauthState(state, secret, now)?.userId, p).toBe(4_000_000_000);
    }
    expect(readOauthState(signOauthState(45, '/?c=meizhao', secret, now), secret, now)?.returnPath).toBe('/?c=meizhao');
  });

  it('回去的路徑只收站內的', () => {
    expect(safeReturnPath('/?c=abc')).toBe('/?c=abc');
    for (const bad of ['//evil.example', 'https://evil.example', '/\\evil', '', 3, null]) expect(safeReturnPath(bad)).toBe('/');
  });
});

describe('設定', () => {
  it('T1 借別的網域回呼：授權網址的 redirect_uri 用那一個；沒設照舊用自己的網域；帶參數或 http 的起不來', () => {
    const env = { WECHATPAY_APPID: 'wx1', WECHAT_MP_APPSECRET: 's', PUBLIC_BASE_URL: 'https://t1.sxkscreen.com' };
    const redirectOf = (extra: object) => new URL(buildAuthorizeUrl(loadOauthConfig({ ...env, ...extra } as any)!, 'st')).searchParams.get('redirect_uri');
    expect(redirectOf({ WECHAT_OAUTH_REDIRECT_URI: 'https://sxkscreen.com/wechat/t1-callback' })).toBe('https://sxkscreen.com/wechat/t1-callback');
    expect(redirectOf({})).toBe('https://t1.sxkscreen.com/api/wechat/oauth/callback');
    for (const bad of ['http://sxkscreen.com/a', 'https://sxkscreen.com', 'https://sxkscreen.com/a?x=1', 'sxkscreen.com/a']) {
      expect(() => redirectOf({ WECHAT_OAUTH_REDIRECT_URI: bad }), bad).toThrow(/WECHAT_OAUTH_REDIRECT_URI/);
    }
  });

  it('三樣都設才開；網址要 https 的協定＋網域', () => {
    expect(loadOauthConfig({ WECHATPAY_APPID: 'wx1' } as any)).toBeNull();
    expect(loadOauthConfig({ WECHATPAY_APPID: 'wx1', WECHAT_MP_APPSECRET: 's', PUBLIC_BASE_URL: 'https://sxkscreen.com/' } as any))
      .toEqual({ appid: 'wx1', secret: 's', publicBase: 'https://sxkscreen.com' });
    expect(() => loadOauthConfig({ WECHATPAY_APPID: 'wx1', WECHAT_MP_APPSECRET: 's', PUBLIC_BASE_URL: 'http://sxkscreen.com' } as any)).toThrow();
  });
});

describe('回呼回到原本的網域', () => {
  const cfg = { appid: 'wx1', secret: 's', publicBase: 'https://sxkscreen.com' };
  it('www 與不帶 www 都認，其他退回 PUBLIC_BASE_URL', () => {
    expect(callbackOrigin(cfg, 'https://www.sxkscreen.com')).toBe('https://www.sxkscreen.com');
    expect(callbackOrigin(cfg, 'https://sxkscreen.com')).toBe('https://sxkscreen.com');
    for (const o of ['https://evil.example', 'http://www.sxkscreen.com', 'https://www.sxkscreen.com:8443', 'https://a.sxkscreen.com', null, 'garbage']) {
      expect(callbackOrigin(cfg, o as any)).toBe('https://sxkscreen.com');
    }
  });
});

describe('JSAPI 調起支付', () => {
  it('簽名串四行、每行都以換行結尾', () => {
    expect(buildJsapiPayMessage('wx1', '1414561699', 'N', 'prepay_id=p')).toBe('wx1\n1414561699\nN\nprepay_id=p\n');
  });

  it('只認微信內建瀏覽器，企業微信不算', () => {
    expect(isInWechat('Mozilla/5.0 ... MicroMessenger/8.0.50')).toBe(true);
    expect(isInWechat('Mozilla/5.0 ... MicroMessenger/8.0.50 wxwork/4.1')).toBe(false);
    expect(isInWechat('Mozilla/5.0 Safari')).toBe(false);
  });
});

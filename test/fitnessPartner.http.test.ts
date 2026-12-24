import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { loadApp, startTestApp, type TestClient } from './helpers/httpApp';
import { bearer } from './helpers/session';
import { hashHandoffCode } from '../src/handoff/core';
import { calendarDateOf, addCalendarDays } from '../src/t2/weeks';

/** 家長端的狀態與跳轉、給合作方伺服器的兩支端點（docs/integration/fitness-partner-api.md 照這裡的行為寫）。 */
const SECRET = 'partner-secret-0123456789-abcdefgh';
const today = calendarDateOf(new Date());
const MEMBER = `fm_${'ab'.repeat(16)}`;
const EXPIRED_MEMBER = `fm_${'cd'.repeat(16)}`;

const db = vi.hoisted(() => ({
  passes: [] as any[],
  tickets: new Map<string, { userId: number; expired: boolean; used: boolean }>(),
  fail: false,
}));
vi.mock('../src/db/mysql', () => ({
  isConfigured: () => true,
  findUserById: async (id: number) => (id <= 3 ? { id, phone: `1380000000${id}`, name: '王小明的妈妈' } : null),
  hasT2Unlock: async () => false,
  listUnlockedDimensions: async () => [],
  getUserDataByUserId: async () => null,
  parseUserDataRow: () => null,
}));
vi.mock('../src/db/fitness', () => ({
  listFitnessPasses: async (userId: number) => { if (db.fail) throw new Error('db down'); return db.passes.filter(p => p.userId === userId); },
  listFitnessPassesByMember: async (memberId: string) => { if (db.fail) throw new Error('db down'); return db.passes.filter(p => p.memberId === memberId); },
  grantFitnessPass: async () => true,
  createFitnessTicket: async (userId: number, hash: string) => { db.tickets.set(hash, { userId, expired: false, used: false }); },
  // 資料庫那一句 UPDATE 的語意：沒用過、沒過期才改得到
  redeemFitnessTicket: async (hash: string) => {
    const t = db.tickets.get(hash);
    if (!t || t.used || t.expired) return null;
    t.used = true;
    return t.userId;
  },
}));

let client: TestClient;
beforeAll(async () => {
  Object.assign(process.env, { FITNESS_H5_URL: 'https://fit.example/app', FITNESS_PARTNER_SECRET: SECRET, RATE_FITNESS_PARTNER_MAX: '60' });
  delete process.env.FITNESS_PRICES_FEN;
  client = await startTestApp(await loadApp());
}, 90_000);
afterAll(async () => { await client?.close(); });
beforeEach(() => {
  db.fail = false;
  db.tickets.clear();
  db.passes = [
    { userId: 1, memberId: MEMBER, startsOn: today, endsOn: addCalendarDays(today, 29) },
    { userId: 2, memberId: EXPIRED_MEMBER, startsOn: addCalendarDays(today, -40), endsOn: addCalendarDays(today, -11) },
  ];
});

const auth = { Authorization: `Bearer ${SECRET}` };
const start = async (user = 1) => {
  const body = await (await client.postJson('/api/fitness/start', {}, bearer(user))).json();
  return String(body.url).split('#ticket=')[1];
};
const redeem = (ticket: unknown, headers: Record<string, string> = auth) => client.postJson('/partner/fitness/redeem', { ticket }, headers);

describe('家長端', () => {
  it('狀態：沒登入看得到方案、登入看得到自己的迄日；沒設價格＝沒有方案、不能付款', async () => {
    expect(await (await client.get('/api/fitness/status')).json()).toEqual({ enabled: true, active: false, endsOn: null, daysLeft: null, plans: [], payAvailable: false, alipay: false });
    expect(await (await client.get('/api/fitness/status', bearer(1))).json()).toMatchObject({ active: true, endsOn: addCalendarDays(today, 29), daysLeft: 30 });
    expect(await (await client.get('/api/fitness/status', bearer(2))).json()).toMatchObject({ active: false, endsOn: addCalendarDays(today, -11) });
  });
  it('通行證壞的：401，不當成沒登入', async () => {
    expect((await client.get('/api/fitness/status', { Authorization: 'Bearer broken' })).status).toBe(401);
  });
  it('有效會員才發票據：網址是合作方的、票據在 # 後面；每次都不一樣；資料庫只有雜湊', async () => {
    const resp = await client.postJson('/api/fitness/start', {}, bearer(1));
    expect(resp.status).toBe(200);
    expect(resp.headers.get('cache-control')).toBe('no-store');
    const body = await resp.json();
    expect(Object.keys(body)).toEqual(['url']);
    expect(body.url).toMatch(/^https:\/\/fit\.example\/app#ticket=[A-Za-z0-9_-]{32}$/);
    const ticket = body.url.split('#ticket=')[1];
    expect([...db.tickets.keys()]).toEqual([hashHandoffCode(ticket)]);
    expect(await start()).not.toBe(ticket);
  });
  it('沒登入 401；沒買、到期 403，不發票據', async () => {
    expect((await client.postJson('/api/fitness/start', {})).status).toBe(401);
    for (const user of [2, 3]) {
      const resp = await client.postJson('/api/fitness/start', {}, bearer(user));
      expect(resp.status).toBe(403);
      expect((await resp.json()).code).toBe('FITNESS_PASS_REQUIRED');
    }
    expect(db.tickets.size).toBe(0);
  });
  it('沒設價格開不了單', async () => {
    const resp = await client.postJson('/api/payment/create', { scope: 'fitness', months: 1 }, bearer(1));
    expect(resp.status).toBe(409);
    expect((await resp.json()).code).toBe('PAY_UNAVAILABLE');
  });
});

describe('合作方：兌換票據', () => {
  it('只回會員編號、有沒有效、迄日 —— 沒有手機號、姓名、我們的使用者編號', async () => {
    const resp = await redeem(await start());
    expect(resp.status).toBe(200);
    expect(resp.headers.get('cache-control')).toBe('no-store');
    const text = await resp.text();
    expect(JSON.parse(text)).toEqual({ memberId: MEMBER, active: true, endsOn: addCalendarDays(today, 29) });
    expect(text).not.toMatch(/1380000|王|userId/);
  });
  it('同一位家長每次都是同一個會員編號', async () => {
    const a = await (await redeem(await start())).json();
    const b = await (await redeem(await start())).json();
    expect(b.memberId).toBe(a.memberId);
  });
  it('兩個請求同時兌換同一張：只有一個成功', async () => {
    const ticket = await start();
    const codes = (await Promise.all([redeem(ticket), redeem(ticket), redeem(ticket)])).map(r => r.status).sort();
    expect(codes).toEqual([200, 404, 404]);
  });
  it('不存在、過期、用過、形狀不對：同一個 404、同一份內容', async () => {
    const used = await start();
    await redeem(used);
    const expired = await start();
    db.tickets.get(hashHandoffCode(expired))!.expired = true;
    const seen = new Set<string>();
    for (const t of ['A'.repeat(32), used, expired, 'x', undefined, { a: 1 }, 5]) {
      const r = await redeem(t);
      seen.add(`${r.status} ${await r.text()}`);
    }
    expect([...seen]).toEqual(['404 {"error":"not_found"}']);
  });
  it('密鑰錯、沒帶、不是 Bearer：401，票據沒有被用掉', async () => {
    const ticket = await start();
    const headers: Record<string, string>[] = [{}, { Authorization: 'Bearer wrong' }, { Authorization: SECRET }, bearer(1) as any];
    for (const h of headers) {
      const r = await redeem(ticket, h);
      expect(r.status).toBe(401);
      expect(await r.json()).toEqual({ error: 'unauthorized' });
    }
    expect((await redeem(ticket)).status).toBe(200);
  });
});

describe('合作方：查會員', () => {
  const member = (id: string, headers: Record<string, string> = auth) => client.get(`/partner/fitness/members/${id}`, headers);
  it('有效、到期都回同一個形狀', async () => {
    expect(await (await member(MEMBER)).json()).toEqual({ memberId: MEMBER, active: true, endsOn: addCalendarDays(today, 29) });
    expect(await (await member(EXPIRED_MEMBER)).json()).toEqual({ memberId: EXPIRED_MEMBER, active: false, endsOn: addCalendarDays(today, -11) });
  });
  it('不存在、形狀不對（含我們自己的使用者編號、手機號）：同一個 404', async () => {
    for (const id of [`fm_${'0'.repeat(32)}`, '1', '13800000001', 'x']) {
      const r = await member(id);
      expect(`${r.status} ${await r.text()}`).toBe('404 {"error":"not_found"}');
    }
  });
  it('密鑰錯 401，不透露會員在不在', async () => {
    expect((await member(MEMBER, {})).status).toBe(401);
    expect((await member('x', {})).status).toBe(401);
  });
  it('我們自己壞了是 500，不說成查不到（對方不能把會員當到期）', async () => {
    const err = vi.spyOn(console, 'error').mockImplementation(() => {});
    db.fail = true;
    expect((await member(MEMBER)).status).toBe(500);
    err.mockRestore();
  });
});

describe('路徑與限流', () => {
  it('/partner 底下沒有的路徑、不對的方法：JSON 的 404，不是首頁', async () => {
    for (const p of ['/partner', '/partner/', '/partner/x', '/partner/fitness/redeem']) {
      const r = await client.get(p, auth);
      expect(r.status, p).toBe(404);
      expect(await r.json()).toEqual({ error: 'not_found' });
    }
  });
  // 放最後：會把這一格用完
  it('限流自成一格：合作方超過了是 429，家長端照常', async () => {
    let last = 0;
    for (let i = 0; i < 61 && last !== 429; i += 1) last = (await client.get('/partner/fitness/members/x', auth)).status;
    expect(last).toBe(429);
    expect((await client.get('/api/fitness/status', bearer(1))).status).toBe(200);
  });
});

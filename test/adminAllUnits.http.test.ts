import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import express from 'express';
import { startTestApp, type TestClient } from './helpers/httpApp';

/**
 * 「全部單位」視野（ADR-0025）：只能列名單、手機遮碼、打開詳情先記一筆才給；寫入收窄到那位家長自己的單位；
 * 匯出與彙總照舊要先選一個單位；單位管理者、推薦人、成人篩查都選不到。
 * 資料層換成記憶體替身，範圍用正式程式碼的 `matchesListScope`。
 */
process.env.SESSION_SECRET ||= 'test-session-secret-for-all-units';

vi.mock('../src/admin/adminStore', async () => {
  const { matchesListScope } = await import('../src/admin/companyScope');
  const state = {
    parents: [] as any[], views: [] as any[], switches: [] as any[], exports: [] as any[], conditions: [] as any[],
    viewFails: false, trainingFails: false,
  };
  const admins = [
    { id: 1, email: 'god@x.com', role: 'global_admin', companyId: null, active: true },
    { id: 2, email: 'mgr@x.com', role: 'company_member', companyId: 7, active: true },
    { id: 3, email: 'ref@x.com', role: 'referrer', companyId: null, active: true, referrerId: 70, referrerActive: true },
  ] as any[];
  const seen = (condition: any) => state.parents.filter(p => matchesListScope(condition, p));
  return {
    __state: state,
    isAvailable: () => true,
    findAdminUserById: async (id: number) => admins.find(a => a.id === id) ?? null,
    listCompanies: async () => [
      { id: 7, name: '甲机构', kind: 'institution', active: true },
      { id: 9, name: '乙机构', kind: 'institution', active: true },
      { id: 8, name: '甲旧馆', kind: 'institution', active: false },
    ],
    findCompanyById: async (id: number) => (id === 7 || id === 9 ? { id, name: `#${id}`, active: true } : null),
    recordCompanySwitch: async (...args: unknown[]) => void state.switches.push(args),
    recordExport: async (e: any) => void state.exports.push(e),
    recordParentView: async (e: any) => {
      if (state.viewFails) throw new Error('admin_parent_views 写不进去');
      state.views.push(e);
    },
    findParentUnit: async (id: number, byService: boolean) => {
      const p = state.parents.find(x => x.id === id);
      if (!p) return null;
      const companyId = byService ? p.service?.companyId ?? null : p.companyId;
      const basis = byService ? { byService: true } : {};
      return companyId === null ? { kind: 'unassigned', ...basis } : { kind: 'company', companyId, ...basis };
    },
    listParents: async (condition: any) => seen(condition),
    searchParents: async (condition: any, q: any, limit: number) =>
      seen(condition)
        .filter(p => p.childName.includes(q.text) || (q.digits !== null && p.phone?.includes(q.digits)))
        .slice(0, limit)
        .map(({ id, childName, childAgeMonth, phone, companyId, service }) => ({ id, childName, childAgeMonth, phone, companyId, service })),
    listSummarySources: async () => [],
    listTrainingSources: async (condition: any) => {
      if (state.trainingFails) throw new Error('读不到');
      return seen(condition).filter(p => p.passes).map(p => ({
        userId: p.id, phone: p.phone, childName: p.childName, service: p.service, passes: p.passes,
        checkins: null, lastMood: null, period: null, lastOpenedWeek: null,
      }));
    },
    getParentDetail: async (condition: any, id: number) => {
      state.conditions.push(condition);
      return seen(condition).find(p => p.id === id) ?? null;
    },
    deleteParent: async (condition: any, id: number) => {
      state.conditions.push(condition);
      if (!seen(condition).some(p => p.id === id)) return 'not_found';
      state.parents = state.parents.filter(p => p.id !== id);
      return 'deleted';
    },
    getServiceRelation: async (condition: any, id: number) => {
      const p = seen(condition).find(x => x.id === id);
      return p ? { relation: p.service } : null;
    },
    findReferrer: async () => null,
    reassignServiceRelation: async (condition: any, input: any) => {
      state.conditions.push(condition);
      seen(condition).find(p => p.id === input.userId)!.service = input.to;
      return { ok: true, changed: true, relation: input.to };
    },
  };
});

const { createAdminRouter } = await import('../src/admin/routes');
const { signAdminToken } = await import('../src/admin/adminAuth');
const store = (await import('../src/admin/adminStore')) as any;
const { calendarDateOf } = await import('../src/t2/weeks');
const { addCalendarDays } = await import('../src/t2/weeks');

const today = calendarDateOf(new Date());
const token = (aid: number, role: any, sel: any) => `Bearer ${signAdminToken({ aid, email: 'x', role, companyId: role === 'company_member' ? 7 : null, sel })}`;
const as = (auth: string) => ({ headers: { Authorization: auth } });
const ALL = as(token(1, 'global_admin', { kind: 'all' }));
const UNIT = as(token(1, 'global_admin', { kind: 'company', companyId: 7 }));
const MEMBER = as(token(2, 'company_member', null));
const REFERRER = as(token(3, 'referrer', null));

let a: TestClient;
let b: TestClient;
let adult: TestClient;
const app = (shape: any, hooks: any) => {
  const server = express();
  server.use(express.json());
  server.use('/api/admin', createAdminRouter(shape, hooks));
  return startTestApp(server as any);
};
beforeAll(async () => {
  a = await app({ multiCompany: true, projectA: true, serviceRelations: true }, { trainingStatus: { freeAccess: false } });
  b = await app({ multiCompany: true }, {});
  adult = await app({ multiCompany: true }, { adhd: true });
});
afterAll(async () => Promise.all([a.close(), b.close(), adult.close()]));

const flagged = (n: number) => Array.from({ length: n }, (_, i) => ({ dimensionId: `d${i}`, dimensionName: `方面${i}`, status: 'delay', score: 1, maxScore: 8 }));
const parent = (over: any) => ({
  email: 'old@x.com', childAgeMonth: 40, childGender: 'girl', flaggedDimensions: [], screeningTotal: { score: 60, maxScore: 72 },
  screenedAt: new Date().toISOString(), registeredAt: null, hasBooking: false, lastInvitedAt: null, handoffUsedAt: null, handoffSource: null, ...over,
});
beforeEach(() => {
  Object.assign(store.__state, {
    views: [], switches: [], exports: [], conditions: [], viewFails: false, trainingFails: false,
    parents: [
      parent({ id: 101, childName: '甲一', phone: '13800001234', companyId: null, service: { companyId: 7, companyName: '甲机构', referrerId: 70, referrerName: '张' }, flaggedDimensions: flagged(2),
        passes: [{ startsOn: addCalendarDays(today, -10), endsOn: addCalendarDays(today, 5), months: 1, source: 'code' }] }),
      parent({ id: 102, childName: '甲二', phone: '13800005678', companyId: 9, service: { companyId: 7, companyName: '甲机构', referrerId: null, referrerName: null } }),
      parent({ id: 201, childName: '乙一', phone: '13900001234', companyId: 9, service: { companyId: 9, companyName: '乙机构', referrerId: null, referrerName: null }, flaggedDimensions: flagged(1), hasBooking: true }),
      parent({ id: 301, childName: '直属', phone: '55555', companyId: null, service: null, flaggedDimensions: flagged(1) }),
    ],
  });
});

const json = async (r: Response) => (await r.json()) as any;
const send = (client: TestClient, method: string, path: string, who: any, body?: unknown) =>
  client.request(path, { method, headers: { ...who.headers, 'Content-Type': 'application/json' }, ...(body === undefined ? {} : { body: JSON.stringify(body) }) });

describe('選「全部單位」', () => {
  it('全域管理員選得到、留一筆切換紀錄；單位管理者與推薦人 403；成人篩查 400', async () => {
    const res = await send(a, 'POST', '/api/admin/select-company', UNIT, { selection: 'all' });
    expect((await json(res)).identity.selection).toEqual({ kind: 'all' });
    expect(store.__state.switches).toEqual([[1, null, 'all', expect.anything()]]);
    for (const who of [MEMBER, REFERRER]) expect((await send(a, 'POST', '/api/admin/select-company', who, { selection: 'all' })).status).toBe(403);
    expect((await send(adult, 'POST', '/api/admin/select-company', UNIT, { selection: 'all' })).status).toBe(400);
  });
});

describe('名單', () => {
  it('看得到每一個單位的家長，手機在伺服器就遮掉、郵件不送', async () => {
    const res = await a.request('/api/admin/parents', ALL);
    const text = await res.text();
    const { parents } = JSON.parse(text);
    expect(parents.map((p: any) => p.id)).toEqual([101, 102, 201, 301]);
    expect(parents.map((p: any) => p.phone)).toEqual(['138****1234', '138****5678', '139****1234', '****']);
    expect(text).not.toMatch(/13800001234|old@x\.com/);
  });

  it('训练情况同樣遮碼，看過記一筆（範圍 all）；用整支手機搜尋照樣找得到', async () => {
    const page = await json(await a.request('/api/admin/training-status?q=13800001234', ALL));
    expect(page.rows.map((r: any) => [r.userId, r.phone])).toEqual([[101, '138****1234']]);
    expect(store.__state.exports[0]).toMatchObject({ kind: 'training_status_view', condition: { kind: 'all' } });
  });

  it('選了單一單位、單位管理者：照舊只有自己的、手機完整', async () => {
    for (const who of [UNIT, MEMBER]) {
      const { parents } = await json(await a.request('/api/admin/parents', who));
      expect(parents.map((p: any) => [p.id, p.phone])).toEqual([[101, '13800001234'], [102, '13800005678']]);
    }
  });

  it('彙總、匯出、還沒選單位：409', async () => {
    expect((await a.request('/api/admin/parent-summary', ALL)).status).toBe(409);
    expect((await send(a, 'POST', '/api/admin/parent-summary/export', ALL, {})).status).toBe(409);
    expect((await send(a, 'POST', '/api/admin/training-status/export', ALL, {})).status).toBe(409);
    expect((await a.request('/api/admin/specialists', ALL)).status).toBe(409);
    const none = as(token(1, 'global_admin', null));
    for (const path of ['/parents', '/overview', '/parents/101']) expect((await a.request(`/api/admin${path}`, none)).status, path).toBe(409);
  });
});

describe('打開一位', () => {
  it('先記一筆（誰、哪一位、當時的單位）才給完整資料；讀的是他自己單位的條件', async () => {
    const { parent: p } = await json(await a.request('/api/admin/parents/101', ALL));
    expect(p.phone).toBe('13800001234');
    expect(store.__state.views).toEqual([
      { adminUserId: 1, userId: 101, condition: { kind: 'company', companyId: 7, byService: true }, part: 'detail', requestIp: expect.anything() },
    ]);
    expect(store.__state.conditions).toEqual([{ kind: 'company', companyId: 7, byService: true }]);
  });

  it('記不下來就 500、一個字都不給', async () => {
    store.__state.viewFails = true;
    const res = await a.request('/api/admin/parents/101', ALL);
    expect(res.status).toBe(500);
    expect(await res.text()).not.toContain('13800001234');
  });

  it('不存在、編號不對都是 404、不記；選了單一單位的不記', async () => {
    for (const id of ['999', 'abc']) expect((await a.request(`/api/admin/parents/${id}`, ALL)).status).toBe(404);
    expect((await a.request('/api/admin/parents/101', UNIT)).status).toBe(200);
    expect((await a.request('/api/admin/parents/201', UNIT)).status).toBe(404);
    expect(store.__state.views).toEqual([]);
  });

  it('改派與刪除：資料層收到的是那位家長自己的單位，不是「全部」', async () => {
    expect((await send(a, 'PUT', '/api/admin/parents/201/service', ALL, { to: { companyId: 7, referrerId: null } })).status).toBe(200);
    expect((await send(a, 'DELETE', '/api/admin/parents/301', ALL)).status).toBe(200);
    expect(store.__state.conditions).toEqual([{ kind: 'company', companyId: 9, byService: true }, { kind: 'unassigned', byService: true }]);
  });

  it('篩查系統沒有服務關係：看帳號歸屬', async () => {
    await b.request('/api/admin/parents/102', ALL);
    expect(store.__state.views[0].condition).toEqual({ kind: 'company', companyId: 9 });
  });
});

describe('总览', () => {
  const todo = (o: any, key: string) => o.todos.find((t: any) => t.key === key);

  it('全部單位：需關注還沒預約、快到期、沒標注推薦人；沒有手機', async () => {
    const res = await a.request('/api/admin/overview', ALL);
    const text = await res.text();
    const { overview } = JSON.parse(text);
    expect(overview.parents).toEqual({ total: 4, capped: false, recentScreened: 4 });
    expect(todo(overview, 'contact')).toMatchObject({ count: 2, people: [{ id: 101, line: '需关注 2', companyId: 7 }, { id: 301, companyId: null }] });
    expect(todo(overview, 'expiring').people[0]).toMatchObject({ id: 101, line: '还剩 6 天' });
    expect(todo(overview, 'unassigned').count).toBe(2);
    expect(text).not.toMatch(/\d{11}|phone/);
  });

  it('單位管理者只有本單位；推薦人只有自己的、不列「還沒標注」', async () => {
    expect((await json(await a.request('/api/admin/overview', MEMBER))).overview.parents.total).toBe(2);
    const { overview } = await json(await a.request('/api/admin/overview', REFERRER));
    expect(overview.parents.total).toBe(1);
    expect(todo(overview, 'unassigned')).toBeUndefined();
  });

  it('訓練讀不到：其他照給，並說讀不到；沒有居家訓練的系統不說', async () => {
    store.__state.trainingFails = true;
    const { overview } = await json(await a.request('/api/admin/overview', ALL));
    expect(overview.trainingFailed).toBe(true);
    expect(todo(overview, 'contact').count).toBe(2);
    expect((await json(await b.request('/api/admin/overview', ALL))).overview.trainingFailed).toBe(false);
  });
});

describe('搜尋', () => {
  const search = async (who: any, q: unknown) => json(await send(a, 'POST', '/api/admin/search', who, { q }));

  it('姓名、手機片段、單位；手機一律遮碼（選了單一單位也遮）', async () => {
    const byPhone = await search(ALL, '1234');
    expect(byPhone.parents.map((p: any) => [p.id, p.phone])).toEqual([[101, '138****1234'], [201, '139****1234']]);
    expect((await search(ALL, '甲')).units).toEqual([{ id: 7, name: '甲机构', active: true }, { id: 8, name: '甲旧馆', active: false }]);
    expect((await search(UNIT, '1234')).parents).toMatchObject([{ id: 101, phone: '138****1234' }]);
  });

  it('單位管理者、推薦人：只找得到自己範圍的家長，找不到別的單位', async () => {
    for (const who of [MEMBER, REFERRER]) {
      const r = await search(who, '乙');
      expect(r).toMatchObject({ parents: [], units: [] });
    }
  });

  it('空的、太長、不是字：400；成人篩查沒有這兩支', async () => {
    for (const q of ['', '   ', 'x'.repeat(41), 5, undefined]) expect((await send(a, 'POST', '/api/admin/search', ALL, { q })).status).toBe(400);
    expect((await send(adult, 'POST', '/api/admin/search', UNIT, { q: '甲' })).status).toBe(404);
    expect((await adult.request('/api/admin/overview', UNIT)).status).toBe(404);
  });
});

import { describe, it, expect, beforeAll, afterAll, beforeEach, vi } from 'vitest';
import express from 'express';
import ExcelJS from 'exceljs';
import { startTestApp, type TestClient } from './helpers/httpApp';
import { addCalendarDays, calendarDateOf } from '../src/t2/weeks';

/**
 * 「训练情况」的端點：三種帳號各只看得到自己範圍的家長，別的單位、別的推薦人都是 404；沒開就不註冊；導出必留紀錄。
 * 直接掛 `createAdminRouter`，資料層是記憶體替身、範圍走同一個 `matchesCompanyCondition`（SQL 那一半在 adminTrainingStore.test.ts）。
 */
process.env.SESSION_SECRET ||= 'test-session-secret-for-training-status';

const state = vi.hoisted(() => ({ exports: [] as any[], exportFails: false, trainingFails: false, calls: [] as string[] }));

vi.mock('../src/admin/adminStore', async () => {
  const { matchesCompanyCondition } = await import('../src/admin/companyScope');
  const { addCalendarDays: add } = await import('../src/t2/weeks');
  const parents = [
    { id: 401, companyId: 7, referrerId: null, service: { companyId: 7, referrerId: 70 }, childName: '张的' },
    { id: 402, companyId: 7, referrerId: null, service: { companyId: 7, referrerId: 71 }, childName: '李的' },
    { id: 403, companyId: 7, referrerId: null, service: { companyId: 7, referrerId: null }, childName: '没标注' },
    { id: 404, companyId: 8, referrerId: null, service: { companyId: 8, referrerId: 80 }, childName: '别家的' },
    { id: 405, companyId: 7, referrerId: null, service: { companyId: 7, referrerId: 70 }, childName: '没开通' },
  ];
  const inScope = (c: any) => parents.filter(p => matchesCompanyCondition(c, p));
  const passes = (today: string) => [{ startsOn: add(today, -10), endsOn: add(today, 30), months: 1, source: 'code' }];
  // 沒列在這裡的函式一被呼叫就會丟錯：讀取路徑碰到任何寫入，測試會紅。
  return {
    isAvailable: () => true,
    async findAdminUserById(id: number) {
      if (id === 1) return { id, email: 'g@x.com', role: 'global_admin', companyId: null, active: true, createdAt: null };
      if (id === 2) return { id, email: 'm@x.com', role: 'company_member', companyId: 7, active: true, companyActive: true, createdAt: null };
      if (id === 3) return { id, email: 'r@x.com', role: 'referrer', companyId: null, active: true, createdAt: null, referrerId: 70, referrerActive: true };
      return null;
    },
    async listCompanies() { return []; },
    async listParents(c: any) {
      return inScope(c).map(p => ({ id: p.id, childName: p.childName }));
    },
    async listTrainingSources(c: any, today: string) {
      state.calls.push('listTrainingSources');
      if (state.trainingFails) throw new Error('表读不到');
      return inScope(c).filter(p => p.id !== 405).map(p => ({
        userId: p.id, phone: `1390000${p.id}0`, childName: p.childName, passes: passes(today),
        checkins: { total: 2, lastDate: today, weekSessions: 1, weekActivities: 1 }, lastMood: null, period: null, lastOpenedWeek: null,
      }));
    },
    async getTrainingDetailSource(c: any, id: number, today: string) {
      if (!inScope(c).some(p => p.id === id)) return null;
      return { passes: passes(today), checkins: [], period: null, weekPlan: null, reminder: null, activities: [], childSince: null };
    },
    async recordExport(entry: any) {
      if (state.exportFails) throw new Error('admin_exports 写不进去');
      state.exports.push(entry);
    },
  };
});

const { createAdminRouter } = await import('../src/admin/routes');
const { signAdminToken } = await import('../src/admin/adminAuth');

const A = { multiCompany: true, projectA: true, serviceRelations: true };
function appWith(shape: any, hooks: any) {
  const app = express();
  app.use(express.json());
  app.use('/api/admin', createAdminRouter(shape, hooks));
  return app;
}
const bearer = (claims: any) => ({ Authorization: `Bearer ${signAdminToken(claims)}` });
const GLOBAL = bearer({ aid: 1, email: 'g@x.com', role: 'global_admin', companyId: null, sel: { kind: 'company', companyId: 7 } });
const GLOBAL_NONE = bearer({ aid: 1, email: 'g@x.com', role: 'global_admin', companyId: null, sel: null });
const MEMBER = bearer({ aid: 2, email: 'm@x.com', role: 'company_member', companyId: 7, sel: null });
const REFERRER = bearer({ aid: 3, email: 'r@x.com', role: 'referrer', companyId: null, sel: null });

let on: TestClient;
let off: TestClient;
beforeAll(async () => {
  on = await startTestApp(appWith(A, { trainingStatus: { freeAccess: false } }));
  off = await startTestApp(appWith(A, {}));
});
afterAll(async () => {
  await on.close();
  await off.close();
});
beforeEach(() => {
  state.exports.length = 0;
  state.exportFails = false;
  state.trainingFails = false;
});

const overview = async (who: any, query = '') => (await (await on.get(`/api/admin/training-status${query}`, who)).json()) as any;
const ids = (page: any) => page.rows.map((r: any) => r.userId).sort();

describe('範圍', () => {
  it('總覽：單位看本單位全部、推薦人只看標注給自己的、全域看選定的單位', async () => {
    expect(ids(await overview(GLOBAL))).toEqual([401, 402, 403]);
    expect(ids(await overview(MEMBER))).toEqual([401, 402, 403]);
    expect(ids(await overview(REFERRER))).toEqual([401]);
    expect((await overview(REFERRER)).counts.all).toBe(1);
  });

  it('全域管理員沒選單位：不給', async () => {
    expect((await on.get('/api/admin/training-status', GLOBAL_NONE)).status).toBe(409);
  });

  it('單一位：別的單位、別的推薦人、還沒標注的、不存在的，都是同一個 404', async () => {
    const status = async (who: any, id: number | string) => (await on.get(`/api/admin/parents/${id}/training`, who)).status;
    expect(await status(REFERRER, 401)).toBe(200);
    for (const id of [402, 403, 404, 999]) expect(await status(REFERRER, id)).toBe(404);
    expect(await status(MEMBER, 402)).toBe(200);
    for (const id of [404, 999]) expect(await status(MEMBER, id)).toBe(404);
    expect(await status(GLOBAL, 404)).toBe(404);
    const res = await on.get('/api/admin/parents/404/training', REFERRER);
    expect(await res.json()).toEqual({ error: '找不到该家长。' });
  });

  it('沒登入 401', async () => {
    expect((await on.get('/api/admin/training-status')).status).toBe(401);
    expect((await on.get('/api/admin/parents/401/training')).status).toBe(401);
  });

  it('搜尋別家的孩子名：搜不到', async () => {
    expect((await overview(MEMBER, `?q=${encodeURIComponent('别家的')}`)).total).toBe(0);
  });
});

describe('家長列表多一欄', () => {
  it('同一次聚合拼上去；從沒開通過也沒練過的是 null', async () => {
    state.calls.length = 0;
    const { parents } = (await (await on.get('/api/admin/parents', REFERRER)).json()) as any;
    expect(parents.map(({ id, childName, training }: any) => ({ id, childName, training }))).toEqual([
      { id: 401, childName: '张的', training: { status: 'practicing', expiring: false, daysSinceCheckin: 0, daysLeft: 31 } },
      { id: 405, childName: '没开通', training: null },
    ]);
    expect(state.calls).toEqual(['listTrainingSources']);
  });

  it('訓練那幾張表讀不到：列表照給、不帶那一欄；總覽才是 500', async () => {
    state.trainingFails = true;
    const res = await on.get('/api/admin/parents', MEMBER);
    expect(res.status).toBe(200);
    expect(((await res.json()) as any).parents.every((p: any) => !('training' in p))).toBe(true);
    expect((await on.get('/api/admin/training-status', MEMBER)).status).toBe(500);
  });
});

describe('沒開（專案 B、成人篩查、TRAINING_PLAN 關著）', () => {
  it('三支都 404，列表與 /me 不多欄位', async () => {
    expect((await off.get('/api/admin/training-status', MEMBER)).status).toBe(404);
    expect((await off.get('/api/admin/parents/401/training', MEMBER)).status).toBe(404);
    expect((await off.postJson('/api/admin/training-status/export', {}, MEMBER)).status).toBe(404);
    const { parents } = (await (await off.get('/api/admin/parents', MEMBER)).json()) as any;
    expect(parents.every((p: any) => !('training' in p))).toBe(true);
    expect(((await (await off.get('/api/admin/me', MEMBER)).json()) as any).shape).toEqual(A);
    expect(((await (await on.get('/api/admin/me', MEMBER)).json()) as any).shape).toEqual({ ...A, trainingStatus: true });
  });
});

describe('紀錄與導出', () => {
  it('看總覽記一筆（推薦人除外）；搜尋的字不進紀錄；記不下來不擋畫面', async () => {
    await overview(MEMBER, '?q=13900004010&filter=practicing');
    expect(state.exports).toHaveLength(1);
    expect(state.exports[0]).toMatchObject({ kind: 'training_status_view', rowCount: 1, adminUserId: 2 });
    expect(state.exports[0].filters).not.toContain('13900004010');
    expect(state.exports[0].filters).toContain('"searched":true');
    await overview(REFERRER);
    expect(state.exports).toHaveLength(1);
    state.exportFails = true;
    expect((await on.get('/api/admin/training-status', MEMBER)).status).toBe(200);
  });

  it('導出：照範圍與篩選，留紀錄；記不下來就不給檔', async () => {
    const res = await on.postJson('/api/admin/training-status/export', { filter: 'practicing', sort: 'follow_up', q: '' }, MEMBER);
    expect(res.status).toBe(200);
    expect(decodeURIComponent(res.headers.get('content-disposition')!)).toContain(`训练情况-${calendarDateOf(new Date()).replace(/-/g, '')}.xlsx`);
    const wb = new ExcelJS.Workbook();
    await wb.xlsx.load((await res.arrayBuffer()) as any);
    const sheet = wb.worksheets[0];
    expect(sheet.rowCount).toBe(4);
    expect((sheet.getRow(1).values as any[]).slice(1)).toContain('推荐人');
    expect(sheet.getRow(2).getCell(2).value).toMatch(/^1390000/);
    expect(sheet.getRow(2).getCell(14).value).toBe(addCalendarDays(calendarDateOf(new Date()), 30));
    expect(state.exports[0]).toMatchObject({ kind: 'training_status', rowCount: 3 });

    state.exportFails = true;
    expect((await on.postJson('/api/admin/training-status/export', {}, MEMBER)).status).toBe(500);
  });

  it('推薦人不能導出', async () => {
    expect((await on.postJson('/api/admin/training-status/export', {}, REFERRER)).status).toBe(403);
    expect(state.exports).toHaveLength(0);
  });
});

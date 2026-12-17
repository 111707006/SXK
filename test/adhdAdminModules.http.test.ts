import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import ExcelJS from 'exceljs';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { startTestApp, loadApp, type TestClient } from './helpers/httpApp';
import { modulesForRequest, parseAdultModules, serializeAdultModules } from '../src/adhd/adminModules';

/**
 * 成人篩查平台的後台（2026-12-02）：後台帳號看得到哪些模組（`admin_users.adult_modules`），跟公司視野疊在一起。
 * 使用者：「他只能看得到成人 ADHD 的，還是成人心理，或者是通用的都看得到」。
 */

process.env.APP_MODE = 'adhd';

vi.mock('../src/admin/adminStore', async () => {
  const bcrypt = (await import('bcryptjs')).default;
  const hash = bcrypt.hashSync('pw-123456', 4);
  const mk = (id: number, email: string, role: 'global_admin' | 'company_member', companyId: number | null) => ({
    id, email, role, companyId, active: true, createdAt: null, passwordHash: hash,
  });
  const db = {
    admins: [mk(1, 'god@x.com', 'global_admin', null), mk(2, 'psy@x.com', 'company_member', 5), mk(3, 'all@x.com', 'company_member', 5), mk(4, 'none@x.com', 'company_member', 5)],
    /** adult_modules 原值：god 與 all 是 NULL（通用）。 */
    modules: { 1: null, 2: 'psych', 3: null, 4: '' } as Record<number, string | null>,
    rows: [
      { id: 11, module: 'adhd', companyId: 5, subjectName: '甲', conclusionStatus: 'followup', conclusionTitle: '建议安排进一步专业评估', payload: { system: 'SXK-ADHD-SCREEN' } },
      { id: 12, module: 'psych', companyId: 5, subjectName: '乙', conclusionStatus: 'priority', conclusionTitle: '重点关注', payload: null as unknown },
      { id: 13, module: 'psych', companyId: 6, subjectName: '别家', conclusionStatus: 'routine', conclusionTitle: '常规关注', payload: null as unknown },
    ],
    exports: [] as any[],
    calls: [] as any[],
  };
  const inScope = (cond: any, r: any) => cond.kind === 'company' && r.companyId === cond.companyId;
  const view = (r: any) => ({ ...r, userId: r.id, phone: null, companyName: null, createdAt: null, updatedAt: null });
  return {
    __db: db,
    isAvailable: () => true,
    async findAdminUserByEmail(email: string) {
      return db.admins.find(a => a.email === email) ?? null;
    },
    async findAdminUserById(id: number) {
      return db.admins.find(a => a.id === id) ?? null;
    },
    async getAdminAdultModules(id: number) {
      return id in db.modules ? db.modules[id] : '';
    },
    async listAdminAdultModules() {
      return db.admins.map(a => ({ adminUserId: a.id, adultModules: db.modules[a.id] ?? null }));
    },
    async setAdminAdultModules(id: number, value: string | null) {
      if (!db.admins.some(a => a.id === id)) return 0;
      db.modules[id] = value;
      return 1;
    },
    async listAdhdAssessmentsPage(cond: any, _page: number, modules: string[]) {
      db.calls.push({ fn: 'list', modules });
      const rows = db.rows.filter(r => inScope(cond, r) && modules.includes(r.module)).map(view);
      return { rows, total: rows.length, page: 1, pageSize: 100 };
    },
    async getAdhdAssessmentPayload(cond: any, id: number, modules: string[]) {
      const r = db.rows.find(x => x.id === id && inScope(cond, x) && modules.includes(x.module));
      return r ? { payload: r.payload, module: r.module } : null;
    },
    async listAdhdAssessmentsForExport(cond: any, module: string) {
      return db.rows.filter(r => inScope(cond, r) && r.module === module).map(view);
    },
    async recordExport(entry: any) {
      db.exports.push(entry);
    },
  };
});

let client: TestClient;
let db: any;
const tokens: Record<string, string> = {};
const h = (who: string) => ({ Authorization: `Bearer ${tokens[who]}` });

beforeAll(async () => {
  client = await startTestApp(await loadApp());
  db = ((await import('../src/admin/adminStore')) as any).__db;
  db.rows[1].payload = JSON.parse(readFileSync(join(__dirname, 'fixtures/psychPayload.json'), 'utf8'));
  for (const who of ['god', 'psy', 'all', 'none']) {
    const resp = await client.postJson('/api/admin/login', { email: `${who}@x.com`, password: 'pw-123456' });
    tokens[who] = (await resp.json()).token;
  }
});

afterAll(async () => {
  await client.close();
});

beforeEach(() => {
  db.modules[2] = 'psych';
  db.modules[3] = null;
  db.exports.length = 0;
});

describe('後台帳號看得到的模組', () => {
  it('只開心理的帳號：列表只有心理、自家機構那一筆', async () => {
    const res = await client.get('/api/admin/adhd/assessments', h('psy'));
    expect(res.status).toBe(200);
    expect((await res.json()).rows.map((r: any) => r.id)).toEqual([12]);
    expect((await (await client.get('/api/admin/adhd/modules', h('psy'))).json()).modules).toEqual(['psych']);
  });

  it('通用帳號：兩個模組都看得到；指定模組就只看那一個', async () => {
    expect((await (await client.get('/api/admin/adhd/assessments', h('all'))).json()).rows.map((r: any) => r.id)).toEqual([11, 12]);
    expect((await (await client.get('/api/admin/adhd/assessments?module=adhd', h('all'))).json()).rows.map((r: any) => r.id)).toEqual([11]);
  });

  it('指定一個看不到的模組：空的，不會變成「全部」', async () => {
    const res = await client.get('/api/admin/adhd/assessments?module=adhd', h('psy'));
    expect((await res.json()).rows).toEqual([]);
  });

  it('一個都沒開：列表是空的', async () => {
    expect((await (await client.get('/api/admin/adhd/assessments', h('none'))).json()).rows).toEqual([]);
  });

  it('看不到的模組的那一筆：404（與不在視野裡一樣）', async () => {
    expect((await client.get('/api/admin/adhd/assessments/11', h('psy'))).status).toBe(404);
    const ok = await client.get('/api/admin/adhd/assessments/12', h('psy'));
    expect(ok.status).toBe(200);
    expect((await ok.json()).module).toBe('psych');
  });

  it('導出：只導看得到的模組；心理的欄位是七個方面', async () => {
    expect((await client.postJson('/api/admin/adhd/assessments/export', { module: 'adhd' }, h('psy'))).status).toBe(403);
    expect(db.exports).toHaveLength(0);
    const res = await client.postJson('/api/admin/adhd/assessments/export', { module: 'psych' }, h('psy'));
    expect(res.status).toBe(200);
    expect(db.exports[0]).toMatchObject({ kind: 'adhd_assessments', rowCount: 1, filters: '{"module":"psych"}' });
    const wb = new ExcelJS.Workbook();
    await wb.xlsx.load(Buffer.from(await res.arrayBuffer()) as any);
    const sheet = wb.worksheets[0];
    expect(sheet.name).toBe('情绪行为筛查');
    const header = (sheet.getRow(1).values as any[]).slice(1);
    expect(header).toContain('情绪状态（/20）');
    const row = (sheet.getRow(2).values as any[]).slice(1);
    expect(row[0]).toBe('乙');
    expect(row).toContain('进一步关注');
    expect(row).toContain(70);
  });

  it('權限改了立刻生效（每一次請求回查）', async () => {
    db.modules[2] = 'adhd';
    expect((await (await client.get('/api/admin/adhd/assessments', h('psy'))).json()).rows.map((r: any) => r.id)).toEqual([11]);
  });
});

describe('全域管理員設定每個帳號的模組', () => {
  it('公司帳號叫不到', async () => {
    expect((await client.get('/api/admin/adhd/admin-modules', h('psy'))).status).toBe(403);
    expect((await client.request('/api/admin/adhd/admin-users/2/modules', { method: 'PUT', headers: { ...h('psy'), 'Content-Type': 'application/json' }, body: '{"all":true}' })).status).toBe(403);
  });

  it('列出每個帳號；設成只看 ADHD、設成通用', async () => {
    const list = await (await client.get('/api/admin/adhd/admin-modules', h('god'))).json();
    expect(list.modules).toEqual(['adhd', 'psych', 'child', 'psych_child']);
    expect(list.accounts.find((a: any) => a.adminUserId === 2)).toEqual({ adminUserId: 2, all: false, modules: ['psych'] });

    const put = (body: unknown) =>
      client.request('/api/admin/adhd/admin-users/2/modules', { method: 'PUT', headers: { ...h('god'), 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
    expect((await put({ modules: ['adhd'] })).status).toBe(200);
    expect(db.modules[2]).toBe('adhd');
    expect((await put({ all: true })).status).toBe(200);
    expect(db.modules[2]).toBeNull();
    // 取消「通用」那一下畫面送的是全部模組：要照勾的存，不能又變回通用。
    const full = await put({ modules: ['adhd', 'psych', 'child', 'psych_child'] });
    expect(await full.json()).toEqual({ ok: true, all: false, modules: ['adhd', 'psych', 'child', 'psych_child'] });
    expect(db.modules[2]).toBe('adhd,psych,child,psych_child');
    expect((await put({ modules: [] })).status).toBe(200);
    expect(db.modules[2]).toBe('');
    expect((await put({ modules: ['sleep'] })).status).toBe(400);
    expect((await client.request('/api/admin/adhd/admin-users/99/modules', { method: 'PUT', headers: { ...h('god'), 'Content-Type': 'application/json' }, body: '{"all":true}' })).status).toBe(404);
  });
});

describe('adminModules 純函式', () => {
  it('NULL＝全部；認不得的值略過、不會變成全部；空字串＝一個都不看', () => {
    expect(parseAdultModules(null)).toEqual(['adhd', 'psych', 'child', 'psych_child']);
    expect(parseAdultModules('psych,sleep')).toEqual(['psych']);
    expect(parseAdultModules('sleep')).toEqual([]);
    expect(parseAdultModules('')).toEqual([]);
  });

  it('剛好全部存成 NULL（以後新加的模組通用帳號也看得到）；認不得的值不收', () => {
    expect(serializeAdultModules(['psych', 'adhd'])).toBe('adhd,psych');
    // 全部勾滿也照勾的存，不變回通用（2026-12-13：不然後台取消「通用」永遠存回通用，權限改不掉）。
    expect(serializeAdultModules(['child', 'psych', 'adhd'])).toBe('adhd,psych,child');
    expect(parseAdultModules('adhd,psych,child')).toEqual(['adhd', 'psych', 'child']);
    expect(serializeAdultModules(null)).toBeNull();
    expect(serializeAdultModules(['psych'])).toBe('psych');
    expect(serializeAdultModules([])).toBe('');
    expect(serializeAdultModules(['x'])).toBeUndefined();
    expect(serializeAdultModules('adhd')).toBeUndefined();
  });

  it('請求指定的模組要在看得到的範圍內', () => {
    expect(modulesForRequest(['psych'], undefined)).toEqual(['psych']);
    expect(modulesForRequest(['psych'], 'adhd')).toEqual([]);
    expect(modulesForRequest(['adhd', 'psych'], 'psych')).toEqual(['psych']);
    // 認不得的值（陣列、拼錯）是 null：路由回 400，不當成「沒有資料」（code review 2026-12-03）。
    expect(modulesForRequest(['adhd', 'psych'], ['psych'])).toBeNull();
    expect(modulesForRequest(['adhd', 'psych'], 'psy')).toBeNull();
  });

  it('列表與導出：模組參數認不得 400', async () => {
    const list = await client.get('/api/admin/adhd/assessments?module=adhd&module=psych', h('all'));
    expect(list.status).toBe(400);
    expect((await list.json()).code).toBe('BAD_MODULE');
    const exp = await client.postJson('/api/admin/adhd/assessments/export', { module: 'nope' }, h('all'));
    expect(exp.status).toBe(400);
  });
});

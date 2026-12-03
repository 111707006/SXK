import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { loadApp, startTestApp, type TestClient } from './helpers/httpApp';
import { bearer } from './helpers/session';
import { ADHD_PAGE_VERSION, ADULT_PAGES } from '../src/adhd/page';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

/** ⚠️ 必須在載入 `server.ts` 之前設定。 */
process.env.APP_MODE = 'adhd';

const ME = 7;
const OTHER = 8;

vi.mock('../src/db/mysql', () => ({
  isConfigured: () => true,
  findUserById: async (id: number) => (id === 7 || id === 8 ? { id, phone: '13800000000', company_id: 1 } : null),
}));

const rows = vi.hoisted(() => [] as { id: number; userId: number; clientCaseId: string; input: any }[]);
vi.mock('../src/db/adhdAssessments', () => ({
  upsertAdhdAssessment: async (userId: number, input: any) => {
    const hit = rows.find(r => r.userId === userId && r.clientCaseId === input.clientCaseId);
    if (hit) {
      // 與 src/db/adhdAssessments.ts 一樣：同一份個案已經是另一個模組就不覆蓋。
      if (hit.input.module !== input.module) {
        const e = new Error('mismatch');
        e.name = 'AdhdModuleMismatchError';
        throw e;
      }
      hit.input = input;
      return hit.id;
    }
    const id = rows.length + 1;
    rows.push({ id, userId, clientCaseId: input.clientCaseId, input });
    return id;
  },
  listAdhdAssessments: async (userId: number) =>
    rows
      .filter(r => r.userId === userId)
      
      .map(r => ({ id: r.id, module: r.input.module, subjectName: r.input.subjectName, conclusionStatus: r.input.conclusionStatus, conclusionTitle: r.input.conclusionTitle, createdAt: '', updatedAt: '' })),
  findAdhdAssessmentPayload: async (userId: number, id: number) => {
    const hit = rows.find(r => r.userId === userId && r.id === id);
    return hit ? { payload: hit.input.payload, module: hit.input.module } : null;
  },
}));

/** 客戶頁面 `casePayload()` 的形狀（2026-11-23 在頁面上實際取的，留下這幾欄）。 */
function payload(over: Record<string, unknown> = {}) {
  return {
    system: 'SXK-ADHD-SCREEN',
    version: '1.3',
    basics: { name: '测试', ageYears: '30' },
    raw: {
      s1: [3, 3, 2, 4, 3, 2],
      a18: [3, 3, 2, 3, 3, 4, 2, 3, 2, 3, 1, 3, 2, 3, 1, 2, 1, 2],
      obs: { ans: Array(30).fill(1), info: { mode: 'self' } },
      copm: {},
    },
    data: { s2: { conclusion: { status: 'followup', title: '建议安排进一步专业评估' } } },
    ...over,
  };
}

describe('成人 ADHD 受評者端：/api/adhd/assessments', () => {
  let client: TestClient;
  beforeAll(async () => {
    client = await startTestApp(await loadApp());
  });
  afterAll(async () => {
    await client?.close();
  });
  beforeEach(() => {
    rows.length = 0;
  });

  it('未登入 401', async () => {
    expect((await client.postJson('/api/adhd/assessments', { clientCaseId: 'case-0001', payload: payload() })).status).toBe(401);
    expect((await client.get('/api/adhd/assessments')).status).toBe(401);
  });

  it('存一筆、讀歷次、讀那一筆', async () => {
    const res = await client.postJson('/api/adhd/assessments', { clientCaseId: 'case-0001', payload: payload() }, bearer(ME));
    expect(res.status).toBe(200);
    const { id } = await res.json();
    expect(rows[0].input).toMatchObject({
      module: 'adhd',
      pageVersion: ADHD_PAGE_VERSION,
      subjectName: '测试',
      conclusionStatus: 'followup',
      conclusionTitle: '建议安排进一步专业评估',
    });
    const list = await (await client.get('/api/adhd/assessments', bearer(ME))).json();
    expect(list.assessments).toHaveLength(1);
    const one = await client.get(`/api/adhd/assessments/${id}`, bearer(ME));
    expect(one.status).toBe(200);
    const body = await one.json();
    expect(body.payload.raw.s1).toEqual([3, 3, 2, 4, 3, 2]);
    expect(body.module).toBe('adhd');
  });

  it('同一份個案再送一次是同一筆（回頭改答案）', async () => {
    await client.postJson('/api/adhd/assessments', { clientCaseId: 'case-0001', payload: payload() }, bearer(ME));
    await client.postJson('/api/adhd/assessments', { clientCaseId: 'case-0001', payload: payload() }, bearer(ME));
    expect(rows).toHaveLength(1);
    await client.postJson('/api/adhd/assessments', { clientCaseId: 'case-0002', payload: payload() }, bearer(ME));
    expect(rows).toHaveLength(2);
  });

  it('別人的那一筆 404', async () => {
    const { id } = await (await client.postJson('/api/adhd/assessments', { clientCaseId: 'case-0001', payload: payload() }, bearer(ME))).json();
    expect((await client.get(`/api/adhd/assessments/${id}`, bearer(OTHER))).status).toBe(404);
    expect((await client.get('/api/adhd/assessments/abc', bearer(ME))).status).toBe(404);
  });

  it.each([
    ['clientCaseId 太短', { clientCaseId: 'x', payload: payload() }],
    ['system 不對', { clientCaseId: 'case-0001', payload: payload({ system: 'OTHER' }) }],
    ['六題少一題', { clientCaseId: 'case-0001', payload: payload({ raw: { ...payload().raw, s1: [1, 1, 1, 1, 1] } }) }],
    ['值域外', { clientCaseId: 'case-0001', payload: payload({ raw: { ...payload().raw, a18: Array(18).fill(5) } }) }],
    ['OBS 值域外（0–3）', { clientCaseId: 'case-0001', payload: payload({ raw: { ...payload().raw, obs: { ans: Array(30).fill(4) } } }) }],
    ['還沒答齊的結論不存', { clientCaseId: 'case-0001', payload: payload({ data: { s2: { conclusion: { status: 'incomplete', title: 'x' } } } }) }],
    ['沒有姓名', { clientCaseId: 'case-0001', payload: payload({ basics: { name: '  ' } }) }],
  ])('%s → 400、不落表', async (_name, body) => {
    const res = await client.postJson('/api/adhd/assessments', body, bearer(ME));
    expect(res.status).toBe(400);
    expect(rows).toHaveLength(0);
  });
});

const psychFixture = JSON.parse(readFileSync(join(__dirname, 'fixtures/psychPayload.json'), 'utf8'));

/** 成人心理（2026-12-02）：fixture 是在瀏覽器裡實際填完、bridge 送出的那一份。 */
function psych(over: Record<string, unknown> = {}) {
  return { ...structuredClone(psychFixture), ...over };
}

describe('成人心理：同一支 /api/adhd/assessments，帶 module: psych', () => {
  let client: TestClient;
  beforeAll(async () => {
    client = await startTestApp(await loadApp());
  });
  afterAll(async () => {
    await client?.close();
  });
  beforeEach(() => {
    rows.length = 0;
  });

  it('存一筆：記模組、頁面版本，列表的結論照頁面的規則算', async () => {
    const res = await client.postJson('/api/adhd/assessments', { module: 'psych', clientCaseId: 'case-psy-1', payload: psych() }, bearer(ME));
    expect(res.status).toBe(200);
    expect(rows[0].input).toMatchObject({
      module: 'psych',
      pageVersion: ADULT_PAGES.psych.version,
      subjectName: '测试',
      conclusionStatus: 'further',
      conclusionTitle: '进一步关注',
    });
    const { id } = await res.json();
    const one = await (await client.get(`/api/adhd/assessments/${id}`, bearer(ME))).json();
    expect(one.module).toBe('psych');
    expect(one.payload.schema).toBe('SXK-PSY-12');
    const list = await (await client.get('/api/adhd/assessments', bearer(ME))).json();
    expect(list.assessments[0].module).toBe('psych');
  });

  it.each([
    ['認不得的模組', { module: 'sleep', clientCaseId: 'case-psy-1', payload: psych() }],
    ['心理模組送 ADHD 的個案', { module: 'psych', clientCaseId: 'case-psy-1', payload: payload() }],
    ['ADHD（不帶模組）送心理的個案', { clientCaseId: 'case-psy-1', payload: psych() }],
    ['schema 不對', { module: 'psych', clientCaseId: 'case-psy-1', payload: psych({ schema: 'X' }) }],
    ['兒童版題本', { module: 'psych', clientCaseId: 'case-psy-1', payload: psych({ kind: 'child' }) }],
    ['未滿 18 歲', { module: 'psych', clientCaseId: 'case-psy-1', payload: psych({ age: 17 }) }],
    ['少答一題', { module: 'psych', clientCaseId: 'case-psy-1', payload: psych({ screen: { ...psychFixture.screen, sleep: { ...psychFixture.screen.sleep, a: [1, 1, 1, 1, null] } } }) }],
    ['沒有姓名', { module: 'psych', clientCaseId: 'case-psy-1', payload: psych({ name: ' ' }) }],
  ])('%s → 400、不落表', async (_name, body) => {
    const res = await client.postJson('/api/adhd/assessments', body, bearer(ME));
    expect(res.status).toBe(400);
    expect(rows).toHaveLength(0);
  });

  it('同一份個案（clientCaseId）已經存成 ADHD，再用心理送：409、原本那一筆不動（code review 2026-12-03）', async () => {
    expect((await client.postJson('/api/adhd/assessments', { clientCaseId: 'case-same', payload: payload() }, bearer(ME))).status).toBe(200);
    const res = await client.postJson('/api/adhd/assessments', { module: 'psych', clientCaseId: 'case-same', payload: psych() }, bearer(ME));
    expect(res.status).toBe(409);
    expect((await res.json()).code).toBe('MODULE_MISMATCH');
    expect(rows).toHaveLength(1);
    expect(rows[0].input.module).toBe('adhd');
  });
});

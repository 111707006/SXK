import { describe, it, expect, beforeAll, afterAll, beforeEach, vi } from 'vitest';
import { startTestApp, loadApp, type TestClient } from './helpers/httpApp';
import { bearer } from './helpers/session';
import { KITV3_BANKS } from '../src/t2/kitv3';
import { askedItems, formFor } from '../src/t2/kitv3/score';
import type { ToolResultV3 } from '../src/t2/kitv3/submit';
import type { ChildSnapshot } from '../src/db/t2ToolResults';
import type { ToolResultRecordV3 } from '../src/db/t2ToolResultsV3';
import type { FindingsInsert, FindingsRecord } from '../src/db/t2Findings';
import { NEXT_STEPS_VERSION } from '../src/t2/nextSteps';

/**
 * 「接下来可以做什么」（規格 client-changes-2026-12-25-four-items.md 第 2 節）：開了 `T2_NEXT_STEPS`，生成報告時結果存進快照、
 * 讀回來照存的。規則本身在 `t2NextSteps.test.ts`；沒開的情形在 `t2FindingsV3.http.test.ts`。資料層替身同那一檔。
 */

const PARENT = 1;
const users: Record<number, { id: number; phone: string }> = { [PARENT]: { id: PARENT, phone: '13800000001' } };

const DIMS = ['language', 'attention', 'sensory_processing', 'cognitive', 'social_emotional', 'emotion_behavior', 'gross_motor', 'self_care', 'learning_ability'];
const SCORES = DIMS.map(d => ({ dimensionId: d, dimensionName: d, tierId: 'T1', score: d === 'attention' ? 2 : 8, maxScore: 8, status: d === 'attention' ? 'delay' : 'normal', completedAt: '2026-10-01T00:00:00Z', assessedAgeMonth: 96 }));
const CHILD = { name: '小明', birthDate: '2018-10-07', ageMonth: 96, gender: 'boy', inSchool: true };

const v3Table: Array<{ userId: number; record: ToolResultRecordV3 }> = [];
const findingsTable: Array<{ userId: number; record: FindingsRecord }> = [];
let nextId = 1;

/** 模型一律掛掉：這裡不看報告文字。 */
vi.mock('coze-coding-dev-sdk', () => ({
  Config: class {},
  LLMClient: class { async invoke() { throw new Error('engine down'); } },
}));

vi.mock('../src/db/mysql', () => ({
  isConfigured: () => true,
  findUserById: async (id: number) => users[id] ?? null,
  hasT2Unlock: async () => true,
  listUnlockedDimensions: async () => [],
  getUserDataByUserId: async (id: number) => (id === PARENT ? { user_id: id, child: CHILD, completedScores: SCORES } : null),
  getUserDataByDevice: async () => null,
  parseUserDataRow: (row: any) => (row ? { child: row.child, completedScores: row.completedScores, orders: [], reportHistory: [] } : null),
  saveUserData: async () => {},
  getPool: () => null,
}));

vi.mock('../src/db/t2ToolResults', () => ({ insertToolResult: async () => 1, listToolResults: async () => [] }));

vi.mock('../src/db/t2ToolResultsV3', () => ({
  insertToolResultV3: async (userId: number, childSnapshot: ChildSnapshot, result: ToolResultV3) => {
    const id = nextId++;
    v3Table.push({ userId, record: { id, createdAt: new Date().toISOString(), childSnapshot, result } });
    return id;
  },
  listToolResultsV3: async (userId: number) => v3Table.filter(r => r.userId === userId).map(r => r.record),
}));

vi.mock('../src/db/t2Findings', () => ({
  insertFindings: async (userId: number, input: FindingsInsert) => {
    const id = nextId++;
    findingsTable.push({ userId, record: { id, createdAt: new Date().toISOString(), ...input } });
    return id;
  },
  latestFindings: async (userId: number) => findingsTable.filter(r => r.userId === userId).at(-1)?.record ?? null,
}));

let client: TestClient;

beforeAll(async () => {
  process.env.T2_RECOMMEND_V3 = '1';
  process.env.TRAINING_PUSH_V3 = '1';
  process.env.T2_NEXT_STEPS = '1';
  client = await startTestApp(await loadApp());
});

afterAll(async () => {
  process.env.T2_RECOMMEND_V3 = '';
  process.env.TRAINING_PUSH_V3 = '';
  process.env.T2_NEXT_STEPS = '';
  await client.close();
});

beforeEach(() => {
  v3Table.length = 0;
  findingsTable.length = 0;
  nextId = 1;
});

function answersFor(toolId: string, ageM: number, value: (vals: number[], section: string) => number): Record<string, number | null> {
  const bank = KITV3_BANKS[toolId];
  const form = formFor(bank, ageM);
  const out: Record<string, number | null> = {};
  for (const a of askedItems(bank, { ageM, inSchool: true })) {
    const vals = bank.options[form.sections.find(s => s.key === a.section)!.options].map(o => o.value).filter((v): v is number => typeof v === 'number');
    out[a.item.key] = value(vals, a.section);
  }
  return out;
}

describe('POST /api/t2/findings（v3）＋ T2_NEXT_STEPS', () => {
  const submit = async (toolId: string, value: (vals: number[], section: string) => number) => {
    const sub = await client.postJson('/api/t2/tool-results', { toolkitVersion: 'kit-20260923', toolId, assessedAgeMonth: 96, rater: 'mother', answers: answersFor(toolId, 96, value) }, bearer(PARENT));
    expect(sub.status).toBe(201);
  };

  it('只有注意力 refer → 体适能；讀回來與生成時同一份', async () => {
    await submit('SXK-AB', vals => Math.max(...vals));
    const body = await (await client.postJson('/api/t2/findings', {}, bearer(PARENT))).json();
    expect(body.findings.dimensions.find((d: any) => d.dimensionId === 'ATT').band).toBe('refer');
    expect(body.findings.nextSteps).toEqual({ version: NEXT_STEPS_VERSION, result: 'fitness', reasons: ['core_single'], missing: [] });
    const latest = await (await client.get('/api/t2/findings/latest', bearer(PARENT))).json();
    expect(latest.findings.nextSteps).toEqual(body.findings.nextSteps);
  });

  it('注意力標紅、只交了生活品質 → 先補齊，寫得出缺的是注意力', async () => {
    await submit('SXK-QOL', vals => Math.min(...vals));
    const body = await (await client.postJson('/api/t2/findings', {}, bearer(PARENT))).json();
    expect(body.findings.nextSteps).toMatchObject({ result: 'complete', missing: ['ATT'] });
  });
});

describe('T2_NEXT_STEPS 的值', () => {
  it.each([
    ['yes', '1', /T2_NEXT_STEPS is not recognised/],
    ['1', '', /T2_NEXT_STEPS=1 需要同時設 T2_RECOMMEND_V3=1/],
  ])('T2_NEXT_STEPS=%s、T2_RECOMMEND_V3=%s：server.ts 載入失敗', async (value, v3, message) => {
    vi.resetModules();
    process.env.T2_NEXT_STEPS = value;
    process.env.T2_RECOMMEND_V3 = v3;
    await expect(import('../server')).rejects.toThrow(message);
  }, 60_000);
});

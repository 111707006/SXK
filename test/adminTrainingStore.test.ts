import { describe, it, expect, beforeAll, beforeEach, vi } from 'vitest';

/**
 * 「训练情况」的資料層（`listTrainingSources`、`getTrainingDetailSource`）。假的連線池，驗三件事：
 * 1. 每一句都是 SELECT（後台看一眼不能替家長開期、配活動、發使用權），每一句碰家長資料的都帶範圍條件；
 * 2. 總覽的句數與家長人數無關（不是一位一句）；
 * 3. 回來的列拼對人、認不得的值略過、上一份孩子檔案的計劃不算。
 */
const executed: Array<{ sql: string; params: unknown[] }> = [];
let answer: (sql: string) => any[] = () => [];

vi.mock('../src/db/mysql', () => ({
  isConfigured: () => true,
  getPool: () => ({
    execute: async (sql: string, params: unknown[]) => {
      const flat = sql.replace(/\s+/g, ' ').trim();
      executed.push({ sql: flat, params });
      expect((flat.match(/\?/g) ?? []).length, flat).toBe(params.length);
      return [answer(flat)];
    },
  }),
}));

let store: typeof import('../src/admin/adminStore');
beforeAll(async () => {
  store = await import('../src/admin/adminStore');
});
beforeEach(() => {
  executed.length = 0;
  answer = () => [];
});

const TODAY = '2026-12-22';
const COMPANY = { kind: 'company', companyId: 7 } as const;
const REFERRER_SERVED = { kind: 'referrer', referrerId: 70, byService: true } as const;
const main = (sql: string) => sql.match(/^SELECT .*? FROM (\w+)/)?.[1];

describe('listTrainingSources', () => {
  it('家長再多也是五句，都是 SELECT、都帶範圍', async () => {
    answer = sql => (main(sql) === 'users' ? Array.from({ length: 300 }, (_, i) => ({ id: i + 1, phone: null, child: null })) : []);
    expect(await store.listTrainingSources(COMPANY, TODAY)).toHaveLength(300);
    expect(executed).toHaveLength(5);
    for (const q of executed) {
      expect(q.sql).toMatch(/^SELECT /);
      expect(q.sql).toMatch(/u\.company_id = \?/);
      expect(q.params).toContain(7);
    }
  });

  it('服務關係那一套範圍：每一句都看 service_relations', async () => {
    await store.listTrainingSources(REFERRER_SERVED as any, TODAY);
    for (const q of executed) expect(q.sql).toMatch(/service_relations/);
  });

  it('拼起來', async () => {
    answer = sql => {
      switch (main(sql)) {
        case 'users':
          return [
            { id: 1, phone: '13800000001', child: JSON.stringify({ name: '小明', t2Since: '2026-12-10T00:00:00.000Z' }) },
            { id: 2, phone: null, child: null },
          ];
        case 'training_passes':
          return [
            { user_id: 1, months: 3, source: 'code', starts_on: '2026-12-01', ends_on: '2027-02-28' },
            { user_id: 1, months: 5, source: 'code', starts_on: '2026-12-01', ends_on: '2027-02-28' },
            { user_id: 2, months: 1, source: 'gift', starts_on: '2026-12-01', ends_on: '2027-02-28' },
          ];
        case 't2_checkins':
          return [{ user_id: 1, total: '9', last_date: '2026-12-20', week_sessions: '0', week_activities: 0, last_mood: '00000000000000000012|reluctant|2026-12-19' }];
        case 't2_training_periods':
          return [
            { user_id: 1, period_no: 1, first_week_start: '2026-11-30', created_at: new Date('2026-12-01T00:00:00Z') },
            { user_id: 2, period_no: 2, first_week_start: '2026-12-14', created_at: new Date('2026-12-14T00:00:00Z') },
          ];
        default:
          return [];
      }
    };
    const [one, two] = await store.listTrainingSources(COMPANY, TODAY);
    expect(one).toMatchObject({
      userId: 1,
      childName: '小明',
      passes: [{ months: 3, source: 'code' }],
      checkins: { total: 9, lastDate: '2026-12-20', weekSessions: 0 },
      lastMood: { mood: 'reluctant', date: '2026-12-19' },
      period: null, // 這一期開在上一份孩子檔案的時候
    });
    expect(two).toMatchObject({ childName: null, passes: [], checkins: null, lastMood: null, period: { periodNo: 2, firstWeekStart: '2026-12-14' } });
    // 「這一週」是星期一，兩個 CASE 都用它。
    expect(executed.find(q => main(q.sql) === 't2_checkins')?.params).toEqual(['2026-12-21', '2026-12-21', 7]);
  });
});

describe('getTrainingDetailSource', () => {
  it('不在視野裡：第一句就停，後面一句都不送', async () => {
    expect(await store.getTrainingDetailSource(COMPANY, 9, TODAY)).toBeNull();
    expect(executed).toHaveLength(1);
    expect(executed[0].params).toEqual([7, 9]);
  });

  it('全部是 SELECT；碰家長資料的都帶範圍；活動只讀用到的那幾支', async () => {
    const plan = { weeks: Array.from({ length: 12 }, () => []) };
    answer = sql => {
      switch (main(sql)) {
        case 'users':
          return [{ id: 9, child: JSON.stringify({ name: '小红' }) }];
        case 't2_checkins':
          return [{ id: 5, activity_id: 'A001', findings_id: null, checkin_date: '2026-12-21', week_start: '2026-12-21', mood: 'ok', progress: '[0]', created_at: new Date('2026-12-21T03:00:00Z') }];
        case 't2_training_periods':
          return [{ id: 1, findings_id: 3, period_no: 1, first_week_start: '2026-12-21', age_month: 30, adjustment: 'normal', completion: null, plan: JSON.stringify(plan), rules_version: 'x', created_at: new Date('2026-12-21T00:00:00Z') }];
        case 'activities':
        case undefined:
          return [];
        default:
          return [];
      }
    };
    const s = await store.getTrainingDetailSource(COMPANY, 9, TODAY);
    expect(s).toMatchObject({ checkins: [{ id: 5, activityId: 'A001', date: '2026-12-21', mood: 'ok', progress: [0] }], weekPlan: null, childSince: null });
    expect(executed.length).toBeLessThanOrEqual(7);
    for (const q of executed) {
      expect(q.sql).toMatch(/^SELECT /);
      if (!/FROM activities/.test(q.sql)) expect(q.sql).toMatch(/u\.company_id = \?/);
    }
    expect(executed.find(q => /FROM activities/.test(q.sql))?.params).toEqual(['A001']);
  });
});

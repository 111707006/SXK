import { describe, it, expect } from 'vitest';
import {
  EXPIRING_WITHIN_DAYS,
  GRID_WEEKS,
  MOOD_LABEL,
  NOT_STARTED_GRACE_DAYS,
  RECENTLY_ENDED_DAYS,
  SILENT_AFTER_DAYS,
  TRAINING_STATUSES,
  buildTrainingDetail,
  buildTrainingOverview,
  coverageStart,
  planWeekOf,
  progressView,
  readTrainingOptions,
  trainingPageOf,
  trainingStateOf,
  type TrainingDetailSource,
  type TrainingSource,
} from '../src/admin/trainingStatus';
import { MOOD_LABEL as PARENT_MOOD_LABEL } from '../src/t2/trainingCopy';
import { addCalendarDays, calendarDateOf } from '../src/t2/weeks';
import type { TrainingPass } from '../src/t2/trainingPass';

/** 後台「训练情况」的判定（docs/specs/admin-training-status.md）：每一個門檻的兩側都釘一格。 */

const TODAY = '2026-12-22'; // 星期二
const day = (n: number) => addCalendarDays(TODAY, n);
const pass = (from: number, to: number, source: TrainingPass['source'] = 'code'): TrainingPass => ({ startsOn: day(from), endsOn: day(to), months: 1, source });
const state = (passes: TrainingPass[], last: number | null, free = false) =>
  trainingStateOf({ passes, lastCheckinDate: last === null ? null : day(last) }, TODAY, free);

describe('狀態', () => {
  it(`最近一次打卡剛好 ${SILENT_AFTER_DAYS} 天前還算在練，多一天就是没打卡`, () => {
    expect(state([pass(-20, 40)], -SILENT_AFTER_DAYS)).toMatchObject({ status: 'practicing', daysSinceCheckin: 7 });
    expect(state([pass(-20, 40)], -SILENT_AFTER_DAYS - 1)).toMatchObject({ status: 'silent', daysSinceCheckin: 8 });
  });

  it('到期當天還有效（剩 1 天），隔天是已到期', () => {
    expect(state([pass(-20, 0)], -1)).toMatchObject({ status: 'practicing', daysLeft: 1, expiring: true });
    expect(state([pass(-20, -1)], -1)).toMatchObject({ status: 'ended', daysLeft: null, expiring: false, endsOn: day(-1) });
  });

  it(`剩 ${EXPIRING_WITHIN_DAYS} 天算快到期，剩 ${EXPIRING_WITHIN_DAYS + 1} 天不算；快到期疊在狀態上`, () => {
    expect(state([pass(-20, EXPIRING_WITHIN_DAYS - 1)], 0)).toMatchObject({ status: 'practicing', daysLeft: 14, expiring: true });
    expect(state([pass(-20, EXPIRING_WITHIN_DAYS)], 0)).toMatchObject({ status: 'practicing', daysLeft: 15, expiring: false });
    expect(state([pass(-20, 3)], -15)).toMatchObject({ status: 'silent', expiring: true });
  });

  it('續買接在後面：剩幾天算到最後，開始日是整段的頭', () => {
    const passes = [pass(-20, 3), pass(4, 33)];
    expect(state(passes, 0)).toMatchObject({ daysLeft: 34, expiring: false, startsOn: day(-20), endsOn: day(33) });
    expect(coverageStart([pass(-60, -30), pass(-29, 3)], TODAY)).toBe(day(-60));
    expect(coverageStart([pass(-60, -31), pass(-29, 3)], TODAY)).toBe(day(-29));
  });

  it('斷過之後再開通、這一段還沒打卡，是还没开始', () => {
    expect(state([pass(-90, -60), pass(-3, 26)], -70).status).toBe('not_started');
    expect(state([pass(-90, -60), pass(-3, 26)], -3).status).toBe('practicing');
  });

  it('沒有使用權：收費時是没有使用权；免費期間照打卡分，不會到期', () => {
    expect(state([], -1).status).toBe('no_pass');
    expect(state([], -1, true)).toMatchObject({ status: 'practicing', expiring: false, daysLeft: null });
    expect(state([pass(-60, -30)], -20, true).status).toBe('silent');
    expect(state([pass(-60, -30)], null, true).status).toBe('not_started');
    expect(state([pass(-20, 3)], 0, true).expiring).toBe(false);
  });

  it('起日在以後：還沒開始，不說已到期', () => {
    expect(state([pass(2, 31)], null).status).toBe('not_started');
  });

  it('「今天」跟上海走：UTC 前一天 16:00 之後就是隔天', () => {
    const at = (iso: string) => trainingStateOf({ passes: [{ ...pass(0, 0), startsOn: '2026-12-01', endsOn: '2026-12-22' }], lastCheckinDate: null }, calendarDateOf(new Date(iso)), false).status;
    expect(at('2026-12-22T15:59:59.000Z')).toBe('not_started');
    expect(at('2026-12-22T16:00:00.000Z')).toBe('ended');
  });
});

const source = (userId: number, passes: TrainingPass[], last: number | null, extra: Partial<TrainingSource> = {}): TrainingSource => ({
  userId,
  phone: `1380000${String(userId).padStart(4, '0')}`,
  childName: `孩子${userId}`,
  passes,
  checkins: last === null ? null : { total: 3, lastDate: day(last), weekSessions: last >= -1 ? 1 : 0, weekActivities: last >= -1 ? 1 : 0 },
  lastMood: null,
  period: null,
  lastOpenedWeek: null,
  ...extra,
});

const PEOPLE: TrainingSource[] = [
  source(1, [pass(-20, 60)], 0), // 6 在練
  source(2, [pass(-60, -RECENTLY_ENDED_DAYS - 1)], -40), // 7 到期很久
  source(3, [pass(-20, 60)], -9), // 1 停了 9 天
  source(4, [pass(-60, 60)], -30), // 1 停了 30 天
  source(5, [pass(-1, 28)], null), // 5 剛開通
  source(6, [pass(-NOT_STARTED_GRACE_DAYS, 26)], null), // 2 開通三天了
  source(7, [pass(-20, 5)], 0), // 3 在練、快到期
  source(8, [pass(-20, 5)], -12), // 0 停了又快到期
  source(9, [pass(-40, -5)], -6), // 4 剛到期
  source(10, [pass(-20, 2)], null), // 0 沒開始又快到期
];
const ids = (options: object) => buildTrainingOverview(PEOPLE, TODAY, readTrainingOptions(options), false).rows.map(r => r.userId);

describe('總覽', () => {
  it('預設最需要跟進的在前', () => {
    expect(ids({})).toEqual([10, 8, 3, 4, 6, 7, 9, 5, 1, 2]);
  });

  it('其他排序', () => {
    expect(ids({ sort: 'last_checkin' })).toEqual([4, 8, 3, 7, 1, 10, 6, 5, 2, 9]);
    expect(ids({ sort: 'expiry' }).slice(0, 3)).toEqual([10, 8, 7]);
    expect(ids({ sort: 'active' }).slice(0, 2)).toEqual([7, 1]);
  });

  it('五種狀態互斥、加起來等於全部；快到期另外數；篩選與搜尋不動那排數字', () => {
    const o = buildTrainingOverview(PEOPLE, TODAY, readTrainingOptions({ filter: 'silent', q: '孩子3' }), false);
    expect(TRAINING_STATUSES.reduce((n, s) => n + o.counts[s], 0)).toBe(o.counts.all);
    expect(o.counts).toEqual({ all: 10, silent: 3, not_started: 3, practicing: 2, ended: 2, no_pass: 0, expiring: 3 });
    expect(o.rows.map(r => r.userId)).toEqual([3]);
  });

  it('搜尋：名字、手機片段、推薦人', () => {
    expect(ids({ q: ' 0010 ' })).toEqual([10]);
    const withReferrer = [source(1, [pass(0, 9)], 0, { service: { companyId: 7, companyName: '甲', referrerId: 70, referrerName: '张老师' } }), source(2, [pass(0, 9)], 0)];
    expect(buildTrainingOverview(withReferrer, TODAY, readTrainingOptions({ q: '张' }), false).rows.map(r => r.userId)).toEqual([1]);
  });

  it('認不得的參數退回預設', () => {
    expect(readTrainingOptions({ filter: 'x', sort: ['active'], q: { a: 1 } })).toEqual({ filter: 'all', sort: 'follow_up', q: '' });
    expect(readTrainingOptions(undefined)).toEqual({ filter: 'all', sort: 'follow_up', q: '' });
  });

  it('分頁：超過的頁碼夾回最後一頁', () => {
    const o = buildTrainingOverview(PEOPLE, TODAY, readTrainingOptions({}), false);
    expect(trainingPageOf(o, 99, 4)).toMatchObject({ page: 3, total: 10, pageSize: 4 });
    expect(trainingPageOf(o, 2, 4).rows.map(r => r.userId)).toEqual([6, 7, 9, 5]);
  });

  it('第幾週：從這一期的第一週數；練滿之後照實往上數；時鐘快一點不會是第 0 週', () => {
    expect(planWeekOf({ periodNo: 1, firstWeekStart: '2026-12-21' }, TODAY)).toMatchObject({ weekIndex: 1, totalWeeks: 12 });
    expect(planWeekOf({ periodNo: 2, firstWeekStart: '2026-12-07' }, TODAY)).toMatchObject({ periodNo: 2, weekIndex: 3 });
    expect(planWeekOf({ periodNo: 1, firstWeekStart: '2026-09-28' }, TODAY)?.weekIndex).toBe(13);
    expect(planWeekOf({ periodNo: 1, firstWeekStart: '2026-12-28' }, TODAY)?.weekIndex).toBe(1);
  });
});

describe('一位家長', () => {
  const base: TrainingDetailSource = {
    passes: [pass(-20, 40)],
    checkins: [
      { id: 3, activityId: 'A002', date: day(0), mood: null, progress: [], createdAt: '2026-12-22T01:00:00.000Z' },
      { id: 1, activityId: 'A001', date: day(-1), mood: 'engaged', progress: [1], createdAt: '2026-12-21T01:00:00.000Z' },
      { id: 2, activityId: 'A001', date: day(-1), mood: 'reluctant', progress: [], createdAt: '2026-12-21T02:00:00.000Z' },
      { id: 0, activityId: 'A001', date: day(-100), mood: 'ok', progress: [], createdAt: '2026-09-13T02:00:00.000Z' },
    ],
    period: { periodNo: 1, firstWeekStart: '2026-12-14', weekPicks: [{ activityId: 'A001', dimension: '大运动' }, { activityId: 'A003', dimension: '语言' }] },
    weekPlan: null,
    reminder: null,
    activities: [
      { id: 'A001', title: '爬行', progress: ['第一句', '第二句'], updatedAt: '2026-10-01T00:00:00.000Z' },
      { id: 'A002', title: '拍手', progress: [], updatedAt: null },
      { id: 'A003', title: '说话', progress: [], updatedAt: null },
    ],
    childSince: null,
  };
  const detail = (extra: Partial<TrainingDetailSource> = {}) => buildTrainingDetail({ ...base, ...extra }, TODAY, false);

  it('本週：計劃的幾支各練幾次，計劃外的另外列；家長還沒打開這一週時照排期', () => {
    const d = detail();
    expect(d.week).toMatchObject({ weekStart: '2026-12-21', sessions: 3, planState: 'scheduled' });
    expect(d.week.activities).toEqual([
      { activityId: 'A001', dimension: '大运动', title: '爬行', times: 2 },
      { activityId: 'A003', dimension: '语言', title: '说话', times: 0 },
    ]);
    expect(d.week.others).toEqual([{ activityId: 'A002', title: '拍手', times: 1 }]);
    expect(detail({ weekPlan: [{ activityId: 'A002', dimension: '语言' }] }).week).toMatchObject({ planState: 'opened', activities: [{ activityId: 'A002', times: 1 }] });
  });

  it('打卡格：12 週、最後一格是這一週；今天之後是 null', () => {
    const d = detail();
    expect(d.grid).toHaveLength(GRID_WEEKS);
    expect(d.grid[GRID_WEEKS - 1]).toEqual({ weekStart: '2026-12-21', days: [2, 1, null, null, null, null, null] });
    expect(d.grid[0].weekStart).toBe('2026-10-05');
    expect(d.recent).toEqual({ sessions: 3, days: 2, moods: { engaged: 1, ok: 0, reluctant: 1 }, noMood: 1 });
    expect(d).toMatchObject({ totalSessions: 4, streak: 2, lastCheckinDate: TODAY });
    expect(d.checkins.map(c => c.id)).toEqual([3, 2, 1, 0]);
  });

  it('到期之後不再列本週計劃；沒有任何紀錄也組得出來', () => {
    expect(detail({ passes: [pass(-40, -2)] })).toMatchObject({ status: 'ended', plan: null, week: { planState: null, activities: [] } });
    const empty = buildTrainingDetail({ ...base, passes: [], checkins: [], period: null, activities: [] }, TODAY, false);
    expect(empty).toMatchObject({ status: 'no_pass', totalSessions: 0, lastCheckinDate: null, streak: 0, plan: null });
  });

  it('重新建過孩子檔案：說清楚有幾筆是上一份檔案的', () => {
    expect(detail({ childSince: day(-10) }).previousChild).toEqual({ since: day(-10), sessions: 1 });
    expect(detail({ childSince: day(-200) }).previousChild).toBeNull();
  });

  it('提醒只設一半不算有設', () => {
    expect(detail({ reminder: { reminderDays: [], reminderTime: null } as any }).reminder).toBeNull();
    expect(detail({ reminder: { reminderDays: [0, 2], reminderTime: '19:30' } as any }).reminder).toEqual({ days: [0, 2], time: '19:30' });
  });

  it('進步：活動在打卡之後改過、時間讀不到、或位置超出去，都不寫句子只說幾項', () => {
    const a = base.activities[0];
    expect(progressView([1], '2026-12-21T01:00:00.000Z', a)).toEqual({ texts: ['第二句'], unmatched: 0 });
    expect(progressView([0, 5], '2026-12-21T01:00:00.000Z', a)).toEqual({ texts: ['第一句'], unmatched: 1 });
    expect(progressView([0, 1], '2026-09-01T00:00:00.000Z', a)).toEqual({ texts: [], unmatched: 2 });
    expect(progressView([0], null, a)).toEqual({ texts: [], unmatched: 1 });
    expect(progressView([0], '2026-12-21T01:00:00.000Z', undefined)).toEqual({ texts: [], unmatched: 1 });
    expect(progressView([], null, undefined)).toEqual({ texts: [], unmatched: 0 });
  });
});

it('心情的字與家長端打卡畫面一樣', () => {
  expect(MOOD_LABEL).toEqual(PARENT_MOOD_LABEL);
});

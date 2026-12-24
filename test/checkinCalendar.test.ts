import { describe, it, expect } from 'vitest';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { checkinMonth, checkinsOn, initialCheckinDay } from '../src/admin/checkinCalendar';
import { TrainingDetailView } from '../src/admin/panels/ParentTrainingBlock';
import { RECENT_CHECKINS_MAX, buildTrainingDetail, type TrainingCheckinSource } from '../src/admin/trainingStatus';

/** 家長詳情的打卡月曆（客戶 12/24）：看得出哪一天有練，點了看那天練了什麼。 */

let id = 0;
const on = (date: string, activityId = 'A001'): TrainingCheckinSource => ({ id: ++id, activityId, date, mood: 'engaged', progress: [], createdAt: null });
const detail = (today: string, checkins: TrainingCheckinSource[]) =>
  buildTrainingDetail(
    {
      passes: [], checkins, period: null, weekPlan: null, reminder: null, childSince: null,
      activities: [{ id: 'A001', title: '爬行', progress: [], updatedAt: null }, { id: 'A002', title: '拍手', progress: [], updatedAt: null }],
    },
    today,
    true,
  );

describe('一個月的格子', () => {
  // 2027-01-06 是星期三；往前 12 週從 2026-10-19（星期一）起
  const d = detail('2027-01-06', [on('2026-12-26'), on('2026-12-26', 'A002'), on('2027-01-06'), on('2026-10-01')]);

  it('星期一開頭：2027-01-01 是星期五，前面空 4 格；2027-02-01 是星期一，不空', () => {
    expect(checkinMonth(d, '2027-01').leadingBlanks).toBe(4);
    expect(checkinMonth(d, '2027-01').days).toHaveLength(31);
    expect(checkinMonth(detail('2027-02-10', []), '2027-02')).toMatchObject({ leadingBlanks: 0, prev: '2027-01', next: null });
  });

  it('跨年：一月往前是去年十二月，26 號那天 2 次', () => {
    const jan = checkinMonth(d, '2027-01');
    expect(jan).toMatchObject({ prev: '2026-12', next: null, practicedDays: 1 });
    const dec = checkinMonth(d, jan.prev!);
    expect(dec).toMatchObject({ prev: '2026-11', next: '2027-01', practicedDays: 1 });
    expect(dec.days[25]).toEqual({ date: '2026-12-26', day: 26, count: 2, isToday: false, state: 'done' });
    expect(dec.days[24].state).toBe('none');
  });

  it('今天、還沒到的、比 12 週還早的分得開', () => {
    const jan = checkinMonth(d, '2027-01');
    expect(jan.days[5]).toMatchObject({ isToday: true, state: 'done' });
    expect(jan.days[6]).toMatchObject({ isToday: false, state: 'future', count: 0 });
    const oct = checkinMonth(d, '2026-10');
    expect(oct.prev).toBeNull();
    expect(oct.days[17].state).toBe('outside'); // 10/18
    expect(oct.days[18].state).toBe('none'); // 10/19，12 週的第一天
    expect(oct.practicedDays).toBe(0); // 10/1 那一筆在範圍外，不算
  });
});

describe('那天練了什麼', () => {
  it('列出活動，早的在前', () => {
    const d = detail('2026-12-28', [on('2026-12-26'), on('2026-12-26', 'A002'), on('2026-12-27')]);
    const day = checkinsOn(d, '2026-12-26');
    expect(day).toMatchObject({ count: 2, missing: 0 });
    expect(day.rows.map(r => r.title)).toEqual(['爬行', '拍手']);
    expect(checkinsOn(d, '2026-12-25')).toEqual({ count: 0, rows: [], missing: 0 });
  });

  it(`超出最近 ${RECENT_CHECKINS_MAX} 筆的那天：次數照寫，說少了幾筆明細`, () => {
    const many = Array.from({ length: RECENT_CHECKINS_MAX - 1 }, () => on('2026-12-27'));
    const d = detail('2026-12-28', [on('2026-12-20'), on('2026-12-26'), on('2026-12-26'), ...many]);
    expect(checkinsOn(d, '2026-12-26')).toMatchObject({ count: 2, missing: 1 });
    expect(checkinsOn(d, '2026-12-20')).toEqual({ count: 1, rows: [], missing: 1 });
    expect(checkinMonth(d, '2026-12').days[19].state).toBe('done');
  });
});

describe('一打開停在哪裡', () => {
  it('最近一次打卡那天；這 12 週沒有打卡就是這個月、不選日子', () => {
    expect(initialCheckinDay(detail('2027-01-06', [on('2026-12-26'), on('2026-11-02')]))).toEqual({ month: '2026-12', date: '2026-12-26' });
    expect(initialCheckinDay(detail('2027-01-06', [on('2026-08-01')]))).toEqual({ month: '2027-01', date: null });
  });
});

describe('畫面', () => {
  it('有打卡的那天是按得下去的按鈕、寫次數；下面列出那天的活動與心情', () => {
    const html = renderToStaticMarkup(createElement(TrainingDetailView, { detail: detail('2027-01-06', [on('2026-12-26'), on('2026-12-26', 'A002')]) }));
    expect(html).toContain('2026 年 12 月');
    expect(html).toContain('aria-label="12 月 26 日，打了 2 次卡"');
    expect(html.match(/<button[^>]*aria-pressed=/g)).toHaveLength(1);
    expect(html).toContain('12 月 26 日打了 2 次卡');
  });
});

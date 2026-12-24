/**
 * 家長詳情「训练情况」的打卡月曆（客戶 12/24：原本 12 週 × 7 天的小格子看不出哪一天有練）。純函式。
 *
 * 每天幾次來自 `TrainingDetail.grid`（最近 12 週，全部的打卡）；那天練了什麼來自 `checkins`（只有最近 60 筆）。
 * 兩份範圍不同：次數一定對，明細可能不全，不全的要說出來（`missing`），不能畫成那天沒有。
 * 一個月的格子怎麼排（星期一開頭、月初空幾格、切月）與家長端的打卡日曆同一份（`calendarData.ts`）。
 */
import { monthGrid, monthOf, shiftMonth, type Month } from '../components/training/calendarData';
import { addCalendarDays } from '../t2/weeks';
import type { TrainingDetail } from './trainingStatus';

type CalendarSource = Pick<TrainingDetail, 'today' | 'grid' | 'checkins'>;

export interface CheckinDay {
  date: string;
  /** 幾號。 */
  day: number;
  /** 打了幾次；還沒到（`future`）、或比 12 週還早（`outside`）是 0。 */
  count: number;
  isToday: boolean;
  /** `outside`：比這 12 週還早，這裡沒有那天的資料，不能當成沒打卡。 */
  state: 'done' | 'none' | 'future' | 'outside';
}

export interface CheckinMonth {
  month: Month;
  /** 1 號之前空幾格（星期一開頭）。 */
  leadingBlanks: number;
  days: CheckinDay[];
  /** 這個月幾天有打卡。 */
  practicedDays: number;
  /** 往前／往後一個月；超出 12 週的範圍是 null。 */
  prev: Month | null;
  next: Month | null;
}

const firstDay = (d: CalendarSource) => d.grid[0].weekStart;

/** 每天幾次（只有這 12 週裡、到今天為止的）。 */
function countsByDate(d: CalendarSource): Map<string, number> {
  const counts = new Map<string, number>();
  for (const week of d.grid) {
    week.days.forEach((n, i) => {
      if (n !== null) counts.set(addCalendarDays(week.weekStart, i), n);
    });
  }
  return counts;
}

export function checkinMonth(d: CalendarSource, month: Month): CheckinMonth {
  const counts = countsByDate(d);
  const { leadingBlanks, days } = monthGrid(month, { practiced: new Set(), today: d.today, reminderDays: [], reassessDay: null });
  const view = days.map(({ date, day, today }): CheckinDay => {
    const count = counts.get(date) ?? 0;
    return { date, day, count, isToday: today, state: count > 0 ? 'done' : date > d.today ? 'future' : date < firstDay(d) ? 'outside' : 'none' };
  });
  return {
    month,
    leadingBlanks,
    days: view,
    practicedDays: view.filter(x => x.count > 0).length,
    prev: month > monthOf(firstDay(d)) ? shiftMonth(month, -1) : null,
    next: month < monthOf(d.today) ? shiftMonth(month, 1) : null,
  };
}

/** 一打開先停在哪一天、哪個月：最近一次打卡那天（這 12 週裡的）；都沒有就是這個月、不選日子。 */
export function initialCheckinDay(d: CalendarSource): { month: Month; date: string | null } {
  const last = [...countsByDate(d)].filter(([, n]) => n > 0).map(([date]) => date).sort().pop() ?? null;
  return { month: monthOf(last ?? d.today), date: last };
}

/** 那天練了哪幾支（早的在前）。`missing`：有打卡、但明細不在最近 60 筆裡的有幾次。 */
export function checkinsOn(d: CalendarSource, date: string): { count: number; rows: TrainingDetail['checkins']; missing: number } {
  const count = countsByDate(d).get(date) ?? 0;
  const rows = d.checkins.filter(c => c.date === date).reverse();
  return { count, rows, missing: Math.max(0, count - rows.length) };
}

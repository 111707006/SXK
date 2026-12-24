/**
 * 後台「训练情况」的判定與整理（使用者 2026-12-22；規格 docs/specs/admin-training-status.md）。純函式，沒有 I/O，
 * 伺服器與後台畫面共用。資料由 `adminStore.listTrainingSources`／`getTrainingDetailSource` 帶著範圍條件讀出來，
 * **只讀**：不開一期、不配每週活動、不發附送的使用權（那些是家長端端點的事）。
 *
 * 【五種狀態互斥，「快到期」是另外一個記號】
 * 有使用權的分三種：正在练／超过 7 天没打卡／还没开始；沒有使用權的分兩種：已到期／没有使用权（免費期間練過、
 * 從沒開通過）。「14 天内到期」疊在有使用權的三種上面 —— 一個人可以「正在练」而且「快到期」，管理員兩件事都要知道。
 *
 * 【只給事實數字】
 * 不出完成率：`practiceStats.ts` 的 `completionRate` 算法還沒經客戶確認。打卡是家長自己按的（CONTEXT.md「打卡」）。
 */
import type { CheckinMood, PracticePrefs } from '../t2/practice';
import { CHECKIN_MOODS, hasReminder } from '../t2/practice';
import type { TrainingPass } from '../t2/trainingPass';
import { activePassOn, coveredThrough, daysLeft as daysLeftOf } from '../t2/trainingPass';
import { PLAN_TOTAL_WEEKS, planPosition } from '../t2/trainingPlan';
import { streakDays, weekPractice } from '../t2/practiceStats';
import { addCalendarDays, weekStartOf } from '../t2/weeks';
import type { ServiceView } from '../serviceRelations/adminView';

/** 最近一次打卡距今**超過**幾天算「没打卡」（第 8 天起算）。暫採：每週活動一週一輪，隔了整整一週沒動靜就值得問一聲。 */
export const SILENT_AFTER_DAYS = 7;
/** 剩幾天以內（含今天與到期那一天）算快到期。暫採：留兩週給管理員聯絡、給家長決定要不要續。 */
export const EXPIRING_WITHIN_DAYS = 14;
/** 開通幾天之內還沒打卡不催（排序用，狀態照樣寫「还没开始」）。暫採。 */
export const NOT_STARTED_GRACE_DAYS = 3;
/** 到期幾天之內還算「剛到期」，續約名單排前面（排序用）。暫採。 */
export const RECENTLY_ENDED_DAYS = 30;
/** 詳情的打卡格畫最近幾週。與一期的長度相同。 */
export const GRID_WEEKS = PLAN_TOTAL_WEEKS;
/** 詳情一次帶幾筆打卡紀錄。 */
export const RECENT_CHECKINS_MAX = 60;

export const TRAINING_STATUSES = ['silent', 'not_started', 'practicing', 'ended', 'no_pass'] as const;
export type TrainingStatus = (typeof TRAINING_STATUSES)[number];

export const TRAINING_STATUS_LABEL: Readonly<Record<TrainingStatus, string>> = {
  silent: `超过 ${SILENT_AFTER_DAYS} 天没打卡`,
  not_started: '还没开始',
  practicing: '正在练',
  ended: '已到期',
  no_pass: '没有使用权',
};

export const PASS_SOURCE_LABEL: Readonly<Record<TrainingPass['source'], string>> = {
  payment: '付款',
  code: '兑换码',
  proxy: '代填开通',
  t2_bonus: '深度评估附送',
};

/** 心情的字與家長端打卡畫面相同（`src/t2/trainingCopy.ts` 的 `MOOD_LABEL`；那一檔讀建置期設定，伺服器載不了，所以抄一份、由測試比對）。 */
export const MOOD_LABEL: Readonly<Record<CheckinMood, string>> = {
  engaged: '很投入',
  ok: '还可以',
  reluctant: '不太想玩',
};

/** 資料層交出來的一位家長（總覽）。 */
export interface TrainingSource {
  userId: number;
  phone: string | null;
  childName: string | null;
  /** 服務關係開關開著才有（同家長列表）。 */
  service?: ServiceView;
  passes: TrainingPass[];
  /** 帳號上全部打卡的合計；一筆都沒有是 null。 */
  checkins: {
    total: number;
    lastDate: string;
    /** 這一週打了幾次、練了幾支不同的活動。 */
    weekSessions: number;
    weekActivities: number;
  } | null;
  lastMood: { mood: CheckinMood; date: string } | null;
  /** 最近開的那一期；沒打開過計劃是 null。 */
  period: { periodNo: number; firstWeekStart: string } | null;
  /** 家長最近打開過哪一週的計劃（那一週的星期一）。 */
  lastOpenedWeek: string | null;
}

export interface TrainingState {
  status: TrainingStatus;
  /** 有使用權、而且剩 `EXPIRING_WITHIN_DAYS` 天以內。免費期間不算（到期也照樣能練）。 */
  expiring: boolean;
  /** 最近一次打卡距今幾天（今天＝0）；沒打過卡是 null。 */
  daysSinceCheckin: number | null;
  /** 有效的這一段（連續接上去的算一段）從哪天起；現在沒有使用權是 null。 */
  startsOn: string | null;
  /** 有效到哪天；已到期的是最後到期那天；從沒開通過是 null。 */
  endsOn: string | null;
  /** 含今天還剩幾天；現在沒有使用權是 null。 */
  daysLeft: number | null;
}

const daysBetween = (from: string, to: string) => daysLeftOf(from, to) - 1;

/** 今天有效的那一段從哪天起：從今天那一段往前接，沒有斷開的都算同一段（續買接在後面不算重新開始）。 */
export function coverageStart(passes: ReadonlyArray<TrainingPass>, today: string): string | null {
  const active = activePassOn(passes, today);
  if (!active) return null;
  let start = active.startsOn;
  let moved = true;
  while (moved) {
    moved = false;
    for (const p of passes) {
      if (p.startsOn < start && p.endsOn >= addCalendarDays(start, -1)) {
        start = p.startsOn;
        moved = true;
      }
    }
  }
  return start;
}

/**
 * 一位家長現在是哪一種狀態。`today` 是 Asia/Shanghai 的日曆日。
 * `freeAccess`（`PAYWALL_FREE`）：登入的家長都能練，沒有使用權的也照打卡分到有使用權的三種，不會是已到期。
 *
 * 「还没开始」看**這一段**：斷過之後再開通、這一段還沒打過卡，一樣是还没开始（上一段的打卡不算）。
 */
export function trainingStateOf(
  input: { passes: ReadonlyArray<TrainingPass>; lastCheckinDate: string | null },
  today: string,
  freeAccess: boolean,
): TrainingState {
  const { passes, lastCheckinDate } = input;
  const through = coveredThrough(passes, today);
  const startsOn = coverageStart(passes, today);
  const latestEnd = passes.reduce<string | null>((max, p) => (max === null || p.endsOn > max ? p.endsOn : max), null);
  const daysSinceCheckin = lastCheckinDate === null ? null : Math.max(0, daysBetween(lastCheckinDate, today));
  const base = {
    expiring: through !== null && !freeAccess && daysLeftOf(today, through) <= EXPIRING_WITHIN_DAYS,
    daysSinceCheckin,
    startsOn,
    endsOn: through ?? latestEnd,
    daysLeft: through === null ? null : daysLeftOf(today, through),
  };

  if (through === null && !freeAccess) {
    if (latestEnd === null) return { ...base, status: 'no_pass' };
    // 起日在以後的（正常流程不會有）：還沒生效，當成還沒開始，不說已到期。
    return { ...base, status: latestEnd > today ? 'not_started' : 'ended' };
  }
  const started = lastCheckinDate !== null && (freeAccess || startsOn === null || lastCheckinDate >= startsOn);
  if (!started) return { ...base, status: 'not_started' };
  return { ...base, status: daysSinceCheckin! > SILENT_AFTER_DAYS ? 'silent' : 'practicing' };
}

// ── 總覽 ──

export interface PlanWeekView {
  periodNo: number;
  /** 這一期的第幾週；超過 `totalWeeks` 是這一期練滿了、家長還沒打開下一期。 */
  weekIndex: number;
  totalWeeks: number;
}

export interface TrainingRow extends TrainingState {
  userId: number;
  childName: string | null;
  phone: string | null;
  service?: ServiceView;
  /** 現在能練、而且打開過計劃才有。 */
  plan: PlanWeekView | null;
  /** 打開過計劃沒有（還沒開始的人：看過沒練、還是根本沒看過）。 */
  opened: boolean;
  weekSessions: number;
  weekActivities: number;
  totalSessions: number;
  lastCheckinDate: string | null;
  lastMood: { mood: CheckinMood; date: string } | null;
  /** 今天有效（或最後到期）那一段怎麼來的。 */
  passSource: TrainingPass['source'] | null;
}

/** 這一期第幾週。家長的手機時鐘快幾分鐘時會先開到下一週，那時當作第 1 週，不給 0。 */
export function planWeekOf(period: { periodNo: number; firstWeekStart: string } | null, today: string): PlanWeekView | null {
  if (period === null) return null;
  const week = weekStartOf(today);
  const weekIndex = week < period.firstWeekStart ? 1 : planPosition(week, period.firstWeekStart).weekIndex;
  return { periodNo: period.periodNo, weekIndex, totalWeeks: PLAN_TOTAL_WEEKS };
}

export function trainingRowOf(source: TrainingSource, today: string, freeAccess: boolean): TrainingRow {
  const state = trainingStateOf({ passes: source.passes, lastCheckinDate: source.checkins?.lastDate ?? null }, today, freeAccess);
  const canPractice = state.status !== 'ended' && state.status !== 'no_pass';
  const ending = source.passes.find(p => p.endsOn === state.endsOn);
  return {
    ...state,
    userId: source.userId,
    childName: source.childName,
    phone: source.phone,
    ...(source.service !== undefined ? { service: source.service } : {}),
    plan: canPractice ? planWeekOf(source.period, today) : null,
    opened: source.period !== null || source.lastOpenedWeek !== null,
    weekSessions: source.checkins?.weekSessions ?? 0,
    weekActivities: source.checkins?.weekActivities ?? 0,
    totalSessions: source.checkins?.total ?? 0,
    lastCheckinDate: source.checkins?.lastDate ?? null,
    lastMood: source.lastMood,
    passSource: ending?.source ?? null,
  };
}

/** 家長列表那一格要的（同一個判定，列表與總覽不會各說各話）。 */
export type TrainingBadge = Pick<TrainingState, 'status' | 'expiring' | 'daysSinceCheckin' | 'daysLeft'>;

export function trainingBadgeOf(row: TrainingRow): TrainingBadge {
  return { status: row.status, expiring: row.expiring, daysSinceCheckin: row.daysSinceCheckin, daysLeft: row.daysLeft };
}

/** 狀態小標籤的字：沒打卡的寫實際幾天，不寫門檻。 */
export function trainingBadgeLabel(state: Pick<TrainingState, 'status' | 'daysSinceCheckin'>): string {
  return state.status === 'silent' && state.daysSinceCheckin !== null ? `${state.daysSinceCheckin} 天没打卡` : TRAINING_STATUS_LABEL[state.status];
}

/** 「今天」「昨天」「N 天前」。 */
export function daysAgoLabel(days: number): string {
  return days <= 0 ? '今天' : days === 1 ? '昨天' : `${days} 天前`;
}

/**
 * 「最需要跟进」的順序（暫採）。數字小的在前：
 * 0 快到期又沒在練（再不聯絡就流失）→ 1 超過 7 天沒打卡 → 2 開通幾天了還沒開始 → 3 在練、快到期（談續約）
 * → 4 剛到期 → 5 剛開通還沒開始 → 6 正在練 → 7 到期很久、沒有使用權。
 */
export function followUpRank(row: TrainingRow, today: string): number {
  const active = row.status === 'silent' || row.status === 'not_started' || row.status === 'practicing';
  if (active && row.expiring && row.status !== 'practicing') return 0;
  if (row.status === 'silent') return 1;
  if (row.status === 'not_started') {
    return row.startsOn !== null && daysBetween(row.startsOn, today) < NOT_STARTED_GRACE_DAYS ? 5 : 2;
  }
  if (row.status === 'practicing') return row.expiring ? 3 : 6;
  if (row.status === 'ended') return daysBetween(row.endsOn!, today) <= RECENTLY_ENDED_DAYS ? 4 : 7;
  return 7;
}

export const TRAINING_SORTS = ['follow_up', 'last_checkin', 'expiry', 'active'] as const;
export type TrainingSort = (typeof TRAINING_SORTS)[number];
export const TRAINING_SORT_LABEL: Readonly<Record<TrainingSort, string>> = {
  follow_up: '最需要跟进的在前',
  last_checkin: '最久没打卡的在前',
  expiry: '最快到期的在前',
  active: '本周练得多的在前',
};

export const TRAINING_FILTERS = ['all', ...TRAINING_STATUSES, 'expiring'] as const;
export type TrainingFilter = (typeof TRAINING_FILTERS)[number];

export interface TrainingOptions {
  filter: TrainingFilter;
  sort: TrainingSort;
  /** 孩子名字、手機號、推薦人的片段。 */
  q: string;
}

export const TRAINING_SEARCH_MAX = 40;

export function readTrainingOptions(input: any): TrainingOptions {
  const filter = (TRAINING_FILTERS as readonly unknown[]).includes(input?.filter) ? (input.filter as TrainingFilter) : 'all';
  const sort = (TRAINING_SORTS as readonly unknown[]).includes(input?.sort) ? (input.sort as TrainingSort) : 'follow_up';
  const q = typeof input?.q === 'string' ? input.q.trim().slice(0, TRAINING_SEARCH_MAX) : '';
  return { filter, sort, q };
}

/** 空的排在最後：日期升冪比較用（`YYYY-MM-DD` 之後一定是 `~`）。 */
const LAST = '~';
const asc = (a: string, b: string) => (a < b ? -1 : a > b ? 1 : 0);

function comparator(sort: TrainingSort, today: string): (a: TrainingRow, b: TrainingRow) => number {
  const lastCheckin = (r: TrainingRow) => r.lastCheckinDate ?? '';
  const isInactive = (r: TrainingRow) => r.status === 'ended' || r.status === 'no_pass';
  const endsActive = (r: TrainingRow) => (r.daysLeft === null ? LAST : r.endsOn ?? LAST);
  // 同樣的條件下照帳號新舊，順序固定，翻頁不會漏人。
  const tie = (a: TrainingRow, b: TrainingRow) => b.userId - a.userId;
  switch (sort) {
    case 'last_checkin':
      // 沒打過卡的、已經沒有使用權的排後面：混在最前面會把真正停下來、還能叫回來的人推到後面。
      return (a, b) => Number(isInactive(a)) - Number(isInactive(b)) || asc(lastCheckin(a) || LAST, lastCheckin(b) || LAST) || tie(a, b);
    case 'expiry':
      return (a, b) => asc(endsActive(a), endsActive(b)) || tie(a, b);
    case 'active':
      return (a, b) => b.weekSessions - a.weekSessions || asc(lastCheckin(b), lastCheckin(a)) || tie(a, b);
    case 'follow_up':
      return (a, b) => {
        const ra = followUpRank(a, today);
        const rb = followUpRank(b, today);
        if (ra !== rb) return ra - rb;
        if (ra === 0 || ra === 3) return asc(endsActive(a), endsActive(b)) || tie(a, b);
        // 停下來的：剛停的在前，還叫得回來。
        if (ra === 1) return asc(lastCheckin(b), lastCheckin(a)) || tie(a, b);
        // 開通最久還沒開始的在前。
        if (ra === 2) return asc(a.startsOn ?? LAST, b.startsOn ?? LAST) || tie(a, b);
        if (ra === 4 || ra === 7) return asc(b.endsOn ?? '', a.endsOn ?? '') || tie(a, b);
        return asc(lastCheckin(a), lastCheckin(b)) || tie(a, b);
      };
  }
}

/** 照總覽頁那幾種排法排（回新的陣列）。 */
export function sortTrainingRows(rows: ReadonlyArray<TrainingRow>, sort: TrainingSort, today: string): TrainingRow[] {
  return [...rows].sort(comparator(sort, today));
}

export type TrainingCounts = Record<TrainingFilter, number>;

export function matchesTrainingFilter(row: TrainingRow, filter: TrainingFilter): boolean {
  return filter === 'all' ? true : filter === 'expiring' ? row.expiring : row.status === filter;
}

function matchesSearch(row: TrainingRow, q: string): boolean {
  if (q === '') return true;
  const needle = q.toLowerCase();
  return [row.childName, row.phone, row.service?.referrerName].some(v => typeof v === 'string' && v.toLowerCase().includes(needle));
}

export interface TrainingOverview {
  /** 「今天」（Asia/Shanghai），畫面上的幾天前、剩幾天都照它算。 */
  today: string;
  freeAccess: boolean;
  /** 這個視野裡全部的人，不受篩選與搜尋影響 —— 點來點去數字不跳。 */
  counts: TrainingCounts;
  rows: TrainingRow[];
}

export function buildTrainingOverview(sources: ReadonlyArray<TrainingSource>, today: string, options: TrainingOptions, freeAccess: boolean): TrainingOverview {
  const all = sources.map(s => trainingRowOf(s, today, freeAccess));
  const counts = Object.fromEntries(TRAINING_FILTERS.map(f => [f, all.filter(r => matchesTrainingFilter(r, f)).length])) as TrainingCounts;
  const rows = all.filter(r => matchesTrainingFilter(r, options.filter) && matchesSearch(r, options.q)).sort(comparator(options.sort, today));
  return { today, freeAccess, counts, rows };
}

export const TRAINING_PAGE_SIZE = 50;

export interface TrainingPage extends TrainingOverview {
  /** 篩選與搜尋之後的總數（不是這一頁的）。 */
  total: number;
  page: number;
  pageSize: number;
}

export function trainingPageOf(overview: TrainingOverview, page: number, pageSize = TRAINING_PAGE_SIZE): TrainingPage {
  const total = overview.rows.length;
  const current = Math.min(Math.max(1, page), Math.max(1, Math.ceil(total / pageSize)));
  return { ...overview, rows: overview.rows.slice((current - 1) * pageSize, current * pageSize), total, page: current, pageSize };
}

// ── 單一位家長 ──

/** 資料層交出來的一筆打卡（詳情）。 */
export interface TrainingCheckinSource {
  id: number;
  activityId: string;
  date: string;
  mood: CheckinMood | null;
  /** 勾了腳本「怎么看出有进步」的第幾條（0 起）。 */
  progress: number[];
  createdAt: string | null;
}

/** 詳情要的那幾支活動：名稱、進步那幾條、最後改過的時間。 */
export interface TrainingActivitySource {
  id: string;
  title: string;
  progress: string[];
  updatedAt: string | null;
}

export interface TrainingDetailSource {
  passes: TrainingPass[];
  /** 帳號上全部打卡，順序不拘。 */
  checkins: TrainingCheckinSource[];
  period: { periodNo: number; firstWeekStart: string; /** 這一期這一週排的（家長還沒打開這一週時用）。 */ weekPicks: PlanPick[] } | null;
  /** 家長這一週打開過計劃才有（`t2_weekly_plans` 的那一列）。 */
  weekPlan: PlanPick[] | null;
  reminder: PracticePrefs | null;
  activities: TrainingActivitySource[];
  /** 這個帳號重新建過孩子檔案的時間（`child.t2Since` 的上海日曆日）；沒有是 null。 */
  childSince: string | null;
}

export interface PlanPick {
  activityId: string;
  /** 為哪個方面排的，給人看的名稱。 */
  dimension: string;
}

export interface TrainingDetail extends TrainingState {
  today: string;
  freeAccess: boolean;
  /** 新的在前。 */
  passes: TrainingPass[];
  plan: (PlanWeekView & { firstWeekStart: string }) | null;
  week: {
    weekStart: string;
    weekEnd: string;
    sessions: number;
    /** 這一週的計劃是家長打開過的（opened）、還是照排期算出來他還沒打開（scheduled）；沒有計劃是 null。 */
    planState: 'opened' | 'scheduled' | null;
    activities: Array<PlanPick & { title: string; times: number }>;
    /** 這一週練的、不在計劃裡的（換著玩、示範片庫）。 */
    others: Array<{ activityId: string; title: string; times: number }>;
  };
  /** 最近 12 週，由早到晚；`days` 星期一到星期日各打幾次。未來的日子是 null。 */
  grid: Array<{ weekStart: string; days: Array<number | null> }>;
  /** 最近 12 週（與格子同一段）。 */
  recent: { sessions: number; days: number; moods: Record<CheckinMood, number>; noMood: number };
  totalSessions: number;
  streak: number;
  lastCheckinDate: string | null;
  checkins: Array<{
    id: number;
    date: string;
    title: string;
    mood: CheckinMood | null;
    progress: ProgressView;
  }>;
  reminder: { days: number[]; time: string } | null;
  /** 帳號重新建過孩子檔案、而且之前有打卡：那幾筆是前一個孩子的。 */
  previousChild: { since: string; sessions: number } | null;
}

export interface ProgressView {
  /** 對得到原句的。 */
  texts: string[];
  /** 勾了、但活動內容後來改過，對不到原句的有幾項。 */
  unmatched: number;
}

/**
 * 勾的「第幾條」換回那一句話。存的是**位置**（`t2_checkins.progress`），後台改過那支活動之後，同一個位置可能是
 * 另一句 —— 所以活動在打卡之後改過（或時間讀不到）就**一句都不寫**，只說勾了幾項；寫錯一句比不寫糟。
 */
export function progressView(progress: ReadonlyArray<number>, checkedAt: string | null, activity: TrainingActivitySource | undefined): ProgressView {
  if (progress.length === 0) return { texts: [], unmatched: 0 };
  const intact = activity !== undefined && activity.updatedAt !== null && checkedAt !== null && Date.parse(activity.updatedAt) < Date.parse(checkedAt);
  if (!intact) return { texts: [], unmatched: progress.length };
  const texts = progress.map(i => activity.progress[i]).filter((t): t is string => typeof t === 'string' && t !== '');
  return { texts, unmatched: progress.length - texts.length };
}

export function buildTrainingDetail(source: TrainingDetailSource, today: string, freeAccess: boolean): TrainingDetail {
  const byId = new Map(source.activities.map(a => [a.id, a] as const));
  const titleOf = (id: string) => byId.get(id)?.title || id;
  const checkins = [...source.checkins].sort((a, b) => asc(a.date, b.date) || a.id - b.id);
  const lastCheckinDate = checkins.length === 0 ? null : checkins[checkins.length - 1].date;
  const state = trainingStateOf({ passes: source.passes, lastCheckinDate }, today, freeAccess);
  const canPractice = state.status !== 'ended' && state.status !== 'no_pass';
  const stats = checkins.map(c => ({ activityId: c.activityId, checkinDate: c.date }));

  const plan = canPractice ? planWeekOf(source.period, today) : null;
  const scheduled = plan !== null && plan.weekIndex <= plan.totalWeeks && source.period!.weekPicks.length > 0 ? source.period!.weekPicks : null;
  const picks = canPractice ? source.weekPlan ?? scheduled ?? [] : [];
  const week = weekPractice(stats, today, picks.map(p => p.activityId));
  const planned = new Set(picks.map(p => p.activityId));

  const gridStart = addCalendarDays(week.weekStart, -7 * (GRID_WEEKS - 1));
  const perDay = new Map<string, number>();
  for (const c of checkins) perDay.set(c.date, (perDay.get(c.date) ?? 0) + 1);
  const inGrid = checkins.filter(c => c.date >= gridStart);
  const before = source.childSince === null ? 0 : checkins.filter(c => c.date < source.childSince!).length;

  return {
    ...state,
    today,
    freeAccess,
    passes: [...source.passes].sort((a, b) => asc(b.endsOn, a.endsOn)),
    plan: plan === null ? null : { ...plan, firstWeekStart: source.period!.firstWeekStart },
    week: {
      weekStart: week.weekStart,
      weekEnd: week.weekEnd,
      sessions: week.sessions,
      planState: picks.length === 0 ? null : source.weekPlan !== null ? 'opened' : 'scheduled',
      activities: picks.map(p => ({ ...p, title: titleOf(p.activityId), times: week.timesByActivity[p.activityId] ?? 0 })),
      others: Object.entries(week.timesByActivity)
        .filter(([id]) => !planned.has(id))
        .map(([activityId, times]) => ({ activityId, title: titleOf(activityId), times })),
    },
    grid: Array.from({ length: GRID_WEEKS }, (_, w) => {
      const weekStart = addCalendarDays(gridStart, w * 7);
      return {
        weekStart,
        days: Array.from({ length: 7 }, (_, d) => {
          const date = addCalendarDays(weekStart, d);
          return date > today ? null : perDay.get(date) ?? 0;
        }),
      };
    }),
    recent: {
      sessions: inGrid.length,
      days: new Set(inGrid.map(c => c.date)).size,
      moods: Object.fromEntries(CHECKIN_MOODS.map(m => [m, inGrid.filter(c => c.mood === m).length])) as Record<CheckinMood, number>,
      noMood: inGrid.filter(c => c.mood === null).length,
    },
    totalSessions: checkins.length,
    streak: streakDays(stats, today),
    lastCheckinDate,
    checkins: [...checkins]
      .reverse()
      .slice(0, RECENT_CHECKINS_MAX)
      .map(c => ({ id: c.id, date: c.date, title: titleOf(c.activityId), mood: c.mood, progress: progressView(c.progress, c.createdAt, byId.get(c.activityId)) })),
    reminder: hasReminder(source.reminder) ? { days: source.reminder.reminderDays, time: source.reminder.reminderTime } : null,
    previousChild: before > 0 ? { since: source.childSince!, sessions: before } : null,
  };
}

/**
 * 新版後台的「总览」（docs/specs/admin-redesign-2026-12-25.md 第 2 批）：打開就知道今天要找誰。純函式，伺服器算、畫面照畫。
 *
 * 每一件事的人數，與點「看全部」之後那份篩好的名單是同一個算法（家長列表 `filterParents`、训练情况 `matchesTrainingFilter`），
 * 不會這裡寫 8、點進去 7。不送手機號：要聯絡就打開那一位。
 */
import type { AdminParentListItem } from './adminApi';
import { calendarDateOf } from '../t2/weeks';
import { SILENT_AFTER_DAYS, EXPIRING_WITHIN_DAYS, TRAINING_SORTS, matchesTrainingFilter, sortTrainingRows, trainingBadgeLabel, type TrainingRow } from './trainingStatus';
import { filterParents, flagSummary } from './v2/parentList';

/** 每一件事先列幾位，其餘按「看全部」。 */
export const OVERVIEW_PEOPLE_MAX = 3;
export const OVERVIEW_RECENT_MAX = 5;
/** 「最近新筛查」看幾天。 */
export const OVERVIEW_RECENT_DAYS = 7;

/** 也是網址上的 `show=`（`v2/show.ts`）：點「看全部」打開哪一份篩好的名單。 */
export const OVERVIEW_TODO_KEYS = ['contact', 'silent', 'not_started', 'expiring', 'unassigned'] as const;
export type OverviewTodoKey = (typeof OVERVIEW_TODO_KEYS)[number];

export const OVERVIEW_TODO_TITLE: Readonly<Record<OverviewTodoKey, string>> = {
  contact: '筛查有「需关注」，还没预约',
  silent: `练过，超过 ${SILENT_AFTER_DAYS} 天没打卡`,
  not_started: '开通了，还没开始练',
  expiring: `${EXPIRING_WITHIN_DAYS} 天内到期`,
  unassigned: '还没标注推荐人',
};

export interface OverviewPerson {
  id: number;
  childName: string | null;
  /** 一句現況，例如「需关注 2 · 需留意 1」「12 天没打卡」。 */
  line: string;
  /** 現在的單位；直屬是 null。畫面在「全部单位」時才寫出來。 */
  companyId: number | null;
}

export interface OverviewTodo {
  key: OverviewTodoKey;
  count: number;
  people: OverviewPerson[];
}

export interface Overview {
  today: string;
  /** 這個視野的家長數；到了列表的上限就只知道「至少這麼多」。 */
  parents: { total: number; capped: boolean; recentScreened: number };
  /** 只列有人的那幾件。 */
  todos: OverviewTodo[];
  recent: Array<OverviewPerson & { screenedAt: string }>;
  /** 訓練那幾張表這次讀不到：畫面要講，不能看起來像「都沒事」。 */
  trainingFailed: boolean;
}

/** 列表一次最多給幾位（`adminStore.listParents` 的 LIMIT）。 */
export const PARENT_LIST_MAX = 500;

type Parent = AdminParentListItem;
const unitOf = (p: { companyId?: number | null; service?: { companyId: number } | null }) =>
  p.service !== undefined ? p.service?.companyId ?? null : p.companyId ?? null;

export function buildOverview(input: {
  /** 最近篩查的在前（`listParents` 的 newest）。 */
  parents: Parent[];
  /** null＝這個系統沒有居家訓練；'failed'＝這次讀不到。 */
  training: TrainingRow[] | 'failed' | null;
  /** 要不要列「還沒標注推薦人」：服務關係開著、而且這個人能標注。 */
  canAssign: boolean;
  today: string;
}): Overview {
  const { parents, training, canAssign, today } = input;
  const byParent = (p: Parent): OverviewPerson => ({ id: p.id, childName: p.childName, line: flagSummary(p) ?? '还没筛查', companyId: unitOf(p) });
  const todo = <T>(key: OverviewTodoKey, all: T[], person: (x: T) => OverviewPerson): OverviewTodo => ({
    key, count: all.length, people: all.slice(0, OVERVIEW_PEOPLE_MAX).map(person),
  });

  const rows = Array.isArray(training) ? training : [];
  const trainingTodo = (key: 'silent' | 'not_started' | 'expiring') =>
    todo(key, sortTrainingRows(rows.filter(r => matchesTrainingFilter(r, key)), key === 'expiring' ? 'expiry' : TRAINING_SORTS[0], today), r => ({
      id: r.userId,
      childName: r.childName,
      line: key === 'expiring' ? (r.daysLeft !== null && r.daysLeft <= 1 ? '今天到期' : `还剩 ${r.daysLeft} 天`) : trainingBadgeLabel(r),
      companyId: unitOf(r),
    }));

  const screenedDay = (p: Parent) => (p.screeningTotal !== null && p.screenedAt ? calendarDateOf(new Date(p.screenedAt)) : null);
  const since = new Date(Date.parse(today) - (OVERVIEW_RECENT_DAYS - 1) * 86_400_000).toISOString().slice(0, 10);
  const recent = parents.filter(p => (screenedDay(p) ?? '') >= since);

  return {
    today,
    parents: { total: parents.length, capped: parents.length >= PARENT_LIST_MAX, recentScreened: recent.length },
    todos: [
      todo('contact', filterParents(parents, { q: '', result: 'delay' }).filter(p => !p.hasBooking), byParent),
      trainingTodo('silent'),
      trainingTodo('not_started'),
      trainingTodo('expiring'),
      todo('unassigned', canAssign ? parents.filter(p => p.service && p.service.referrerId === null) : [], byParent),
    ].filter(t => t.count > 0),
    recent: recent.slice(0, OVERVIEW_RECENT_MAX).map(p => ({ ...byParent(p), screenedAt: p.screenedAt! })),
    trainingFailed: training === 'failed',
  };
}

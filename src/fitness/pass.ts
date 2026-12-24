/**
 * 線上體適能會員（docs/specs/client-changes-2026-12-25-four-items.md 第 4 節）的日期與狀態。純函式，日期算法用居家訓練那一套
 * （`src/t2/trainingPass.ts`）：一段一列、頭尾都含、續買接在迄日後面。
 */
import { coveredThrough, daysLeft, nextRangeOfDays, type PassRange } from '../t2/trainingPass';

export const FITNESS_MONTHS = [1, 3, 6, 9, 12] as const;
export type FitnessMonths = (typeof FITNESS_MONTHS)[number];

/** 1／3／6／12 個月與居家訓練相同；9 個月是 270 天。 */
export const FITNESS_DAYS: Record<FitnessMonths, number> = { 1: 30, 3: 90, 6: 180, 9: 270, 12: 365 };

export function isFitnessMonths(value: unknown): value is FitnessMonths {
  return typeof value === 'number' && (FITNESS_MONTHS as readonly number[]).includes(value);
}

export function nextFitnessRange(passes: ReadonlyArray<PassRange>, today: string, months: FitnessMonths): PassRange {
  return nextRangeOfDays(passes, today, FITNESS_DAYS[months]);
}

export interface FitnessState {
  active: boolean;
  /** 有效時是接得上的最後一天（續買在後面的也算）；到期了是最後那一個迄日；從沒開通過是 null。 */
  endsOn: string | null;
  /** 有效時還剩幾天（含今天）；無效是 null。 */
  daysLeft: number | null;
}

export function fitnessStateOf(passes: ReadonlyArray<PassRange>, today: string): FitnessState {
  const through = coveredThrough(passes, today);
  if (through !== null) return { active: true, endsOn: through, daysLeft: daysLeft(today, through) };
  const last = passes.reduce<string | null>((max, p) => (max === null || p.endsOn > max ? p.endsOn : max), null);
  return { active: false, endsOn: last, daysLeft: null };
}

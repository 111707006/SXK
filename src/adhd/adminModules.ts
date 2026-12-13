/**
 * 成人篩查平台：後台帳號看得到哪些模組（使用者 2026-12-02：「他只能看得到成人 ADHD 的，還是成人心理，或者是通用的都看得到」）。
 *
 * 存在 `admin_users.adult_modules`（只有成人篩查的資料庫有這一欄，2026-12-02 遷移）：
 * - `NULL` ＝ 全部（既有帳號照舊看得到全部，也是「通用」）
 * - `'adhd'`、`'psych'`、`'adhd,psych'` ＝ 只看這幾個
 * - `''` ＝ 一個都不看（帳號還在、可以登入，列表是空的）
 *
 * 這是**另一層**過濾，跟公司視野（`withScope`）疊在一起：機構的人只看自家機構、而且只看開給他的模組。
 * 以後「買哪一個會員」就是改這一欄（收費先不做，使用者 2026-12-02）。
 * 前後端共用。
 */
import { ADULT_MODULES, type AdultModule } from './page';

/** 資料庫那一欄 → 看得到的模組（依 `ADULT_MODULES` 的順序）。認不得的值略過，不會因此變成「全部」。 */
export function parseAdultModules(raw: string | null): AdultModule[] {
  if (raw === null) return [...ADULT_MODULES];
  const set = new Set(raw.split(',').map(s => s.trim()));
  return ADULT_MODULES.filter(m => set.has(m));
}

/**
 * 設定值 → 資料庫那一欄。`null` ＝ 全部（通用）；陣列裡認不得的值回 `undefined`（呼叫端回 400）。
 * 陣列一律照勾的存，**全部勾滿也不變回通用**（2026-12-13 修）：以前勾滿會存成 `null`，後台取消「通用」那一下
 * 送的正是「全部模組」，於是永遠存回通用、底下的格子永遠是灰的，權限改不掉。要通用只能明講（`null`）。
 */
export function serializeAdultModules(input: unknown): string | null | undefined {
  if (input === null) return null;
  if (!Array.isArray(input) || input.some(m => !(ADULT_MODULES as readonly unknown[]).includes(m))) return undefined;
  return ADULT_MODULES.filter(m => input.includes(m)).join(',');
}

/**
 * 這一次請求要看哪幾個模組：請求指定了就只看那一個（要在看得到的範圍內，否則是空的），沒指定就是全部看得到的。
 */
export function modulesForRequest(allowed: readonly AdultModule[], requested: unknown): AdultModule[] | null {
  if (requested === undefined || requested === '' || requested === null) return [...allowed];
  // 認不得的值（拼錯、`?module=a&module=b` 變成陣列）回 null，呼叫端回 400：不要當成「沒有資料」（code review 2026-12-03）。
  if (!(ADULT_MODULES as readonly unknown[]).includes(requested)) return null;
  return allowed.filter(m => m === requested);
}

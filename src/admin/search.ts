/** 後台全站搜尋的規則（2026-12-25）—— 純函式，伺服器與畫面共用。查詢本身在 `adminStore.searchParents`。 */
import { PHONE_SEARCH_MIN } from './v2/parentList';

export const SEARCH_MAX = 40;
/** 一次最多列幾位；再多就請人打完整一點。 */
export const SEARCH_PARENTS_MAX = 20;
export const SEARCH_UNITS_MAX = 5;

export interface SearchQuery {
  text: string;
  /** 看起來是手機（只有數字、空白、連字號，而且夠長）才有；太短的不比手機，幾乎每個人都對得上。 */
  digits: string | null;
}

export function readSearchQuery(raw: unknown): SearchQuery | null {
  if (typeof raw !== 'string') return null;
  const text = raw.trim();
  if (text === '' || text.length > SEARCH_MAX) return null;
  const digits = text.replace(/[\s-]/g, '');
  return { text, digits: /^\d+$/.test(digits) && digits.length >= PHONE_SEARCH_MIN ? digits : null };
}

export interface SearchUnit {
  id: number;
  name: string;
  active: boolean;
}

/** 名字裡有這幾個字的單位；停用的排後面。 */
export function matchUnits(companies: ReadonlyArray<SearchUnit>, text: string): SearchUnit[] {
  const needle = text.toLowerCase();
  return companies
    .filter(c => c.name.toLowerCase().includes(needle))
    .sort((a, b) => Number(b.active) - Number(a.active))
    .slice(0, SEARCH_UNITS_MAX)
    .map(c => ({ id: c.id, name: c.name, active: c.active }));
}

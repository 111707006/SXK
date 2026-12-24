/** 新版家長列表的篩選與摘要（純函式）。伺服器一次最多給 500 位，搜尋與結果篩選都在這一批裡做。 */
import type { AdminParentListItem } from '../adminApi';

export type ResultFilter = 'all' | 'delay' | 'borderline' | 'clear' | 'none';
export const RESULT_FILTERS: ReadonlyArray<{ value: ResultFilter; label: string }> = [
  { value: 'all', label: '全部筛查结果' },
  { value: 'delay', label: '有「需关注」' },
  { value: 'borderline', label: '有「需留意」' },
  { value: 'clear', label: '各方面正常' },
  { value: 'none', label: '还没筛查' },
];

type Flagged = Pick<AdminParentListItem, 'screeningTotal' | 'flaggedDimensions'>;

/** 需關注、需留意各幾個方面；沒做過篩查是 null（與「各方面正常」不能混）。 */
export function flagCounts(p: Flagged): { delay: number; borderline: number } | null {
  if (p.screeningTotal === null) return null;
  const count = (status: string) => p.flaggedDimensions.filter(d => d.status === status).length;
  return { delay: count('delay'), borderline: count('borderline') };
}

/** 一句話的篩查結果（詳情那一顆按鈕上）。 */
export function flagSummary(p: Flagged): string | null {
  const c = flagCounts(p);
  if (c === null) return null;
  const parts = [c.delay > 0 && `需关注 ${c.delay}`, c.borderline > 0 && `需留意 ${c.borderline}`].filter(Boolean);
  return parts.length > 0 ? parts.join('、') : '各方面正常';
}

/** 被標記的方面，需關注的在前。 */
export function flaggedNames(p: Flagged): string[] {
  return [...p.flaggedDimensions].sort((a, b) => Number(b.status === 'delay') - Number(a.status === 'delay')).map(d => d.dimensionName);
}

function matchesResult(p: Flagged, filter: ResultFilter): boolean {
  if (filter === 'all') return true;
  const c = flagCounts(p);
  if (filter === 'none') return c === null;
  if (c === null) return false;
  return filter === 'clear' ? c.delay + c.borderline === 0 : c[filter] > 0;
}

/** 手機要打到 4 碼才比對：一兩碼幾乎每個人都對得上。 */
export const PHONE_SEARCH_MIN = 4;

/** 「全部單位」時手機是遮過的（`138****1234`）：打後面幾碼、或整支號碼，照樣找得到。 */
function phoneMatches(phone: string, digits: string): boolean {
  const mask = /^(\d{3})\*{4}(\d{4})$/.exec(phone);
  if (!mask) return phone.includes(digits);
  return digits === mask[2] || (digits.length === 11 && digits.startsWith(mask[1]) && digits.endsWith(mask[2]));
}

function matchesText(p: Pick<AdminParentListItem, 'childName' | 'phone' | 'email' | 'service'>, q: string): boolean {
  const text = q.trim().toLowerCase();
  if (text === '') return true;
  const has = (v: string | null | undefined) => v?.toLowerCase().includes(text) ?? false;
  const digits = text.replace(/[\s-]/g, '');
  const byPhone = /^\d+$/.test(digits) && digits.length >= PHONE_SEARCH_MIN && phoneMatches(p.phone ?? '', digits);
  return byPhone || has(p.childName) || has(p.email) || has(p.service?.referrerName) || has(p.service?.companyName);
}

export function filterParents(list: AdminParentListItem[], options: { q: string; result: ResultFilter }): AdminParentListItem[] {
  return list.filter(p => matchesResult(p, options.result) && matchesText(p, options.q));
}

/** `2026-12-25 01:20:00`（`formatDateTime` 的樣子）→ `今天`／`昨天`／`12/20`／`2025/12/20`。兩邊都是上海時間。 */
export function dayLabel(dateTime: string, now: string): string {
  const day = dateTime.slice(0, 10);
  const today = now.slice(0, 10);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(day)) return '—';
  const diff = Math.round((Date.parse(today) - Date.parse(day)) / 86_400_000);
  if (diff === 0) return '今天';
  if (diff === 1) return '昨天';
  const short = `${Number(day.slice(5, 7))}/${Number(day.slice(8, 10))}`;
  return day.slice(0, 4) === today.slice(0, 4) ? short : `${day.slice(0, 4)}/${short}`;
}

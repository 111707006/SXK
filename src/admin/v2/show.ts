/** 总览的「看全部」打開的那份篩好的名單，寫在網址上（`&show=contact`）：重新整理還是同一份，返回鍵回總覽。 */
import { OVERVIEW_TODO_KEYS, type OverviewTodoKey } from '../overview';

/** 每一件事在哪一個分頁看。 */
export const SHOW_TAB: Readonly<Record<OverviewTodoKey, 'parents' | 'training'>> = {
  contact: 'parents',
  unassigned: 'parents',
  silent: 'training',
  not_started: 'training',
  expiring: 'training',
};

export function readShow(search: string): OverviewTodoKey | null {
  const raw = new URLSearchParams(search).get('show');
  return OVERVIEW_TODO_KEYS.find(k => k === raw) ?? null;
}

export const withShow = (href: string, show: OverviewTodoKey) => `${href}${href.includes('?') ? '&' : '?'}show=${show}`;

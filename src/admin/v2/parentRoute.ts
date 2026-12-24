/**
 * 新版後台的家長詳情寫在網址上：`/admin?tab=parents&parent=12&part=t1`。重新整理還在同一位，返回鍵先關彈窗、再回列表。
 * 網址只放編號，不放姓名與手機。看不看得到這一位由伺服器判（不在視野裡是 404）。
 */
import { useCallback, useEffect, useState } from 'react';

/** 詳情頁上的按鈕，點了彈出那一塊。 */
export const PARENT_PARTS = ['t1', 't2', 'training', 'contact', 'service'] as const;
export type ParentPart = (typeof PARENT_PARTS)[number];

export interface ParentRoute {
  parentId: number | null;
  part: ParentPart | null;
}

const NONE: ParentRoute = { parentId: null, part: null };

export function readParentRoute(search: string): ParentRoute {
  const params = new URLSearchParams(search);
  const raw = params.get('parent') ?? '';
  if (!/^[1-9]\d{0,14}$/.test(raw)) return NONE;
  const part = params.get('part');
  return { parentId: Number(raw), part: PARENT_PARTS.find(p => p === part) ?? null };
}

/** 換分頁、換單位時：同一個網址拿掉詳情那兩個參數，與总览帶來的篩選（`show`）。 */
export function withoutParent(location: { pathname: string; search: string }): { pathname: string; search: string } {
  const params = new URLSearchParams(location.search);
  params.delete('parent');
  params.delete('part');
  params.delete('show');
  return { pathname: location.pathname, search: params.toString() };
}

/** 只動 `parent`、`part`，其他參數照留。 */
export function parentRouteHref(location: { pathname: string; search: string }, route: ParentRoute): string {
  const params = new URLSearchParams(withoutParent(location).search);
  if (route.parentId !== null) {
    params.set('parent', String(route.parentId));
    if (route.part !== null) params.set('part', route.part);
  }
  const search = params.toString();
  return `${location.pathname}${search ? `?${search}` : ''}`;
}

/** 這一格歷史是我們自己推的：關的時候退一格就好；直接打開的連結沒有上一格，改成換掉網址。 */
const PUSHED = 'adminParentRoute';
const isPushed = () => (window.history.state as Record<string, unknown> | null)?.[PUSHED] === true;

export function useParentRoute() {
  const [route, setRoute] = useState<ParentRoute>(() => readParentRoute(window.location.search));

  useEffect(() => {
    const sync = () => setRoute(readParentRoute(window.location.search));
    window.addEventListener('popstate', sync);
    return () => window.removeEventListener('popstate', sync);
  }, []);

  const push = useCallback((next: ParentRoute) => {
    window.history.pushState({ [PUSHED]: true }, '', parentRouteHref(window.location, next));
    setRoute(next);
  }, []);
  const replace = useCallback((next: ParentRoute) => {
    window.history.replaceState(null, '', parentRouteHref(window.location, next));
    setRoute(next);
  }, []);

  return {
    ...route,
    /** 從別的分頁（总览、搜尋）直接打開一位：分頁與編號一起推成一格，返回鍵回到原來那一頁。 */
    jumpTo: useCallback((href: string, parentId: number) => {
      const next = { parentId, part: null };
      const base = new URL(href, window.location.origin);
      window.history.pushState({ [PUSHED]: true }, '', parentRouteHref(base, next));
      setRoute(next);
    }, []),
    openParent: useCallback((parentId: number) => push({ parentId, part: null }), [push]),
    openPart: useCallback((parentId: number, part: ParentPart) => push({ parentId, part }), [push]),
    /** 關掉彈窗。 */
    closePart: useCallback((parentId: number) => {
      if (isPushed()) window.history.back();
      else replace({ parentId, part: null });
    }, [replace]),
    /** 回列表。 */
    closeParent: useCallback(() => {
      if (isPushed()) window.history.back();
      else replace(NONE);
    }, [replace]),
    /** 這一位已經不在了（刪除、改派走）或換了視野：不留他的網址。 */
    leave: useCallback(() => replace(NONE), [replace]),
  };
}

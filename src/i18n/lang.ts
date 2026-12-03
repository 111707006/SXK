import { useSyncExternalStore } from 'react';
import { useReportLayout } from '../utils/reportLayout';

/**
 * T1 中英雙語（客戶 2026-12-03，規格 `docs/specs/t1-bilingual.md`）：家長端的語言。
 *
 * - 伺服器開關 `T1_BILINGUAL` 由 `GET /api/report-config` 帶來（`bilingual`）。**關著＝一律中文**：
 *   就算這支手機上存過 `en`，畫面也照中文畫、切換鈕不出現 —— 關開關就是回退。
 * - 家長選的語言存在這支手機上（`localStorage`），下次進站照舊。不進帳號、不進伺服器：
 *   語言是這支手機上的看法，不是孩子的資料。
 * - 存下來的資料（成績的 `dimensionName`、作答值）**一律照舊是中文**；畫面依 `dimensionId`／題號換字。
 *   後台、匯出、T2 推薦讀到的東西與開關無關。報告的文字是生成那一刻的語言（快照上的 `lang`）。
 */
export type Lang = 'zh' | 'en';

const STORAGE_KEY = 'sxk.lang';

function readStored(): Lang {
  try {
    return globalThis.localStorage?.getItem(STORAGE_KEY) === 'en' ? 'en' : 'zh';
  } catch {
    return 'zh';
  }
}

let stored: Lang = readStored();
const listeners = new Set<() => void>();

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => { listeners.delete(listener); };
}

/** 換語言（切換鈕用）。存不進去（私密模式）就只在這個分頁有效。 */
export function setLang(lang: Lang) {
  stored = lang;
  try {
    globalThis.localStorage?.setItem(STORAGE_KEY, lang);
  } catch {
    // 存不進去：這個分頁照樣換，下次進站回中文
  }
  listeners.forEach(l => l());
}

/** 開關與存的語言合起來：開關關著（或還沒問到）一律中文。純函式，測試用。 */
export function effectiveLang(bilingual: boolean, chosen: Lang): Lang {
  return bilingual ? chosen : 'zh';
}

/** 雙語開了沒（畫不畫切換鈕）。 */
export function useBilingual(): boolean {
  return useReportLayout().bilingual;
}

/** 目前畫面的語言。 */
export function useLang(): Lang {
  const bilingual = useBilingual();
  const chosen = useSyncExternalStore(subscribe, () => stored, () => 'zh' as Lang);
  return effectiveLang(bilingual, chosen);
}

/** 依語言挑字：`tr('中文', 'English')`。中文那一半就是原本的字，開關關著時一字不變。 */
export type Tr = (zh: string, en: string) => string;

export function trFor(lang: Lang): Tr {
  return lang === 'en' ? (_zh, en) => en : zh => zh;
}

export function useTr(): Tr {
  return trFor(useLang());
}

/** 只給測試：回到預設。 */
export function resetLangForTest(lang: Lang = 'zh') {
  stored = lang;
  listeners.clear();
}

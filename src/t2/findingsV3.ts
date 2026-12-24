/**
 * 完整版題庫的報告快照 `T2FindingsV3`（T2 v3 題庫規格 §5.2）。純函式。
 *
 * 與 9/08 的 `T2Findings`（`findings.ts`）是兩個形狀，靠 `toolkitVersion` 分流：舊快照照存的樣子讀，新的走這一個。
 * 同一個哲學：家長按「生成」時拍一張，寫下後不改；報告、活動、目標只讀它，不回頭讀原始答案。
 *
 * 多記兩樣舊的沒有的：
 * - `recommended`：這一次推薦引擎推了哪些（§5.1「判定讀快照，不讀當下重算的推薦」）；
 * - `notices`：報告最上方要出一句的情形（TIC 的轉介旗標、EMO 功能影響高、ASQ3 轉介……），照工具給的旗標收集。
 *
 * 「近 3 個月」＝ 90 天（R-29 暫採）：引擎的「做過了」與報告收哪幾筆用同一個。
 */

import { judgeDimensionsV3, type DimensionFindingV3 } from './judgeV3';
import type { ToolResultV3 } from './kitv3/submit';
// 只取型別：這一檔前端也會載（`isFindingsV3`），量表详解要用整套題庫，算的那一支在 `scaleDetailEntries.ts`（只有伺服器載）。
import type { ScaleDetail } from './scaleDetail';
import { nextStepsOf, type NextSteps } from './nextSteps';
import { TOOLKIT_VERSION_V3, type ToolkitVersionV3 } from './kitv3/types';
import type { DimensionCode, T1Flag } from './types';

export const RULES_VERSION_V3 = 'v3-2026-10-07' as const;
export const RECENT_DAYS = 90;

export interface T2FindingsV3 {
  version: 4;
  toolkitVersion: ToolkitVersionV3;
  rulesVersion: typeof RULES_VERSION_V3;
  child: { assessedAgeMonth: number; sex?: 'boy' | 'girl' };
  t1: Record<DimensionCode, T1Flag>;
  /** 這一次推薦引擎推的量表（客規代碼）。 */
  recommended: string[];
  /** 九個都在，順序照 `DIMENSION_CODES`。 */
  dimensions: DimensionFindingV3[];
  /** 算進來的結果：每支最新一筆、近 90 天內，依交卷順序。 */
  toolResults: ToolResultV3[];
  /** 報告最上方要出一句的情形：哪一支、哪一個旗標。 */
  notices: Array<{ toolId: string; flag: string }>;
  /**
   * 跟 T1 有關的提示（安全、社交溝通警訊、抽動、醫療、聽力，ADR-0011），生成當下照入口那一份存的家長端原句；
   * `book` 是底下要不要附預約按鈕。2026-10-08 之前的快照沒有這一欄。
   */
  t1Notices?: Array<{ kind: string; text: string; book: boolean }>;
  /**
   * 量表详解（規格 `t2-v3-scale-detail-report.md`，開關 `T2_SCALE_DETAIL`）：每支一份，順序同 `toolResults`；沒有详解的工具（氣質）不列。
   * 生成當下算好存下來，之後照存的樣子讀（題庫說明或講法改了，舊報告不變）。沒開開關、或 2026-10-15 之前的快照沒有這一欄。
   */
  scaleDetails?: ScaleDetailEntry[];
  /**
   * 「接下来可以做什么」的結果（`nextSteps.ts`，開關 `T2_NEXT_STEPS`）：生成當下算一次，之後照存的讀。
   * 沒開開關、或 2026-12-25 之前的快照沒有這一欄，報告就不畫那一塊，不補算。
   */
  nextSteps?: NextSteps;
  /** 見 `T2Findings.raterV2`（#70）。 */
  raterV2?: true;
  computedAt: string;
}

export interface ScaleDetailEntry {
  toolId: string;
  detail: ScaleDetail;
  /** 同一支更早的一次完整作答（不限 90 天）：各面向那時候的題數，畫面寫「上次 4/8 → 这次 6/8」。沒有就不出。 */
  previous?: { computedAt: string; facets: Array<{ key: string; counts: [number, number, number] }> };
}

/** 報告最上方要講的旗標（其餘旗標只進後台）。 */
export const NOTICE_FLAGS: ReadonlyArray<string> = ['refer', 'priority', 'regression', 'impact_high', 'insufficient', 'too_many_na'];

/** 每支工具最新的一筆，只收 `now` 往前 90 天內交的；依交卷順序。 */
export function recentResultsV3<T extends { createdAt: string; result: ToolResultV3 }>(records: ReadonlyArray<T>, now: Date): T[] {
  const since = now.getTime() - RECENT_DAYS * 24 * 60 * 60 * 1000;
  const latest = new Map<string, T>();
  for (const r of records) {
    const t = Date.parse(r.createdAt);
    if (Number.isNaN(t) || t < since || t > now.getTime()) continue;
    latest.set(r.result.toolId, r);
  }
  return [...latest.values()].sort((a, b) => Date.parse(a.createdAt) - Date.parse(b.createdAt));
}

export interface BuildFindingsV3Input {
  t1: Record<DimensionCode, T1Flag>;
  t1Notices?: T2FindingsV3['t1Notices'];
  recommended: ReadonlyArray<string>;
  /** 這位家長完整版的全部交卷（`listToolResultsV3`），這裡挑近 90 天每支最新。 */
  records: ReadonlyArray<{ createdAt: string; result: ToolResultV3 }>;
  sex?: 'boy' | 'girl';
  /** 沒有任何結果時的測評月齡（報告講「那時候」的月齡；有結果就取最新那一筆的）。 */
  fallbackAgeMonth: number;
  now: Date;
  /** 量表详解（`T2_SCALE_DETAIL` 開著時由伺服器用 `scaleDetailEntries.ts` 算好傳進來）；沒傳就不存這一欄。 */
  scaleDetails?: ScaleDetailEntry[];
  /** `T2_NEXT_STEPS` 開著：順便算「接下来可以做什么」存進快照；沒傳就不存這一欄。 */
  nextSteps?: boolean;
}

export function buildFindingsV3(input: BuildFindingsV3Input): T2FindingsV3 {
  const picked = recentResultsV3(input.records, input.now).map(r => r.result);
  const assessedAgeMonth = picked.length ? picked[picked.length - 1].assessedAgeMonth : input.fallbackAgeMonth;
  const findings: T2FindingsV3 = {
    version: 4,
    toolkitVersion: TOOLKIT_VERSION_V3,
    rulesVersion: RULES_VERSION_V3,
    child: { assessedAgeMonth, ...(input.sex ? { sex: input.sex } : {}) },
    t1: { ...input.t1 },
    recommended: [...input.recommended],
    dimensions: judgeDimensionsV3({ ageMonth: assessedAgeMonth, t1: input.t1, recommended: input.recommended, results: picked }),
    toolResults: picked,
    ...(input.t1Notices ? { t1Notices: input.t1Notices.map(n => ({ ...n })) } : {}),
    notices: picked.flatMap(r => (r.score.flags ?? []).filter(f => NOTICE_FLAGS.includes(f)).map(flag => ({ toolId: r.toolId, flag }))),
    ...(input.scaleDetails ? { scaleDetails: input.scaleDetails } : {}),
    computedAt: input.now.toISOString(),
  };
  return input.nextSteps ? { ...findings, nextSteps: nextStepsOf(findings) } : findings;
}

/**
 * 開關組合（server.ts 啟動時呼叫）：完整版的快照只有維度判定、沒有舊配對要的標籤，每週活動只能走 v3 推送規則 ——
 * 開了 `T2_RECOMMEND_V3` 卻沒開 `TRAINING_PUSH_V3`，丟錯讓程序起不來，不要等第一位家長打開線上干預才 500。
 */
export function assertV3Switches(recommendV3: boolean, trainingPushV3: boolean, scaleDetail = false): void {
  if (recommendV3 && !trainingPushV3) {
    throw new Error('T2_RECOMMEND_V3=1 需要同時設 TRAINING_PUSH_V3=1（完整版的報告只能用 v3 推送規則排活動）');
  }
  if (scaleDetail && !recommendV3) {
    throw new Error('T2_SCALE_DETAIL=1 需要同時設 T2_RECOMMEND_V3=1（量表详解只存在完整版的報告快照裡）');
  }
}

/** 讀回來的快照是哪一套（`toolkitVersion` 分流）。 */
export function isFindingsV3(x: { toolkitVersion?: unknown }): boolean {
  return x.toolkitVersion === TOOLKIT_VERSION_V3;
}

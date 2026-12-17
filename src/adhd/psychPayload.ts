/**
 * 成人心理（情緒行為綜合篩查量表·成人版，`ADULT_PAGES.psych`）：檢查 bridge 送上來的個案 JSON，抄出列表要用的幾欄。
 *
 * 個案 JSON 就是客戶頁面「保存档案」那一份（`{...c, opened: true}`，schema `SXK-PSY-12` version 2）。
 * 跟 ADHD 一樣**原樣存**（ADR-0021）。差別是這一份頁面不把結論存進 JSON（報告是畫的時候才算），
 * 所以列表要的「整體關注程度」由這裡照頁面同一套規則算一次 —— 只給列表與導出用，報告畫面仍是客戶頁面自己畫的。
 *
 * 規則抄自頁面（`domainData`、`attention`、`state`、`totalData`），改版時要對一次：
 * - 每方面 5 題，作答 0–4 計分，5＝不清楚不計分；計分題 ≥ 4 題才給分：round(和 × 5 ／ 計分題數)，滿分 20。
 * - 關注程度：分數 ≥16 → 3、≥11 → 2、≥6 → 1，否則 0；有任一題 ≥3 至少 1。
 * - 整體：各方面最高的程度；3 個以上方面 >0 時至少 2。總分是七方面相加（任一方面沒分就沒有總分）。
 *
 * 前後端共用（後台列表讀 `PSYCH_TIERS`）。
 */

export const PSYCH_PAYLOAD_SCHEMA = 'SXK-PSY-12';

/** 七個方面，依頁面順序（`areas`）。 */
export const PSYCH_AREAS: readonly { key: string; name: string }[] = [
  { key: 'depression', name: '情绪状态' },
  { key: 'anxiety', name: '担忧与紧张' },
  { key: 'aggression', name: '冲突性行为' },
  { key: 'suppression', name: '情绪、行为与表达' },
  { key: 'sleep', name: '睡眠状况' },
  { key: 'fear', name: '特定情境反应' },
  { key: 'withdrawal', name: '社交行为' },
];

/** 整體關注程度（頁面的 `ATTENTION`）。代碼存在 `conclusion_status`，字存在 `conclusion_title`。 */
export const PSYCH_TIERS = [
  { status: 'routine', title: '常规关注' },
  { status: 'moderate', title: '适度关注' },
  { status: 'further', title: '进一步关注' },
  { status: 'priority', title: '重点关注' },
] as const;
export type PsychStatus = (typeof PSYCH_TIERS)[number]['status'];

/** 後台列表要標紅的那一級（使用者 2026-12-02：先不做復核，最高一級在後台標紅）。 */
export const PSYCH_FLAG_STATUS: PsychStatus = 'priority';

const UNSURE = 5;

export interface PsychDomain {
  key: string;
  name: string;
  score: number | null;
  tier: number;
}

export interface PsychResult {
  domains: PsychDomain[];
  total: number | null;
  tier: 0 | 1 | 2 | 3;
}

/** `screen` 已經檢查過形狀。 */
export function psychResult(screen: Record<string, { a: (number | null)[] }>): PsychResult {
  const domains = PSYCH_AREAS.map(({ key, name }) => {
    const scored = screen[key].a.filter((n): n is number => Number.isInteger(n) && (n as number) >= 0 && (n as number) <= 4);
    const sum = scored.reduce((a, b) => a + b, 0);
    const score = scored.length >= 4 ? Math.round((sum * 5) / scored.length) : null;
    const s = score ?? 0;
    const byScore = s >= 16 ? 3 : s >= 11 ? 2 : s >= 6 ? 1 : 0;
    const tier = Math.max(byScore, scored.some(n => n >= 3) ? 1 : 0);
    return { key, name, score, tier };
  });
  const focus = domains.filter(d => d.tier > 0).length;
  const tier = Math.max(...domains.map(d => d.tier), focus >= 3 ? 2 : 0) as 0 | 1 | 2 | 3;
  const total = domains.some(d => d.score === null) ? null : domains.reduce((n, d) => n + (d.score as number), 0);
  return { domains, total, tier };
}

export interface PsychPayloadSummary {
  subjectName: string;
  conclusionStatus: PsychStatus;
  conclusionTitle: string;
}

export type PsychPayloadCheck = { ok: true; summary: PsychPayloadSummary } | { ok: false; error: string };

export const PSYCH_PAYLOAD_MAX_BYTES = 64 * 1024;

const isObj = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);

/** 成人版與兒童青少年版共用的形狀檢查；回姓名與作答，結論由各版自己算。 */
function checkPsychShape(
  payload: unknown,
  kind: 'adult' | 'child',
): { ok: true; name: string; screen: Record<string, { a: number[] }> } | { ok: false; error: string } {
  if (!isObj(payload)) return { ok: false, error: 'payload 不是物件' };
  if (JSON.stringify(payload).length > PSYCH_PAYLOAD_MAX_BYTES) return { ok: false, error: 'payload 太大' };
  if (payload.schema !== PSYCH_PAYLOAD_SCHEMA || payload.version !== 2 || payload.kind !== kind) {
    return { ok: false, error: 'schema 不對' };
  }
  const name = typeof payload.name === 'string' ? payload.name.trim() : '';
  if (!name || name.length > 100) return { ok: false, error: '姓名不對' };
  const [lowestAge, highestAge] = kind === 'adult' ? [18, 120] : [6, 18];
  if (!Number.isInteger(payload.age) || (payload.age as number) < lowestAge || (payload.age as number) > highestAge) {
    return { ok: false, error: '年龄不對' };
  }
  const screen = payload.screen;
  if (!isObj(screen)) return { ok: false, error: '作答不對' };
  for (const { key } of PSYCH_AREAS) {
    const s = screen[key];
    // 交卷時頁面要求 35 題都答（「不清楚」也算答了），所以這裡不收空格。
    if (!isObj(s) || !Array.isArray(s.a) || s.a.length !== 5 || !s.a.every(n => Number.isInteger(n) && n >= 0 && n <= UNSURE)) {
      return { ok: false, error: '作答不對' };
    }
  }
  return { ok: true, name, screen: screen as Record<string, { a: number[] }> };
}

export function checkPsychPayload(payload: unknown): PsychPayloadCheck {
  const shape = checkPsychShape(payload, 'adult');
  if (!shape.ok) return shape;
  const { tier } = psychResult(shape.screen);
  return {
    ok: true,
    summary: { subjectName: shape.name, conclusionStatus: PSYCH_TIERS[tier].status, conclusionTitle: PSYCH_TIERS[tier].title },
  };
}

// ── 兒童青少年版（2026-12-17，`ADULT_PAGES.psych_child`）──
// 個案 JSON 同成人版（`kind: 'child'`、6–18 歲、學段 primary／middle／high）。各方面分數同一套算法；
// 整體結論照兒童版頁面的 `summary`（跟成人版不同，抄自頁面，改版時要對一次）：
// - 需要重點關注的方面：分數 ≥6，或任一題 ≥3（「大部分」以上）。
// - 沒有 → 0；3 個以上方面、或其中任一方面分數 ≥11 → 2；其他 → 1。

/** 兒童版的整體結論（頁面報告頂端那一句的標題）。 */
export const PSYCH_CHILD_TIERS = [
  { status: 'routine', title: '目前各方面暂未达到重点关注程度' },
  { status: 'consult', title: '建议咨询专业人员进一步评估' },
  { status: 'urgent', title: '建议尽快寻求专业协助' },
] as const;
export type PsychChildStatus = (typeof PSYCH_CHILD_TIERS)[number]['status'];

/** 後台列表標紅的那一級（同成人版：最高一級）。 */
export const PSYCH_CHILD_FLAG_STATUS: PsychChildStatus = 'urgent';

/** 兒童版：各方面同 `psychResult`，`tier` 照兒童版的規則（0–2）。 */
export function psychChildResult(screen: Record<string, { a: (number | null)[] }>): { domains: PsychDomain[]; total: number | null; tier: 0 | 1 | 2 } {
  const { domains, total } = psychResult(screen);
  const focus = PSYCH_AREAS.filter(({ key }) => {
    const a = screen[key].a.filter((n): n is number => Number.isInteger(n) && (n as number) >= 0 && (n as number) <= 4);
    const score = domains.find(d => d.key === key)?.score ?? null;
    return (score !== null && score >= 6) || a.some(n => n >= 3);
  }).map(({ key }) => key);
  const tier: 0 | 1 | 2 = !focus.length
    ? 0
    : focus.length >= 3 || focus.some(k => (domains.find(d => d.key === k)?.score ?? 0) >= 11)
      ? 2
      : 1;
  return { domains, total, tier };
}

export function checkPsychChildPayload(
  payload: unknown,
): { ok: true; summary: { subjectName: string; conclusionStatus: PsychChildStatus; conclusionTitle: string } } | { ok: false; error: string } {
  const shape = checkPsychShape(payload, 'child');
  if (!shape.ok) return shape;
  const { tier } = psychChildResult(shape.screen);
  return {
    ok: true,
    summary: { subjectName: shape.name, conclusionStatus: PSYCH_CHILD_TIERS[tier].status, conclusionTitle: PSYCH_CHILD_TIERS[tier].title },
  };
}

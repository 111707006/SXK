/**
 * 兒少 ADHD（`ADULT_PAGES.child`）：檢查 bridge 送上來的那一份，抄出列表要用的幾欄。
 *
 * 送上來的就是客戶頁面「导出记录」那一份：`{format:'sxk-family-assessment', version:1, session}`，一個孩子一次評估
 * （`session`）一筆，裡面 `records` 是每份量表的作答。跟另外兩個模組一樣**原樣存**、不重算分數（ADR-0021）：
 * 報告是客戶頁面畫的時候才算的，備份裡沒有結論；bridge 另外用頁面自己的 `window.Nodes.get` 算一份分數摘要
 * 放在 `summary`（每份量表各維度的分數與關注程度，同報告「本次结果一览」），列表的結論與導出的分數讀它。
 * 沒有 `summary` 的（舊資料）列表上只寫「已完成 N 份量表」。
 *
 * 前後端共用（後台導出也讀 `childDoneCount`）。
 */

const isObj = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);

export const CHILD_PAYLOAD_FORMAT = 'sxk-family-assessment';
/** 客戶頁面自己的備份上限是 3 MB；作答加上敘事取樣的文字實測幾十 KB，這裡收到 1 MB。 */
export const CHILD_PAYLOAD_MAX_BYTES = 1024 * 1024;
export const CHILD_STATUS = 'done';

/** 關注程度（頁面的 `levelOf`），由高到低。代碼存 `conclusion_status`。 */
export const CHILD_TIERS = [
  { status: 'priority', title: '重点关注' },
  { status: 'further', title: '进一步关注' },
  { status: 'moderate', title: '适度关注' },
  { status: 'routine', title: '常规关注' },
] as const;
/** 後台列表要標紅的那一級（同成人心理）。 */
export const CHILD_FLAG_STATUS = 'priority';

export interface ChildSummaryNode {
  label: string;
  value: string;
  /** `CHILD_TIERS` 的字，或「仅看分数」。 */
  level: string;
}
export interface ChildSummaryForm {
  id: string;
  title: string;
  nodes: ChildSummaryNode[];
}

const short = (v: unknown, max: number): v is string => typeof v === 'string' && v.length <= max;

/** bridge 算的分數摘要；沒有或形狀不對回 `null`。 */
export function childSummaryOf(payload: unknown): ChildSummaryForm[] | null {
  const summary = isObj(payload) ? payload.summary : null;
  const forms = isObj(summary) ? summary.forms : null;
  if (!Array.isArray(forms) || forms.length > 60) return null;
  const out: ChildSummaryForm[] = [];
  for (const f of forms) {
    if (!isObj(f) || !short(f.id, 60) || !short(f.title, 100) || !Array.isArray(f.nodes) || f.nodes.length > 40) return null;
    const nodes: ChildSummaryNode[] = [];
    for (const n of f.nodes) {
      if (!isObj(n) || !short(n.label, 100) || !short(n.value, 200) || !short(n.level, 20)) return null;
      nodes.push({ label: n.label, value: n.value, level: n.level });
    }
    out.push({ id: f.id, title: f.title, nodes });
  }
  return out;
}

/** 摘要裡最高的關注程度（沒有摘要、或全部「仅看分数」回 `null`）。 */
export function childTopTier(forms: ChildSummaryForm[] | null): (typeof CHILD_TIERS)[number] | null {
  if (!forms) return null;
  const levels = new Set(forms.flatMap(f => f.nodes.map(n => n.level)));
  return CHILD_TIERS.find(t => levels.has(t.title)) ?? null;
}

export interface ChildPayloadSummary {
  subjectName: string;
  conclusionStatus: string;
  conclusionTitle: string;
}
export type ChildPayloadCheck = { ok: true; summary: ChildPayloadSummary } | { ok: false; error: string };

const DATE = /^\d{4}-\d{2}-\d{2}$/;

/** 已完成的量表有幾份（形狀不對回 0）。 */
export function childDoneIds(payload: unknown): string[] {
  const session = isObj(payload) ? payload.session : null;
  const records = isObj(session) ? session.records : null;
  if (!isObj(records)) return [];
  return Object.keys(records).filter(id => isObj(records[id]) && (records[id] as Record<string, unknown>).status === 'done');
}

export function checkChildPayload(payload: unknown): ChildPayloadCheck {
  if (!isObj(payload)) return { ok: false, error: 'payload 不是物件' };
  if (JSON.stringify(payload).length > CHILD_PAYLOAD_MAX_BYTES) return { ok: false, error: 'payload 太大' };
  if (payload.format !== CHILD_PAYLOAD_FORMAT || payload.version !== 1) return { ok: false, error: 'format 不對' };
  const session = payload.session;
  if (!isObj(session)) return { ok: false, error: 'session 不對' };
  if (typeof session.id !== 'string' || !session.id || session.id.length > 150) return { ok: false, error: '记录编号不對' };
  const name = typeof session.name === 'string' ? session.name.trim() : '';
  if (!name || name.length > 100) return { ok: false, error: '称呼不對' };
  if (typeof session.dob !== 'string' || !DATE.test(session.dob) || typeof session.date !== 'string' || !DATE.test(session.date)) {
    return { ok: false, error: '日期不對' };
  }
  const records = session.records;
  if (!isObj(records) || Object.keys(records).length > 60) return { ok: false, error: '量表记录不對' };
  for (const [id, r] of Object.entries(records)) {
    if (id.length > 60 || !isObj(r) || !isObj(r.answers) || (r.status !== 'done' && r.status !== 'draft')) {
      return { ok: false, error: '量表记录不對' };
    }
  }
  const done = childDoneIds(payload).length;
  // bridge 只在至少完成一份時送；一份都沒完成的不存（列表上會是一筆沒有報告的東西）。
  if (done === 0) return { ok: false, error: '还没有完成的量表' };
  if (payload.summary !== undefined && childSummaryOf(payload) === null) return { ok: false, error: '分数摘要不對' };
  const top = childTopTier(childSummaryOf(payload));
  return {
    ok: true,
    summary: {
      subjectName: name,
      conclusionStatus: top?.status ?? CHILD_STATUS,
      conclusionTitle: top ? `${top.title} · 已完成 ${done} 份量表` : `已完成 ${done} 份量表`,
    },
  };
}

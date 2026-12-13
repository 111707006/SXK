/**
 * 兒少 ADHD（`ADULT_PAGES.child`）：檢查 bridge 送上來的那一份，抄出列表要用的幾欄。
 *
 * 送上來的就是客戶頁面「导出记录」那一份：`{format:'sxk-family-assessment', version:1, session}`，一個孩子一次評估
 * （`session`）一筆，裡面 `records` 是每份量表的作答。跟另外兩個模組一樣**原樣存**、不重算分數（ADR-0021）：
 * 報告是客戶頁面畫的時候才算的，JSON 裡沒有結論，所以列表上寫「已完成 N 份量表」。
 *
 * 前後端共用（後台導出也讀 `childDoneCount`）。
 */

export const CHILD_PAYLOAD_FORMAT = 'sxk-family-assessment';
/** 客戶頁面自己的備份上限是 3 MB；作答加上敘事取樣的文字實測幾十 KB，這裡收到 1 MB。 */
export const CHILD_PAYLOAD_MAX_BYTES = 1024 * 1024;
export const CHILD_STATUS = 'done';

export interface ChildPayloadSummary {
  subjectName: string;
  conclusionStatus: string;
  conclusionTitle: string;
}
export type ChildPayloadCheck = { ok: true; summary: ChildPayloadSummary } | { ok: false; error: string };

const isObj = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);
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
  return { ok: true, summary: { subjectName: name, conclusionStatus: CHILD_STATUS, conclusionTitle: `已完成 ${done} 份量表` } };
}

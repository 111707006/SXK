/**
 * `adhd_assessments` 的受評者端資料層（成人 ADHD，`APP_MODE=adhd`，設計第 4 節）。
 *
 * 每一句都帶 `user_id`：讀一筆是 `WHERE id = ? AND user_id = ?`，別人的那一筆換個 id 也讀不到。
 * 後台的查詢不在這裡 —— 那些要帶公司條件，走 `src/admin/adminStore.ts`（`test/adminScope.structure.test.ts`）。
 */
import { getPool } from './mysql';
import type { AdultModule } from '../adhd/page';

export interface AdhdAssessmentUpsert {
  module: AdultModule;
  clientCaseId: string;
  pageVersion: string;
  payload: unknown;
  subjectName: string;
  conclusionStatus: string;
  conclusionTitle: string;
}

export interface AdhdAssessmentListItem {
  id: number;
  module: string;
  subjectName: string;
  conclusionStatus: string;
  conclusionTitle: string;
  createdAt: string;
  updatedAt: string;
}

function pool() {
  const p = getPool();
  if (!p) throw new Error('MySQL pool is not available');
  return p;
}

const iso = (v: unknown) => (v instanceof Date ? v.toISOString() : String(v));

/**
 * 同一位、同一份個案只有一列：有就更新，沒有就新增。回那一列的 id。
 * `module` 不在更新的欄位裡：同一份個案不會換模組（clientCaseId 是 bridge 各自產的亂數）。
 */
export async function upsertAdhdAssessment(userId: number, input: AdhdAssessmentUpsert): Promise<number> {
  const [res] = await pool().execute(
    `INSERT INTO adhd_assessments
       (user_id, module, client_case_id, page_version, payload, subject_name, conclusion_status, conclusion_title)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?)
     ON DUPLICATE KEY UPDATE
       id = LAST_INSERT_ID(id), page_version = VALUES(page_version), payload = VALUES(payload),
       subject_name = VALUES(subject_name), conclusion_status = VALUES(conclusion_status),
       conclusion_title = VALUES(conclusion_title)`,
    [
      userId,
      input.module,
      input.clientCaseId,
      input.pageVersion,
      JSON.stringify(input.payload),
      input.subjectName,
      input.conclusionStatus,
      input.conclusionTitle,
    ],
  );
  return Number((res as { insertId: number }).insertId);
}

/** 自己的歷次，新到舊。 */
export async function listAdhdAssessments(userId: number): Promise<AdhdAssessmentListItem[]> {
  const [rows] = await pool().execute(
    `SELECT id, module, subject_name, conclusion_status, conclusion_title, created_at, updated_at
       FROM adhd_assessments WHERE user_id = ? ORDER BY created_at DESC, id DESC LIMIT 200`,
    [userId],
  );
  return (rows as Record<string, unknown>[]).map(r => ({
    id: Number(r.id),
    module: String(r.module),
    subjectName: String(r.subject_name),
    conclusionStatus: String(r.conclusion_status),
    conclusionTitle: String(r.conclusion_title),
    createdAt: iso(r.created_at),
    updatedAt: iso(r.updated_at),
  }));
}

/** 自己的一筆（別人的回 null）。 */
export async function findAdhdAssessmentPayload(
  userId: number,
  id: number,
): Promise<{ payload: unknown; module: string } | null> {
  const [rows] = await pool().execute('SELECT payload, module FROM adhd_assessments WHERE id = ? AND user_id = ?', [
    id,
    userId,
  ]);
  const row = (rows as { payload: unknown; module: string }[])[0];
  if (!row) return null;
  return { payload: typeof row.payload === 'string' ? JSON.parse(row.payload) : row.payload, module: String(row.module) };
}

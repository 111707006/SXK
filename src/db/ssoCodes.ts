/**
 * `sso_codes`（專案 A）的資料層：跨站免重新登入的一次性碼（docs/specs/client-changes-2026-12-25-four-items.md 第 1 節）。
 *
 * 跟 `handoff_codes` 相反：**2 分鐘到期、只能用一次**。用沒用過由一句 UPDATE 的條件決定（`used_at IS NULL`），
 * 看改到幾列 —— 先 SELECT 再 UPDATE 的話，兩個同時來的請求都會讀到「還沒用過」。
 * 時間一律交給資料庫的時鐘（`NOW()`），同 `sms_codes`。
 */
import type { ResultSetHeader } from 'mysql2/promise';
import { getPool } from './mysql';
import type { SsoTarget } from '../sso/link';

function pool() {
  const p = getPool();
  if (!p) throw new Error('MySQL not configured');
  return p;
}

export async function createSsoCode(input: {
  userId: number;
  codeHash: string;
  target: SsoTarget;
  ttlSec: number;
}): Promise<void> {
  await pool().execute(
    `INSERT INTO sso_codes (code_hash, user_id, target, expires_at) VALUES (?, ?, ?, DATE_ADD(NOW(), INTERVAL ? SECOND))`,
    [input.codeHash, input.userId, input.target, input.ttlSec],
  );
}

/**
 * 兌換一次：還沒用過、沒過期、（呼叫端說了是哪一站時）發給那一站的碼 → 標成用過，回那位家長現在的手機號。
 * 其餘一律 `null`，不分原因。發給別站的碼在條件裡就擋掉，不會被用掉。
 */
export async function redeemSsoCode(
  codeHash: string,
  target: SsoTarget | null,
): Promise<{ phone: string | null; target: SsoTarget } | null> {
  const p = pool();
  const [result] = await p.execute(
    `UPDATE sso_codes SET used_at = NOW()
      WHERE code_hash = ? AND used_at IS NULL AND expires_at > NOW()${target === null ? '' : ' AND target = ?'}`,
    target === null ? [codeHash] : [codeHash, target],
  );
  if ((result as ResultSetHeader).affectedRows !== 1) return null;
  const [rows] = await p.execute(
    `SELECT u.phone, c.target FROM sso_codes c JOIN users u ON u.id = c.user_id
      WHERE c.code_hash = ? AND u.disabled_at IS NULL LIMIT 1`,
    [codeHash],
  );
  const row = (rows as any[])[0];
  return row ? { phone: row.phone ?? null, target: row.target } : null;
}

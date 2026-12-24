/**
 * `fitness_passes`（線上體適能會員）與 `fitness_tickets`（跳到合作方網頁的一次性票據）的資料層。
 * 規則在 `src/fitness/pass.ts`。會員一段寫下就不改，續買是新的一段。票據的時效一律用資料庫的時鐘（`NOW()`）。
 */
import type { ResultSetHeader } from 'mysql2/promise';
import { getPool } from './mysql';
import { newFitnessMemberId } from '../fitness/core';
import { nextFitnessRange, type FitnessMonths } from '../fitness/pass';
import type { PassRange } from '../t2/trainingPass';

export interface FitnessPass extends PassRange {
  memberId: string;
}

function pool() {
  const p = getPool();
  if (!p) throw new Error('MySQL not configured');
  return p;
}

const COLUMNS = `member_id, DATE_FORMAT(starts_on, '%Y-%m-%d') AS starts_on, DATE_FORMAT(ends_on, '%Y-%m-%d') AS ends_on`;
const toPass = (r: any): FitnessPass => ({ memberId: String(r.member_id), startsOn: String(r.starts_on), endsOn: String(r.ends_on) });

export async function listFitnessPasses(userId: number): Promise<FitnessPass[]> {
  const [rows] = await pool().execute(`SELECT ${COLUMNS} FROM fitness_passes WHERE user_id = ? ORDER BY id ASC`, [userId]);
  return (rows as any[]).map(toPass);
}

export async function listFitnessPassesByMember(memberId: string): Promise<FitnessPass[]> {
  const [rows] = await pool().execute(`SELECT ${COLUMNS} FROM fitness_passes WHERE member_id = ? ORDER BY id ASC`, [memberId]);
  return (rows as any[]).map(toPass);
}

/**
 * 一筆付款發一段會員。先鎖住這位家長再讀既有的幾段：兩筆同時結算時，第二段接在第一段後面、會員編號也只產生一次。
 * 同一筆付款已經發過（`payment_id` 唯一）回 false。
 */
export async function grantFitnessPass(input: { userId: number; paymentId: number; months: FitnessMonths; today: string }): Promise<boolean> {
  const conn = await pool().getConnection();
  try {
    await conn.beginTransaction();
    await conn.execute('SELECT id FROM users WHERE id = ? FOR UPDATE', [input.userId]);
    const [rows] = await conn.execute(`SELECT ${COLUMNS} FROM fitness_passes WHERE user_id = ? ORDER BY id ASC`, [input.userId]);
    const passes = (rows as any[]).map(toPass);
    const range = nextFitnessRange(passes, input.today, input.months);
    await conn.execute(
      'INSERT INTO fitness_passes (user_id, member_id, starts_on, ends_on, months, payment_id) VALUES (?, ?, ?, ?, ?, ?)',
      [input.userId, passes[0]?.memberId ?? newFitnessMemberId(), range.startsOn, range.endsOn, input.months, input.paymentId],
    );
    await conn.commit();
    return true;
  } catch (err: any) {
    await conn.rollback().catch(() => undefined);
    if (err?.code === 'ER_DUP_ENTRY') return false;
    throw err;
  } finally {
    conn.release();
  }
}

/** 存一張票據（只存雜湊），2 分鐘有效；順手清掉這位家長一天前的舊票據，表不會一直長。 */
export async function createFitnessTicket(userId: number, ticketHash: string): Promise<void> {
  const p = pool();
  await p.execute('DELETE FROM fitness_tickets WHERE user_id = ? AND expires_at < NOW() - INTERVAL 1 DAY', [userId]);
  await p.execute('INSERT INTO fitness_tickets (user_id, ticket_hash, expires_at) VALUES (?, ?, NOW() + INTERVAL 2 MINUTE)', [userId, ticketHash]);
}

/**
 * 兌換票據：存在、沒過期、沒用過才改得到那一列，兩個請求同時來只有一個改得到（`affectedRows`）。
 * 改到了回那位家長的使用者編號；其他一律 null，不分原因。
 */
export async function redeemFitnessTicket(ticketHash: string): Promise<number | null> {
  const p = pool();
  const [result] = await p.execute(
    'UPDATE fitness_tickets SET used_at = NOW() WHERE ticket_hash = ? AND used_at IS NULL AND expires_at > NOW()',
    [ticketHash],
  );
  if ((result as ResultSetHeader).affectedRows !== 1) return null;
  const [rows] = await p.execute('SELECT user_id FROM fitness_tickets WHERE ticket_hash = ? LIMIT 1', [ticketHash]);
  const row = (rows as any[])[0];
  return row ? Number(row.user_id) : null;
}

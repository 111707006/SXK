import { beforeEach, describe, expect, it, vi } from 'vitest';

/** 付款那一列怎麼寫：體適能要帶月數（結算只拿得到這一列），T2／T3／訓練計劃的 INSERT 照舊。假連線池，不連資料庫。 */
const io = vi.hoisted(() => ({ calls: [] as Array<{ sql: string; params: unknown[] }> }));
vi.mock('mysql2/promise', () => {
  const run = async (sql: string, params: unknown[]) => {
    io.calls.push({ sql: sql.replace(/\s+/g, ' ').trim(), params });
    return [/^INSERT/i.test(sql.trim()) ? { insertId: 9 } : []];
  };
  return { default: { createPool: () => ({ execute: run, query: run, on: () => {} }) } };
});
Object.assign(process.env, { MYSQL_HOST: '127.0.0.1', MYSQL_USER: 'x', MYSQL_PASSWORD: 'x', MYSQL_DATABASE: 'x' });
const db = await import('../src/db/mysql');

const WITH_MONTHS = "INSERT INTO payments (user_id, out_trade_no, amount_fen, status, scope, dimension_id, months) VALUES (?, ?, ?, 'pending', ?, ?, ?)";
const PLAIN = "INSERT INTO payments (user_id, out_trade_no, amount_fen, status, scope, dimension_id) VALUES (?, ?, ?, 'pending', ?, ?)";
const row = { userId: 1, outTradeNo: 'N', amountFen: 100, dimensionId: null };

beforeEach(() => { io.calls.length = 0; });

describe('createPayment', () => {
  it.each(['plan', 'fitness'] as const)('%s 記月數', async scope => {
    expect(await db.createPayment({ ...row, scope, months: 3 })).toBe(9);
    expect(io.calls).toEqual([{ sql: WITH_MONTHS, params: [1, 'N', 100, scope, null, 3] }]);
  });
  it('T2、T3 不碰 months', async () => {
    await db.createPayment({ ...row, scope: 't2' });
    await db.createPayment({ ...row, scope: 't3', dimensionId: 'gross_motor' });
    expect(io.calls).toEqual([
      { sql: PLAIN, params: [1, 'N', 100, 't2', null] },
      { sql: PLAIN, params: [1, 'N', 100, 't3', 'gross_motor'] },
    ]);
  });
});

it('重複付款：訓練計劃與體適能可以續買，只看 30 分鐘內；T2／T3 不限時間', async () => {
  await db.findDuplicatePaid({ id: 5, user_id: 1, scope: 'fitness', months: 3 });
  expect(io.calls[0].sql).toContain("(scope NOT IN ('plan', 'fitness') OR paid_at >= NOW() - INTERVAL 30 MINUTE)");
});

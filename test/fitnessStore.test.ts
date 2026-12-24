import { beforeEach, describe, expect, it, vi } from 'vitest';

/** 體適能會員與票據的資料層（`src/db/fitness.ts`），用假連線：驗送出去的 SQL、交易順序與「只有一次」靠什麼。 */
const io = vi.hoisted(() => ({
  log: [] as string[],
  params: [] as unknown[][],
  rows: [] as any[],
  affected: 1,
  insertError: null as any,
}));
vi.mock('../src/db/mysql', () => {
  const execute = async (sql: string, params: unknown[] = []) => {
    const s = sql.replace(/\s+/g, ' ').trim();
    io.log.push(s);
    io.params.push(params);
    if (s.startsWith('INSERT') && io.insertError) throw io.insertError;
    if (s.startsWith('SELECT')) return [s.includes('FROM users') ? [{ id: 7 }] : io.rows];
    return [{ affectedRows: io.affected }];
  };
  const step = (name: string) => async () => { io.log.push(name); };
  return {
    getPool: () => ({
      execute,
      getConnection: async () => ({ execute, beginTransaction: step('BEGIN'), commit: step('COMMIT'), rollback: step('ROLLBACK'), release: () => { io.log.push('RELEASE'); } }),
    }),
  };
});

const store = await import('../src/db/fitness');
const grant = () => store.grantFitnessPass({ userId: 7, paymentId: 41, months: 1, today: '2026-12-25' });

beforeEach(() => Object.assign(io, { log: [], params: [], rows: [], affected: 1, insertError: null }));

describe('發會員', () => {
  it('先鎖住這位家長再讀既有的幾段，同一個交易裡寫；第一次產生會員編號', async () => {
    expect(await grant()).toBe(true);
    expect(io.log[0]).toBe('BEGIN');
    expect(io.log[1]).toBe('SELECT id FROM users WHERE id = ? FOR UPDATE');
    expect(io.log[2]).toMatch(/FROM fitness_passes WHERE user_id = \?/);
    expect(io.log[3]).toMatch(/^INSERT INTO fitness_passes/);
    expect(io.log.slice(4)).toEqual(['COMMIT', 'RELEASE']);
    expect(io.params[2]).toEqual([7, expect.stringMatching(/^fm_[0-9a-f]{32}$/), '2026-12-25', '2027-01-23', 1, 41]);
  });
  it('續買：會員編號不變，接在迄日後面', async () => {
    io.rows = [{ member_id: 'fm_old', starts_on: '2026-12-01', ends_on: '2026-12-30' }];
    await grant();
    expect(io.params[2]).toEqual([7, 'fm_old', '2026-12-31', '2027-01-29', 1, 41]);
  });
  it('同一筆付款已經發過：回 false，不丟錯', async () => {
    io.insertError = Object.assign(new Error('dup'), { code: 'ER_DUP_ENTRY' });
    expect(await grant()).toBe(false);
    expect(io.log.slice(-2)).toEqual(['ROLLBACK', 'RELEASE']);
  });
  it('其他錯誤照丟、連線有還', async () => {
    io.insertError = new Error('gone');
    await expect(grant()).rejects.toThrow('gone');
    expect(io.log.slice(-2)).toEqual(['ROLLBACK', 'RELEASE']);
  });
});

describe('票據', () => {
  it('2 分鐘，用資料庫的時鐘；只送雜湊', async () => {
    await store.createFitnessTicket(7, 'h'.repeat(64));
    expect(io.log[1]).toBe('INSERT INTO fitness_tickets (user_id, ticket_hash, expires_at) VALUES (?, ?, NOW() + INTERVAL 2 MINUTE)');
    expect(io.params[1]).toEqual([7, 'h'.repeat(64)]);
  });
  it('兌換：一句 UPDATE 同時看沒用過與沒過期；改不到就是 null、不再往下查', async () => {
    io.rows = [{ user_id: 7 }];
    expect(await store.redeemFitnessTicket('h'.repeat(64))).toBe(7);
    expect(io.log[0]).toBe('UPDATE fitness_tickets SET used_at = NOW() WHERE ticket_hash = ? AND used_at IS NULL AND expires_at > NOW()');
    Object.assign(io, { log: [], affected: 0 });
    expect(await store.redeemFitnessTicket('h'.repeat(64))).toBeNull();
    expect(io.log).toHaveLength(1);
  });
});

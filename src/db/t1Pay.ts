/**
 * T1 篩查站收費（`T1_PAYWALL`，只在專案 B）的資料層：`t1_paywall_targets`、`t1_unlocks`、`t1_code_batches`、`t1_codes`。
 * 規則在 `src/t1pay/rules.ts`。後台那幾支只給全域管理員（`src/t1pay/adminRoutes.ts` 每一支先過 requireGlobal），
 * 所以跨公司的彙總沒有公司條件。
 */
import type mysql from 'mysql2/promise';
import { getPool } from './mysql';
import { isT1Locked, targetKeyOf, T1_UNLOCK_SOURCES, type T1UnlockSource } from '../t1pay/rules';

function pool(): mysql.Pool {
  const p = getPool();
  if (!p) throw new Error('t1Pay：資料庫沒有設定');
  return p;
}

const iso = (v: unknown): string | null => (v instanceof Date ? v.toISOString() : typeof v === 'string' ? v : null);

const priceOf = (r: any): number | null => (r?.price_fen === null || r?.price_fen === undefined ? null : Number(r.price_fen));

// ── 家長端 ──

const ACCESS_SQL = `
  SELECT u.id, c.slug, IFNULL(t.enabled, 0) AS charged, t.price_fen,
         k.user_id AS unlock_user, k.revoked_at,
         EXISTS (SELECT 1 FROM payments p WHERE p.user_id = u.id AND p.scope = 't1' AND p.status = 'success') AS paid
    FROM users u
    LEFT JOIN companies c ON c.id = u.company_id
    LEFT JOIN t1_paywall_targets t ON t.target_key = IF(u.company_id IS NULL, 'unassigned', CONCAT('c:', u.company_id))
    LEFT JOIN t1_unlocks k ON k.user_id = u.id
   WHERE u.id = ?`;

export interface T1Access {
  locked: boolean;
  /** 帳號所屬公司的進站識別碼：叫家長改用微信打開時，連結要帶著它（不帶會登入成另一個帳號，ADR-0002）。 */
  companySlug: string | null;
  /** 這一家自己的價錢（分）；null＝用預設。 */
  ownPriceFen: number | null;
}

/** 這位家長現在被不被擋；沒有這個人回 null。 */
export async function t1AccessOfUser(userId: number): Promise<T1Access | null> {
  const [rows] = await pool().execute(ACCESS_SQL, [userId]);
  return accessOf((rows as any[])[0]);
}

function accessOf(r: any): T1Access | null {
  if (!r) return null;
  const locked = isT1Locked({
    charged: Number(r.charged) === 1,
    unlock: r.unlock_user === null || r.unlock_user === undefined ? null : { revoked: r.revoked_at !== null },
    paid: Number(r.paid) === 1,
  });
  return { locked, companySlug: r.slug ?? null, ownPriceFen: priceOf(r) };
}

/** 發解鎖。之前被收回過的（退款後再買）清掉收回時間。 */
export async function grantT1Unlock(input: { userId: number; source: T1UnlockSource; paymentId?: number | null; codeId?: number | null; grantedBy?: number | null }): Promise<void> {
  await pool().execute(UPSERT_UNLOCK, [input.userId, input.source, input.paymentId ?? null, input.codeId ?? null, input.grantedBy ?? null]);
}

/** 現在有效的解鎖是怎麼來的；沒有（或被收回）回 null。 */
export async function activeT1UnlockSource(userId: number): Promise<T1UnlockSource | null> {
  const [rows] = await pool().execute('SELECT source FROM t1_unlocks WHERE user_id = ? AND revoked_at IS NULL', [userId]);
  return (rows as any[])[0]?.source ?? null;
}

const UPSERT_UNLOCK = `
  INSERT INTO t1_unlocks (user_id, source, payment_id, code_id, granted_by) VALUES (?, ?, ?, ?, ?)
  ON DUPLICATE KEY UPDATE source = VALUES(source), payment_id = VALUES(payment_id), code_id = VALUES(code_id),
    granted_by = VALUES(granted_by), created_at = NOW(), revoked_at = NULL`;

/**
 * 兌一組碼：先鎖住這位家長（同一個人連點、或同時送兩組，一個一個來），已經解鎖就回 `already`、不用掉碼；
 * 再鎖住那一組 → 還沒用、而且是這家公司的（或不限公司的）→ 標成已用、發解鎖。一個交易，任何一步失敗碼還是未用。
 * 別家公司的碼與錯的、用過的回一樣的 `invalid`，不告訴家長是哪一種。
 */
export async function redeemT1Code(userId: number, code: string): Promise<'redeemed' | 'already' | 'invalid'> {
  const conn = await pool().getConnection();
  try {
    await conn.beginTransaction();
    await conn.execute('SELECT id FROM users WHERE id = ? FOR UPDATE', [userId]);
    // 鎖到之後才讀、而且要讀別人剛提交的那一版（預設的隔離等級從第一次讀就定住快照，所以用 FOR UPDATE 讀解鎖那一列）
    const [mine] = await conn.execute('SELECT revoked_at FROM t1_unlocks WHERE user_id = ? FOR UPDATE', [userId]);
    if ((mine as any[])[0] && (mine as any[])[0].revoked_at === null) {
      await conn.rollback();
      return 'already';
    }
    const [rows] = await conn.execute(
      `SELECT c.id FROM t1_codes c
         JOIN t1_code_batches b ON b.id = c.batch_id
         JOIN users u ON u.id = ?
        WHERE c.code = ? AND c.status = 'unused' AND (b.company_id IS NULL OR b.company_id = u.company_id)
        FOR UPDATE`,
      [userId, code]
    );
    const id = Number((rows as any[])[0]?.id);
    if (!id) {
      await conn.rollback();
      return 'invalid';
    }
    await conn.execute("UPDATE t1_codes SET status = 'used', used_by = ?, used_at = NOW() WHERE id = ?", [userId, id]);
    await conn.execute(UPSERT_UNLOCK, [userId, 'code', null, id, null]);
    await conn.commit();
    return 'redeemed';
  } catch (err) {
    await conn.rollback();
    throw err;
  } finally {
    conn.release();
  }
}

// ── 後台（全域管理員）──

export interface T1TargetRow {
  /** null＝沒有歸屬的家長。 */
  companyId: number | null;
  name: string;
  active: boolean;
  enabled: boolean;
  enabledAt: string | null;
  /** 這一家自己的價錢（分）；null＝用預設。 */
  ownPriceFen: number | null;
  unlocks: Record<T1UnlockSource, number>;
  paidFen: number;
  codes: { unused: number; used: number; void: number };
}

const zeroUnlocks = () => Object.fromEntries(T1_UNLOCK_SOURCES.map(s => [s, 0])) as Record<T1UnlockSource, number>;

export async function listT1Targets(): Promise<T1TargetRow[]> {
  const p = pool();
  const [[companies], [targets], [unlocks], [paid], [codes]] = await Promise.all([
    p.execute('SELECT id, name, active FROM companies ORDER BY id'),
    p.execute('SELECT target_key, enabled, enabled_at, price_fen FROM t1_paywall_targets'),
    p.execute(
      `SELECT u.company_id, k.source, COUNT(*) AS n FROM t1_unlocks k JOIN users u ON u.id = k.user_id
        WHERE k.revoked_at IS NULL GROUP BY u.company_id, k.source`
    ),
    p.execute(
      `SELECT u.company_id, SUM(p.amount_fen) AS fen FROM payments p JOIN users u ON u.id = p.user_id
        WHERE p.scope = 't1' AND p.status = 'success' GROUP BY u.company_id`
    ),
    p.execute(
      `SELECT b.company_id, c.status, COUNT(*) AS n FROM t1_codes c JOIN t1_code_batches b ON b.id = c.batch_id
        GROUP BY b.company_id, c.status`
    ),
  ]);
  const keyOfRow = (r: any) => targetKeyOf(r.company_id === null ? null : Number(r.company_id));
  const byKey = new Map((targets as any[]).map(t => [String(t.target_key), t]));
  const row = (companyId: number | null, name: string, active: boolean): T1TargetRow => {
    const key = targetKeyOf(companyId);
    const t = byKey.get(key);
    const out: T1TargetRow = {
      companyId, name, active,
      enabled: Number(t?.enabled ?? 0) === 1,
      enabledAt: iso(t?.enabled_at),
      ownPriceFen: priceOf(t),
      unlocks: zeroUnlocks(),
      paidFen: Number((paid as any[]).find(r => keyOfRow(r) === key)?.fen ?? 0),
      codes: { unused: 0, used: 0, void: 0 },
    };
    for (const r of unlocks as any[]) if (keyOfRow(r) === key) out.unlocks[r.source as T1UnlockSource] = Number(r.n);
    for (const r of codes as any[]) if (keyOfRow(r) === key) out.codes[r.status as 'unused' | 'used' | 'void'] = Number(r.n);
    return out;
  };
  return [...(companies as any[]).map(c => row(Number(c.id), String(c.name), Number(c.active) === 1)), row(null, '没有归属公司的家长', true)];
}

/**
 * 開或關一格。**每次由關變開**，那一格裡已經做過 T1 的帳號先記成「開收費之前就做過」（不收）——
 * 收費不該回頭擋住已經在用的人。第二次以後再打開只認有報告的：收費期間作答了、沒付錢的人只有成績沒有報告，關開一次不能變成免收。已經開著再按一次什麼都不做：那時候做過 T1 的人裡有還沒付的。
 * 回傳這次免收了幾位；沒有這家公司回 null。
 */
export async function setT1Target(companyId: number | null, enabled: boolean, adminId: number): Promise<{ exempted: number } | null> {
  const conn = await pool().getConnection();
  try {
    await conn.beginTransaction();
    if (companyId !== null) {
      const [c] = await conn.execute('SELECT id FROM companies WHERE id = ?', [companyId]);
      if ((c as any[]).length === 0) {
        await conn.rollback();
        return null;
      }
    }
    const key = targetKeyOf(companyId);
    await conn.execute('INSERT IGNORE INTO t1_paywall_targets (target_key, company_id) VALUES (?, ?)', [key, companyId]);
    const [rows] = await conn.execute('SELECT enabled, enabled_at FROM t1_paywall_targets WHERE target_key = ? FOR UPDATE', [key]);
    const was = Number((rows as any[])[0].enabled) === 1;
    const firstTime = (rows as any[])[0].enabled_at === null;
    let exempted = 0;
    if (enabled && !was) {
      const [r] = await conn.execute(
        `INSERT IGNORE INTO t1_unlocks (user_id, source)
         SELECT u.id, 'earlier' FROM users u JOIN user_data d ON d.user_id = u.id
          WHERE u.company_id <=> ?
            AND ((? = 1 AND JSON_SEARCH(d.completed_scores, 'one', 'T1', NULL, '$[*].tierId') IS NOT NULL)
              OR JSON_SEARCH(d.report_history, 'one', 'T1_SCREENING', NULL, '$[*].type') IS NOT NULL)`,
        [companyId, firstTime ? 1 : 0]
      );
      exempted = (r as mysql.ResultSetHeader).affectedRows;
    }
    if (enabled !== was) {
      await conn.execute(
        'UPDATE t1_paywall_targets SET enabled = ?, enabled_at = IF(?, NOW(), enabled_at), updated_by = ? WHERE target_key = ?',
        [enabled ? 1 : 0, enabled ? 1 : 0, adminId, key]
      );
    }
    await conn.commit();
    return { exempted };
  } catch (err) {
    await conn.rollback();
    throw err;
  } finally {
    conn.release();
  }
}

/** 改一格的價錢（null＝回到預設）。只影響之後開的單：開好的訂單記著自己的金額。沒有這家公司回 false。 */
export async function setT1Price(companyId: number | null, priceFen: number | null, adminId: number): Promise<boolean> {
  if (companyId !== null) {
    const [c] = await pool().execute('SELECT id FROM companies WHERE id = ?', [companyId]);
    if ((c as any[]).length === 0) return false;
  }
  await pool().execute(
    `INSERT INTO t1_paywall_targets (target_key, company_id, price_fen, updated_by) VALUES (?, ?, ?, ?)
     ON DUPLICATE KEY UPDATE price_fen = VALUES(price_fen), updated_by = VALUES(updated_by)`,
    [targetKeyOf(companyId), companyId, priceFen, adminId]
  );
  return true;
}

export interface T1CodeRow {
  id: number;
  batchId: number;
  code: string;
  status: 'unused' | 'used' | 'void';
  note: string | null;
  createdAt: string | null;
  usedAt: string | null;
  usedBy: number | null;
}

export async function listT1Codes(companyId: number | null): Promise<T1CodeRow[]> {
  const [rows] = await pool().execute(
    `SELECT c.id, c.batch_id, c.code, c.status, c.used_at, c.used_by, b.note, b.created_at
       FROM t1_codes c JOIN t1_code_batches b ON b.id = c.batch_id
      WHERE b.company_id <=> ? ORDER BY c.id DESC LIMIT 2000`,
    [companyId]
  );
  return (rows as any[]).map(r => ({
    id: Number(r.id), batchId: Number(r.batch_id), code: String(r.code), status: r.status,
    note: r.note ?? null, createdAt: iso(r.created_at), usedAt: iso(r.used_at), usedBy: r.used_by === null ? null : Number(r.used_by),
  }));
}

/** 產一批碼；`companyId` null＝不限公司。回產出的碼；沒有這家公司回 null。 */
export async function createT1Codes(input: { companyId: number | null; quantity: number; note: string | null; createdBy: number; generate: () => string }): Promise<string[] | null> {
  const conn = await pool().getConnection();
  try {
    await conn.beginTransaction();
    if (input.companyId !== null) {
      const [c] = await conn.execute('SELECT id FROM companies WHERE id = ?', [input.companyId]);
      if ((c as any[]).length === 0) {
        await conn.rollback();
        return null;
      }
    }
    const [b] = await conn.execute('INSERT INTO t1_code_batches (company_id, quantity, note, created_by) VALUES (?, ?, ?, ?)', [
      input.companyId, input.quantity, input.note, input.createdBy,
    ]);
    const batchId = (b as mysql.ResultSetHeader).insertId;
    const out: string[] = [];
    while (out.length < input.quantity) {
      for (let attempt = 1; ; attempt++) {
        const code = input.generate();
        try {
          await conn.execute('INSERT INTO t1_codes (batch_id, code) VALUES (?, ?)', [batchId, code]);
          out.push(code);
          break;
        } catch (err: any) {
          if (err?.code !== 'ER_DUP_ENTRY' || attempt >= 5) throw err;
        }
      }
    }
    await conn.commit();
    return out;
  } catch (err) {
    await conn.rollback();
    throw err;
  } finally {
    conn.release();
  }
}

/** 作廢一組未用的；已用、已作廢的不動（回 false）。 */
export async function voidT1Code(id: number): Promise<boolean> {
  const [r] = await pool().execute("UPDATE t1_codes SET status = 'void', voided_at = NOW() WHERE id = ? AND status = 'unused'", [id]);
  return (r as mysql.ResultSetHeader).affectedRows === 1;
}

export interface T1ParentRow {
  userId: number;
  phone: string | null;
  companyName: string | null;
  charged: boolean;
  locked: boolean;
  source: T1UnlockSource | null;
  revoked: boolean;
  /** 付成功（還沒退）的 T1 訂單號；多於一張就是重複付款，要到商戶平台退多的那張。 */
  paidOrders: string[];
}

/** 用手機號找帳號（同一支手機在兩家公司是兩列），給手動開通與收回用。 */
export async function findT1Parents(phone: string): Promise<T1ParentRow[]> {
  const [rows] = await pool().execute(
    `SELECT u.id, u.phone, c.name AS company_name, IFNULL(t.enabled, 0) AS charged, k.source, k.user_id AS unlock_user, k.revoked_at,
            EXISTS (SELECT 1 FROM payments p WHERE p.user_id = u.id AND p.scope = 't1' AND p.status = 'success') AS paid,
            (SELECT GROUP_CONCAT(p.out_trade_no ORDER BY p.id) FROM payments p WHERE p.user_id = u.id AND p.scope = 't1' AND p.status = 'success') AS paid_orders
       FROM users u
       LEFT JOIN companies c ON c.id = u.company_id
       LEFT JOIN t1_paywall_targets t ON t.target_key = IF(u.company_id IS NULL, 'unassigned', CONCAT('c:', u.company_id))
       LEFT JOIN t1_unlocks k ON k.user_id = u.id
      WHERE u.phone = ? ORDER BY u.id LIMIT 20`,
    [phone]
  );
  return (rows as any[]).map(r => {
    const has = r.unlock_user !== null && r.unlock_user !== undefined;
    const charged = Number(r.charged) === 1;
    const paid = Number(r.paid) === 1;
    const revoked = has && r.revoked_at !== null;
    return {
      userId: Number(r.id), phone: r.phone ?? null, companyName: r.company_name ?? null, charged,
      locked: isT1Locked({ charged, unlock: has ? { revoked } : null, paid }),
      source: has ? (r.source as T1UnlockSource) : paid ? 'payment' : null,
      revoked,
      paidOrders: r.paid_orders ? String(r.paid_orders).split(',') : [],
    };
  });
}

/**
 * 手動開通或收回。收回也要留一列（沒有列的付款人才擋得住），並把他付成功的 T1 訂單記成已退款：
 * 已收金額不含退掉的，他之後再買也不會被當成「重複付款」。錢要在商戶平台另外退。沒有這個人回 false。
 */
export async function setT1Parent(userId: number, unlocked: boolean, adminId: number): Promise<boolean> {
  const [u] = await pool().execute('SELECT id FROM users WHERE id = ?', [userId]);
  if ((u as any[]).length === 0) return false;
  if (unlocked) {
    await grantT1Unlock({ userId, source: 'grant', grantedBy: adminId });
  } else {
    await pool().execute(
      `INSERT INTO t1_unlocks (user_id, source, granted_by, revoked_at) VALUES (?, 'grant', ?, NOW())
       ON DUPLICATE KEY UPDATE revoked_at = NOW(), granted_by = VALUES(granted_by)`,
      [userId, adminId]
    );
    await pool().execute("UPDATE payments SET status = 'refunded' WHERE user_id = ? AND scope = 't1' AND status = 'success'", [userId]);
  }
  return true;
}

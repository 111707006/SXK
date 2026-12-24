import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import crypto from 'crypto';
import { loadApp, startTestApp, type TestClient } from './helpers/httpApp';
import { bearer } from './helpers/session';

/**
 * 跨站免重新登入的發出端（專案 A）：`POST /api/sso/start`、`POST /internal/sso/redeem`。
 * 規格 docs/specs/client-changes-2026-12-25-four-items.md 第 1 節。
 *
 * 資料層（`src/db/ssoCodes.ts`）用真的那一份，只把連線池換掉：假的池子**照 SQL 裡寫的條件**判斷
 *（有 `used_at IS NULL` 才擋用過的、有 `expires_at > NOW()` 才擋過期的），所以少寫一個條件這裡就會紅。
 *
 * ⚠️ 必須在載入 `server.ts` 之前設定。
 */
const SECRET = 'a'.repeat(40);
process.env.SSO_SECRET = SECRET;
process.env.SSO_PSY_ORIGIN = 'http://psy.localhost:8081';

const PARENT = 7;
const EMAIL_ONLY = 8;
const PHONE = '13800138000';

interface CodeRow { code_hash: string; user_id: number; target: string; expires_at: number; used_at: number | null }
const state = vi.hoisted(() => ({
  users: [] as any[],
  codes: [] as any[],
  clock: 0,
}));

vi.mock('../src/db/mysql', () => {
  const pool = {
    execute: async (rawSql: string, params: any[]) => {
      // 每一句都先讓出一次：兩個同時來的請求真的會交錯，先讀再寫的寫法在這裡會讓兩個都成功。
      await new Promise(resolve => setTimeout(resolve, 5));
      const sql = rawSql.replace(/\s+/g, ' ');
      if (sql.startsWith('INSERT INTO sso_codes (code_hash, user_id, target, expires_at)')) {
        const [code_hash, user_id, target, ttl] = params;
        state.codes.push({ code_hash, user_id, target, expires_at: state.clock + ttl, used_at: null });
        return [{ affectedRows: 1 }];
      }
      if (sql.startsWith('UPDATE sso_codes SET used_at = NOW()')) {
        const hit = (state.codes as CodeRow[]).filter(c =>
          c.code_hash === params[0]
          && (!sql.includes('used_at IS NULL') || c.used_at === null)
          && (!sql.includes('expires_at > NOW()') || c.expires_at > state.clock)
          && (!sql.includes('target = ?') || c.target === params[1]));
        hit.forEach(c => { c.used_at = state.clock; });
        return [{ affectedRows: hit.length }];
      }
      if (sql.startsWith('SELECT u.phone, c.target FROM sso_codes c JOIN users u')) {
        const c = (state.codes as CodeRow[]).find(x => x.code_hash === params[0]);
        const u = c && state.users.find(x => x.id === c.user_id && x.disabled_at === null);
        return [c && u ? [{ phone: u.phone, target: c.target }] : []];
      }
      throw new Error(`沒想到的 SQL：${sql}`);
    },
  };
  return {
    isConfigured: () => true,
    getPool: () => pool,
    findUserById: async (id: number) => state.users.find(u => u.id === id) ?? null,
  };
});

let client: TestClient;
beforeAll(async () => {
  client = await startTestApp(await loadApp());
}, 90_000);
afterAll(async () => {
  await client?.close();
});

beforeEach(() => {
  state.users = [
    { id: PARENT, phone: PHONE, name: '家长', company_id: 3, disabled_at: null },
    { id: EMAIL_ONLY, phone: null, login_email: 'a@b.c', company_id: null, disabled_at: null },
  ];
  state.codes = [];
  state.clock = 1000;
});

const start = (target: unknown, userId: number | null = PARENT) =>
  client.postJson('/api/sso/start', { target }, userId === null ? {} : bearer(userId));
const redeem = (body: unknown, secret: string | null = SECRET) =>
  client.postJson('/internal/sso/redeem', body, secret === null ? {} : { Authorization: `Bearer ${secret}` });
async function issue(target = 'adhd'): Promise<string> {
  const { url } = await (await start(target)).json();
  return new URL(url).hash.replace('#code=', '');
}

describe('POST /api/sso/start', () => {
  it('回目標站的 /sso#code=…，no-store；網址預設取首頁連結、可以用環境變數覆蓋', async () => {
    const res = await start('adhd');
    expect(res.status).toBe(200);
    expect(res.headers.get('cache-control')).toBe('no-store');
    const body = await res.json();
    expect(Object.keys(body)).toEqual(['url']);
    expect(body.url).toMatch(/^https:\/\/adhd\.arscreen\.cn\/sso#code=[A-Za-z0-9_-]{32}$/);
    expect((await (await start('psy')).json()).url).toMatch(/^http:\/\/psy\.localhost:8081\/sso#code=/);
  });

  it('資料庫只存雜湊、2 分鐘到期', async () => {
    const code = await issue();
    expect(state.codes).toEqual([{
      code_hash: crypto.createHash('sha256').update(code).digest('hex'),
      user_id: PARENT, target: 'adhd', expires_at: 1000 + 120, used_at: null,
    }]);
    expect(JSON.stringify(state.codes)).not.toContain(code);
  });

  it('沒登入 401、通行證是別種東西 401、目標認不得 400、只綁邮箱 409；都不發碼', async () => {
    expect((await start('adhd', null)).status).toBe(401);
    expect((await client.postJson('/api/sso/start', { target: 'adhd' }, { Authorization: 'Bearer nope' })).status).toBe(401);
    expect((await start('evil')).status).toBe(400);
    expect((await start(undefined)).status).toBe(400);
    const res = await start('adhd', EMAIL_ONLY);
    expect(res.status).toBe(409);
    expect((await res.json()).code).toBe('PHONE_REQUIRED');
    expect(state.codes).toHaveLength(0);
  });
});

describe('POST /internal/sso/redeem', () => {
  it('只交出 phone 與 target，no-store', async () => {
    const res = await redeem({ code: await issue('psy'), target: 'psy' });
    expect(res.status).toBe(200);
    expect(res.headers.get('cache-control')).toBe('no-store');
    expect(await res.json()).toEqual({ phone: PHONE, target: 'psy' });
  });

  it('對面沒說是哪一站（總入口、本機）也換得到', async () => {
    expect(await (await redeem({ code: await issue() })).json()).toEqual({ phone: PHONE, target: 'adhd' });
  });

  it('只能用一次；兩個同時來只有一個成功', async () => {
    const code = await issue();
    const statuses = (await Promise.all([redeem({ code }), redeem({ code }), redeem({ code })])).map(r => r.status).sort();
    expect(statuses).toEqual([200, 404, 404]);
    expect((await redeem({ code })).status).toBe(404);
  });

  it('過期無效：第 119 秒可以、第 120 秒不行', async () => {
    const a = await issue();
    state.clock += 119;
    expect((await redeem({ code: a })).status).toBe(200);
    const b = await issue();
    state.clock += 120;
    expect((await redeem({ code: b })).status).toBe(404);
  });

  it('target 對不上無效，而且那個碼沒有被用掉（拿去對的那一站還能用）', async () => {
    const code = await issue('adhd');
    expect((await redeem({ code, target: 'psy' })).status).toBe(404);
    expect((await redeem({ code, target: 'evil' })).status).toBe(404);
    expect((await redeem({ code, target: 'adhd' })).status).toBe(200);
  });

  it('密鑰錯、沒帶密鑰、碼不存在、形狀不對、帳號停用：同一個 404、同一個內容；密鑰錯不會用掉碼', async () => {
    const code = await issue();
    const disabled = await issue();
    const answers = [await redeem({ code }, 'b'.repeat(40)), await redeem({ code }, null), await redeem({ code: 'Z'.repeat(32) }), await redeem({ code: 'short' }), await redeem({})];
    expect((await redeem({ code })).status).toBe(200);
    state.users[0].disabled_at = 'x';
    answers.push(await redeem({ code: disabled }));
    const seen = await Promise.all(answers.map(async r => `${r.status} ${await r.text()}`));
    expect(new Set(seen)).toEqual(new Set(['404 {"error":"not found"}']));
  });

  it('家長的登入通行證不能當密鑰', async () => {
    const res = await client.postJson('/internal/sso/redeem', { code: await issue() }, bearer(PARENT));
    expect(res.status).toBe(404);
  });
});

describe('A 的其他部分', () => {
  it('/api/home/config 多帶 sso: true', async () => {
    expect(await (await client.get('/api/home/config')).json()).toMatchObject({ sso: true });
  });

  it('A 沒有接收端那兩支', async () => {
    expect((await client.postJson('/api/sso/redeem', { code: 'Z'.repeat(32) })).status).toBe(404);
    expect((await client.postJson('/api/sso/accept', { pending: 'x', consent: true })).status).toBe(404);
  });
});

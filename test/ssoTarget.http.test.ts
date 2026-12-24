import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import http from 'http';
import type { AddressInfo } from 'net';
import { loadApp, startTestApp, type TestClient } from './helpers/httpApp';
import { signSessionToken } from './helpers/session';
import { createSsoPending, readSsoPending, SSO_PENDING_TTL_MS } from '../src/sso/core';
import { createIcsLinkToken } from '../src/t2/icsLink';

/**
 * 跨站免重新登入的接收端（成人篩查）：`POST /api/sso/redeem`、`POST /api/sso/accept`。
 * 「發出端」是一台本機的假 A，真的走一趟 HTTP（同 `handoffTarget.http.test.ts`）。
 *
 * ⚠️ 必須在載入 `server.ts` 之前設定。
 */
process.env.APP_MODE = 'adhd';
const SECRET = 'a'.repeat(40);
const SESSION = process.env.SESSION_SECRET!;

const KNOWN_PHONE = '13900139000';
const NEW_PHONE = '13800138000';
const CODE = { known: 'K'.repeat(32), fresh: 'N'.repeat(32), malformed: 'M'.repeat(32), broken: 'X'.repeat(32), wrongSite: 'W'.repeat(32) };

const asked: Array<{ url: string | undefined; auth: string | undefined; body: any }> = [];
const fakeA = http.createServer((req, res) => {
  let raw = '';
  req.on('data', c => (raw += c));
  req.on('end', () => {
    const body = JSON.parse(raw || '{}');
    asked.push({ url: req.url, auth: req.headers.authorization, body });
    const send = (status: number, json: unknown) => res.writeHead(status, { 'Content-Type': 'application/json' }).end(JSON.stringify(json));
    const target = body.target ?? 'adhd';
    if (body.code === CODE.known) return send(200, { phone: KNOWN_PHONE, target });
    if (body.code === CODE.fresh) return send(200, { phone: NEW_PHONE, target });
    // 對面版本沒有核對 target 的情形：自己也要擋
    if (body.code === CODE.wrongSite) return send(200, { phone: KNOWN_PHONE, target: target === 'psy' ? 'adhd' : 'psy' });
    if (body.code === CODE.malformed) return send(200, { phone: 'nope', target });
    if (body.code === CODE.broken) return send(500, { error: 'boom' });
    return send(404, { error: 'not found' });
  });
});

const state = vi.hoisted(() => ({ users: [] as any[], raceOnCreate: false }));
vi.mock('../src/db/mysql', () => ({
  isConfigured: () => true,
  findUserById: async (id: number) => state.users.find(u => u.id === id) ?? null,
  findUserByPhone: async (companyId: number | null, phone: string) =>
    state.users.find(u => u.phone === phone && u.company_id === companyId) ?? null,
  createPhoneUser: async (phone: string, companyId: number | null) => {
    const row = { id: state.users.length + 100, phone, company_id: companyId };
    state.users.push(row);
    // 另一個請求先建好了：那一列已經在，這一次撞唯一鍵。
    if (state.raceOnCreate) throw Object.assign(new Error('dup'), { code: 'ER_DUP_ENTRY' });
    return row.id;
  },
  getUserDataByUserId: async () => null,
  parseUserDataRow: () => null,
}));
vi.mock('../src/db/adhdAssessments', () => ({ listAdhdAssessments: async () => [] }));

let client: TestClient;
beforeAll(async () => {
  await new Promise<void>(resolve => fakeA.listen(0, '127.0.0.1', resolve));
  process.env.SSO_SECRET = SECRET;
  process.env.SSO_SOURCE_ORIGIN = `http://127.0.0.1:${(fakeA.address() as AddressInfo).port}`;
  client = await startTestApp(await loadApp());
}, 90_000);
afterAll(async () => {
  await client?.close();
  await new Promise<void>(resolve => fakeA.close(() => resolve()));
});
beforeEach(() => {
  // 同一支手機在一家合作公司底下也有帳號：這條路只找未歸屬的那一個。
  state.users = [
    { id: 1, phone: KNOWN_PHONE, company_id: null },
    { id: 2, phone: NEW_PHONE, company_id: 5 },
  ];
  state.raceOnCreate = false;
  asked.length = 0;
});

/** `X-Forwarded-Host`：測試伺服器前面沒有 nginx，用它假裝開的是哪個子網域（`trust proxy` 開著）。 */
const redeem = (code: unknown, host?: string) =>
  client.postJson('/api/sso/redeem', { code }, host ? { 'X-Forwarded-Host': host } : {});
const accept = (body: unknown) => client.postJson('/api/sso/accept', body);
const listWith = (token: string) => client.get('/api/adhd/assessments', { Authorization: `Bearer ${token}` });

describe('這支手機已經有帳號', () => {
  it('直接登入，回應形狀同簡訊登入；通行證真的能用', async () => {
    const res = await redeem(CODE.known);
    expect(res.status).toBe(200);
    expect(res.headers.get('cache-control')).toBe('no-store');
    const body = await res.json();
    expect(Object.keys(body).sort()).toEqual(['child', 'completedScores', 'orders', 'phone', 'reportHistory', 'success', 'token']);
    expect(body).toMatchObject({ success: true, phone: KNOWN_PHONE });
    expect((await listWith(body.token)).status).toBe(200);
    expect(state.users).toHaveLength(2);
  });

  it('向 A 兌換時帶密鑰與這一站是誰（看子網域）；本機、總入口不帶', async () => {
    await redeem(CODE.known, 'adhd.arscreen.cn');
    await redeem(CODE.known, 'psy.arscreen.cn');
    await redeem(CODE.known, 'arscreen.cn');
    expect(asked.map(a => a.body.target)).toEqual(['adhd', 'psy', undefined]);
    expect(new Set(asked.map(a => `${a.url} ${a.auth}`))).toEqual(new Set([`/internal/sso/redeem Bearer ${SECRET}`]));
  });
});

describe('這支手機還沒有帳號', () => {
  it('不建帳號，回遮過的手機號與 pending；回應裡沒有整支號碼、沒有通行證', async () => {
    const res = await redeem(CODE.fresh);
    expect(res.status).toBe(200);
    expect(res.headers.get('cache-control')).toBe('no-store');
    const text = await res.text();
    expect(text).not.toContain(NEW_PHONE);
    const body = JSON.parse(text);
    expect(Object.keys(body).sort()).toEqual(['needsConsent', 'pending', 'phoneMasked']);
    expect(body.phoneMasked).toBe('138****8000');
    expect(readSsoPending(body.pending, SESSION)).toBe(NEW_PHONE);
    expect(state.users).toHaveLength(2);
  });

  it('同意之後才建（未歸屬）、登入；再按一次是同一個帳號', async () => {
    const { pending } = await (await redeem(CODE.fresh)).json();
    const res = await accept({ pending, consent: true });
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body).toMatchObject({ success: true, phone: NEW_PHONE });
    expect((await listWith(body.token)).status).toBe(200);
    expect(state.users.filter(u => u.phone === NEW_PHONE && u.company_id === null)).toHaveLength(1);
    expect((await accept({ pending, consent: true })).status).toBe(200);
    expect(state.users.filter(u => u.phone === NEW_PHONE && u.company_id === null)).toHaveLength(1);
  });

  it('不帶合作公司：請求裡塞進站代號也不看', async () => {
    const { pending } = await (await redeem(CODE.fresh)).json();
    await accept({ pending, consent: true, companySlug: 'fudan' });
    expect(state.users.at(-1)).toMatchObject({ phone: NEW_PHONE, company_id: null });
  });

  it('連按兩下撞唯一鍵：用先建好的那一個，不是 500', async () => {
    state.raceOnCreate = true;
    const res = await accept({ pending: createSsoPending(NEW_PHONE, SESSION), consent: true });
    expect(res.status).toBe(200);
  });

  it('沒同意（沒帶、false、"true"）：400，不建帳號', async () => {
    const pending = createSsoPending(NEW_PHONE, SESSION);
    for (const consent of [undefined, false, 'true', 1]) {
      const res = await accept({ pending, consent });
      expect(res.status).toBe(400);
      expect((await res.json()).code).toBe('CONSENT_REQUIRED');
    }
    expect(state.users).toHaveLength(2);
  });
});

describe('pending 不能亂用', () => {
  const rejected = async (pending: unknown) => {
    const res = await accept({ pending, consent: true });
    expect(res.status).toBe(410);
    expect(state.users).toHaveLength(2);
  };

  it('改一個位元組、過期、沒帶', async () => {
    const raw = Buffer.from(createSsoPending(NEW_PHONE, SESSION), 'base64url');
    raw[raw.length - 20] ^= 1;
    await rejected(raw.toString('base64url'));
    await rejected(createSsoPending(NEW_PHONE, SESSION, Date.now() - SSO_PENDING_TTL_MS - 1));
    await rejected(undefined);
  });

  it('拿一般登入通行證、.ics 連結冒充', async () => {
    await rejected(signSessionToken(1));
    await rejected(createIcsLinkToken('1', SESSION));
  });

  it('反過來：pending 不能當登入通行證', async () => {
    expect((await listWith(createSsoPending(KNOWN_PHONE, SESSION))).status).toBe(401);
    expect((await listWith(signSessionToken(1))).status).toBe(200);
  });
});

describe('換不到', () => {
  it('A 說無效（用過、過期、不存在）：410', async () => {
    const res = await redeem('Z'.repeat(32));
    expect(res.status).toBe(410);
    expect((await res.json()).code).toBe('SSO_INVALID');
  });

  it('碼的形狀不對：410，而且根本不去問 A', async () => {
    for (const c of ['short', undefined, 123, 'a'.repeat(33)]) expect((await redeem(c)).status).toBe(410);
    expect(asked).toHaveLength(0);
  });

  it('發給另一站的碼：410', async () => {
    expect((await redeem(CODE.wrongSite, 'adhd.arscreen.cn')).status).toBe(410);
    expect((await redeem(CODE.wrongSite, 'psy.arscreen.cn')).status).toBe(410);
  });

  it('A 壞了、回的東西不對：502，不建帳號、不登入', async () => {
    for (const c of [CODE.broken, CODE.malformed]) {
      const res = await redeem(c);
      expect(res.status).toBe(502);
      expect(await res.json()).not.toHaveProperty('token');
    }
    expect(state.users).toHaveLength(2);
  });
});

describe('成人篩查沒有發出端那兩支', () => {
  it('/api/sso/start、/internal/sso/redeem 都是 404', async () => {
    expect((await client.postJson('/api/sso/start', { target: 'adhd' }, { Authorization: `Bearer ${signSessionToken(1)}` })).status).toBe(404);
    expect((await client.postJson('/internal/sso/redeem', { code: CODE.known }, { Authorization: `Bearer ${SECRET}` })).status).toBe(404);
  });
});

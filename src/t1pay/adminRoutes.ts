/**
 * T1 收費的後台（`T1_PAYWALL`，只在專案 B）：每家公司的開關、兌換碼、手動開通。
 * **每一支都先過 `requireGlobal`** —— 收不收費由我們決定，公司自己的帳號看不到也改不了。
 */
import type express from 'express';
import { randomInt } from 'crypto';
import { formatCode, generateCode, MAX_BATCH } from '../redeem/codes';
import { isT1Price } from './rules';
import type { T1CodeRow, T1ParentRow, T1TargetRow } from '../db/t1Pay';

export interface T1PayAdminDeps {
  priceFen: number;
  payReady: boolean;
  listTargets(): Promise<T1TargetRow[]>;
  setTarget(companyId: number | null, enabled: boolean, adminId: number): Promise<{ exempted: number } | null>;
  setPrice(companyId: number | null, priceFen: number | null, adminId: number): Promise<boolean>;
  listCodes(companyId: number | null): Promise<T1CodeRow[]>;
  createCodes(input: { companyId: number | null; quantity: number; note: string | null; createdBy: number; generate: () => string }): Promise<string[] | null>;
  voidCode(id: number): Promise<boolean>;
  findParents(phone: string): Promise<T1ParentRow[]>;
  setParent(userId: number, unlocked: boolean, adminId: number): Promise<boolean>;
}

export const MAX_T1_NOTE = 40;

const idOf = (raw: unknown): number | null => (/^[1-9]\d{0,8}$/.test(String(raw)) ? Number(raw) : null);
/** `null`＝沒有歸屬／不限公司；形狀不對回 undefined。沒帶也是 undefined：不能把漏送當成「不限公司」。 */
const companyOf = (raw: unknown): number | null | undefined => (raw === null || raw === 'none' ? null : (idOf(raw) ?? undefined));

export function registerT1PayAdminRoutes(
  router: express.Router,
  requireGlobal: (req: any, res: express.Response) => boolean,
  deps: T1PayAdminDeps,
): void {
  const handle = (what: string, run: (req: any, res: express.Response) => Promise<void>) => async (req: any, res: express.Response) => {
    if (!requireGlobal(req, res)) return;
    try {
      await run(req, res);
    } catch (err: any) {
      console.error(`[Admin] t1 paywall ${what} failed:`, err?.message ?? err);
      res.status(500).json({ error: '操作失败，请稍后再试。' });
    }
  };
  const bad = (res: express.Response, error: string) => void res.status(400).json({ error });
  const noCompany = (res: express.Response) => void res.status(404).json({ error: '找不到这家公司。' });

  router.get('/t1-paywall', handle('list', async (_req, res) => {
    res.json({ priceFen: deps.priceFen, payReady: deps.payReady, targets: await deps.listTargets() });
  }));

  router.put('/t1-paywall/target', handle('set target', async (req, res) => {
    const companyId = companyOf(req.body?.companyId);
    if (companyId === undefined || typeof req.body?.enabled !== 'boolean') return bad(res, '资料不正确。');
    const done = await deps.setTarget(companyId, req.body.enabled, req.admin.adminUserId);
    if (!done) return noCompany(res);
    console.log(`[T1Pay] admin ${req.admin.adminUserId} turned ${req.body.enabled ? 'ON' : 'OFF'} charging for ${companyId ?? 'unassigned'} (exempted ${done.exempted})`);
    res.json(done);
  }));

  /** `priceFen` null＝回到預設。 */
  router.put('/t1-paywall/price', handle('set price', async (req, res) => {
    const companyId = companyOf(req.body?.companyId);
    const priceFen = req.body?.priceFen;
    if (companyId === undefined || !(priceFen === null || isT1Price(priceFen))) return bad(res, '价格不正确，请填 0.01 到 1000 元。');
    if (!(await deps.setPrice(companyId, priceFen, req.admin.adminUserId))) return noCompany(res);
    console.log(`[T1Pay] admin ${req.admin.adminUserId} set price for ${companyId ?? 'unassigned'} to ${priceFen ?? 'default'}`);
    res.json({ ok: true });
  }));

  router.get('/t1-paywall/codes', handle('list codes', async (req, res) => {
    const companyId = companyOf(req.query.company);
    if (companyId === undefined) return bad(res, '资料不正确。');
    res.json({ codes: (await deps.listCodes(companyId)).map(c => ({ ...c, code: formatCode(c.code) })) });
  }));

  router.post('/t1-paywall/codes', handle('create codes', async (req, res) => {
    const companyId = companyOf(req.body?.companyId);
    const quantity = req.body?.quantity;
    const rawNote = req.body?.note ?? '';
    if (companyId === undefined) return bad(res, '资料不正确。');
    if (!Number.isInteger(quantity) || quantity < 1 || quantity > MAX_BATCH) return bad(res, `一次产 1–${MAX_BATCH} 组。`);
    if (typeof rawNote !== 'string' || rawNote.trim().length > MAX_T1_NOTE) return bad(res, `备注最多 ${MAX_T1_NOTE} 个字。`);
    const codes = await deps.createCodes({
      companyId, quantity, note: rawNote.trim() || null, createdBy: req.admin.adminUserId,
      generate: () => generateCode(max => randomInt(max)),
    });
    if (!codes) return noCompany(res);
    res.json({ codes: codes.map(formatCode) });
  }));

  router.post('/t1-paywall/codes/:id/void', handle('void code', async (req, res) => {
    const id = idOf(req.params.id);
    if (id === null || !(await deps.voidCode(id))) return void res.status(409).json({ error: '只有还没用的码可以作废。' });
    res.json({ ok: true });
  }));

  router.get('/t1-paywall/parents', handle('find parents', async (req, res) => {
    const phone = String(req.query.phone ?? '').trim();
    if (!/^\d{11}$/.test(phone)) return bad(res, '请输入 11 位手机号。');
    res.json({ parents: await deps.findParents(phone) });
  }));

  router.put('/t1-paywall/parents/:id', handle('set parent', async (req, res) => {
    const id = idOf(req.params.id);
    if (id === null || typeof req.body?.unlocked !== 'boolean') return bad(res, '资料不正确。');
    if (!(await deps.setParent(id, req.body.unlocked, req.admin.adminUserId))) return void res.status(404).json({ error: '找不到这位家长。' });
    res.json({ ok: true });
  }));
}

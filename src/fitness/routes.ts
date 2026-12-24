/**
 * 線上體適能會員的端點（docs/specs/client-changes-2026-12-25-four-items.md 第 4 節）。`server.ts` 只注册、注入依賴。
 *
 * 家長端（只在專案 A）
 * - `GET  /api/fitness/status`   開了沒、方案、這位家長的會員狀態。關著回 `{enabled: false}`；沒登入也看得到方案
 * - `POST /api/fitness/start`    有有效會員才發：一次性票據 → `{url: "<H5>#ticket=<票據>"}`
 *
 * 給合作方伺服器（Bearer `FITNESS_PARTNER_SECRET`）
 * - `POST /partner/fitness/redeem`             票據 → 會員狀態
 * - `GET  /partner/fitness/members/:memberId`  會員狀態
 *
 * 給合作方的回應只有 `memberId`、`active`、`endsOn`。密鑰不對是 401，其他查不到的一律同一個 404，不說是哪一種。
 */
import express from 'express';
import { generateHandoffCode, hashHandoffCode, isHandoffCodeShape, secretMatches } from '../handoff/core';
import type { FitnessPass } from '../db/fitness';
import { fitnessEntryUrl, isFitnessMemberId, type FitnessConfig, type FitnessPrices } from './core';
import { FITNESS_MONTHS, fitnessStateOf } from './pass';

export interface FitnessDeps {
  config: FitnessConfig | null;
  prices: FitnessPrices | null;
  dbReady: () => boolean;
  /** 今天（Asia/Shanghai，`YYYY-MM-DD`）。 */
  today: () => string;
  /** 登入的家長的 `users.id`；沒有有效的登入回 null。 */
  parentOf: (req: express.Request) => Promise<number | null>;
  /** 微信支付或支付寶至少有一種設好了。 */
  payReady: () => boolean;
  alipay: boolean;
  listPasses: (userId: number) => Promise<FitnessPass[]>;
  listPassesByMember: (memberId: string) => Promise<FitnessPass[]>;
  createTicket: (userId: number, ticketHash: string) => Promise<void>;
  redeemTicket: (ticketHash: string) => Promise<number | null>;
}

export function createFitnessRouter(deps: FitnessDeps): express.Router {
  const router = express.Router();
  const open = () => deps.config !== null && deps.dbReady();

  router.get('/api/fitness/status', async (req, res) => {
    try {
      res.set('Cache-Control', 'no-store');
      if (!open()) return void res.json({ enabled: false });
      const userId = await deps.parentOf(req);
      if (userId === null && req.headers.authorization) {
        return void res.status(401).json({ error: '登录状态已失效，请重新登录。', code: 'UNAUTHENTICATED' });
      }
      const state = fitnessStateOf(userId === null ? [] : await deps.listPasses(userId), deps.today());
      res.json({
        enabled: true,
        ...state,
        plans: FITNESS_MONTHS.filter(m => deps.prices?.[m] !== undefined).map(months => ({ months, priceFen: deps.prices![months] })),
        payAvailable: deps.prices !== null && deps.payReady(),
        alipay: deps.alipay,
      });
    } catch (err: any) {
      console.error('[Fitness] status failed:', err.message);
      res.status(500).json({ error: '暂时读不到体适能训练的状态，请稍后再试。' });
    }
  });

  router.post('/api/fitness/start', async (req, res) => {
    try {
      if (!open()) return void res.status(404).json({ error: '线上体适能训练还没有开放。', code: 'FITNESS_DISABLED' });
      const userId = await deps.parentOf(req);
      if (userId === null) return void res.status(401).json({ error: '请先登录。', code: 'UNAUTHENTICATED' });
      if (!fitnessStateOf(await deps.listPasses(userId), deps.today()).active) {
        return void res.status(403).json({ error: '还没有开通线上体适能训练，或已经到期。', code: 'FITNESS_PASS_REQUIRED' });
      }
      const { code, hash } = generateHandoffCode();
      await deps.createTicket(userId, hash);
      res.set('Cache-Control', 'no-store').json({ url: fitnessEntryUrl(deps.config!.h5Url, code) });
    } catch (err: any) {
      console.error('[Fitness] start failed:', err.message);
      res.status(500).json({ error: '暂时打不开线上体适能训练，请稍后再试。' });
    }
  });

  return router;
}

/**
 * 掛在 `/partner` 底下，**每一個產品都掛**（B、成人篩查的 `config` 是 null）：沒有的路徑在這裡就回 404，
 * 不會落到 SPA 兜底、把首頁的 HTML 當成答案回給合作方的伺服器。
 */
export function createFitnessPartnerRouter(deps: Pick<FitnessDeps, 'config' | 'dbReady' | 'today' | 'listPasses' | 'listPassesByMember' | 'redeemTicket'>): express.Router {
  const router = express.Router();
  const notFound = (res: express.Response) => res.status(404).json({ error: 'not_found' });
  const reply = (res: express.Response, passes: FitnessPass[]) => {
    if (passes.length === 0) return notFound(res);
    const { active, endsOn } = fitnessStateOf(passes, deps.today());
    res.json({ memberId: passes[0].memberId, active, endsOn });
  };
  const guarded = (run: (req: express.Request, res: express.Response) => Promise<unknown>): express.RequestHandler => async (req, res) => {
    try {
      await run(req, res);
    } catch (err: any) {
      console.error('[Fitness] partner request failed:', err.message);
      res.status(500).json({ error: 'internal_error' });
    }
  };

  if (deps.config) {
    const { secret } = deps.config;
    router.use('/fitness', (req, res, next) => {
      res.set('Cache-Control', 'no-store');
      const header = req.headers.authorization ?? '';
      if (!secretMatches(header.startsWith('Bearer ') ? header.slice(7) : null, secret)) {
        return void res.status(401).json({ error: 'unauthorized' });
      }
      if (!deps.dbReady()) return void res.status(500).json({ error: 'internal_error' });
      next();
    });
    router.post('/fitness/redeem', guarded(async (req, res) => {
      const ticket = req.body?.ticket;
      const userId = isHandoffCodeShape(ticket) ? await deps.redeemTicket(hashHandoffCode(ticket)) : null;
      reply(res, userId === null ? [] : await deps.listPasses(userId));
    }));
    router.get('/fitness/members/:memberId', guarded(async (req, res) => {
      const { memberId } = req.params;
      reply(res, isFitnessMemberId(memberId) ? await deps.listPassesByMember(memberId) : []);
    }));
  }
  router.use((_req, res) => void notFound(res));
  return router;
}

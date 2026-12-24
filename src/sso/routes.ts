/**
 * 跨站免重新登入（A → 成人篩查）的端點（docs/specs/client-changes-2026-12-25-four-items.md 第 1 節）。
 * `server.ts` 只在開關（`SSO_SECRET`）開著時掛上，注入依賴；關著時四支都不存在（404）。
 *
 * 發出端（A）
 * - `POST /api/sso/start`          已登入的家長要去哪一站 → 帶一次性碼的網址
 * - `POST /internal/sso/redeem`    成人篩查的伺服器來兌換（密鑰）：只交出手機號與發給哪一站
 *
 * 接收端（成人篩查）
 * - `POST /api/sso/redeem`         瀏覽器帶著碼來：向 A 兌換 → 有帳號直接登入，沒有回「要先同意」
 * - `POST /api/sso/accept`         使用者勾了條款 → 建帳號、登入
 *
 * 錯誤一律不分辨原因：這幾支不能變成「這個碼存不存在」「這支手機有沒有帳號」的查詢機。
 */
import express from 'express';
import {
  createSsoPending,
  generateSsoCode,
  hashSsoCode,
  isSsoPhone,
  maskPhone,
  readSsoPending,
  secretMatches,
  SSO_CODE_TTL_SEC,
  ssoUrl,
  type SsoSourceConfig,
  type SsoTargetConfig,
} from './core';
import { isSsoCodeShape, isSsoTarget, type SsoTarget } from './link';

// ── 發出端（A） ──────────────────────────────────────────────────

export interface SsoSourceDeps {
  config: SsoSourceConfig;
  dbReady: () => boolean;
  /** 未登入／帳號已不在就回 401 並回 `null`；登入了回 `users.id`。 */
  requireParent: (req: express.Request, res: express.Response) => Promise<number | null>;
  loadPhone: (userId: number) => Promise<string | null>;
  createCode: (input: { userId: number; codeHash: string; target: SsoTarget; ttlSec: number }) => Promise<void>;
  redeemCode: (codeHash: string, target: SsoTarget | null) => Promise<{ phone: string | null; target: SsoTarget } | null>;
}

export function createSsoSourceRouter(deps: SsoSourceDeps): express.Router {
  const router = express.Router();

  router.post('/api/sso/start', async (req, res) => {
    res.set('Cache-Control', 'no-store');
    try {
      if (!deps.dbReady()) {
        res.status(503).json({ error: '暂时无法使用，请稍后再试。', code: 'SSO_UNAVAILABLE' });
        return;
      }
      const userId = await deps.requireParent(req, res);
      if (userId === null) return;
      const target = req.body?.target;
      if (!isSsoTarget(target)) {
        res.status(400).json({ error: '不认得要去的网站。', code: 'TARGET_INVALID' });
        return;
      }
      // 對面只認手機號。只綁郵箱的帳號換不了，前端照舊直接開網址。
      if (!isSsoPhone(await deps.loadPhone(userId))) {
        res.status(409).json({ error: '还没有绑定手机号。', code: 'PHONE_REQUIRED' });
        return;
      }
      const { code, hash } = generateSsoCode();
      await deps.createCode({ userId, codeHash: hash, target, ttlSec: SSO_CODE_TTL_SEC });
      res.json({ url: ssoUrl(deps.config.origins[target], code) });
    } catch (err: any) {
      console.error('[SSO] start failed:', err.message);
      res.status(500).json({ error: '暂时无法使用，请稍后再试。' });
    }
  });

  router.post('/internal/sso/redeem', async (req, res) => {
    const invalid = () => res.status(404).json({ error: 'not found' });
    res.set('Cache-Control', 'no-store');
    try {
      const auth = req.headers.authorization || '';
      if (!secretMatches(auth.startsWith('Bearer ') ? auth.slice(7) : null, deps.config.secret)) return invalid();
      const { code, target } = req.body ?? {};
      if (!deps.dbReady() || !isSsoCodeShape(code)) return invalid();
      // `target` 選填：對面知道自己是哪一站才帶（總入口、本機沒有子網域）。帶了就要對得上，對不上的碼不會被用掉。
      if (target !== undefined && !isSsoTarget(target)) return invalid();
      const redeemed = await deps.redeemCode(hashSsoCode(code), target ?? null);
      if (!redeemed || !isSsoPhone(redeemed.phone)) return invalid();
      // 只有這兩欄：不交姓名、孩子、成績。
      res.json({ phone: redeemed.phone, target: redeemed.target });
    } catch (err: any) {
      console.error('[SSO] internal redeem failed:', err.message);
      // 「任何失敗同一個 404」：連資料庫出錯也不多說。
      invalid();
    }
  });

  return router;
}

// ── 接收端（成人篩查） ──────────────────────────────────────────

export interface SsoTargetDeps {
  config: SsoTargetConfig;
  dbReady: () => boolean;
  fetchImpl: typeof fetch;
  /** 這個請求開的是哪一站（看子網域）；認不出來（總入口、本機）是 `null`，就不核對。 */
  targetOf: (req: express.Request) => SsoTarget | null;
  /** 一律找／建**未歸屬**的帳號：從 A 帶過來的人不屬於任何一家合作公司。 */
  findUser: (phone: string) => Promise<any | null>;
  createUser: (phone: string) => Promise<any>;
  /** 發通行證並回應，與簡訊登入同一支。 */
  respondLoggedIn: (req: express.Request, res: express.Response, user: any, identity: { phone: string }) => Promise<void>;
  sessionSecret: string;
  /** 向 A 兌換的逾時（毫秒）。兩個程序在同一台主機上，5 秒已經很寬。 */
  timeoutMs?: number;
}

export function createSsoTargetRouter(deps: SsoTargetDeps): express.Router {
  const router = express.Router();
  const invalid = (res: express.Response) =>
    res.status(410).json({ error: '这个连结已经用过或过期了，请用手机验证码登录。', code: 'SSO_INVALID' });
  const unavailable = (res: express.Response, status: number) =>
    res.status(status).json({ error: '暂时无法自动登录，请用手机验证码登录。', code: 'SSO_UNAVAILABLE' });

  router.post('/api/sso/redeem', async (req, res) => {
    res.set('Cache-Control', 'no-store');
    try {
      if (!deps.dbReady()) return void unavailable(res, 503);
      const code = req.body?.code;
      if (!isSsoCodeShape(code)) return void invalid(res);
      const target = deps.targetOf(req);

      let upstream: Response;
      let payload: any;
      try {
        upstream = await deps.fetchImpl(`${deps.config.sourceOrigin}/internal/sso/redeem`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${deps.config.secret}` },
          body: JSON.stringify({ code, ...(target ? { target } : {}) }),
          signal: AbortSignal.timeout(deps.timeoutMs ?? 5000),
        });
        payload = await upstream.json().catch(() => null);
      } catch (err: any) {
        console.error('[SSO] 连不上发出端：', err.message);
        return void unavailable(res, 502);
      }
      if (upstream.status === 404) return void invalid(res);
      if (!upstream.ok || !isSsoPhone(payload?.phone) || !isSsoTarget(payload?.target)) {
        console.error(`[SSO] 发出端的回应不对（HTTP ${upstream.status}）`);
        return void unavailable(res, 502);
      }
      // A 已經核對過一次；這裡再擋一次，不靠對面的版本。
      if (target && payload.target !== target) return void invalid(res);

      const user = await deps.findUser(payload.phone);
      if (user) return await deps.respondLoggedIn(req, res, user, { phone: payload.phone });
      // 第一次來：建帳號之前要先勾條款（同簡訊登入那一頁）。手機號只回遮過的，真的那一支在 pending 裡。
      res.json({
        needsConsent: true,
        phoneMasked: maskPhone(payload.phone),
        pending: createSsoPending(payload.phone, deps.sessionSecret),
      });
    } catch (err: any) {
      console.error('[SSO] redeem failed:', err.message);
      unavailable(res, 500);
    }
  });

  router.post('/api/sso/accept', async (req, res) => {
    res.set('Cache-Control', 'no-store');
    try {
      if (!deps.dbReady()) return void unavailable(res, 503);
      if (req.body?.consent !== true) {
        res.status(400).json({ error: '请先审阅并同意服务及免责条款、隐私保护条款。', code: 'CONSENT_REQUIRED' });
        return;
      }
      const phone = readSsoPending(req.body?.pending, deps.sessionSecret);
      if (!phone) return void invalid(res);
      let user = await deps.findUser(phone);
      if (!user) {
        try {
          user = await deps.createUser(phone);
        } catch (err: any) {
          // 連按兩下：另一個請求先建好了，就是同一個帳號（`uk_company_phone`）。
          if (err?.code !== 'ER_DUP_ENTRY') throw err;
          user = await deps.findUser(phone);
          if (!user) throw err;
        }
      }
      await deps.respondLoggedIn(req, res, user, { phone });
    } catch (err: any) {
      console.error('[SSO] accept failed:', err.message);
      unavailable(res, 500);
    }
  });

  return router;
}

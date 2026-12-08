/**
 * 成人篩查後台（設計第 2.3 節）。只在 `APP_MODE=adhd`（`createAdminRouter` 的 `adhd` 選項）註冊。
 * 兩層過濾疊在一起（2026-12-02）：
 * - 公司：一律走 `withScope`，公司成員只拿得到自家，全域管理員要先選定視野（同家長列表）；
 * - 模組：這個後台帳號看得到哪些模組（`admin_users.adult_modules`，`adminModules.ts`），**每一次請求都回查**
 *   （改了權限立刻生效，同停用帳號）。
 *
 * - `GET  /adhd/modules`：我看得到哪些模組（畫面用來決定有哪些分頁）
 * - `GET  /adhd/assessments?page=&module=&q=`：列表，一頁 `ADHD_PAGE_SIZE` 筆；`module` 不帶＝看得到的全部；
 *   `q` 搜姓名或手機號（包含，最多 40 字）
 * - `GET  /adhd/assessments/:id`：那一筆的 `{payload, module}`（後台用客戶頁面只讀打開）
 * - `POST /adhd/assessments/export`：`{module}`，導出那一個模組的 `.xlsx`（兩個模組欄位不同）；
 *   每次在 `admin_exports` 記一筆，記不下就 500、不給檔
 * - `GET  /adhd/admin-modules`、`PUT /adhd/admin-users/:id/modules`：全域管理員設定每個帳號看得到的模組
 */
import type express from 'express';
import * as store from '../admin/adminStore';
import type { AdminIdentity, CompanyCondition } from '../admin/companyScope';
import { modulesForRequest, parseAdultModules, serializeAdultModules } from './adminModules';
import { adhdExportFileName, adhdWorkbook } from './adminXlsx';
import { ADULT_MODULES, type AdultModule } from './page';

type AuthedRequest = express.Request & { admin?: AdminIdentity };
type WithScope = (req: AuthedRequest, res: express.Response) => CompanyCondition | null;
type RequireGlobal = (req: AuthedRequest, res: express.Response) => boolean;

export function registerAdhdAdminRoutes(router: express.Router, withScope: WithScope, requireGlobal: RequireGlobal): void {
  async function allowedModules(req: AuthedRequest): Promise<AdultModule[]> {
    return parseAdultModules(await store.getAdminAdultModules(req.admin!.adminUserId));
  }

  router.get('/adhd/modules', async (req: AuthedRequest, res) => {
    try {
      res.setHeader('Cache-Control', 'no-store');
      res.json({ modules: await allowedModules(req) });
    } catch (err: any) {
      console.error('[Admin] adhd modules failed:', err?.message);
      res.status(500).json({ error: '读取权限失败。' });
    }
  });

  router.get('/adhd/assessments', async (req: AuthedRequest, res) => {
    const condition = withScope(req, res);
    if (!condition) return;
    try {
      const page = Number(req.query.page) || 1;
      const modules = modulesForRequest(await allowedModules(req), req.query.module);
      if (!modules) return res.status(400).json({ error: '模组不对', code: 'BAD_MODULE' });
      res.setHeader('Cache-Control', 'no-store');
      res.json(await store.listAdhdAssessmentsPage(condition, page, modules, req.query.q));
    } catch (err: any) {
      console.error('[Admin] adhd list failed:', err?.message);
      res.status(500).json({ error: '读取评估列表失败。' });
    }
  });

  router.get('/adhd/assessments/:id', async (req: AuthedRequest, res) => {
    const condition = withScope(req, res);
    if (!condition) return;
    const id = /^\d{1,10}$/.test(req.params.id) ? Number(req.params.id) : NaN;
    if (!Number.isSafeInteger(id)) return res.status(404).json({ error: '找不到这份结果', code: 'NOT_FOUND' });
    try {
      // 看不到的模組跟不在視野裡一樣：404，不說「沒有權限」（不洩漏那一筆存在）。
      const found = await store.getAdhdAssessmentPayload(condition, id, await allowedModules(req));
      if (found === null) return res.status(404).json({ error: '找不到这份结果', code: 'NOT_FOUND' });
      res.setHeader('Cache-Control', 'no-store');
      res.json(found);
    } catch (err: any) {
      console.error('[Admin] adhd read failed:', err?.message);
      res.status(500).json({ error: '读取失败。' });
    }
  });

  router.post('/adhd/assessments/export', async (req: AuthedRequest, res) => {
    const condition = withScope(req, res);
    if (!condition) return;
    try {
      const allowed = await allowedModules(req);
      const requested = req.body?.module ?? 'adhd';
      const chosen = modulesForRequest(allowed, requested);
      if (!chosen) return res.status(400).json({ error: '模组不对', code: 'BAD_MODULE' });
      const [module] = chosen;
      if (!module) return res.status(403).json({ error: '这个帐号看不到这项筛查。', code: 'MODULE_FORBIDDEN' });
      const rows = await store.listAdhdAssessmentsForExport(condition, module);
      const file = await adhdWorkbook(rows, module);
      await store.recordExport({
        adminUserId: req.admin!.adminUserId,
        condition,
        kind: 'adhd_assessments',
        rowCount: rows.length,
        filters: JSON.stringify({ module }),
        requestIp: req.ip ?? null,
      });
      const name = adhdExportFileName(new Date(), module);
      res.setHeader('Content-Type', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
      res.setHeader(
        'Content-Disposition',
        `attachment; filename="${module}-${name.replace(/\D/g, '')}.xlsx"; filename*=UTF-8''${encodeURIComponent(name)}`,
      );
      res.setHeader('Cache-Control', 'no-store');
      res.send(file);
    } catch (err: any) {
      console.error('[Admin] adhd export failed:', err?.message);
      res.status(500).json({ error: '导出失败，请稍后再试。' });
    }
  });

  // ── 全域管理員：每個後台帳號看得到哪些模組 ──
  router.get('/adhd/admin-modules', async (req: AuthedRequest, res) => {
    if (!requireGlobal(req, res)) return;
    try {
      const rows = await store.listAdminAdultModules();
      res.setHeader('Cache-Control', 'no-store');
      res.json({
        modules: ADULT_MODULES,
        accounts: rows.map(r => ({ adminUserId: r.adminUserId, all: r.adultModules === null, modules: parseAdultModules(r.adultModules) })),
      });
    } catch (err: any) {
      console.error('[Admin] adhd admin modules failed:', err?.message);
      res.status(500).json({ error: '读取失败。' });
    }
  });

  router.put('/adhd/admin-users/:id/modules', async (req: AuthedRequest, res) => {
    if (!requireGlobal(req, res)) return;
    const id = /^\d{1,10}$/.test(req.params.id) ? Number(req.params.id) : NaN;
    if (!Number.isSafeInteger(id)) return res.status(404).json({ error: '找不到该后台帐号。' });
    // `{all: true}` ＝ 通用（全部、以後新加的模組也看得到）；否則 `{modules: [...]}`。
    const value = req.body?.all === true ? null : serializeAdultModules(req.body?.modules);
    if (value === undefined) return res.status(400).json({ error: '模组不对', code: 'BAD_MODULE' });
    try {
      const affected = await store.setAdminAdultModules(id, value);
      if (affected === 0) return res.status(404).json({ error: '找不到该后台帐号。' });
      res.json({ ok: true, all: value === null, modules: parseAdultModules(value) });
    } catch (err: any) {
      console.error('[Admin] adhd set modules failed:', err?.message);
      res.status(500).json({ error: '保存失败。' });
    }
  });
}

import { describe, it, expect } from 'vitest';
import fs from 'fs';
import path from 'path';

/**
 * 原始碼結構護欄。
 *
 * 這不是接縫測試，但沒有它，前面兩組測試可以完美通過而系統照樣外洩：
 * `resolveCompanyCondition` 可以被釘得毫無破綻，而某一支路由自己下一句
 * 撈 users 的查詢就把別家公司的孩子送出去了。**條件正確**與**條件有被用到**
 * 是兩件事，後者型別檢查擋不住。
 *
 * 寫法參照 `test/dimensionIds.test.ts` —— 它存在的理由同樣是「型別檢查擋不住
 * 散在多處的字串」。
 */

const ROOT = path.resolve(__dirname, '..');
const STORE_PATH = 'src/admin/adminStore.ts';
const ROUTES_PATH = 'src/admin/routes.ts';

function read(rel: string): string {
  return fs.readFileSync(path.join(ROOT, rel), 'utf8');
}

/** 註解裡舉的反例不該被當成真的程式碼。 */
function stripComments(source: string): string {
  return source.replace(/\/\*[\s\S]*?\*\//g, '').replace(/^[ \t]*\/\/.*$/gm, '');
}

/**
 * 家長資料所在的表。碰到它們的查詢一定要帶公司條件。
 *
 * `payments` 2026-09-11 加入（ADR-0006）：刪除家長之前要先數這位家長有沒有付款
 * 紀錄，而那句 COUNT 自己看不出公司 —— `payments` 沒有 company_id，必須 JOIN
 * `users` 才帶得上條件。少了這一條，那句話可以在別家公司的家長身上數出零筆。
 *
 * `handoff_codes`、`handoff_invites` 2026-09-28 加入（ADR-0009 的邀請簡訊）：後台替家長建交接碼、
 * 記邀請。兩張都沒有 company_id，寫入一律是 `INSERT … SELECT … FROM users u WHERE u.id = ? AND 條件`，
 * 視野外的家長一列都寫不進去。
 *
 * `handoff_imports` 2026-09-29 加入（ADR-0009 的「来源」欄，專案 A）：只在家長列表與詳情裡當子查詢讀，
 * 以 `h.user_id = u.id` 掛在外層那句已帶條件的 `users` 上。
 *
 * `t2_findings` 2026-10-18 加入（#67，專案 A 的家長詳情與列印帶出 T2 報告）：沒有 company_id，
 * 一律 JOIN `users` 帶條件。
 */
const SCOPED_TABLES = [
  'users', 'user_data', 'expert_bookings', 'specialists', 'payments', 'handoff_codes', 'handoff_invites', 'handoff_imports',
  't2_findings',
  // 2026-10-24（#112 代填）：居家訓練使用權與推薦綁定都是家長資料。目前只有代填那兩支碰（見例外清單）。
  'training_passes', 'referrer_bindings',
  // 2026-11-24（成人 ADHD，APP_MODE=adhd）：評估紀錄。沒有 company_id，一律 JOIN users 帶條件。
  'adhd_assessments',
  // 2026-11-23（#118，ADR-0020）：服務關係與改派紀錄是家長資料。還沒有後台查詢碰它們；先列進來，
  // 之後的後台範圍（看服務關係）與改派端點一寫進 adminStore，就得帶公司條件或進例外清單。
  'service_relations', 'service_relation_changes',
  // 2026-12-22（「训练情况」）：打卡、訓練計劃的一期與每週、提醒都是家長資料，沒有 company_id，一律 JOIN users 帶條件。
  't2_checkins', 't2_training_periods', 't2_weekly_plans', 't2_practice_prefs',
];

/**
 * 不帶公司條件的表，每一張都要寫明為什麼它不是家長資料。
 *
 * 有這份清單，「新開一張表而忘了想公司條件」就會是一個測試失敗，而不是一件
 * 沒有人注意到的事 —— 上面那組 `SCOPED_TABLES` 只擋得住已知的四張表，
 * 第五張表可以完全不帶條件地溜過去。
 */
const GLOBAL_TABLES: Record<string, string> = {
  companies: '合作公司本身的名冊。誰看得到由路由層的 requireGlobal 決定，不是公司條件。',
  admin_users: '後台成員，不是家長。只有全域管理員碰得到。',
  admin_company_switches: '切換紀錄。寫入的是檢視者自己的行為，不是任何一位家長的資料。',
  admin_parent_views:
    '從「全部單位」打開一位家長的紀錄（ADR-0025）。寫入的是檢視者自己的行為，只有家長編號，沒有姓名與手機；後台沒有讀它的查詢。',
  admin_exports:
    '導出紀錄（#69）。寫入的是檢視者自己的行為（誰、何時、範圍、笔数），不含任何一位家長的資料；' +
    '範圍取自路由層 withScope 給的條件本身。',
  // `intervention_materials`（issue #20 的素材庫）曾列在這裡；那條程式 2026-09 隨
  // ADR-0005 退場（#63），表留著但沒有查詢碰它，於是從清單拿掉 —— 這份清單要求
  // 每一張列出來的表都真的被碰到，一條沒人用的豁免就是一扇沒人看的門。
  activities:
    '活動庫（#44，ADR-0005）。取代素材庫的一庫多支；是森心康的內容，' +
    '不屬於任何一家合作公司，也不含任何一位家長的資料；路由層限定全域管理員。',
  referrers:
    '推薦人（渠道商、治療師；客戶 10/22，#93）的名冊本身，不是家長資料。只有全域管理員建與看（requireGlobal）；' +
    '推薦人看家長走公司條件的 referrer 那一種（referrer_bindings 的 EXISTS，由 companyWhereSql 產生）。',
  redeem_batches:
    '兌換碼的批次（客戶 10/22，#110）：森心康發給推薦人的碼，不是家長資料。全域管理員看全部（requireGlobal），' +
    '推薦人只看自己的（referrerId 取自工作階段）。',
  coupon_batches:
    'T2 優惠券的批次（客戶 11/03，T2_COUPON）：森心康發的折扣碼，不是家長資料。只有全域管理員（requireGlobal）。',
  revenue_split_rates:
    '清分的比例（客戶 11/03，ADR-0016）：預設與每家公司、每位推薦人的覆寫，是森心康的設定，不是家長資料。只有全域管理員（requireGlobal）。',
  coupon_codes:
    '優惠券本身（客戶 11/03）。同兌換碼：用過的只帶家長編號與時間，不 JOIN users。',
  redeem_codes:
    '兌換碼本身（#110）。同上；用過的碼只帶家長編號與時間，不 JOIN users（家長的手機號另由對帳匯出那一支、只給全域管理員）。',
  home_media:
    '首頁素材（客戶 10/22，#87）：全站一套的開屏與輪播，不屬於任何一家合作公司，' +
    '也不含任何一位家長的資料；路由層限定全域管理員。' +
    '2026-12-21（ADR-0024）起廣告那幾列帶 company_id，但那是「這張廣告給哪一家的家長看」，不是視野：' +
    '表裡仍然沒有家長資料，讀寫仍然只有全域管理員（公司成員 403，test/homeMediaB.http.test.ts），所以不進 SCOPED_TABLES。',
};

/**
 * 唯一允許不帶 `${scope.sql}` 的函式，每一個都要寫明理由。
 *
 * 這份清單本身就是護欄的一部分：想再開一個例外，必須先來改這個檔案，
 * 而那是一個看得見的動作 —— 不像少寫一個 WHERE 那樣沒有痕跡。
 */
const CROSS_SCOPE_ALLOWLIST: Record<string, string> = {
  summaryByCompany:
    '跨公司彙總。合法地跨越公司邊界，但只回統計數字，不回任何個別家長；' +
    '路由層限定全域管理員。',
  findParentUnit:
    '從「全部單位」打開一位家長之前，查他屬於哪一個單位（ADR-0025）：只回單位編號，之後的讀寫都用那個單位的條件。' +
    '路由層只有「全部單位」視野（全域管理員）才呼叫。',
  listSplitOrders:
    '清分對帳（客戶 11/03，ADR-0016）：跨所有家長的付款，只帶家長編號、不 JOIN users（沒有手機號）。路由限全域管理員（requireGlobal），' +
    '匯出每次在 admin_exports 記一筆（範圍 all），記不下就不給檔。',
  listRedeemLedger:
    '兌換碼對帳匯出（#113）：跨所有推薦人、帶出用掉碼的家長手機號。路由限全域管理員（requireGlobal），' +
    '每次匯出都在 admin_exports 記一筆（範圍 all），記不下就不給檔。',
  proxyLookup:
    '推薦人代填前找家長（#112）：對象是還不在推薦人名下的家長，公司條件表達不了。已綁在這位推薦人名下的那一個帳號優先' +
    '（2026-11-20：兌換來的家長公司可能與推薦人不同），否則以（推薦人的合作公司，手機號）找（與登入同一個鍵）；' +
    '別人名下的回 other、不回任何資料；只回孩子姓名、生日、性別。路由限推薦人。',
  proxyFill:
    '推薦人代填（#112）：同上，一個交易裡找或建家長、擋掉別人名下的（一個字都不寫）、寫孩子資料與代填快照、' +
    '第一次代填才扣碼與綁定。路由限推薦人，推薦人編號取自工作階段。',
  proxyLookupServed:
    '代填前找家長，服務關係開關開著（#124）：對象可能還沒有服務關係，範圍條件表達不了。以手機號找啟用中的帳號，' +
    '本單位、標注給我的優先；能不能碰照 proxyAccess（別單位的、推薦人不是標注給自己的回 other、不回任何資料）；只回孩子姓名、生日、性別。' +
    '路由限推薦人與單位管理者，單位取自工作階段與資料庫。',
  proxySmsTarget:
    '代填簡訊要寄給誰（PROXY_SMS）：同 proxyLookupServed 的查法，只有 proxyAccess 是 mine、而且被代填過才回帳號 id，其他回 null；' +
    '不回任何家長資料。路由限推薦人與單位管理者，單位取自工作階段與資料庫。',
  proxyFillServed:
    '代填，服務關係開關開著（#124）：同上，一個交易裡找或建家長、擋掉不能碰的（一個字都不寫）、寫孩子資料與快照、第一次代填才扣碼，' +
    '還沒有服務關係就照 proxyTarget 掛上並寫紀錄。',
  reassignServiceRelation:
    '後台改派（#119，ADR-0020）：同一個交易裡第一句就以範圍條件把這位家長鎖住（`${scope.sql} … FOR UPDATE`），' +
    '不在視野裡就 rollback、一個字都不寫；之後寫紀錄與服務關係只以那位家長的 id 為鍵。寫入不能自己再帶範圍：' +
    '範圍片段會查 service_relations，MySQL 不准更新一張表的同時在子查詢裡讀它（ERROR 1093）。路由層另用 canReassign 判權限。',
  countUnitOrders:
    '刪單位、刪推薦人之前數訂單（使用者 2026-11-23）：範圍不是某個視野，而是「記到這個單位或這位推薦人」的付款快照；' +
    '只回筆數。路由限全域管理員（requireGlobal），只在專案 A 開了合作單位時註冊。',
  unitDeleteFacts:
    '刪單位的預覽與重算（使用者 2026-11-23）：數這個單位服務的家長、篩查渠道是它的家長、它與旗下推薦人的碼、' +
    '重複手機號；只回數字，不回任何一位家長。範圍就是 company_id = 這個單位。路由限全域管理員。',
  deleteCompany:
    '刪一個已停用的合作單位（使用者 2026-11-23，ADR-0020 第 11 點）：一個交易裡鎖住單位、重算擋下的條件，' +
    '把 company_id = 這個單位的服務關係拿掉（各寫一筆改派紀錄）、篩查渠道改成直屬；寫入只以這個單位為鍵。路由限全域管理員。',
  deleteReferrer:
    '刪一位已停用的推薦人（使用者 2026-11-23）：數綁定與由他服務的家長（referrer_id = 這位），有就不刪；只回筆數。路由限全域管理員。',
  createSpecialist:
    'INSERT 的 company_id 直接取自條件本身（函式開頭已把 kind !== "company" 擋掉），' +
    '寫不進別家公司。',
};

/**
 * 把每一句 `p.execute(...)` 的第一個引數，歸到它所在的那個匯出函式。
 *
 * 用括號配對而不是正則抓整段呼叫：SQL 裡有 `(` `)`（子查詢、COUNT），
 * 正則會在第一個右括號就停下來，於是漏掉的條件剛好落在被截掉的那一半。
 */
function extractExecuteCalls(source: string): Array<{ fn: string; sql: string }> {
  const fnStarts: Array<{ name: string; at: number }> = [];
  const fnRe = /export\s+(?:async\s+)?function\s+(\w+)/g;
  let m: RegExpExecArray | null;
  while ((m = fnRe.exec(source)) !== null) fnStarts.push({ name: m[1], at: m.index });

  const enclosing = (offset: number): string => {
    let name = '(top-level)';
    for (const f of fnStarts) {
      if (f.at <= offset) name = f.name;
      else break;
    }
    return name;
  };

  const out: Array<{ fn: string; sql: string }> = [];
  const marker = '.execute(';
  let idx = source.indexOf(marker);
  while (idx !== -1) {
    let i = idx + marker.length;
    let depth = 1;
    let inBacktick = false;
    let inSingle = false;
    const start = i;
    while (i < source.length && depth > 0) {
      const ch = source[i];
      const prev = source[i - 1];
      if (ch === '`' && prev !== '\\') inBacktick = !inBacktick;
      else if (ch === "'" && prev !== '\\' && !inBacktick) inSingle = !inSingle;
      else if (!inBacktick && !inSingle) {
        if (ch === '(') depth++;
        else if (ch === ')') depth--;
      }
      i++;
    }
    out.push({ fn: enclosing(idx), sql: source.slice(start, i - 1) });
    idx = source.indexOf(marker, i);
  }
  return out;
}

const storeSource = stripComments(read(STORE_PATH));
const calls = extractExecuteCalls(storeSource);

describe('後台的每一句家長查詢都帶公司條件', () => {
  it('確實抓到了查詢（護欄本身沒有壞掉）', () => {
    // 沒有這一條，把 adminStore 改寫成別的呼叫方式會讓下面每一條測試「零筆全過」。
    expect(calls.length).toBeGreaterThanOrEqual(10);
    expect(calls.every(c => c.fn !== '(top-level)')).toBe(true);
  });

  it.each(SCOPED_TABLES)('凡是碰到 %s 的查詢，都內插了 companyWhereSql 的片段', table => {
    const touches = new RegExp(`\\b(FROM|JOIN|UPDATE|INTO)\\s+\`?${table}\`?\\b`, 'i');
    const offenders = calls.filter(
      c => touches.test(c.sql)
        && !c.sql.includes('${scope.sql}')
        && !(c.fn in CROSS_SCOPE_ALLOWLIST)
    );

    expect(
      offenders.map(o => `${o.fn}: ${o.sql.replace(/\s+/g, ' ').slice(0, 120)}`),
      `以下查詢碰了 ${table} 卻沒有帶公司條件，也不在例外清單裡`
    ).toEqual([]);
  });

  /**
   * 每一張被碰到的表，不是帶公司條件的，就是列在 `GLOBAL_TABLES` 裡有理由的。
   *
   * 這一條擋的是「新開一張表」——上面那組 it.each 只走訪已知的四張表，
   * 一張沒人想過公司條件的新表可以完全不帶條件地溜過去。
   */
  it('沒有第三種表：不是帶公司條件，就是列在全域清單裡', () => {
    const tableRe = /\b(?:FROM|JOIN|UPDATE|INTO)\s+`?([a-z_][a-z0-9_]*)`?/gi;
    const touched = new Set<string>();
    for (const call of calls) {
      for (const m of call.sql.matchAll(tableRe)) touched.add(m[1].toLowerCase());
    }
    // information_schema 之類的系統來源不在此列；目前一句都沒有，出現了就該想一想。
    const unknown = [...touched].filter(t => !SCOPED_TABLES.includes(t) && !(t in GLOBAL_TABLES));
    expect(unknown, '這些表既不在受公司條件保護的清單裡，也沒有被說明為什麼不需要').toEqual([]);
  });

  it('全域清單裡的每一張表都真的被用到，沒有留下過期的豁免', () => {
    const touched = new Set<string>();
    for (const call of calls) {
      for (const m of call.sql.matchAll(/\b(?:FROM|JOIN|UPDATE|INTO)\s+`?([a-z_][a-z0-9_]*)`?/gi)) {
        touched.add(m[1].toLowerCase());
      }
    }
    expect(Object.keys(GLOBAL_TABLES).filter(t => !touched.has(t))).toEqual([]);
  });

  it('例外清單裡的每一個名字都真的存在，沒有留下過期的豁免', () => {
    const present = new Set(calls.map(c => c.fn));
    const stale = Object.keys(CROSS_SCOPE_ALLOWLIST).filter(fn => !present.has(fn));
    expect(stale, '這些函式已不再下查詢，豁免應該一併刪掉').toEqual([]);
  });

  it('跨公司彙總靠 GROUP BY 與寫死的 IS NULL，不是靠漏掉條件', () => {
    const summary = calls.filter(c => c.fn === 'summaryByCompany');
    expect(summary.length).toBe(2);
    expect(summary[0].sql).toContain('GROUP BY');
    expect(summary[1].sql).toContain('u.company_id IS NULL');
  });

  it('新增專家時，company_id 取自條件本身而非請求', () => {
    const insert = calls.find(c => c.fn === 'createSpecialist');
    expect(insert).toBeDefined();
    const fnBody = storeSource.slice(
      storeSource.indexOf('export async function createSpecialist'),
      storeSource.indexOf('export async function updateSpecialist')
    );
    // 開頭這一行是它能被豁免的全部理由 —— 拿掉就等於可以寫進任何一家公司。
    expect(fnBody).toContain("condition.kind !== 'company'");
    expect(fnBody).toContain('condition.companyId');
  });
});

describe('改派的例外只靠交易開頭那一句範圍條件', () => {
  it('第一句是帶範圍的 SELECT … FOR UPDATE，之後的寫入只以家長 id 為鍵', () => {
    const own = calls.filter(c => c.fn === 'reassignServiceRelation');
    expect(own[0].sql).toContain('${scope.sql}');
    expect(own[0].sql).toContain('FOR UPDATE');
    for (const write of own.slice(1)) expect(write.sql).toMatch(/^\s*['`](INSERT INTO|UPDATE|DELETE FROM) service_relation/);
  });
});

describe('後台路由不得繞過單一入口', () => {
  const routesRaw = read(ROUTES_PATH);
  const routes = stripComments(routesRaw);

  it('routes.ts 不直接匯入資料庫模組', () => {
    // 只要它拿得到 pool，上面那一整組護欄就等於不存在。
    expect(routes).not.toMatch(/from\s+['"][^'"]*db\/mysql['"]/);
    expect(routes).not.toMatch(/from\s+['"]mysql2/);
  });

  it('routes.ts 裡沒有任何 SQL', () => {
    expect(routes).not.toMatch(/\bSELECT\s+/i);
    expect(routes).not.toMatch(/\bINSERT\s+INTO\b/i);
    expect(routes).not.toMatch(/\bUPDATE\s+\w+\s+SET\b/i);
  });

  it('公司條件只從 resolveCompanyCondition 取得，不從請求參數拼出來', () => {
    // 條件若讀自 query string，整套隔離就只是一個換數字的遊戲。
    expect(routes).toContain('resolveCompanyCondition');
    expect(routes).not.toMatch(/req\.(query|params)\.companyId\b/);
  });

  /**
   * 下限跟著「受公司條件保護的路由有幾支」走，加一支就把它往上調一格。
   * 2026-09-11 先從 8 降到 7（ADR-0007 移除伺服器端的匯出端點），
   * 再回到 8（ADR-0006 加上 `DELETE /parents/:id`）；2026-10-18 到 10（#69 的家長彙總與導出）；
   * 2026-12-22 到 13（「训练情况」的總覽、導出、單一位家長）。
   * 2026-12-25 到 20（ADR-0025：單一位家長走 `withParentScope`、列名單走 `withListScope`，兩個都落回 `withScope`；多了总览與搜尋）。
   */
  it('每一支讀寫家長資料的路由都經過 withScope', () => {
    const scopeUses = routes.match(/with(?:Parent|List)?Scope\(req, res\)/g) || [];
    expect(scopeUses.length).toBeGreaterThanOrEqual(20);
  });

  /** 「全部單位」（ADR-0025）放寬的地方寫死在這裡：想多開一支，要先來改這份清單。 */
  it('「全部單位」只開給四支列名單的端點，資料層只有三支查詢吃得下', () => {
    const listed = [...routes.matchAll(/\.(get|post|put|patch|delete)\('([^']+)', async \(req: AuthedRequest, res\) => \{\s*const condition = withListScope\(/g)].map(m => `${m[1]} ${m[2]}`);
    expect(listed.sort()).toEqual(['get /overview', 'get /parents', 'get /training-status', 'post /search']);
    expect(routes.match(/withListScope\(req, res\)/g)).toHaveLength(4);

    const fns = [...storeSource.matchAll(/export async function (\w+)\(([^)]*)\)/g)];
    expect(fns.filter(m => m[2].includes('ListScope')).map(m => m[1]).sort()).toEqual(['listParents', 'listTrainingSources', 'searchParents']);
    expect(storeSource.match(/listWhereSql\(/g)).toHaveLength(3);
  });

  it('單一位家長的每一支都走 withParentScope', () => {
    const at = [...routes.matchAll(/\.(get|post|put|patch|delete)\('(\/parents\/:id[^']*)'/g)];
    expect(at.map(m => `${m[1]} ${m[2]}`).sort()).toEqual([
      'delete /parents/:id', 'get /parents/:id', 'get /parents/:id/service-changes', 'get /parents/:id/training', 'put /parents/:id/service',
    ]);
    for (const m of at) expect(routes.slice(m.index!, m.index! + 260), m[2]).toContain('await withParentScope(req, res)');
  });

  /**
   * 家長彙總與導出（#69）：所有後台帳號都能用（使用者 2026-10-18），所以**不加 `requireGlobal`**；
   * 範圍一律走 `withScope`。兩件事都要成立：加了 requireGlobal 公司成員就導不出自家，
   * 少了 withScope 就是一份沒有公司條件的整庫名單。
   */
  it('家長彙總與導出走 withScope、不走 requireGlobal', () => {
    for (const path of ["router.get('/parent-summary'", "router.post('/parent-summary/export'"]) {
      const start = routes.indexOf(path);
      expect(start, `${path} 不在 routes.ts`).toBeGreaterThan(0);
      const body = routes.slice(start, routes.indexOf('\n  });', start));
      expect(body).toContain('withScope(req, res)');
      expect(body).not.toContain('requireGlobal');
    }
  });
});

/**
 * 首頁素材（含 2026-12-21 起每家合作公司的廣告，ADR-0024）：`home_media` 帶 `company_id` 卻列在全域清單，
 * 成立的前提是**每一支**後台端點都先過 `requireGlobal` —— 少一支，公司成員就讀得到別家的廣告、或替別家上廣告。
 */
describe('首頁素材的每一支後台端點都限全域管理員', () => {
  const routes = stripComments(read(ROUTES_PATH));

  it('home-media 的五支都先過 requireGlobal，而且不經 withScope', () => {
    const starts = [...routes.matchAll(/router\.(get|post|put|patch|delete)\('\/home-media[^']*'/g)];
    expect(starts.map(m => m[0])).toHaveLength(5);
    for (const m of starts) {
      const body = routes.slice(m.index!, routes.indexOf('\n    });', m.index!));
      expect(body.slice(0, 220), m[0]).toContain('if (!requireGlobal(req, res))');
      expect(body, m[0]).not.toContain('withScope(');
    }
  });
});

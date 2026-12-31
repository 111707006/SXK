import { describe, it, expect } from 'vitest';
import fs from 'fs';
import path from 'path';
import { HOME_MEDIA_SLOTS, adsForCompany, homeMediaFromRow, isSafeMediaLink, publicHomeMedia, readPublicAds, readPublicHomeMedia, type HomeMediaItem } from '../src/homeMedia/shape';
import { precheckHomeMediaFile } from '../src/admin/homeMediaFile';
import { MAX_SOURCE_IMAGE_BYTES } from '../src/admin/imageCompress';

/**
 * 首頁素材的純函式（#87）：連結只收站內路徑或 https、公開那一份只有啟用中的、上傳前的格式與大小檢查；
 * schema 與遷移的 CREATE TABLE 一字不差。
 */

describe('isSafeMediaLink', () => {
  it.each(['/', '/r/abc', '/handoff', 'https://example.com', 'https://example.com/a?b=1#c', 'https://活动.cn/x'])('收 %s', link => {
    expect(isSafeMediaLink(link)).toBe(true);
  });

  it.each([
    '', ' /', '/ ', '//evil.com', '/\\evil.com', 'http://example.com', 'HTTP://example.com', 'javascript:alert(1)',
    'JavaScript:alert(1)', 'data:text/html,hi', 'event', 'example.com', 'ftp://example.com', 'https://', 'https://user:pw@example.com',
    '/a\nb', `/${'a'.repeat(600)}`,
  ])('不收 %j', link => {
    expect(isSafeMediaLink(link)).toBe(false);
  });

  it('不是字串不收', () => {
    expect(isSafeMediaLink(null)).toBe(false);
    expect(isSafeMediaLink(1)).toBe(false);
  });
});

const row = (over: Record<string, unknown>) => ({ id: 1, slot: 'banner', kind: 'image', url: '/media/home/a.jpg?v=1', poster_url: null, link: null, sort_order: 1, active: 1, created_at: null, ...over });

describe('列與公開那一份', () => {
  it('認不得的列不要（不畫一張壞掉的素材）', () => {
    expect(homeMediaFromRow(row({ slot: 'nope' }))).toBeNull();
    expect(homeMediaFromRow(row({ kind: 'gif' }))).toBeNull();
    expect(homeMediaFromRow(row({ url: '' }))).toBeNull();
  });

  it('資料庫裡不安全的連結讀成沒有連結', () => {
    expect(homeMediaFromRow(row({ link: 'javascript:alert(1)' }))!.link).toBeNull();
  });

  it('只有啟用中的；開屏取排序最前的一張；輪播依排序', () => {
    const items = [
      row({ id: 1, sort_order: 3 }), row({ id: 2, sort_order: 1 }), row({ id: 3, sort_order: 2, active: 0 }),
      row({ id: 4, slot: 'splash', sort_order: 2 }), row({ id: 5, slot: 'splash', sort_order: 1 }),
    ].map(r => homeMediaFromRow(r)!) as HomeMediaItem[];
    const pub = publicHomeMedia(items);
    expect(pub.splash!.id).toBe(5);
    expect(pub.banners.map(b => b.id)).toEqual([2, 1]);
  });

  it('前端讀回來形狀不對就當成沒有素材', () => {
    const none = { splash: null, banners: [], cards: { t1: null, training: null, plan: null, report: null, t2: null } };
    expect(readPublicHomeMedia(null)).toEqual(none);
    expect(readPublicHomeMedia({ splash: { url: 1 }, banners: 'x' })).toEqual(none);
    // 舊伺服器沒有 cards、或卡片是短片：當成沒設
    expect(readPublicHomeMedia({ splash: null, banners: [], cards: { t1: { url: '/v.mp4', kind: 'video' } } })).toEqual(none);
  });

  it('首頁卡片（11/03 第 7 頁）：各取啟用中排序最前的一張圖；短片的列不要；不混進輪播', () => {
    const items = [
      row({ id: 1, slot: 'card_t1', sort_order: 2 }), row({ id: 2, slot: 'card_t1', sort_order: 1 }),
      row({ id: 3, slot: 'card_training', sort_order: 1, active: 0 }), row({ id: 4, slot: 'card_training', sort_order: 2 }),
      row({ id: 5, slot: 'banner', sort_order: 1 }),
      // 訓練頁的計劃大卡（2026-12-21）：自己的一格，不跟 card_training 共用
      row({ id: 6, slot: 'card_plan', sort_order: 3 }), row({ id: 7, slot: 'card_plan', sort_order: 1, active: 0 }),
      // 報告頁「查看最新评估报告」大卡（2026-12-21）：自己的一格
      row({ id: 8, slot: 'card_report', sort_order: 2 }), row({ id: 9, slot: 'card_report', sort_order: 1, active: 0 }),
      // 深度評估問卷清單的插圖（2026-12-24）：自己的一格
      row({ id: 10, slot: 'card_t2', sort_order: 2 }), row({ id: 11, slot: 'card_t2', sort_order: 1, active: 0 }),
    ].map(r => homeMediaFromRow(r)!) as HomeMediaItem[];
    const pub = publicHomeMedia(items);
    expect(pub.cards.t1!.id).toBe(2);
    expect(pub.cards.training!.id).toBe(4);
    expect(pub.cards.plan!.id).toBe(6);
    expect(pub.cards.report!.id).toBe(8);
    expect(pub.cards.t2!.id).toBe(10);
    expect(readPublicHomeMedia(JSON.parse(JSON.stringify(pub))).cards.t2!.id).toBe(10);
    // 還沒更新的伺服器不帶 cards.t2：當成沒設（用內建的插畫）
    expect(readPublicHomeMedia({ ...pub, cards: { t1: null, training: null, plan: null, report: null } }).cards.t2).toBeNull();
    expect(homeMediaFromRow(row({ slot: 'card_t2', kind: 'video' }))).toBeNull();
    expect(homeMediaFromRow(row({ slot: 'card_report', kind: 'video' }))).toBeNull();
    expect(homeMediaFromRow(row({ slot: 'card_plan', kind: 'video' }))).toBeNull();
    expect(publicHomeMedia(items.filter(i => i.slot !== 'card_plan')).cards.plan).toBeNull();
    expect(pub.banners.map(b => b.id)).toEqual([5]);
    expect(homeMediaFromRow(row({ slot: 'card_t1', kind: 'video' }))).toBeNull();
    expect(publicHomeMedia([]).cards).toEqual({ t1: null, training: null, plan: null, report: null, t2: null });
  });
});

describe('上傳前的檢查（後台畫面）', () => {
  it('格式', () => {
    expect(precheckHomeMediaFile({ type: 'image/jpeg', size: 10 })).toEqual({ kind: 'image' });
    expect(precheckHomeMediaFile({ type: 'image/png', size: 10 })).toEqual({ kind: 'image' });
    expect(precheckHomeMediaFile({ type: 'video/mp4', size: 10 })).toEqual({ kind: 'video' });
    expect(precheckHomeMediaFile({ type: 'image/gif', size: 10 })).toHaveProperty('error');
  });

  it('大小：圖片 2 MB、短片 30 MB；會先自動壓縮的入口收到 20 MB 的原檔', () => {
    expect(precheckHomeMediaFile({ type: 'image/jpeg', size: 2 * 1024 * 1024 + 1 })).toHaveProperty('error');
    expect(precheckHomeMediaFile({ type: 'image/jpeg', size: MAX_SOURCE_IMAGE_BYTES }, 'ad', MAX_SOURCE_IMAGE_BYTES)).toEqual({ kind: 'image' });
    expect(precheckHomeMediaFile({ type: 'image/jpeg', size: MAX_SOURCE_IMAGE_BYTES + 1 }, 'ad', MAX_SOURCE_IMAGE_BYTES)).toHaveProperty('error');
    expect(precheckHomeMediaFile({ type: 'video/mp4', size: 30 * 1024 * 1024 })).toEqual({ kind: 'video' });
    expect(precheckHomeMediaFile({ type: 'video/mp4', size: 30 * 1024 * 1024 + 1 })).toHaveProperty('error');
  });
});

describe('登录页的图與廣告（12/21，ADR-0024）', () => {
  const ad = (id: number, company_id: number | null, over: Record<string, unknown> = {}) =>
    homeMediaFromRow(row({ id, slot: 'ad', url: `/media/home/promo-${id}.jpg?v=1`, link: 'https://example.com/', company_id, ...over }))!;

  it('登录页的圖：只在有啟用中的那一張時才出現在公開的那一包；只收圖片', () => {
    expect('login' in publicHomeMedia([])).toBe(false);
    const items = [row({ id: 2, slot: 'login', sort_order: 2 }), row({ id: 3, slot: 'login', sort_order: 1, active: 0 })].map(r => homeMediaFromRow(r)!);
    expect(publicHomeMedia(items).login!.id).toBe(2);
    expect(homeMediaFromRow(row({ slot: 'login', kind: 'video' }))).toBeNull();
    expect(readPublicHomeMedia(JSON.parse(JSON.stringify(publicHomeMedia(items)))).login!.id).toBe(2);
    expect(readPublicHomeMedia({ splash: null, banners: [], cards: { t1: null, training: null } }).login).toBeUndefined();
  });

  it('廣告不進公開的那一包（另一支端點給）；companyId 只掛在廣告上', () => {
    const pub = publicHomeMedia([ad(1, null), ad(2, 7)]);
    expect(JSON.stringify(pub)).not.toContain('promo-');
    expect(ad(2, 7).companyId).toBe(7);
    expect(ad(1, null).companyId).toBeNull();
    expect('companyId' in homeMediaFromRow(row({ id: 9, slot: 'banner' }))!).toBe(false);
  });

  it('自己的優先；沒有自己的看預設；兩邊都沒有就是空的', () => {
    const items = [ad(1, null, { sort_order: 2 }), ad(2, null, { sort_order: 1 }), ad(3, 7), ad(4, 7, { active: 0 }), ad(5, 8, { active: 0 })];
    expect(adsForCompany(items, 7).map(a => a.id)).toEqual([3]);
    expect(adsForCompany(items, 8).map(a => a.id)).toEqual([2, 1]); // 自己的全停用 → 預設，照排序
    expect(adsForCompany(items, 99).map(a => a.id)).toEqual([2, 1]);
    expect(adsForCompany(items, null).map(a => a.id)).toEqual([2, 1]);
    expect(adsForCompany([ad(3, 7)], null)).toEqual([]); // 別家的廣告不會漏給沒有歸屬的家長
    expect(adsForCompany([ad(3, 7)], 8)).toEqual([]);
    expect(Object.keys(adsForCompany(items, 7)[0]).sort()).toEqual(['id', 'link', 'url']);
  });

  it('前端讀回：形狀不對的丟掉、不安全的連結當成沒有連結', () => {
    expect(readPublicAds(null)).toEqual([]);
    expect(readPublicAds({ items: 'x' })).toEqual([]);
    expect(
      readPublicAds({
        items: [
          { id: 1, url: '/media/home/promo-1.jpg?v=1', link: 'https://example.com/a' },
          { id: 2, url: '/media/home/promo-2.jpg?v=1', link: 'javascript:alert(1)' },
          { id: 3, url: 'https://evil.example/x.jpg', link: null },
          { id: 'x', url: '/media/home/promo-4.jpg', link: null },
          null,
        ],
      }),
    ).toEqual([
      { id: 1, url: '/media/home/promo-1.jpg?v=1', link: 'https://example.com/a' },
      { id: 2, url: '/media/home/promo-2.jpg?v=1', link: null },
    ]);
  });

  it('後台上傳前：登录页與廣告只收圖片', () => {
    expect(precheckHomeMediaFile({ type: 'video/mp4', size: 10 }, 'login')).toHaveProperty('error');
    expect(precheckHomeMediaFile({ type: 'video/mp4', size: 10 }, 'ad')).toHaveProperty('error');
    expect(precheckHomeMediaFile({ type: 'image/png', size: 10 }, 'ad')).toEqual({ kind: 'image' });
    expect(precheckHomeMediaFile({ type: 'video/mp4', size: 10 }, 'banner')).toEqual({ kind: 'video' });
  });
});

describe('schema 與遷移', () => {
  const ROOT = path.resolve(__dirname, '..');
  const read = (rel: string) => fs.readFileSync(path.join(ROOT, rel), 'utf8').replace(/\r\n/g, '\n');
  const block = (sql: string) => {
    const start = sql.indexOf('CREATE TABLE IF NOT EXISTS `home_media`');
    expect(start).toBeGreaterThan(-1);
    return sql.slice(start, sql.indexOf('ENGINE=InnoDB', start));
  };

  // 11/03 第 7 頁：slot 多兩個值，由 2026-11-07 的 MODIFY 加上；12/21 再多兩個值與 company_id（ADR-0024）。
  // schema.sql 寫的是全部加完之後的樣子。
  const SLOT_V1 = "`slot` ENUM('splash','banner') NOT NULL,";
  const SLOT_V2 = "`slot` ENUM('splash','banner','card_t1','card_training') NOT NULL";
  const SLOT_V3 = "`slot` ENUM('splash','banner','card_t1','card_training','login','ad') NOT NULL";
  const COMPANY_COLUMN = '`company_id` INT UNSIGNED NULL';
  const statements = (sql: string) => sql.split('\n').filter(l => /^\s*(ALTER|DROP|CREATE|UPDATE|DELETE|INSERT)/i.test(l));
  const SLOT_ALL = "`slot` ENUM('splash','banner','card_t1','card_training','card_plan','login','ad','card_report','card_t2') NOT NULL";

  it('CREATE TABLE 一字不差（slot 換成加長後的定義、多 12/21 的 company_id）、遷移只加表', () => {
    const migration = read('deploy/migrations/2026-10-23-home-media.sql');
    expect(block(migration)).toContain(SLOT_V1);
    const schema = block(read('deploy/schema.sql'));
    // schema.sql 在 link 後面多一行註解與 company_id 那一欄；拿掉之後要跟 10/23 的定義一樣。
    const lines = schema.split('\n');
    const at = lines.findIndex(l => l.trim() === `${COMPANY_COLUMN},`);
    expect(at).toBeGreaterThan(0);
    expect(lines[at - 1].trim().startsWith('-- ')).toBe(true);
    expect(lines[at - 2].trim()).toBe('`link` VARCHAR(500) NULL,');
    const withoutCompany = [...lines.slice(0, at - 1), ...lines.slice(at + 1)].join('\n');
    // slot 那一行：schema.sql 列的值要含 12/21 加完的那幾個（別的遷移再加值時只動 schema.sql 那一行）。
    const slotLine = lines.find(l => l.trim().startsWith('`slot` ENUM('))!.trim();
    for (const v of ['splash', 'banner', 'card_t1', 'card_training', 'login', 'ad']) expect(slotLine).toContain(`'${v}'`);
    expect(block(migration).replace(SLOT_V1, slotLine)).toBe(withoutCompany);
    expect(migration).not.toMatch(/ALTER TABLE|DROP /);
  });

  /**
   * 往 slot 加值的遷移都「從欄位現在的定義接著加」，不寫死整串 ENUM：`migrate.mjs` 每次把全部遷移再跑一遍，
   * 寫死的那一種重跑時會把後來的遷移（或另一條分支）加的值拿掉。兩種順序與重跑在 MySQL 8.0 上實跑過（2026-12-21）；
   * 這裡釘的是寫法：沒有寫死的 ENUM 清單、只在還沒有那個值時才 MODIFY、驗證句只看那個值在不在。
   */
  it.each([
    ['2026-11-07-home-media-cards.sql', ['card_t1', 'card_training']],
    ['2026-12-21-home-media-card-plan.sql', ['card_plan']],
    ['2026-12-22-home-media-card-report.sql', ['card_report']],
    ['2026-12-24-home-media-card-t2.sql', ['card_t2']],
  ] as const)('%s 接著加、不寫死整串', (file, values) => {
    const sql = read(`deploy/migrations/${file}`).split('\n').filter(l => !l.trim().startsWith('--')).join('\n');
    expect(sql).not.toMatch(/MODIFY\s+`slot`\s+ENUM/i);
    expect(sql).not.toMatch(/^\s*(ALTER|DROP|CREATE|UPDATE|DELETE|INSERT)/im);
    for (const v of values) {
      expect(sql).toContain(`LOCATE('''${v}''', @slot_type) > 0,\n  'SELECT 1',`);
      expect(sql).toContain(`CONCAT('ALTER TABLE \`home_media\` MODIFY \`slot\` ', LEFT(@slot_type, CHAR_LENGTH(@slot_type) - 1), ',''${v}'') NOT NULL')`);
      expect(sql).toContain(`LOCATE('''${v}''', COLUMN_TYPE) > 0`);
    }
    expect(sql).not.toMatch(/COLUMN_TYPE\s*=/);
    // schema.sql 寫的是加完之後的樣子
    for (const v of values) expect(block(read('deploy/schema.sql'))).toContain(`'${v}'`);
  });

  it('程式認得的槽位 ＝ schema.sql 的 ENUM', () => {
    expect(SLOT_ALL).toBe(`\`slot\` ENUM(${HOME_MEDIA_SLOTS.map(s => `'${s}'`).join(',')}) NOT NULL`);
  });

  it('12/21 的遷移只加不刪：slot 從欄位現在的定義接上 login、ad（不寫死整串）、company_id 加在 link 後面（已經有就跳過）', () => {
    const migration = read('deploy/migrations/2026-12-21-home-media-login-ad.sql');
    // 沒有一句寫死的 ALTER：同一天另一份遷移也在加長這個 ENUM，寫死整串會把對方加的值刪掉。
    expect(statements(migration)).toEqual([]);
    expect(migration).not.toMatch(/MODIFY `slot` ENUM\(/);
    expect(migration).toContain("CONCAT('ALTER TABLE `home_media` MODIFY `slot` ', @slot_new, ' NOT NULL')");
    for (const value of ['login', 'ad']) {
      expect(migration).toContain(`IF(LOCATE('''${value}''', @slot_new) = 0, CONCAT(LEFT(@slot_new, CHAR_LENGTH(@slot_new) - 1), ',''${value}'')'), @slot_new)`);
    }
    expect(migration).toContain(`'ALTER TABLE \`home_media\` ADD COLUMN ${COMPANY_COLUMN} AFTER \`link\`'`);
    expect(migration).toContain("COLUMN_NAME = 'company_id'");
    expect(migration).not.toMatch(/DROP |DELETE |UPDATE /);
    // 驗證句的別名照 migrate.mjs 的約定（`_ok` 必須回 1）
    expect(migration.match(/AS \w+_ok\b/g)).toHaveLength(2);
    // migrate.mjs 用分號切句子：註解以外的地方，分號只能在行尾
    const code = migration.split('\n').filter(l => !l.trim().startsWith('--'));
    expect(code.filter(l => /;(?!\s*$)/.test(l))).toEqual([]);
  });

  it('接上去的結果：從 11/07 的定義出發是 schema.sql 那幾個值；別的遷移先加了值也留著', () => {
    // 照遷移那兩句 IF 的做法在這裡重算一次（字串運算，跟 MySQL 的 LOCATE／LEFT／CONCAT 同義）。
    const extend = (type: string) => ['login', 'ad'].reduce((t, v) => (t.includes(`'${v}'`) ? t : `${t.slice(0, -1)},'${v}')`), type);
    const lower = (def: string) => def.replace(/^`slot` ENUM/, 'enum').replace(/ NOT NULL$/, '');
    expect(extend(lower(SLOT_V2))).toBe(lower(SLOT_V3));
    expect(extend("enum('splash','banner','card_t1','card_training','card_plan')")).toBe("enum('splash','banner','card_t1','card_training','card_plan','login','ad')");
    expect(extend(lower(SLOT_V3))).toBe(lower(SLOT_V3));
  });
});

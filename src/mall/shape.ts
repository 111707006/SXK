/**
 * 商城商品（2026-12-25，規格 `docs/specs/client-changes-2026-12-25-four-items.md` 第 3 節，使用者改成從藏起來的商城延伸；開關 `MALL_V2`，只在專案 A）。
 * 後台「商城商品」管一份，三個地方用：商城頁、居家訓練（「要准备」下面與打卡成功頁）、T1 報告「相关产品」。
 * 前端與伺服器共用這一檔（純資料與純函式）；後台輸入的檢查在 `adminInput.ts`，家長端不載。
 *
 * 【為什麼不沿用 `WearablesMall`】那一頁的付款、物流都是假的（按一下就算付款成功），商品長文也對不上商品。
 * 開關開著時那一頁走不到；這裡只有真的資料與真的購買連結。
 *
 * 【方面只存九碼】T1 報告用的是 `attention` 這種 id，經 `SITE_DIMENSION_ID` 換過去（`siteDimensionIds`），不存第二份。
 *
 * 一件商品對到哪幾支訓練活動有三種寫法，可以混用：指定活動 → 「需要什么」裡的關鍵詞 → 方面。先後就是顯示的先後。
 * 後台的「会出现在哪几支活动」與家長端真正的配對走同一支 `productsForActivity`，不會各說各話。
 */
import { isSafeMediaLink } from '../homeMedia/shape';
import { SITE_DIMENSION_ID } from '../t2/dimensionMap';
import { DIMENSION_CODES, type Activity, type DimensionCode } from '../t2/types';
import { formatFen } from '../utils/price';

export interface MallProduct {
  id: number;
  name: string;
  /** 一句簡介（卡片上）；沒有是空字串。 */
  summary: string;
  /** 詳細說明，純文字可換行；沒有是空字串。 */
  details: string;
  /** 規格，一行一項。 */
  specs: string[];
  /** `/media/mall/<檔名>?v=<時間>`，或原來商城那四張內建圖（`STARTER_IMAGES`）。 */
  imageUrl: string;
  /** 分；null＝「价格待定」。 */
  priceFen: number | null;
  /** 原價（分），比 `priceFen` 高才有意義；null＝不顯示。 */
  originalPriceFen: number | null;
  /** 購買連結：站內路徑或 https 網址（`isSafeMediaLink`）；null＝「暂未开放购买」。 */
  link: string | null;
  /** 指定的活動編號。 */
  activityIds: string[];
  dimensions: DimensionCode[];
  /** 拿去比對活動的 `need`、`equipment`。 */
  keywords: string[];
  sortOrder: number;
  active: boolean;
}

/** 家長端拿到的一件：只有要顯示的，不帶指定活動與關鍵詞、排序。 */
export type PublicProduct = Omit<MallProduct, 'activityIds' | 'keywords' | 'sortOrder' | 'active'>;

export const MALL_IMAGE_PREFIX = '/media/mall/';
/** 原來商城四件商品的圖，跟著前端一起部署（`public/`）；後台「带入原来商城的商品」用，不收別的站內圖。 */
export const STARTER_IMAGES: ReadonlyArray<string> = ['/headband.jpg', '/walking-band.png', '/smart-lamp.jpg', '/probiotic.png'];
/** 訓練頁一個地方最多幾件。 */
export const MAX_PRODUCTS_PER_ACTIVITY = 3;
/** 價格上限 ¥999999.99：擋多打幾個零。 */
export const MAX_PRICE_FEN = 99_999_999;

// ── 配對 ──

/** 為什麼會出現在這支活動；順序就是優先順序。 */
export const MATCH_REASONS = ['activity', 'keyword', 'dimension'] as const;
export type MatchReason = (typeof MATCH_REASONS)[number];

export type MatchActivity = Pick<Activity, 'id' | 'need' | 'equipment' | 'dimensions'>;
export type MatchRules = Pick<MallProduct, 'activityIds' | 'keywords' | 'dimensions'>;

/** 比對用：去掉所有空白（含全形）、不分大小寫。 */
export function normalizeKeyword(text: string): string {
  return text.replace(/\s+/g, '').toLowerCase();
}

/** 這一件為什麼會出現在這支活動；不會出現回 null。 */
export function matchReason(product: MatchRules, activity: MatchActivity): MatchReason | null {
  if (product.activityIds.includes(activity.id)) return 'activity';
  // 逐欄比，不接成一串：「软垫」接「子弹」不該對到「垫子」。
  const texts = [activity.need, ...activity.equipment].map(normalizeKeyword);
  const words = product.keywords.map(normalizeKeyword).filter(w => w !== '');
  if (words.some(w => texts.some(t => t.includes(w)))) return 'keyword';
  return activity.dimensions.some(d => product.dimensions.includes(d)) ? 'dimension' : null;
}

/** 這支活動顯示哪幾件：啟用中的，指定活動優先、其次關鍵詞、再其次方面；同一種照排序。 */
export function productsForActivity<T extends MatchRules & Pick<MallProduct, 'id' | 'sortOrder' | 'active'>>(
  items: ReadonlyArray<T>,
  activity: MatchActivity,
  max: number = MAX_PRODUCTS_PER_ACTIVITY,
): T[] {
  return items
    .flatMap(item => {
      const reason = item.active ? matchReason(item, activity) : null;
      return reason ? [{ item, rank: MATCH_REASONS.indexOf(reason) }] : [];
    })
    .sort((a, b) => a.rank - b.rank || a.item.sortOrder - b.item.sortOrder || a.item.id - b.item.id)
    .slice(0, max)
    .map(x => x.item);
}

// ── 家長端 ──

export function publicProduct(p: MallProduct): PublicProduct {
  const { activityIds: _a, keywords: _k, sortOrder: _s, active: _o, ...rest } = p;
  return rest;
}

/** 讀 `GET /api/mall/products` 回來的東西（前端用）：形狀不對的丟掉，不安全的連結當成沒有連結。 */
export function readPublicProducts(body: unknown): PublicProduct[] {
  const items = isRecord(body) ? body.items : null;
  if (!Array.isArray(items)) return [];
  return items.flatMap((r): PublicProduct[] => {
    if (!isRecord(r) || !Number.isInteger(r.id) || typeof r.name !== 'string' || r.name === '' || !isMallImageUrl(r.imageUrl)) return [];
    return [{
      id: r.id as number,
      name: r.name,
      imageUrl: r.imageUrl,
      ...displayFields(r.summary, r.details, r.specs, r.priceFen, r.originalPriceFen, r.link),
      dimensions: dimensionCodes(r.dimensions),
    }];
  });
}

/** 資料庫的列與 API 的回應共用的那幾欄：壞的值退成「沒有」，不畫壞掉的字。 */
function displayFields(summary: unknown, details: unknown, specs: unknown, price: unknown, original: unknown, link: unknown) {
  const priceFen = isPriceFen(price) ? price : null;
  return {
    summary: typeof summary === 'string' ? summary : '',
    details: typeof details === 'string' ? details : '',
    specs: strings(specs),
    priceFen,
    originalPriceFen: isPriceFen(original) && priceFen !== null && original > priceFen ? original : null,
    link: isSafeMediaLink(link) ? link : null,
  };
}

function isRecord(v: unknown): v is Record<string, unknown> {
  return typeof v === 'object' && v !== null && !Array.isArray(v);
}

function dimensionCodes(raw: unknown): DimensionCode[] {
  return strings(raw).filter((d): d is DimensionCode => (DIMENSION_CODES as ReadonlyArray<string>).includes(d));
}

/** 商品的方面（九碼）→ T1 報告用的 `dimensionId`（`attention` 這種）。 */
export function siteDimensionIds(codes: ReadonlyArray<DimensionCode>): string[] {
  return codes.map(c => SITE_DIMENSION_ID[c]);
}

/** 反過來：T1 的 `dimensionId` → 九碼；認不得的丟掉。 */
export function dimensionCodesOfSite(ids: ReadonlyArray<string>): DimensionCode[] {
  return DIMENSION_CODES.filter(c => ids.includes(SITE_DIMENSION_ID[c]));
}

/**
 * 這件商品怎麼買。現在只有「連到外面買」；站內下單（收件地址、付款、出貨）接上時在這裡多一種，
 * 畫面（`ProductDetail`）照這個分流，不用改商品的形狀。
 */
export type Purchase = { kind: 'link'; href: string } | { kind: 'none' };

export function purchaseOf(p: Pick<MallProduct, 'link'>): Purchase {
  return p.link ? { kind: 'link', href: p.link } : { kind: 'none' };
}

// ── 價格 ──

/** 「¥19.9」；沒有價格是「价格待定」。 */
export function priceLabel(fen: number | null): string {
  return fen === null ? '价格待定' : `¥${formatFen(fen)}`;
}

export function isPriceFen(v: unknown): v is number {
  return typeof v === 'number' && Number.isInteger(v) && v > 0 && v <= MAX_PRICE_FEN;
}

export function isMallImageUrl(v: unknown): v is string {
  return typeof v === 'string' && v.length <= 255 && (v.startsWith(MALL_IMAGE_PREFIX) || STARTER_IMAGES.includes(v));
}

// ── 資料庫的一列 ──

/** 一列 `mall_products` → 一件商品。沒有名稱或圖的壞列回 null（不畫一張壞掉的卡）。 */
export function productFromRow(row: Record<string, unknown>): MallProduct | null {
  const id = Number(row.id);
  if (!Number.isInteger(id) || id <= 0 || typeof row.name !== 'string' || row.name === '' || !isMallImageUrl(row.image_url)) return null;
  return {
    id,
    name: row.name,
    imageUrl: row.image_url,
    ...displayFields(row.summary, row.details, row.specs, numeric(row.price_fen), numeric(row.original_price_fen), row.link),
    activityIds: strings(row.activity_ids),
    dimensions: dimensionCodes(row.dimensions),
    keywords: strings(row.keywords),
    sortOrder: Number(row.sort_order) || 0,
    active: Number(row.active) === 1,
  };
}

const numeric = (v: unknown) => (v === null || v === undefined ? null : Number(v));

/** mysql2 對 JSON 欄位會先解析好；手動下 SQL 或替身給的可能還是字串。壞掉的當成空的。 */
function strings(raw: unknown): string[] {
  let v = raw;
  if (typeof raw === 'string') {
    try {
      v = JSON.parse(raw);
    } catch {
      return [];
    }
  }
  return Array.isArray(v) ? v.filter((x): x is string => typeof x === 'string') : [];
}

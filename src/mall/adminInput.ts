/**
 * 後台「商城商品」的輸入：讀與檢查（伺服器與後台畫面共用，家長端不載）。
 */
import { isSafeMediaLink } from '../homeMedia/shape';
import { DIMENSION_CODES } from '../t2/types';
import { ACTIVITY_ID_PATTERN } from '../utils/activityAdmin';
import { isMallImageUrl, isPriceFen, normalizeKeyword, type MallProduct } from './shape';

/** 後台能改的欄位。 */
export type ProductFields = Omit<MallProduct, 'id'>;
export type ProductPatch = Partial<ProductFields>;

export const MAX_PRODUCT_NAME = 40;
export const MAX_SUMMARY = 80;
export const MAX_DETAILS = 2000;
export const MAX_SPECS = 20;
export const MAX_SPEC_LENGTH = 100;
export const MAX_KEYWORDS = 20;
export const MAX_KEYWORD_LENGTH = 20;

/** 後台填的元 → 分。照字串切，不經過小數乘法。空白＝價格待定（null）；看不懂回 undefined。 */
export function yuanToFen(raw: string): number | null | undefined {
  const s = raw.trim();
  if (s === '') return null;
  const m = /^(\d{1,6})(?:\.(\d{1,2}))?$/.exec(s);
  if (!m) return undefined;
  const fen = Number(m[1]) * 100 + Number((m[2] ?? '').padEnd(2, '0'));
  return isPriceFen(fen) ? fen : undefined;
}

/** 「垫子、平衡木，球」→ 一個一個的詞；去頭尾空白、比對起來一樣的只留第一個。 */
export function splitKeywords(text: string): string[] {
  return uniqueKeywords(text.split(/[、，,；;\n]/));
}

function uniqueKeywords(words: ReadonlyArray<string>): string[] {
  const seen = new Set<string>();
  return words
    .map(w => w.trim())
    .filter(w => {
      const key = normalizeKeyword(w);
      if (key === '' || seen.has(key)) return false;
      seen.add(key);
      return true;
    });
}

const fail = (error: string) => ({ ok: false as const, error });

/**
 * 新增與修改共用的檢查（帶了才看，認不得的欄位忽略）。不看活動編號在不在活動庫裡 —— 那要查庫，路由做。
 */
export function readProductPatch(body: unknown): { ok: true; patch: ProductPatch } | { ok: false; error: string } {
  if (typeof body !== 'object' || body === null || Array.isArray(body)) return fail('没有收到要存的内容。');
  const b = body as Record<string, unknown>;
  const patch: ProductPatch = {};
  if ('name' in b) {
    const name = typeof b.name === 'string' ? b.name.trim() : '';
    if (name === '' || name.length > MAX_PRODUCT_NAME) return fail(`名称要填，最多 ${MAX_PRODUCT_NAME} 个字。`);
    patch.name = name;
  }
  if ('summary' in b) {
    if (typeof b.summary !== 'string' || b.summary.trim().length > MAX_SUMMARY) return fail(`一句简介最多 ${MAX_SUMMARY} 个字。`);
    patch.summary = b.summary.trim();
  }
  if ('details' in b) {
    const details = typeof b.details === 'string' ? b.details.replace(/\r\n/g, '\n').trim() : null;
    if (details === null || details.length > MAX_DETAILS) return fail(`详细说明最多 ${MAX_DETAILS} 个字。`);
    patch.details = details;
  }
  if ('specs' in b) {
    if (!Array.isArray(b.specs) || b.specs.some(x => typeof x !== 'string')) return fail('规格格式不对。');
    const specs = (b.specs as string[]).map(x => x.trim()).filter(x => x !== '');
    if (specs.length > MAX_SPECS || specs.some(x => x.length > MAX_SPEC_LENGTH)) return fail(`规格最多 ${MAX_SPECS} 行，每行最多 ${MAX_SPEC_LENGTH} 个字。`);
    patch.specs = specs;
  }
  if ('imageUrl' in b) {
    if (!isMallImageUrl(b.imageUrl)) return fail('图片要先在这一页上传。');
    patch.imageUrl = b.imageUrl;
  }
  if ('priceFen' in b) {
    if (b.priceFen !== null && !isPriceFen(b.priceFen)) return fail('价格要大于 0，最多两位小数；还没定就留空。');
    patch.priceFen = b.priceFen as number | null;
  }
  if ('originalPriceFen' in b) {
    if (b.originalPriceFen !== null && !isPriceFen(b.originalPriceFen)) return fail('原价要大于 0，最多两位小数；没有就留空。');
    patch.originalPriceFen = b.originalPriceFen as number | null;
  }
  if ('link' in b) {
    if (b.link === null || b.link === '') patch.link = null;
    else if (isSafeMediaLink(b.link)) patch.link = b.link;
    else return fail('连结只能填站内路径（/ 开头）或 https:// 网址。');
  }
  if ('activityIds' in b) {
    if (!Array.isArray(b.activityIds)) return fail('指定的活动格式不对。');
    const bad = b.activityIds.find(id => typeof id !== 'string' || !ACTIVITY_ID_PATTERN.test(id));
    if (bad !== undefined) return fail(`活动库里没有「${String(bad).slice(0, 20)}」。`);
    patch.activityIds = [...new Set(b.activityIds as string[])];
  }
  if ('dimensions' in b) {
    if (!Array.isArray(b.dimensions) || b.dimensions.some(d => !(DIMENSION_CODES as ReadonlyArray<unknown>).includes(d))) return fail('方面里有认不得的值。');
    patch.dimensions = DIMENSION_CODES.filter(d => (b.dimensions as unknown[]).includes(d));
  }
  if ('keywords' in b) {
    if (!Array.isArray(b.keywords) || b.keywords.some(k => typeof k !== 'string')) return fail('关键词格式不对。');
    const keywords = uniqueKeywords(b.keywords as string[]);
    if (keywords.length > MAX_KEYWORDS) return fail(`关键词最多 ${MAX_KEYWORDS} 个。`);
    const long = keywords.find(k => k.length > MAX_KEYWORD_LENGTH);
    if (long !== undefined) return fail(`关键词「${long.slice(0, 20)}…」太长（最多 ${MAX_KEYWORD_LENGTH} 个字）。`);
    patch.keywords = keywords;
  }
  if ('sortOrder' in b) {
    if (!Number.isInteger(b.sortOrder) || Math.abs(b.sortOrder as number) > 100000) return fail('排序要是整数。');
    patch.sortOrder = b.sortOrder as number;
  }
  if ('active' in b) {
    if (typeof b.active !== 'boolean') return fail('active 要是 true 或 false。');
    patch.active = b.active;
  }
  return { ok: true, patch };
}

/** 存之前還缺什麼（後台的提示與伺服器共用）。 */
export function productMissing(p: { name?: string; imageUrl?: string | null }): string[] {
  return [!p.name?.trim() && '填名称', !p.imageUrl && '上传图片'].filter((x): x is string => x !== false);
}

/** 原價要比價格高，不然畫一條刪除線沒有意義。看的是合併後的整件。 */
export function originalPriceProblem(p: Pick<MallProduct, 'priceFen' | 'originalPriceFen'>): string | null {
  if (p.originalPriceFen === null) return null;
  if (p.priceFen === null) return '价格还没填，先不要填原价。';
  return p.originalPriceFen > p.priceFen ? null : '原价要比价格高；没有优惠就把原价留空。';
}

/**
 * 看起來像在說療效、或誇大宣傳的字。只提醒（畫面上點名是哪幾個字），不擋存檔 —— 是不是該改由人判斷。
 * 帶進來的 4 件原始簡介每一句都有。
 */
const CLAIM_WORDS = ['治疗', '治愈', '疗效', '疗法', '康复', '矫正', '根治', '改善', '提升', '增强', '缓解', '调整', '预防', '帮助', '有效', '医用', '医疗', '专利', '国家级', '多动', '自闭', '脑波'];

export function claimWords(...texts: ReadonlyArray<string>): string[] {
  const all = texts.join('\n');
  return CLAIM_WORDS.filter(w => all.includes(w));
}

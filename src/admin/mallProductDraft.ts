/**
 * 「商城商品」視窗的草稿（純函式）：商品 ↔ 表單上的字、還差什麼、會出現在哪幾支活動。
 * 檢查與伺服器用同一支（`readProductPatch`），配對與家長端用同一支（`productsForActivity`）。
 */
import { originalPriceProblem, productMissing, readProductPatch, splitKeywords, yuanToFen, type ProductFields } from '../mall/adminInput';
import { matchReason, productsForActivity, type MallProduct, type MatchActivity, type MatchReason } from '../mall/shape';
import type { Activity, DimensionCode } from '../t2/types';
import { formatFen } from '../utils/price';

export interface ProductDraft {
  name: string;
  summary: string;
  details: string;
  /** 一行一項。 */
  specs: string;
  /** 元，照打的字。 */
  price: string;
  originalPrice: string;
  link: string;
  activityIds: string[];
  dimensions: DimensionCode[];
  keywords: string;
}

const yuan = (fen: number | null) => (fen === null ? '' : formatFen(fen));

export function draftOf(p: MallProduct | null): ProductDraft {
  return {
    name: p?.name ?? '',
    summary: p?.summary ?? '',
    details: p?.details ?? '',
    specs: (p?.specs ?? []).join('\n'),
    price: yuan(p?.priceFen ?? null),
    originalPrice: yuan(p?.originalPriceFen ?? null),
    link: p?.link ?? '',
    activityIds: p?.activityIds ?? [],
    dimensions: p?.dimensions ?? [],
    keywords: (p?.keywords ?? []).join('、'),
  };
}

export type ProductBody = Omit<ProductFields, 'imageUrl' | 'sortOrder' | 'active'>;

/** 表單 → 要送的內容；有不對的欄位就說是哪裡。`hasImage`：已經有圖或剛選了一張。 */
export function readDraft(draft: ProductDraft, hasImage: boolean): { ok: true; body: ProductBody } | { ok: false; missing: boolean; text: string } {
  const missing = productMissing({ name: draft.name, imageUrl: hasImage ? 'x' : null });
  if (missing.length > 0) return { ok: false, missing: true, text: `还差：${missing.join('、')}` };
  const bad = (text: string) => ({ ok: false as const, missing: false, text });
  const priceFen = yuanToFen(draft.price);
  const originalPriceFen = yuanToFen(draft.originalPrice);
  if (priceFen === undefined || originalPriceFen === undefined) return bad(`${priceFen === undefined ? '价格' : '原价'}要大于 0，只写数字、最多两位小数（例如 199 或 19.9）。`);
  const read = readProductPatch({
    name: draft.name, summary: draft.summary, details: draft.details, specs: draft.specs.split('\n'),
    priceFen, originalPriceFen, link: draft.link.trim(),
    activityIds: draft.activityIds, dimensions: draft.dimensions, keywords: splitKeywords(draft.keywords),
  });
  if (!read.ok) return bad(read.error);
  const body = read.patch as ProductBody;
  const problem = originalPriceProblem(body);
  return problem ? bad(problem) : { ok: true, body };
}

export interface MatchPreview {
  shown: Array<{ id: string; title: string; reason: MatchReason }>;
  /** 對得上，但那支活動已經有三件排在前面的商品。 */
  crowdedOut: number;
}

/**
 * 照現在填的對應，這件商品啟用後會出現在哪幾支（啟用中的）活動。`others`：清單上的其他商品。
 * 名稱、圖片還沒填也算得出來。
 */
export function previewActivities(
  draft: Pick<ProductDraft, 'activityIds' | 'dimensions' | 'keywords'>,
  self: Pick<MallProduct, 'id' | 'sortOrder'> | null,
  others: ReadonlyArray<MallProduct>,
  activities: ReadonlyArray<MatchActivity & Pick<Activity, 'title' | 'active'>>,
): MatchPreview {
  const me = {
    id: self?.id ?? Number.MAX_SAFE_INTEGER,
    sortOrder: self?.sortOrder ?? Number.MAX_SAFE_INTEGER,
    active: true,
    activityIds: draft.activityIds, dimensions: draft.dimensions, keywords: splitKeywords(draft.keywords),
  };
  const all = [...others.filter(o => o.id !== me.id), me];
  const out: MatchPreview = { shown: [], crowdedOut: 0 };
  for (const a of activities) {
    if (!a.active) continue;
    const reason = matchReason(me, a);
    if (!reason) continue;
    if (productsForActivity(all, a).includes(me)) out.shown.push({ id: a.id, title: a.title, reason });
    else out.crowdedOut += 1;
  }
  return out;
}

/** 「选活动」的搜尋：照名稱或編號找，已經選的不再列。 */
export function searchActivities<T extends Pick<Activity, 'id' | 'title'>>(activities: ReadonlyArray<T>, query: string, picked: ReadonlyArray<string>, max = 8): T[] {
  const q = query.replace(/\s+/g, '').toLowerCase();
  if (q === '') return [];
  return activities.filter(a => !picked.includes(a.id) && `${a.id}${a.title}`.replace(/\s+/g, '').toLowerCase().includes(q)).slice(0, max);
}

/** 上移／下移之後要改哪幾件的排序（重新編成 1、2、3……，已經對的不送）。 */
export function reorder(products: ReadonlyArray<MallProduct>, index: number, dir: -1 | 1): Array<{ id: number; sortOrder: number }> {
  const next = [...products];
  [next[index], next[index + dir]] = [next[index + dir], next[index]];
  return next.flatMap((p, i) => (p.sortOrder === i + 1 ? [] : [{ id: p.id, sortOrder: i + 1 }]));
}

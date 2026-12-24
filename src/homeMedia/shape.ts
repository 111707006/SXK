/**
 * 首頁素材（客戶 10/22，規格 `docs/specs/client-changes-2026-10-22-2-media.md`，issue #87／#88，開關 `HOME_MEDIA`）：
 * 開屏一張、首頁輪播多張，後台上傳，家長端讀公開端點。前端與伺服器共用這一檔（純資料與純函式）。
 */

/**
 * `card_t1`／`card_training`（客戶 11/03 第 7 頁）：首頁 T1 卡與「線上家庭個性化訓練」卡的圖，只收圖片、
 * 取啟用中排序最前的一張；沒設＝首頁照舊用內建的圖。
 *
 * `card_plan`（客戶 2026-12-21）：線上家庭訓練頁入口那張計劃大卡（「查看{孩子名}的活动计划」）的圖，規則同上兩張；
 * 不在首頁上，但與它們同一張表、同一個公開端點（`cards.plan`）。與 `card_training` 分開上傳：兩處各換各的。
 *
 * `card_report`（客戶 2026-12-21）：「评估报告」頁「查看最新评估报告」那張插畫大卡的圖（A、B 都有），規則同上；公開端點 `cards.report`。
 *
 * `card_t2`（客戶 2026-12-24）：深度評估問卷清單頁最上面那張 16:9 插圖（只有 A 有深度評估），規則同上；公開端點 `cards.t2`。
 */
export type HomeMediaSlot = 'splash' | 'banner' | 'card_t1' | 'card_training' | 'card_plan' | 'card_report' | 'login' | 'ad' | 'card_t2';
/**
 * `login`／`ad`（客戶 12/21，ADR-0024）：登入頁的圖（取啟用中排序最前的一張，沒設＝內建的圖）、廣告橫幅
 * （只有篩查系統；每家合作公司可以有自己的，`companyId`）。兩個都只收圖片。
 */
export const HOME_MEDIA_SLOTS: ReadonlyArray<HomeMediaSlot> = ['splash', 'banner', 'card_t1', 'card_training', 'card_plan', 'login', 'ad', 'card_report', 'card_t2'];
/** 卡片圖的槽位（首頁兩張卡＋訓練頁的計劃大卡＋報告頁的大卡＋深度評估問卷清單的插圖）：只收圖片。 */
export const HOME_CARD_SLOTS: ReadonlyArray<HomeMediaSlot> = ['card_t1', 'card_training', 'card_plan', 'card_report', 'card_t2'];
/** 只收圖片的槽位：首頁卡、登入頁的圖、廣告。 */
export const IMAGE_ONLY_SLOTS: ReadonlyArray<HomeMediaSlot> = ['card_t1', 'card_training', 'card_plan', 'card_report', 'card_t2', 'login', 'ad'];
/**
 * 每個產品開哪幾個槽位（伺服器擋上傳、後台照它畫區塊）：
 * - 專案 A（`HOME_MEDIA`）：原本四個＋登入頁的圖。廣告先不開（A 的合作單位是另一套，ADR-0024）。
 * - 篩查系統（專案 B，`B_HOME_MEDIA`）：評估面板 T1 卡的圖、報告頁大卡的圖、登入頁的圖、廣告。B 沒有開屏、輪播、訓練卡與深度評估。
 */
// A 的寫成「全部扣掉廣告」：之後再加槽位（加進 `HOME_MEDIA_SLOTS`）A 自動就有，不會漏在這一行。
export const HOME_MEDIA_SLOTS_A: ReadonlyArray<HomeMediaSlot> = HOME_MEDIA_SLOTS.filter(s => s !== 'ad');
export const HOME_MEDIA_SLOTS_B: ReadonlyArray<HomeMediaSlot> = ['card_t1', 'card_report', 'login', 'ad'];
export function isHomeMediaSlot(v: unknown): v is HomeMediaSlot {
  return typeof v === 'string' && (HOME_MEDIA_SLOTS as ReadonlyArray<string>).includes(v);
}
export type HomeMediaKind = 'image' | 'video';

export interface HomeMediaItem {
  id: number;
  slot: HomeMediaSlot;
  kind: HomeMediaKind;
  /** `/media/home/<檔名>?v=<時間>` */
  url: string;
  /** 短片的封面（後台瀏覽器抽的一格）；圖片是 null。 */
  posterUrl: string | null;
  /** 點下去去哪裡：站內路徑或 https 網址（`isSafeMediaLink`）；null＝不連。 */
  link: string | null;
  sortOrder: number;
  active: boolean;
  createdAt: string | null;
  /**
   * 只有廣告（`ad`）帶這一欄：null＝預設廣告，數字＝那一家合作公司自己的。其他槽位沒有這個鍵
   * （專案 A 的公開端點回的東西一個位元組都不變）。只給後台看，家長端拿到的廣告不帶（`PublicAd`）。
   */
  companyId?: number | null;
}

/** 首頁兩張卡與訓練頁計劃大卡的圖（各取啟用中排序最前的一張）。 */
export interface HomeCardMedia {
  t1: HomeMediaItem | null;
  training: HomeMediaItem | null;
  /** 線上家庭訓練頁入口的計劃大卡（`card_plan`）。 */
  plan: HomeMediaItem | null;
  /** 「评估报告」頁「查看最新评估报告」大卡（`card_report`）。 */
  report: HomeMediaItem | null;
  /** 深度評估問卷清單頁最上面的插圖（`card_t2`）。 */
  t2: HomeMediaItem | null;
}

/** 公開端點回的：啟用中的開屏（排序最前的一張）、輪播（依排序）、首頁兩張卡的圖。 */
export interface PublicHomeMedia {
  splash: HomeMediaItem | null;
  banners: HomeMediaItem[];
  cards: HomeCardMedia;
  /** 登入頁的圖（12/21）：有啟用中的才帶這個鍵；沒有＝登入頁用內建的圖。 */
  login?: HomeMediaItem | null;
}

/** 家長端拿到的一張廣告：只有圖與連結，不帶是哪一家公司的。 */
export interface PublicAd {
  id: number;
  url: string;
  link: string | null;
}

export const EMPTY_HOME_MEDIA: PublicHomeMedia = { splash: null, banners: [], cards: { t1: null, training: null, plan: null, report: null, t2: null } };

/** 上限（暫採，規格 Further Notes）：圖片 2 MB、短片 30 MB。 */
export const MAX_HOME_IMAGE_BYTES = 2 * 1024 * 1024;
export const MAX_HOME_VIDEO_BYTES = 30 * 1024 * 1024;
export const HOME_MEDIA_TYPES: Record<HomeMediaKind, ReadonlyArray<string>> = {
  image: ['image/jpeg', 'image/png'],
  video: ['video/mp4'],
};
/** 連結的長度上限（同資料庫欄位）。 */
export const MAX_LINK_LENGTH = 500;

/**
 * 連結只收兩種（伺服器與後台畫面共用）：
 * - 站內路徑：`/` 開頭、不是 `//`（`//evil.com` 是協定相對網址，會跳到別的網站）、沒有反斜線與控制字元
 * - `https://` 網址：解析得出主機
 * 其他（`http:`、`javascript:`、`data:`、相對路徑、空白）一律不收。
 */
export function isSafeMediaLink(raw: unknown): raw is string {
  if (typeof raw !== 'string') return false;
  const s = raw;
  if (s.length === 0 || s.length > MAX_LINK_LENGTH) return false;
  if (s.trim() !== s) return false;
  // 控制字元與反斜線（瀏覽器把 `/\evil.com` 當成 `//evil.com`）
  if (/[\u0000-\u001f\u007f\\]/.test(s)) return false;
  if (s.startsWith('/')) return !s.startsWith('//');
  if (!s.toLowerCase().startsWith('https://')) return false;
  try {
    const u = new URL(s);
    return u.protocol === 'https:' && u.hostname.length > 0 && !u.username && !u.password;
  } catch {
    return false;
  }
}

/** 站內路徑在 SPA 裡換頁；https 網址整頁開。 */
export function isInternalLink(link: string): boolean {
  return link.startsWith('/') && !link.startsWith('//');
}

const finite = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v);

/** 一列 `home_media` → 素材。認不得的列回 null（不畫一張壞掉的素材）。 */
export function homeMediaFromRow(row: Record<string, unknown>): HomeMediaItem | null {
  const slot = row.slot;
  const kind = row.kind;
  const id = Number(row.id);
  if (!isHomeMediaSlot(slot) || (kind !== 'image' && kind !== 'video')) return null;
  // 卡片、登入頁、廣告只畫圖片（資料庫裡若有短片也不拿去畫）
  if (IMAGE_ONLY_SLOTS.includes(slot) && kind !== 'image') return null;
  if (!Number.isInteger(id) || typeof row.url !== 'string' || row.url === '') return null;
  const link = typeof row.link === 'string' && isSafeMediaLink(row.link) ? row.link : null;
  const created = row.created_at instanceof Date ? row.created_at.toISOString() : typeof row.created_at === 'string' ? row.created_at : null;
  return {
    id,
    slot,
    kind,
    url: row.url,
    posterUrl: typeof row.poster_url === 'string' && row.poster_url !== '' ? row.poster_url : null,
    link,
    sortOrder: finite(Number(row.sort_order)) ? Number(row.sort_order) : 0,
    active: Number(row.active) === 1 || row.active === true,
    createdAt: created,
    ...(slot === 'ad' ? { companyId: companyIdOf(row.company_id) } : {}),
  };
}

/** `company_id` 欄：正整數才算一家公司，其餘（NULL、認不得的）當預設廣告。 */
function companyIdOf(raw: unknown): number | null {
  if (raw === null || raw === undefined || raw === '') return null;
  const n = Number(raw);
  return Number.isInteger(n) && n > 0 ? n : null;
}

/** 全部素材 → 家長端看得到的那一份：啟用中、依排序（同排序依編號）。 */
export function publicHomeMedia(items: ReadonlyArray<HomeMediaItem>): PublicHomeMedia {
  const active = items.filter(i => i.active).sort((a, b) => a.sortOrder - b.sortOrder || a.id - b.id);
  const login = active.find(i => i.slot === 'login') ?? null;
  return {
    splash: active.find(i => i.slot === 'splash') ?? null,
    banners: active.filter(i => i.slot === 'banner'),
    cards: {
      t1: active.find(i => i.slot === 'card_t1') ?? null,
      training: active.find(i => i.slot === 'card_training') ?? null,
      plan: active.find(i => i.slot === 'card_plan') ?? null,
      report: active.find(i => i.slot === 'card_report') ?? null,
      t2: active.find(i => i.slot === 'card_t2') ?? null,
    },
    // 廣告不在這一份裡（要看家長是哪一家公司的，另一支端點）。
    ...(login ? { login } : {}),
  };
}

/**
 * 這位家長看哪幾張廣告（ADR-0024）：`companyId` 是家長歸屬的**啟用中**合作公司（沒有歸屬、公司停用＝null）。
 * 那家公司有自己啟用中的廣告就只看自己的；沒有，或家長沒有歸屬，看預設的（`companyId` 是 null 的那幾張）。
 * 別家公司的廣告永遠不會出現。依排序（同排序依編號）。
 */
export function adsForCompany(items: ReadonlyArray<HomeMediaItem>, companyId: number | null): PublicAd[] {
  const active = items
    .filter(i => i.slot === 'ad' && i.kind === 'image' && i.active)
    .sort((a, b) => a.sortOrder - b.sortOrder || a.id - b.id);
  const own = companyId === null ? [] : active.filter(i => i.companyId === companyId);
  const chosen = own.length > 0 ? own : active.filter(i => (i.companyId ?? null) === null);
  return chosen.map(i => ({ id: i.id, url: i.url, link: i.link }));
}

/** 讀廣告端點回來的東西（前端用）：形狀不對的、連結不安全的一律丟掉。 */
export function readPublicAds(body: unknown): PublicAd[] {
  if (typeof body !== 'object' || body === null) return [];
  const items = (body as Record<string, unknown>).items;
  if (!Array.isArray(items)) return [];
  const out: PublicAd[] = [];
  for (const v of items) {
    if (typeof v !== 'object' || v === null) continue;
    const r = v as Record<string, unknown>;
    if (typeof r.url !== 'string' || !r.url.startsWith('/media/home/') || !Number.isInteger(r.id)) continue;
    out.push({ id: r.id as number, url: r.url, link: isSafeMediaLink(r.link) ? r.link : null });
  }
  return out;
}

/** 讀公開端點回來的東西（前端用）：形狀不對的一律當成沒有素材。 */
export function readPublicHomeMedia(body: unknown): PublicHomeMedia {
  if (typeof body !== 'object' || body === null) return EMPTY_HOME_MEDIA;
  const b = body as Record<string, unknown>;
  const ok = (v: unknown): v is HomeMediaItem =>
    typeof v === 'object' && v !== null &&
    typeof (v as HomeMediaItem).url === 'string' &&
    ((v as HomeMediaItem).kind === 'image' || (v as HomeMediaItem).kind === 'video');
  const img = (v: unknown): HomeMediaItem | null => (ok(v) && v.kind === 'image' ? v : null);
  const cards = (typeof b.cards === 'object' && b.cards !== null ? b.cards : {}) as Record<string, unknown>;
  const login = img(b.login);
  return {
    splash: ok(b.splash) ? b.splash : null,
    banners: Array.isArray(b.banners) ? b.banners.filter(ok) : [],
    cards: { t1: img(cards.t1), training: img(cards.training), plan: img(cards.plan), report: img(cards.report), t2: img(cards.t2) },
    ...(login ? { login } : {}),
  };
}

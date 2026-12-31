/**
 * 後台「首页素材」（客戶 10/22，#87／#88）：開屏一張、首頁輪播多張；11/03 第 7 頁加首頁兩張卡的圖（只收圖片）。全站一套，只有全域管理員、只有專案 A。
 *
 * 上傳前就在瀏覽器擋格式與大小（伺服器照樣再擋一次）；短片的封面由這台瀏覽器抽一格另外傳（同示範片，
 * 主機不保證有 ffmpeg）。連結只收站內路徑或 https（`isSafeMediaLink`，與伺服器同一支）。每張素材旁邊畫一個
 * 手機比例的預覽框，上線前看得出有沒有被裁掉。伺服器開關 `HOME_MEDIA` 關著時整頁說一句「還沒開」。
 *
 * 2026-12-21（ADR-0024）：畫哪幾個位置照伺服器回的 `slots`（A 多「登录页的图」；篩查系統開了 `B_HOME_MEDIA`
 * 是評估面板的圖、登录页的图、广告横幅）。廣告上傳前先選給哪一家合作公司的家長看（或「预设」），傳了就不能改，要換就刪掉重傳。
 */
import { useCallback, useState } from 'react';
import { ArrowDown, ArrowUp, Upload } from 'lucide-react';
import { adminApi, AdminApiError, type AdminCompany } from '../adminApi';
import type { AdminErrorView } from '../adminView';
import { compressHomeImage, compressionNote, MAX_SOURCE_IMAGE_BYTES } from '../imageCompress';
import { readVideoInfo } from '../videoFrame';
import {
  HOME_CARD_SLOTS,
  HOME_MEDIA_SLOTS,
  HOME_MEDIA_SLOTS_A,
  HOME_MEDIA_TYPES,
  IMAGE_ONLY_SLOTS,
  isSafeMediaLink,
  MAX_HOME_IMAGE_BYTES,
  MAX_HOME_VIDEO_BYTES,
  type HomeMediaItem,
  type HomeMediaKind,
  type HomeMediaSlot,
} from '../../homeMedia/shape';
import { Button, EmptyState, ErrorNote, Field, Panel, Spinner, TextInput, useAsyncData } from '../ui';

const SLOT_TITLE: Record<HomeMediaSlot, string> = {
  splash: '开屏',
  banner: '首页轮播',
  card_t1: '首页卡片：儿少综合发展评估',
  card_training: '首页卡片：线上家庭个性化训练',
  card_plan: '线上家庭训练页 · 活动计划卡的图',
  card_report: '评估报告页 · 「查看最新评估报告」卡的图',
  card_t2: '深度评估页 · 问卷清单上的图',
  login: '登录页的图',
  ad: '广告横幅',
};
const SLOT_HINT: Record<HomeMediaSlot, string> = {
  splash: '家长每次打开网站先看到 3 秒，右上角可以跳过；只用启用中排在最前的那一张。',
  banner: '首页大图，5 秒换一张、可以左右滑；全部停用时首页照旧是固定示范片。',
  card_t1: '首页「儿少综合发展评估」大卡的图，只收图片；只用启用中排在最前的那一张，全部停用时用内建的图。建议上传 16:9 的横图（例如 1600×900），主体放在正中间。',
  card_training: '首页「线上家庭个性化训练」那一格的图：电脑版在卡片左边，手机版在卡片上方。只收图片；只用启用中排在最前的那一张，全部停用时用内建的图。建议上传 16:9 的横图，主体放在正中间。',
  card_plan: '「线上家庭训练」页最上面那张大卡（「查看…的活动计划」）的图。这里没有启用中的图时，跟着上面「线上家庭训练卡的图」走；要和首页那张不一样，再在这里另外上传。只收图片；只用启用中排在最前的那一张。建议上传 16:9 的横图（例如 1600×900），主体放在正中间：这张卡固定是 16:9，别的比例会裁掉上下或左右。',
  card_report: '「评估报告」页上「查看最新评估报告」那张大卡的图，点了打开最新的报告。只收图片；只用启用中排在最前的那一张，全部停用时用内建的图。建议上传 4:3 的横图（例如 1600×1200），主体放在中间偏上：右下角会盖着「查看最新评估报告」按钮。',
  card_t2: '「深度评估」问卷清单最上面那张图（下方盖着「已完成几份」的小标签）。只收图片；只用启用中排在最前的那一张，全部停用时用内建的图。建议上传 16:9 的横图（例如 1600×900），主体放在正中间，别的比例会裁掉上下或左右。',
  login: '登录页的图：电脑版在左半边（直幅），手机版在最上面（横幅，裁中间），主体请放中间。只收图片；只用启用中排在最前的那一张。这里没有启用中的图时：家庭评估与训练平台跟着「线上家庭训练卡的图」走，都没有才用内建的图。',
  ad: '家长登录后的评估面板与报告页上的横幅，只收图片；点下去开连结。同一家有好几张启用中的会轮流出现。',
};

/**
 * 後台畫各區塊的先後（照家長走過的頁面排）。`HOME_MEDIA_SLOTS` 的順序跟著資料庫 ENUM（新的值只能接在最後），不拿來排畫面。
 */
const DISPLAY_ORDER: ReadonlyArray<HomeMediaSlot> = ['splash', 'banner', 'card_t1', 'card_training', 'card_plan', 'card_report', 'card_t2', 'login', 'ad'];
// 漏列一個槽位就整塊不出現：型別擋不到，啟動時擋。
if (HOME_MEDIA_SLOTS.some(s => !DISPLAY_ORDER.includes(s))) throw new Error('HomeMediaPanel 的 DISPLAY_ORDER 漏了槽位');

/** 篩查系統（專案 B）的字：那裡沒有「首页」，T1 卡在評估面板上、廣告也在評估面板與報告頁。 */
const SCREENING_TITLE: Partial<Record<HomeMediaSlot, string>> = { card_t1: '评估面板上的图' };
const SCREENING_HINT: Partial<Record<HomeMediaSlot, string>> = {
  card_t1: '家长登录后「开始评估」那张卡上的图，只收图片；只用启用中排在最前的那一张，全部停用时用内建的图。',
};

/** 上傳前在瀏覽器先擋（伺服器照樣再擋）。卡片、登录页、廣告只收圖片。圖片之後會自動壓縮，所以這裡看的是原檔上限。 */
export function precheckHomeMediaFile(file: { type: string; size: number }, slot?: HomeMediaSlot): { kind: HomeMediaKind } | { error: string } {
  const imageOnly = slot !== undefined && IMAGE_ONLY_SLOTS.includes(slot);
  const kind: HomeMediaKind | null = HOME_MEDIA_TYPES.video.includes(file.type) ? 'video' : HOME_MEDIA_TYPES.image.includes(file.type) ? 'image' : null;
  if (imageOnly && kind !== 'image') return { error: slot !== undefined && HOME_CARD_SLOTS.includes(slot) ? '卡片的图只收 jpg、png 图片。' : '这个位置只收 jpg、png 图片。' };
  if (!kind) return { error: '只收 jpg、png 图片或 mp4 短片。' };
  const max = kind === 'video' ? MAX_HOME_VIDEO_BYTES : MAX_SOURCE_IMAGE_BYTES;
  if (file.size > max) return { error: `${kind === 'video' ? '短片' : '图片'}太大了（上限 ${max / 1024 / 1024} MB）。` };
  return { kind };
}

function Preview({ item, slot }: { item: HomeMediaItem; slot: HomeMediaSlot }) {
  // 開屏是整個手機畫面（9:19.5），輪播是首頁那張 16:9 的大卡，首頁卡片的圖約 4:3（畫面照比例裁切）；
  // 登录页的圖是電腦版左半邊（約 4:5 直幅），廣告橫幅 4:1。
  const frame =
    slot === 'splash' ? 'w-[96px] aspect-[9/19.5]'
    : slot === 'login' ? 'w-[112px] aspect-[4/5]'
    : slot === 'ad' ? 'w-[220px] aspect-[4/1]'
    : slot === 'card_plan' || slot === 'card_t2' ? 'w-[170px] aspect-video'
    : HOME_CARD_SLOTS.includes(slot) ? 'w-[128px] aspect-[4/3]'
    : 'w-[170px] aspect-video';
  return (
    <div className={`${frame} shrink-0 overflow-hidden rounded-xl border border-brand-stone bg-brand-cream`}>
      {item.kind === 'video' ? (
        <video src={item.url} poster={item.posterUrl ?? undefined} muted playsInline className="h-full w-full object-cover" />
      ) : (
        <img src={item.url} alt="" className="h-full w-full object-cover" />
      )}
    </div>
  );
}

function MediaRow({ item, slot, audience, first, last, onChanged, onDeleted, onMove }: {
  item: HomeMediaItem;
  slot: HomeMediaSlot;
  /** 只有廣告：這一張給誰看（公司名或「预设」）。 */
  audience?: string;
  first: boolean;
  last: boolean;
  onChanged: (item: HomeMediaItem) => void;
  onDeleted: (id: number) => void;
  onMove: (dir: -1 | 1) => void;
}) {
  const [link, setLink] = useState(item.link ?? '');
  const [busy, setBusy] = useState(false);
  // 刪除要按兩次：第一次只把按鈕換成「确认删除？」（後台 viewer 不支援 window.confirm）。
  const [confirming, setConfirming] = useState(false);
  const remove = async () => {
    setBusy(true);
    setError(null);
    try {
      await adminApi.deleteHomeMedia(item.id);
      onDeleted(item.id);
    } catch (err) {
      setError(err instanceof Error ? err.message : '删除失败。');
      setConfirming(false);
      setBusy(false);
    }
  };
  const [error, setError] = useState<string | null>(null);
  const linkOk = link === '' || isSafeMediaLink(link);
  const save = async (patch: { link?: string | null; active?: boolean }) => {
    setBusy(true);
    setError(null);
    try {
      onChanged((await adminApi.updateHomeMedia(item.id, patch)).item);
    } catch (err) {
      setError(err instanceof Error ? err.message : '保存失败。');
    } finally {
      setBusy(false);
    }
  };
  return (
    <li id={`home-media-${item.id}`} className={`flex flex-wrap items-start gap-3 rounded-2xl border p-3 ${item.active ? 'border-brand-stone bg-white' : 'border-dashed border-brand-stone bg-brand-cream/40 opacity-70'}`}>
      <Preview item={item} slot={slot} />
      <div className="min-w-[220px] flex-1 space-y-2">
        <p className="text-[11px] text-brand-charcoal/60">
          #{item.id} · {item.kind === 'video' ? '短片' : '图片'} · {item.active ? '启用中' : '已停用'}
          {item.kind === 'video' && !item.posterUrl && ' · 还没有封面'}
          {audience && ` · 给谁看：${audience}`}
        </p>
        <Field label={slot === 'ad' ? '点下去开哪个网址' : '点下去去哪里（选填）'} hint={slot === 'ad' ? 'https:// 网址（另开新分页）或站内路径（/ 开头）；空着＝只是一张图、点了没反应。' : '站内路径（/ 开头，例如 /）或 https:// 网址；空着＝不连。'}>
          <TextInput value={link} onChange={e => setLink(e.target.value.trim())} placeholder="/ 或 https://…" />
        </Field>
        {!linkOk && <p className="text-[11px] font-bold text-red-700">连结只能填站内路径（/ 开头）或 https:// 网址。</p>}
        {error && <p className="text-[11px] font-bold text-red-700">{error}</p>}
        <div className="flex flex-wrap gap-2">
          <Button busy={busy} disabled={!linkOk || link === (item.link ?? '')} onClick={() => save({ link: link === '' ? null : link })}>保存连结</Button>
          <Button variant={item.active ? 'danger' : 'ghost'} busy={busy} onClick={() => save({ active: !item.active })}>{item.active ? '停用' : '重新启用'}</Button>
          <Button variant="ghost" disabled={first || busy} onClick={() => onMove(-1)} aria-label="往前"><ArrowUp size={12} /></Button>
          <Button variant="ghost" disabled={last || busy} onClick={() => onMove(1)} aria-label="往后"><ArrowDown size={12} /></Button>
          {confirming ? (
            <>
              <Button variant="danger" busy={busy} onClick={() => void remove()}>确认删除？</Button>
              <Button variant="ghost" disabled={busy} onClick={() => setConfirming(false)}>取消</Button>
            </>
          ) : (
            <Button variant="ghost" disabled={busy} onClick={() => setConfirming(true)}>删除</Button>
          )}
        </div>
        {confirming && <p className="text-[11px] text-red-700">删除后家长端不再出现这一张，档案也一起删掉，不能复原。只是暂时不想放，用「停用」就好。</p>}
      </div>
    </li>
  );
}

export default function HomeMediaPanel({ onError, companies = [], screening = false }: {
  onError: (view: AdminErrorView) => void;
  /** 合作公司（廣告要選給哪一家的家長看）。 */
  companies?: AdminCompany[];
  /** 篩查系統（專案 B）：字不寫「首页」。 */
  screening?: boolean;
}) {
  const load = useCallback(async () => {
    try {
      const result = await adminApi.homeMedia();
      // 舊的伺服器不帶 `slots`：照 A 原本那幾個畫。
      const slots = Array.isArray(result.slots) ? DISPLAY_ORDER.filter(s => result.slots!.includes(s)) : HOME_MEDIA_SLOTS_A.filter(s => s !== 'login');
      return { items: result.items, slots, off: false };
    } catch (err) {
      // 伺服器開關 HOME_MEDIA（篩查系統是 B_HOME_MEDIA）關著：那幾支不註冊（404）。
      if (err instanceof AdminApiError && err.status === 404) return { items: [] as HomeMediaItem[], slots: [] as HomeMediaSlot[], off: true };
      throw err;
    }
  }, []);
  const { data, loading, failure, reload } = useAsyncData(load, [], onError);
  const [items, setItems] = useState<HomeMediaItem[] | null>(null);
  const [uploading, setUploading] = useState<HomeMediaSlot | null>(null);
  const [uploadError, setUploadError] = useState<string | null>(null);
  const [uploadNote, setUploadNote] = useState<string | null>(null);
  // 下一張廣告給誰看：'' ＝預設（沒有自己廣告的公司與沒有歸屬的家長）。
  const [adCompany, setAdCompany] = useState('');
  const list = items ?? data?.items ?? [];
  const audienceOf = (item: HomeMediaItem): string =>
    item.companyId == null ? '预设（没有自己广告的公司都看这一组）' : companies.find(c => c.id === item.companyId)?.name ?? `合作公司 #${item.companyId}（已不在名单上）`;

  const replace = (next: HomeMediaItem) => setItems(list.map(i => (i.id === next.id ? next : i)));

  const upload = async (slot: HomeMediaSlot, file: File) => {
    setUploadError(null);
    setUploadNote(null);
    const check = precheckHomeMediaFile(file, slot);
    if ('error' in check) {
      setUploadError(check.error);
      return;
    }
    setUploading(slot);
    try {
      const body = check.kind === 'image' ? await compressHomeImage(file, slot) : file;
      if (check.kind === 'image' && body.size > MAX_HOME_IMAGE_BYTES) {
        setUploadError('图片压缩后还是超过 2 MB，请换一张小一点的。');
        return;
      }
      let { item } = await adminApi.uploadHomeMedia(slot, check.kind, body, slot === 'ad' && adCompany !== '' ? Number(adCompany) : undefined);
      if (check.kind === 'video') {
        const info = await readVideoInfo(file);
        if (info.poster) item = (await adminApi.uploadHomeMediaPoster(item.id, info.poster)).item;
      }
      setItems([...list, item]);
      if (check.kind === 'image') setUploadNote(compressionNote(file, body));
    } catch (err) {
      setUploadError(err instanceof Error ? err.message : '上传失败。');
    } finally {
      setUploading(null);
    }
  };

  // 往前／往後：跟鄰居交換排序值（兩支 PATCH）。
  const move = async (slot: HomeMediaSlot, index: number, dir: -1 | 1) => {
    const inSlot = list.filter(i => i.slot === slot).sort((a, b) => a.sortOrder - b.sortOrder || a.id - b.id);
    const a = inSlot[index];
    const b = inSlot[index + dir];
    if (!a || !b) return;
    try {
      const [na, nb] = await Promise.all([
        adminApi.updateHomeMedia(a.id, { sortOrder: b.sortOrder === a.sortOrder ? b.sortOrder + dir : b.sortOrder }),
        adminApi.updateHomeMedia(b.id, { sortOrder: a.sortOrder }),
      ]);
      setItems(list.map(i => (i.id === a.id ? na.item : i.id === b.id ? nb.item : i)));
    } catch (err) {
      setUploadError(err instanceof Error ? err.message : '调整顺序失败。');
    }
  };

  if (loading) return <Spinner />;
  if (failure) return <ErrorNote message={failure} onRetry={reload} />;
  if (data?.off) {
    return (
      <Panel title={screening ? '图片与广告' : '首页素材'}>
        {screening ? (
          <EmptyState title="图片与广告还没开启" hint="伺服器开关 B_HOME_MEDIA 打开后，这里可以换评估面板与登录页的图、上传广告横幅。" />
        ) : (
          <EmptyState title="首页素材还没开启" hint="伺服器开关 HOME_MEDIA 打开后，这里可以上传开屏、首页轮播与首页卡片的图。" />
        )}
      </Panel>
    );
  }

  return (
    <div className="space-y-4">
      {uploadError && <ErrorNote message={uploadError} />}
      {uploadNote && <p id="home-media-note" role="status" className="rounded-xl border border-brand-stone bg-white px-3.5 py-2.5 text-xs font-bold text-brand-forest">{uploadNote}</p>}
      {(data?.slots ?? []).map(slot => {
        const imageOnly = IMAGE_ONLY_SLOTS.includes(slot);
        const inSlot = list.filter(i => i.slot === slot).sort((a, b) => a.sortOrder - b.sortOrder || a.id - b.id);
        const title = (screening && SCREENING_TITLE[slot]) || SLOT_TITLE[slot];
        return (
          <Panel
            key={slot}
            title={title}
            description={(screening && SCREENING_HINT[slot]) || SLOT_HINT[slot]}
            action={
              <div className="flex flex-wrap items-center justify-end gap-2">
              {slot === 'ad' && (
                <label className="flex items-center gap-1.5 text-[11px] font-bold text-brand-charcoal/70">
                  下一张给谁看
                  <select
                    id="home-media-ad-company"
                    value={adCompany}
                    onChange={e => setAdCompany(e.target.value)}
                    className="rounded-xl border border-brand-stone bg-white px-2 py-1.5 text-xs font-bold text-brand-charcoal"
                  >
                    <option value="">预设（没有自己广告的公司）</option>
                    {companies.filter(c => c.active !== false).map(c => (
                      <option key={c.id} value={String(c.id)}>{c.name}</option>
                    ))}
                  </select>
                </label>
              )}
              <label className={`inline-flex cursor-pointer items-center gap-1.5 rounded-xl bg-brand-forest px-3.5 py-2 text-xs font-bold text-white ${uploading ? 'opacity-50' : ''}`}>
                <Upload size={12} /> {uploading === slot ? '上传中…' : imageOnly ? '上传图片' : '上传图片或短片'}
                <input
                  id={`home-media-upload-${slot}`}
                  type="file"
                  accept={imageOnly ? 'image/jpeg,image/png' : 'image/jpeg,image/png,video/mp4'}
                  className="sr-only"
                  disabled={uploading !== null}
                  onChange={e => {
                    const file = e.target.files?.[0];
                    e.target.value = '';
                    if (file) void upload(slot, file);
                  }}
                />
              </label>
              </div>
            }
          >
            {slot === 'ad' && (
              <p className="mb-2.5 text-[11px] leading-relaxed text-brand-charcoal/70">
                某家合作公司有自己启用中的广告时，它的家长只看它自己的；没有的看「预设」那一组；两边都没有就不出现。建议尺寸 1200×300（4:1），横幅左上角会自动加一个小小的「AD」。给谁看传了就不能改，要换请删掉重传。
              </p>
            )}
            {inSlot.length === 0 ? (
              <EmptyState title={`还没有${title}素材`} hint={imageOnly ? '图片 jpg／png 20 MB 以内，上传时自动压缩。' : '图片 jpg／png 20 MB 以内（上传时自动压缩），短片 mp4 30 MB 以内。'} />
            ) : (
              <ul className="space-y-2.5">
                {inSlot.map((item, i) => (
                  <MediaRow
                    key={item.id}
                    item={item}
                    slot={slot}
                    audience={slot === 'ad' ? audienceOf(item) : undefined}
                    first={i === 0}
                    last={i === inSlot.length - 1}
                    onChanged={replace}
                    onDeleted={id => setItems(list.filter(x => x.id !== id))}
                    onMove={dir => void move(slot, i, dir)}
                  />
                ))}
              </ul>
            )}
          </Panel>
        );
      })}
    </div>
  );
}

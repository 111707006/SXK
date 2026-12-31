/**
 * 「新增广告」視窗（客戶 12/24）：給誰看 → 上傳圖片 → 點下去開哪個網址，三步在同一個視窗做完。
 *
 * 給誰看不預選：原本旁邊一個小選單預設停在「预设」，沒注意就按上傳，圖就給錯了公司，而傳了不能改。
 * 圖要先上傳才有編號可以存網址（兩支端點），所以有「圖上去了、網址沒存到」這種半套的結果 —— 交給 `onCreated` 說清楚。
 */
import { useEffect, useRef, useState } from 'react';
import { ImagePlus, X } from 'lucide-react';
import { adminApi, type AdminCompany } from '../adminApi';
import type { AdminErrorView } from '../adminView';
import { isSafeMediaLink, MAX_HOME_IMAGE_BYTES, type HomeMediaItem } from '../../homeMedia/shape';
import { precheckHomeMediaFile } from '../homeMediaFile';
import { compressHomeImage, compressionNote, MAX_SOURCE_IMAGE_BYTES } from '../imageCompress';
import { Button, ErrorNote, Select, TextInput, toErrorView } from '../ui';

/** 「给谁看」的選項值：'' 還沒選、'default' 預設那一組、其他是公司 id。 */
export type AdAudience = string;

export interface NewAdDraft {
  audience: AdAudience;
  file: File | null;
  link: string;
}

/** 按「完成」之前那一句：還差什麼，或這張會給誰看。 */
export function adSummary(draft: NewAdDraft, companies: ReadonlyArray<Pick<AdminCompany, 'id' | 'name'>>): { ready: boolean; text: string } {
  const missing = [draft.audience === '' && '选给谁看', draft.file === null && '上传图片'].filter(Boolean);
  if (missing.length > 0) return { ready: false, text: `还差：${missing.join('、')}` };
  if (draft.link !== '' && !isSafeMediaLink(draft.link)) return { ready: false, text: '网址还不对，改好或清空才能完成。' };
  const name = companies.find(c => String(c.id) === draft.audience)?.name;
  return {
    ready: true,
    text: draft.audience === 'default' ? '这张广告会给「没有自己广告的公司」的家长看（预设）。' : `这张广告会给「${name ?? `合作公司 #${draft.audience}`}」的家长看。`,
  };
}

/** 先上傳、有網址再存網址。上傳失敗丟錯（什麼都沒有）；網址沒存到不丟錯，連同原因帶回去。 */
export async function createAd(
  api: Pick<typeof adminApi, 'uploadHomeMedia' | 'updateHomeMedia'>,
  draft: { audience: AdAudience; file: Blob; link: string },
): Promise<{ item: HomeMediaItem; linkError: string | null }> {
  const { item } = await api.uploadHomeMedia('ad', 'image', draft.file, draft.audience === 'default' ? undefined : Number(draft.audience));
  if (draft.link === '') return { item, linkError: null };
  try {
    return { item: (await api.updateHomeMedia(item.id, { link: draft.link })).item, linkError: null };
  } catch (err) {
    return { item, linkError: toErrorView(err).message };
  }
}

export default function NewAdDialog({
  companies,
  onClose,
  onCreated,
  onError,
}: {
  companies: ReadonlyArray<AdminCompany>;
  onClose: () => void;
  /** `failedLink`：圖上去了、網址沒存到時，剛剛填的那個網址與原因。`note`：自動壓縮了多少，沒壓是 null。 */
  onCreated: (item: HomeMediaItem, failedLink: { link: string; reason: string } | null, note: string | null) => void;
  onError: (view: AdminErrorView) => void;
}) {
  const [audience, setAudience] = useState<AdAudience>('');
  const [file, setFile] = useState<File | null>(null);
  const [preview, setPreview] = useState<string | null>(null);
  const [link, setLink] = useState('');
  const [fileError, setFileError] = useState<string | null>(null);
  const [failure, setFailure] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const sending = useRef(false);
  /** 填了東西又按 Esc 或點到外面：先問一句，不直接丟掉。 */
  const [leaving, setLeaving] = useState(false);
  const summary = adSummary({ audience, file, link }, companies);
  const dirty = audience !== '' || file !== null || link !== '';
  const linkBad = link !== '' && !isSafeMediaLink(link);

  useEffect(() => {
    if (file === null) return;
    const url = URL.createObjectURL(file);
    setPreview(url);
    return () => URL.revokeObjectURL(url);
  }, [file]);

  // 關掉之後焦點回到「新增广告」那一顆（第一次畫的時候記，之後焦點已經在下拉上了）。
  const [opener] = useState(() => (typeof document === 'undefined' ? null : document.activeElement));
  useEffect(() => () => {
    if (opener instanceof HTMLElement) opener.focus();
  }, [opener]);

  const tryClose = () => {
    if (sending.current) return;
    if (dirty) setLeaving(true);
    else onClose();
  };
  const tryCloseRef = useRef(tryClose);
  tryCloseRef.current = tryClose;
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') tryCloseRef.current();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  const pickFile = (next: File) => {
    const check = precheckHomeMediaFile(next, 'ad', MAX_SOURCE_IMAGE_BYTES);
    if ('error' in check) {
      setFileError(check.error);
      return;
    }
    setFileError(null);
    setFile(next);
  };

  const submit = async () => {
    if (sending.current || !summary.ready || file === null) return;
    sending.current = true;
    setBusy(true);
    setLeaving(false);
    setFailure(null);
    try {
      const body = await compressHomeImage(file, 'ad');
      if (body.size > MAX_HOME_IMAGE_BYTES) {
        setFailure('图片压缩后还是超过 2 MB，请换一张小一点的。');
        return;
      }
      const { item, linkError } = await createAd(adminApi, { audience, file: body, link });
      onCreated(item, linkError === null ? null : { link, reason: linkError }, compressionNote(file, body));
    } catch (err) {
      const view = toErrorView(err);
      setFailure(`图片没有上传成功：${view.message}`);
      if (view.action !== 'none') onError(view);
    } finally {
      sending.current = false;
      setBusy(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-start justify-center bg-brand-charcoal/40 p-2 sm:p-8" onClick={tryClose}>
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="new-ad-title"
        className="flex max-h-full w-full max-w-xl flex-col overflow-hidden rounded-3xl border border-brand-stone bg-white"
        onClick={e => e.stopPropagation()}
      >
        <header className="flex shrink-0 items-center justify-between gap-3 border-b border-brand-stone px-5 py-4">
          <h3 id="new-ad-title" className="text-sm font-bold text-brand-forest">新增广告</h3>
          <button type="button" onClick={tryClose} disabled={busy} aria-label="关闭" className="rounded-lg p-1.5 text-brand-charcoal/50 transition hover:bg-brand-sage disabled:opacity-40">
            <X size={14} />
          </button>
        </header>

        <fieldset disabled={busy} className="min-h-0 flex-1 space-y-6 overflow-y-auto px-5 py-5">
          <Step no={1} title="给谁看" hint="选了某一家公司，那家的家长就只看它自己的广告。上传之后不能改，选错要删掉重来。">
            <Select id="new-ad-audience" aria-label="给谁看" value={audience} onChange={e => setAudience(e.target.value)} autoFocus>
              <option value="" disabled>请选择</option>
              <option value="default">预设（没有自己广告的公司）</option>
              {companies.filter(c => c.active !== false).map(c => (
                <option key={c.id} value={String(c.id)}>{c.name}</option>
              ))}
            </Select>
          </Step>

          <Step no={2} title="上传图片" hint="建议尺寸 1200×300。jpg、png，20 MB 以内，上传时自动压缩。左上角会自动加一个小小的「AD」。">
            <label className="block cursor-pointer rounded-xl focus-within:ring-2 focus-within:ring-brand-moss">
              <span className={`flex aspect-[4/1] w-full items-center justify-center overflow-hidden rounded-xl bg-brand-cream ${file ? 'border border-brand-stone' : 'border-2 border-dashed border-brand-stone'}`}>
                {file && preview ? (
                  <img src={preview} alt="广告预览" className="h-full w-full object-cover" />
                ) : (
                  <span className="inline-flex items-center gap-1.5 text-xs font-bold text-brand-charcoal/70"><ImagePlus size={16} aria-hidden /> 选图片</span>
                )}
              </span>
              {file && <span className="mt-2 inline-flex items-center rounded-xl border border-brand-stone bg-white px-3.5 py-2 text-xs font-bold text-brand-charcoal">换一张</span>}
              <input
                id="new-ad-file"
                type="file"
                accept="image/jpeg,image/png"
                aria-label="上传图片"
                className="sr-only"
                onChange={e => {
                  const next = e.target.files?.[0];
                  e.target.value = '';
                  if (next) pickFile(next);
                }}
              />
            </label>
            {file && <p className="mt-1.5 text-[11px] text-brand-charcoal/60">家长看到的就是框里的样子，超出 4:1 的部分会被裁掉。</p>}
            {fileError && <p role="alert" className="mt-1.5 text-[11px] font-bold text-red-700">{fileError}</p>}
          </Step>

          <Step no={3} title="点下去开哪个网址（选填）" hint="https:// 网址（另开新分页）或站内路径（/ 开头）；空着＝只是一张图、点了没反应。">
            <TextInput id="new-ad-link" aria-label="点下去开哪个网址" value={link} onChange={e => setLink(e.target.value.trim())} placeholder="https://…" inputMode="url" />
            {linkBad && <p className="mt-1.5 text-[11px] font-bold text-red-700">连结只能填站内路径（/ 开头）或 https:// 网址。</p>}
          </Step>
        </fieldset>

        <footer className="shrink-0 space-y-3 border-t border-brand-stone px-5 py-4">
          {failure && <ErrorNote message={failure} />}
          {leaving ? (
            <div className="flex flex-wrap items-center justify-end gap-2" role="alert">
              <p className="mr-auto text-xs font-bold text-brand-charcoal">这张广告还没完成，要放弃吗？</p>
              <Button variant="ghost" onClick={() => setLeaving(false)}>继续填</Button>
              <Button variant="danger" onClick={onClose}>放弃</Button>
            </div>
          ) : (
            <div className="flex flex-wrap items-center justify-end gap-2">
              <p className={`mr-auto min-w-0 basis-full text-xs leading-relaxed sm:basis-0 sm:grow ${summary.ready ? 'font-bold text-brand-forest' : 'text-brand-charcoal/60'}`} aria-live="polite">
                {busy ? '上传中，请不要关掉这一页…' : summary.text}
              </p>
              <Button variant="ghost" disabled={busy} onClick={onClose}>取消</Button>
              <Button busy={busy} disabled={!summary.ready} onClick={() => void submit()}>完成</Button>
            </div>
          )}
        </footer>
      </div>
    </div>
  );
}

function Step({ no, title, hint, children }: { no: number; title: string; hint: string; children: React.ReactNode }) {
  return (
    <section>
      <h4 className="mb-2 flex items-center gap-2 text-xs font-bold text-brand-forest">
        <span className="inline-flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-brand-forest text-[11px] text-white">{no}</span>
        {title}
      </h4>
      {children}
      <p className="mt-1.5 text-[11px] leading-relaxed text-brand-charcoal/60">{hint}</p>
    </section>
  );
}

/**
 * 後台「商城商品」的新增／編輯視窗：圖與名稱 → 說明與規格 → 價格與購買 → 居家訓練裡出現在哪，一個視窗做完。
 *
 * 最下面一直說還差什麼；「会出现在哪几支活动」邊填邊算，用的是家長端真正的配對。
 * 圖在按存檔時才上傳；上傳成功、存檔失敗時記著那個網址，再按一次不重傳。
 */
import { useEffect, useMemo, useRef, useState } from 'react';
import { ImagePlus, X } from 'lucide-react';
import { adminApi } from '../adminApi';
import type { AdminErrorView } from '../adminView';
import { draftOf, previewActivities, readDraft, searchActivities, type MatchPreview, type ProductDraft } from '../mallProductDraft';
import { precheckHomeMediaFile } from '../homeMediaFile';
import { MAX_DETAILS, MAX_PRODUCT_NAME, MAX_SUMMARY, claimWords } from '../../mall/adminInput';
import type { MallProduct } from '../../mall/shape';
import { SITE_DIMENSION_NAME } from '../../t2/dimensionMap';
import { DIMENSION_CODES, type Activity } from '../../t2/types';
import { Button, ErrorNote, Field, TextArea, TextInput, toErrorView } from '../ui';

const REASON_LABEL = { activity: '指定', keyword: '关键词', dimension: '方面' } as const;
/** 活動多的時候先只列這幾支。 */
const PREVIEW_FOLD = 6;

/** 像療效說法的提醒：點名是哪幾個字；只提醒、不擋。 */
export function ClaimNotice({ texts }: { texts: string[] }) {
  const words = claimWords(...texts);
  if (words.length === 0) return null;
  return (
    <p role="note" className="mt-1.5 rounded-lg border border-amber-200 bg-amber-50 px-2.5 py-1.5 text-[11px] leading-relaxed text-amber-900">
      <b>需要改写：</b>「{words.join('」「')}」像是在说疗效或夸大宣传，改成只说这件东西是什么、怎么用，再启用。
    </p>
  );
}

export function ActivityPreview({ preview }: { preview: MatchPreview }) {
  const [open, setOpen] = useState(false);
  const { shown, crowdedOut } = preview;
  const list = open ? shown : shown.slice(0, PREVIEW_FOLD);
  return (
    <div className="mt-3 rounded-xl border border-brand-stone bg-brand-cream/40 p-3" data-testid="activity-preview">
      <p className="text-[11px] font-bold text-brand-forest">
        {shown.length === 0 ? '现在不会出现在任何一支活动里（只在商城页）。' : `启用后会出现在 ${shown.length} 支活动里`}
      </p>
      {list.length > 0 && (
        <ul className="mt-1.5 grid gap-x-4 gap-y-1 text-[11px] text-brand-charcoal sm:grid-cols-2">
          {list.map(a => (
            <li key={a.id} className="flex min-w-0 gap-1.5">
              <span className="shrink-0 tabular-nums text-brand-charcoal/60">{a.id}</span>
              <span className="min-w-0 flex-1 truncate">{a.title}</span>
              <span className="shrink-0 text-brand-charcoal/60">{REASON_LABEL[a.reason]}</span>
            </li>
          ))}
        </ul>
      )}
      {shown.length > PREVIEW_FOLD && (
        <button type="button" onClick={() => setOpen(o => !o)} className="mt-1.5 text-[11px] font-bold text-brand-forest underline">
          {open ? '收起' : `看全部 ${shown.length} 支`}
        </button>
      )}
      {crowdedOut > 0 && <p className="mt-1.5 text-[11px] text-brand-charcoal/70">另外有 {crowdedOut} 支也对得上，但那里已经有 3 件排在前面的商品，所以不会出现。</p>}
    </div>
  );
}

export default function ProductDialog({ product, products, activities, onClose, onSaved, onError }: {
  /** null＝新增。 */
  product: MallProduct | null;
  products: ReadonlyArray<MallProduct>;
  activities: ReadonlyArray<Activity>;
  onClose: () => void;
  onSaved: (product: MallProduct) => void;
  onError: (view: AdminErrorView) => void;
}) {
  const [initial] = useState(() => draftOf(product));
  const [draft, setDraft] = useState<ProductDraft>(initial);
  const [file, setFile] = useState<File | null>(null);
  const [localUrl, setLocalUrl] = useState<string | null>(null);
  const uploaded = useRef<{ file: File; url: string } | null>(null);
  const [fileError, setFileError] = useState<string | null>(null);
  const [query, setQuery] = useState('');
  const [failure, setFailure] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const sending = useRef(false);
  const [leaving, setLeaving] = useState(false);

  const set = <K extends keyof ProductDraft>(key: K, value: ProductDraft[K]) => setDraft(d => ({ ...d, [key]: value }));
  const read = readDraft(draft, file !== null || product !== null);
  const dirty = file !== null || JSON.stringify(draft) !== JSON.stringify(initial);
  const image = (file && localUrl) || product?.imageUrl || null;
  const preview = useMemo(
    () => previewActivities(draft, product, products, activities),
    [draft, product, products, activities],
  );
  const found = searchActivities(activities, query, draft.activityIds);
  const titleOf = (id: string) => activities.find(a => a.id === id)?.title ?? '（活动库里没有）';

  useEffect(() => {
    if (file === null) return;
    const url = URL.createObjectURL(file);
    setLocalUrl(url);
    return () => URL.revokeObjectURL(url);
  }, [file]);

  // 關掉之後焦點回到打開它的那一顆。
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
    const check = precheckHomeMediaFile(next, 'login');
    if ('error' in check) {
      setFileError(check.error);
      return;
    }
    setFileError(null);
    setFile(next);
  };

  const submit = async () => {
    if (sending.current || !read.ok) return;
    sending.current = true;
    setBusy(true);
    setLeaving(false);
    setFailure(null);
    try {
      if (file && uploaded.current?.file !== file) uploaded.current = { file, url: (await adminApi.uploadMallImage(file)).imageUrl };
      const body = file && uploaded.current ? { ...read.body, imageUrl: uploaded.current.url } : read.body;
      const saved = product ? await adminApi.updateMallProduct(product.id, body) : await adminApi.createMallProduct(body);
      onSaved(saved.product);
    } catch (err) {
      const view = toErrorView(err);
      setFailure(`没有存成功：${view.message}`);
      if (view.action !== 'none') onError(view);
    } finally {
      sending.current = false;
      setBusy(false);
    }
  };

  const summaryText = !read.ok
    ? read.text
    : product ? (product.active ? '存了家长端马上换成新的。' : '这件还没启用，存了家长还看不到。') : '存了先是停用的，检查过再在列表上启用。';

  return (
    <div className="fixed inset-0 z-50 flex items-start justify-center bg-brand-charcoal/40 p-2 sm:p-8" onClick={tryClose}>
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="product-dialog-title"
        className="flex max-h-full w-full max-w-2xl flex-col overflow-hidden rounded-3xl border border-brand-stone bg-white"
        onClick={e => e.stopPropagation()}
      >
        <header className="flex shrink-0 items-center justify-between gap-3 border-b border-brand-stone px-5 py-4">
          <h3 id="product-dialog-title" className="text-sm font-bold text-brand-forest">{product ? '编辑商品' : '新增商品'}</h3>
          <button type="button" onClick={tryClose} disabled={busy} aria-label="关闭" className="rounded-lg p-1.5 text-brand-charcoal/50 transition hover:bg-brand-sage disabled:opacity-40">
            <X size={14} />
          </button>
        </header>

        <fieldset disabled={busy} className="min-h-0 flex-1 space-y-6 overflow-y-auto px-5 py-5">
          <Step no={1} title="名称与图片">
            <div className="grid gap-4 sm:grid-cols-[160px_1fr]">
              <div>
                <label className="block cursor-pointer rounded-xl focus-within:ring-2 focus-within:ring-brand-moss">
                  <span className={`flex aspect-square w-full max-w-[160px] items-center justify-center overflow-hidden rounded-xl bg-brand-cream ${image ? 'border border-brand-stone' : 'border-2 border-dashed border-brand-stone'}`}>
                    {image ? (
                      <img src={image} alt="商品图预览" className="h-full w-full object-cover" />
                    ) : (
                      <span className="inline-flex items-center gap-1.5 text-xs font-bold text-brand-charcoal/70"><ImagePlus size={16} aria-hidden /> 选图片</span>
                    )}
                  </span>
                  {image && <span className="mt-2 inline-flex items-center rounded-xl border border-brand-stone bg-white px-3.5 py-2 text-xs font-bold text-brand-charcoal">换一张</span>}
                  <input
                    id="product-file"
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
                <p className="mt-1.5 text-[11px] leading-relaxed text-brand-charcoal/60">正方形最好（例如 800×800）；jpg、png，2 MB 以内。</p>
                {fileError && <p role="alert" className="mt-1.5 text-[11px] font-bold text-red-700">{fileError}</p>}
              </div>
              <div className="space-y-3">
                <Field label="名称（要填）">
                  <TextInput id="product-name" value={draft.name} maxLength={MAX_PRODUCT_NAME} onChange={e => set('name', e.target.value)} autoFocus />
                </Field>
                <Field label="一句简介" hint="卡片上名称下面那一行；空着就不显示。">
                  <TextInput id="product-summary" value={draft.summary} maxLength={MAX_SUMMARY} onChange={e => set('summary', e.target.value)} />
                </Field>
                <ClaimNotice texts={[draft.name, draft.summary, draft.details, draft.specs]} />
              </div>
            </div>
          </Step>

          <Step no={2} title="说明与规格（选填）">
            <div className="grid gap-3 sm:grid-cols-2">
              <Field label="详细说明" hint="可以换行。">
                <TextArea id="product-details" rows={5} value={draft.details} maxLength={MAX_DETAILS} onChange={e => set('details', e.target.value)} />
              </Field>
              <Field label="规格" hint="一行一项，例如「尺寸：60×60 厘米」。">
                <TextArea id="product-specs" rows={5} value={draft.specs} onChange={e => set('specs', e.target.value)} />
              </Field>
            </div>
          </Step>

          <Step no={3} title="价格与购买（选填）">
            <div className="grid gap-3 sm:grid-cols-2">
              <Field label="价格（元）" hint="空着显示「价格待定」。">
                <TextInput id="product-price" inputMode="decimal" value={draft.price} placeholder="例如 199" onChange={e => set('price', e.target.value.trim())} />
              </Field>
              <Field label="原价（元）" hint="有优惠才填，会画一条删除线。">
                <TextInput id="product-original" inputMode="decimal" value={draft.originalPrice} onChange={e => set('originalPrice', e.target.value.trim())} />
              </Field>
              <div className="sm:col-span-2">
                <Field label="购买连结" hint="https:// 网址（另开新分页）或站内路径（/ 开头）；空着显示「暂未开放购买」。">
                  <TextInput id="product-link" inputMode="url" value={draft.link} placeholder="https://…" onChange={e => set('link', e.target.value.trim())} />
                </Field>
              </div>
            </div>
          </Step>

          <Step no={4} title="在哪里推荐（选填）">
            <p className="mb-3 text-[11px] leading-relaxed text-brand-charcoal/70">
              居家训练的活动里最多出现 3 件：指定的活动优先，其次关键词，再其次方面。选了方面的，也会出现在对应方面需要支持的 综合发展评估报告底下。都不选就只在商城页。
            </p>
            <div className="space-y-4">
              <fieldset>
                <legend className="mb-1.5 text-[11px] font-bold text-brand-charcoal/70">对应的方面</legend>
                <div className="flex flex-wrap gap-1.5">
                  {DIMENSION_CODES.map(code => {
                    const on = draft.dimensions.includes(code);
                    return (
                      <button
                        key={code}
                        type="button"
                        aria-pressed={on}
                        onClick={() => set('dimensions', on ? draft.dimensions.filter(d => d !== code) : [...draft.dimensions, code])}
                        className={`rounded-full border px-3 py-1.5 text-xs font-bold transition ${on ? 'border-brand-forest bg-brand-forest text-white' : 'border-brand-stone bg-white text-brand-charcoal'}`}
                      >
                        {SITE_DIMENSION_NAME[code]}
                      </button>
                    );
                  })}
                </div>
              </fieldset>

              <Field label="活动「需要什么」里的关键词" hint="用顿号隔开，例如「软垫、平衡木」。活动要准备的东西里有这个词就会出现。">
                <TextInput id="product-keywords" value={draft.keywords} onChange={e => set('keywords', e.target.value)} />
              </Field>

              <div>
                <Field label="指定活动">
                  <TextInput id="product-activity-search" value={query} placeholder="打活动名称或编号来找，例如「爬行」" onChange={e => setQuery(e.target.value)} />
                </Field>
                {query.trim() !== '' && (
                  <ul className="mt-1.5 divide-y divide-brand-stone overflow-hidden rounded-xl border border-brand-stone bg-white" aria-label="找到的活动">
                    {found.map(a => (
                      <li key={a.id}>
                        <button type="button" className="flex w-full gap-2 px-3 py-2 text-left text-xs text-brand-charcoal transition hover:bg-brand-sage" onClick={() => { set('activityIds', [...draft.activityIds, a.id]); setQuery(''); }}>
                          <span className="tabular-nums text-brand-charcoal/60">{a.id}</span>
                          <span className="min-w-0 flex-1 truncate">{a.title}</span>
                          <span className="font-bold text-brand-forest">加入</span>
                        </button>
                      </li>
                    ))}
                    {found.length === 0 && <li className="px-3 py-2 text-xs text-brand-charcoal/60">没有找到这个活动。</li>}
                  </ul>
                )}
                {draft.activityIds.length > 0 && (
                  <ul className="mt-2 flex flex-wrap gap-1.5" aria-label="已指定的活动">
                    {draft.activityIds.map(id => (
                      <li key={id} className="inline-flex max-w-full items-center gap-1 rounded-full bg-brand-sage py-1 pl-3 pr-1 text-xs text-brand-forest">
                        <span className="truncate">{titleOf(id)}</span>
                        <button type="button" aria-label={`拿掉 ${titleOf(id)}`} className="rounded-full p-1 hover:bg-white" onClick={() => set('activityIds', draft.activityIds.filter(x => x !== id))}>
                          <X size={12} />
                        </button>
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            </div>
            <ActivityPreview preview={preview} />
          </Step>
        </fieldset>

        <footer className="shrink-0 space-y-3 border-t border-brand-stone px-5 py-4">
          {failure && <ErrorNote message={failure} />}
          {leaving ? (
            <div className="flex flex-wrap items-center justify-end gap-2" role="alert">
              <p className="mr-auto text-xs font-bold text-brand-charcoal">改的还没存，要放弃吗？</p>
              <Button variant="ghost" onClick={() => setLeaving(false)}>继续填</Button>
              <Button variant="danger" onClick={onClose}>放弃</Button>
            </div>
          ) : (
            <div className="flex flex-wrap items-center justify-end gap-2">
              <p className={`mr-auto min-w-0 basis-full text-xs leading-relaxed sm:basis-0 sm:grow ${read.ok ? 'font-bold text-brand-forest' : read.missing ? 'text-brand-charcoal/60' : 'font-bold text-red-700'}`} aria-live="polite">
                {busy ? '存档中，请不要关掉这一页…' : summaryText}
              </p>
              <Button variant="ghost" disabled={busy} onClick={tryClose}>取消</Button>
              <Button busy={busy} disabled={!read.ok} onClick={() => void submit()}>存档</Button>
            </div>
          )}
        </footer>
      </div>
    </div>
  );
}

function Step({ no, title, children }: { no: number; title: string; children: React.ReactNode }) {
  return (
    <section>
      <h4 className="mb-2.5 flex items-center gap-2 text-xs font-bold text-brand-forest">
        <span className="inline-flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-brand-forest text-[11px] text-white">{no}</span>
        {title}
      </h4>
      {children}
    </section>
  );
}

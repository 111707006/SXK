/**
 * 後台「商城商品」（2026-12-25，`MALL_V2`，只在專案 A、全域管理員）。
 *
 * 一份商品三個地方用：商城頁、居家訓練、T1 報告「相关产品」。新增與帶入都先停用，人看過再啟用；
 * 沒有任何啟用中的商品時，家長端三處都不出現。名稱與說明像療效說法的在這裡點名（只提醒、不擋）。
 */
import { useCallback, useState } from 'react';
import { ArrowDown, ArrowUp, Plus } from 'lucide-react';
import { adminApi } from '../adminApi';
import type { AdminErrorView } from '../adminView';
import { reorder } from '../mallProductDraft';
import { priceLabel, type MallProduct } from '../../mall/shape';
import { SITE_DIMENSION_NAME } from '../../t2/dimensionMap';
import type { Activity } from '../../t2/types';
import { Button, EmptyState, ErrorNote, Panel, Spinner, toErrorView, useAsyncData } from '../ui';
import { TwoStepDelete } from './DeleteControls';
import ProductDialog, { ClaimNotice } from './ProductDialog';

const byOrder = (a: MallProduct, b: MallProduct) => a.sortOrder - b.sortOrder || a.id - b.id;

/** 一件商品在哪裡推薦，一行說完。 */
export function placementText(p: Pick<MallProduct, 'activityIds' | 'keywords' | 'dimensions'>): string {
  const parts = [
    p.activityIds.length > 0 && `指定 ${p.activityIds.length} 支活动`,
    p.keywords.length > 0 && `关键词：${p.keywords.join('、')}`,
    p.dimensions.length > 0 && `方面：${p.dimensions.map(d => SITE_DIMENSION_NAME[d]).join('、')}`,
  ].filter(Boolean);
  return parts.length > 0 ? parts.join('；') : '只在商城页';
}

export default function MallProductsPanel({ onError }: { onError: (view: AdminErrorView) => void }) {
  const load = useCallback(async () => {
    const [{ products }, { activities }] = await Promise.all([adminApi.mallProducts(), adminApi.activities()]);
    return { products, activities };
  }, []);
  const { data, loading, failure, reload } = useAsyncData(load, [], onError);
  if (loading) return <Spinner />;
  if (failure || !data) return <ErrorNote message={failure ?? '读取商城商品失败。'} onRetry={reload} />;
  return <ProductList initial={data.products} activities={data.activities} onError={onError} onReload={reload} />;
}

export function ProductList({ initial, activities, onError, onReload }: {
  initial: ReadonlyArray<MallProduct>;
  activities: ReadonlyArray<Activity>;
  onError: (view: AdminErrorView) => void;
  onReload: () => void;
}) {
  const [products, setProducts] = useState<MallProduct[]>(() => [...initial].sort(byOrder));
  /** 正在開的視窗：'new'＝新增。 */
  const [editing, setEditing] = useState<MallProduct | 'new' | null>(null);
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState<string | null>(null);
  const [failure, setFailure] = useState<string | null>(null);

  const put = (p: MallProduct) => setProducts(list => [...list.filter(x => x.id !== p.id), p].sort(byOrder));
  const run = async (job: () => Promise<void>) => {
    if (busy) return;
    setBusy(true);
    setFailure(null);
    setNote(null);
    try {
      await job();
    } catch (err) {
      const view = toErrorView(err);
      setFailure(view.message);
      if (view.action !== 'none') onError(view);
    }
    setBusy(false);
  };

  const bringIn = () => run(async () => {
    const { added, products: all } = await adminApi.importStarterProducts();
    setProducts([...all].sort(byOrder));
    setNote(`带入了 ${added} 件，都还没启用。简介里标着「需要改写」的，请先改好再启用。`);
  });
  const toggle = (p: MallProduct) => run(async () => put((await adminApi.updateMallProduct(p.id, { active: !p.active })).product));
  const move = (index: number, dir: -1 | 1) => run(async () => {
    for (const { id, sortOrder } of reorder(products, index, dir)) put((await adminApi.updateMallProduct(id, { sortOrder })).product);
  });

  const activeCount = products.filter(p => p.active).length;
  return (
    <Panel
      title="商城商品"
      description="一份清单，三个地方用：家长端的「商城」、居家训练（活动的「要准备」下面、打卡成功那一页）、综合发展评估报告底下的「相关产品」。至少有一件启用中，家长端才会出现这三处。"
      action={products.length > 0 ? <Button onClick={() => setEditing('new')}><Plus size={14} /> 新增商品</Button> : undefined}
    >
      {failure && <div className="mb-3"><ErrorNote message={failure} onRetry={onReload} /></div>}
      {note && <p role="status" className="mb-3 rounded-xl border border-brand-stone bg-brand-sage px-3 py-2 text-xs text-brand-forest">{note}</p>}
      {products.length === 0 ? (
        <div>
          <EmptyState title="还没有商品" hint="可以自己新增；也可以先带入原来商城的 4 件（只带名称、价格、图片、一句简介和对应方面，全部先停用），改好再启用。" />
          <div className="flex flex-wrap justify-center gap-2 pb-6">
            <Button onClick={() => setEditing('new')}><Plus size={14} /> 新增商品</Button>
            <Button variant="ghost" busy={busy} onClick={() => void bringIn()}>带入原来商城的 4 件商品</Button>
          </div>
        </div>
      ) : (
        <>
          <p className="mb-3 text-xs text-brand-charcoal/70">{products.length} 件，启用中 {activeCount} 件。{activeCount === 0 && '家长端现在看不到商城。'}</p>
          <ul className="divide-y divide-brand-stone">
            {products.map((p, i) => (
              <li key={p.id} className="flex flex-wrap items-start gap-3 py-4 sm:flex-nowrap">
                <img src={p.imageUrl} alt="" className={`h-20 w-20 shrink-0 rounded-xl border border-brand-stone object-cover ${p.active ? '' : 'opacity-50'}`} />
                <div className="min-w-0 flex-1 basis-48 space-y-1">
                  <p className="flex flex-wrap items-center gap-2 text-xs font-bold text-brand-forest">
                    {p.name}
                    <span className={`rounded-full px-2 py-0.5 text-[11px] ${p.active ? 'bg-brand-sage text-brand-forest' : 'bg-stone-100 text-stone-600'}`}>{p.active ? '启用中' : '已停用'}</span>
                  </p>
                  {p.summary && <p className="text-xs leading-relaxed text-brand-charcoal/80">{p.summary}</p>}
                  <p className="text-xs text-brand-charcoal/80">{priceLabel(p.priceFen)} · {p.link ? '有购买连结' : '没有购买连结（显示「暂未开放购买」）'}</p>
                  <p className="text-[11px] text-brand-charcoal/60">{placementText(p)}</p>
                  <ClaimNotice texts={[p.name, p.summary, p.details, ...p.specs]} />
                </div>
                <div className="flex w-full flex-wrap items-start gap-1.5 sm:w-auto sm:max-w-[260px] sm:justify-end">
                  <Button variant="ghost" aria-label={`${p.name}：往前`} disabled={busy || i === 0} onClick={() => void move(i, -1)}><ArrowUp size={14} /></Button>
                  <Button variant="ghost" aria-label={`${p.name}：往后`} disabled={busy || i === products.length - 1} onClick={() => void move(i, 1)}><ArrowDown size={14} /></Button>
                  <Button variant="ghost" onClick={() => setEditing(p)}>编辑</Button>
                  <Button variant={p.active ? 'ghost' : 'primary'} disabled={busy} onClick={() => void toggle(p)}>{p.active ? '停用' : '启用'}</Button>
                  <TwoStepDelete
                    hint="删了不能复原；只是暂时不想放，停用就好。"
                    onDelete={() => adminApi.deleteMallProduct(p.id)}
                    onDeleted={() => setProducts(list => list.filter(x => x.id !== p.id))}
                  />
                </div>
              </li>
            ))}
          </ul>
        </>
      )}
      {editing !== null && (
        <ProductDialog
          product={editing === 'new' ? null : editing}
          products={products}
          activities={activities}
          onClose={() => setEditing(null)}
          onSaved={p => { put(p); setEditing(null); setNote(`「${p.name}」存好了${p.active ? '。' : '，还没启用。'}`); }}
          onError={onError}
        />
      )}
    </Panel>
  );
}

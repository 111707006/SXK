/**
 * 後台「评估收费」（使用者 2026-12-30，`T1_PAYWALL`，只在篩查系統、只有全域管理員）：
 * 每家公司一個開關、各自的兌換碼，另外用手機號手動開通或收回。
 */
import { useCallback, useState } from 'react';
import { Copy, Plus } from 'lucide-react';
import type { T1CodeRow, T1ParentRow, T1TargetRow } from '../../db/t1Pay';
import { formatYuan, yuanInputToFen, type T1UnlockSource } from '../../t1pay/rules';
import { adminApi } from '../adminApi';
import type { AdminErrorView } from '../adminView';
import { Button, EmptyState, ErrorNote, Field, Panel, Spinner, TextInput, toErrorView, useAsyncData } from '../ui';

const SOURCE_LABEL: Record<T1UnlockSource, string> = { payment: '已付款', code: '兑换码', earlier: '免收（开通收费前已评估）', grant: '手动开通' };
const CODE_STATUS: Record<T1CodeRow['status'], string> = { unused: '未用', used: '已用', void: '已作废' };
const keyOf = (t: { companyId: number | null }) => String(t.companyId ?? 'none');

type ErrorSink = (view: AdminErrorView) => void;

/** 跑一個動作：失敗寫在這一塊裡，登入失效那種交給外層。 */
function useAction(onError: ErrorSink) {
  const [busy, setBusy] = useState(false);
  const [failure, setFailure] = useState<string | null>(null);
  const run = async (job: () => Promise<void>) => {
    setBusy(true);
    setFailure(null);
    try {
      await job();
    } catch (err) {
      const view = toErrorView(err);
      if (view.action === 'none') setFailure(view.message);
      else onError(view);
    } finally {
      setBusy(false);
    }
  };
  return { busy, failure, run };
}

export default function T1PaywallPanel({ onError }: { onError: ErrorSink }) {
  const { data, loading, failure, reload } = useAsyncData(useCallback(() => adminApi.t1Paywall(), []), [], onError);
  const [asking, setAsking] = useState<string | null>(null);
  const [open, setOpen] = useState<string | null>(null);
  const [done, setDone] = useState<string | null>(null);
  const action = useAction(onError);
  const priceOf = (t: T1TargetRow) => `¥${formatYuan(t.ownPriceFen ?? data?.priceFen ?? 0)}`;
  const [pricing, setPricing] = useState<string | null>(null);

  const toggle = (t: T1TargetRow) => action.run(async () => {
    const { exempted } = await adminApi.setT1Target(t.companyId, !t.enabled);
    setAsking(null);
    setDone(t.enabled ? `「${t.name}」已关闭收费。` : `「${t.name}」已开始收费${exempted > 0 ? `，${exempted} 位评估过的家长免收` : ''}。`);
    reload();
  });

  return (
    <div className="space-y-6">
      <Panel
        title="评估收费"
        description={data ? `打开之后，那家公司的家长点「开始评估」会先看到收费页：付款或输入兑换码。付一次永久有效，重新评估不再收。每家可以有自己的价格，没填就用预设 ¥${formatYuan(data.priceFen)}。` : undefined}
      >
        {data && !data.payReady && (
          <p className="mb-4 rounded-xl bg-amber-50 px-4 py-3 text-sm text-amber-900">微信付款还没设定好，家长现在只能用兑换码。</p>
        )}
        {done && <p role="status" className="mb-4 text-sm font-bold text-brand-moss">{done}</p>}
        {action.failure && <ErrorNote message={action.failure} />}
        {loading && !data ? <Spinner /> : failure ? <ErrorNote message={failure} onRetry={reload} /> : (
          <ul className="divide-y divide-brand-stone/60">
            {data?.targets.map(t => {
              const key = keyOf(t);
              const total = t.unlocks.payment + t.unlocks.code;
              return (
                <li key={key} className="space-y-3 py-4">
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <div className="min-w-0">
                      <p className="text-sm font-bold text-brand-forest">
                        {t.name}
                        {!t.active && <span className="ml-2 text-xs font-normal text-brand-charcoal/60">已停用</span>}
                        <span className={`ml-2 rounded-full px-2 py-0.5 text-xs ${t.enabled ? 'bg-brand-forest text-white' : 'bg-brand-stone/50 text-brand-charcoal/80'}`}>{t.enabled ? '收费中' : '不收费'}</span>
                        <span className="ml-2 text-sm font-bold text-brand-forest">{priceOf(t)}</span>
                        {t.ownPriceFen === null && <span className="ml-1 text-xs font-normal text-brand-charcoal/60">预设</span>}
                      </p>
                      <p className="mt-1 text-xs text-brand-charcoal/70">
                        已付款 {t.unlocks.payment} 位（¥{formatYuan(t.paidFen)}）· 用兑换码 {t.unlocks.code} 位 · 免收 {t.unlocks.earlier} 位 · 手动开通 {t.unlocks.grant} 位 · 未用的码 {t.codes.unused} 组
                      </p>
                    </div>
                    <div className="flex flex-wrap gap-2">
                      <Button variant="ghost" aria-expanded={pricing === key} onClick={() => { setDone(null); setPricing(pricing === key ? null : key); }}>改价格</Button>
                      <Button variant="ghost" aria-expanded={open === key} onClick={() => setOpen(open === key ? null : key)}>兑换码</Button>
                      <Button variant={t.enabled ? 'ghost' : 'primary'} onClick={() => { setDone(null); setAsking(key); }}>{t.enabled ? '关闭收费' : '开始收费'}</Button>
                    </div>
                  </div>
                  {pricing === key && data && (
                    <PriceBlock
                      target={t}
                      defaultFen={data.priceFen}
                      onError={onError}
                      onClose={() => setPricing(null)}
                      onSaved={text => { setPricing(null); setDone(text); reload(); }}
                    />
                  )}
                  {asking === key && (
                    <div className="flex flex-wrap items-center gap-3 rounded-xl bg-brand-cream px-4 py-3 text-sm">
                      <p className="flex-1">
                        {t.enabled
                          ? `关闭后，「${t.name}」的家长直接评估、不用付款。${total > 0 ? '已付款和兑换的纪录会留着。' : ''}`
                          : `「${t.name}」的新家长要付 ${priceOf(t)} 或用兑换码才能评估。现在已经评估过的家长免收。`}
                      </p>
                      <Button busy={action.busy} onClick={() => void toggle(t)}>{t.enabled ? '确认关闭' : '确认收费'}</Button>
                      <Button variant="ghost" onClick={() => setAsking(null)}>取消</Button>
                    </div>
                  )}
                  {open === key && <CodesBlock target={t} onError={onError} onChanged={reload} />}
                </li>
              );
            })}
          </ul>
        )}
      </Panel>
      <ParentsBlock onError={onError} onChanged={reload} />
    </div>
  );
}

/** 改一家的價錢。留空＝用預設；只影響之後的付款。 */
function PriceBlock({ target, defaultFen, onError, onClose, onSaved }: {
  target: T1TargetRow;
  defaultFen: number;
  onError: ErrorSink;
  onClose: () => void;
  onSaved: (text: string) => void;
}) {
  const [yuan, setYuan] = useState(target.ownPriceFen === null ? '' : formatYuan(target.ownPriceFen));
  const action = useAction(onError);
  const fen = yuanInputToFen(yuan);
  const save = () => action.run(async () => {
    if (fen === undefined) return;
    await adminApi.setT1Price(target.companyId, fen);
    onSaved(`「${target.name}」的价格改为 ¥${formatYuan(fen ?? defaultFen)}${fen === null ? '（预设）' : ''}。`);
  });
  return (
    <form className="space-y-2 rounded-xl bg-brand-cream px-4 py-3" onSubmit={e => { e.preventDefault(); void save(); }}>
      <div className="flex flex-wrap items-end gap-3">
        <Field label="价格（元）"><TextInput value={yuan} inputMode="decimal" maxLength={7} placeholder={formatYuan(defaultFen)} onChange={e => setYuan(e.target.value)} /></Field>
        <Button type="submit" busy={action.busy} disabled={fen === undefined}>保存价格</Button>
        <Button type="button" variant="ghost" onClick={onClose}>取消</Button>
      </div>
      <p className="text-xs text-brand-charcoal/70">留空就用预设 ¥{formatYuan(defaultFen)}。只影响之后的付款，已经付过的家长不受影响。</p>
      {fen === undefined && <p role="status" className="text-xs font-bold text-brand-clay">请填 0.01 到 1000 元，最多两位小数。</p>}
      {action.failure && <ErrorNote message={action.failure} />}
    </form>
  );
}

function CodesBlock({ target, onError, onChanged }: { target: T1TargetRow; onError: ErrorSink; onChanged: () => void }) {
  const { companyId } = target;
  const { data, loading, failure, reload } = useAsyncData(() => adminApi.t1Codes(companyId), [companyId], onError);
  const [quantity, setQuantity] = useState('10');
  const [note, setNote] = useState('');
  const [message, setMessage] = useState<string | null>(null);
  const action = useAction(onError);
  const unused = data?.codes.filter(c => c.status === 'unused') ?? [];

  const refresh = () => { reload(); onChanged(); };
  const create = () => action.run(async () => {
    const { codes } = await adminApi.createT1Codes(companyId, Number(quantity), note);
    setMessage(`已产生 ${codes.length} 组。`);
    setNote('');
    refresh();
  });
  const copyAll = () => action.run(async () => {
    await navigator.clipboard.writeText(unused.map(c => c.code).join('\n'));
    setMessage(`已复制 ${unused.length} 组未用的码。`);
  });

  return (
    <div className="space-y-4 rounded-2xl border border-brand-stone bg-white p-4">
      <p className="text-xs text-brand-charcoal/70">
        {companyId === null ? '这里的码不限公司，任何一家的家长都能用。' : `这里的码只有「${target.name}」的家长能用。`}一组用一次。
      </p>
      <div className="flex flex-wrap items-end gap-3">
        <Field label="几组"><TextInput value={quantity} inputMode="numeric" maxLength={3} onChange={e => setQuantity(e.target.value.replace(/\D/g, ''))} /></Field>
        <Field label="备注（可不填）"><TextInput value={note} maxLength={40} onChange={e => setNote(e.target.value)} /></Field>
        <Button busy={action.busy} disabled={quantity === '' || Number(quantity) < 1} onClick={() => void create()}><Plus size={12} />产生</Button>
        <Button variant="ghost" disabled={unused.length === 0} onClick={() => void copyAll()}><Copy size={12} />复制全部未用的</Button>
      </div>
      {message && <p role="status" className="text-xs font-bold text-brand-moss">{message}</p>}
      {action.failure && <ErrorNote message={action.failure} />}
      {loading && !data ? <Spinner /> : failure ? <ErrorNote message={failure} onRetry={reload} /> : data?.codes.length === 0 ? <EmptyState title="还没有兑换码" /> : (
        <div className="max-h-96 overflow-auto">
          <table className="w-full min-w-[480px] text-left text-xs">
            <thead><tr className="border-b border-brand-stone"><th className="py-2 pr-3">兑换码</th><th className="py-2 pr-3">状态</th><th className="py-2 pr-3">备注</th><th className="py-2 pr-3">使用</th><th /></tr></thead>
            <tbody>
              {data?.codes.map(c => (
                <tr key={c.id} className="border-b border-brand-stone/50">
                  <td className="py-2 pr-3 font-mono">{c.code}</td>
                  <td className="py-2 pr-3">{CODE_STATUS[c.status]}</td>
                  <td className="py-2 pr-3">{c.note}</td>
                  <td className="py-2 pr-3">{c.usedAt ? `家长 ${c.usedBy ?? '（已删除）'} · ${new Date(c.usedAt).toLocaleDateString('zh-CN')}` : ''}</td>
                  <td className="py-2 text-right">
                    {c.status === 'unused' && <Button variant="ghost" busy={action.busy} onClick={() => void action.run(async () => { await adminApi.voidT1Code(c.id); refresh(); })}>作废</Button>}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}

function ParentsBlock({ onError, onChanged }: { onError: ErrorSink; onChanged: () => void }) {
  const [phone, setPhone] = useState('');
  const [found, setFound] = useState<T1ParentRow[] | null>(null);
  const action = useAction(onError);
  const search = async () => setFound((await adminApi.findT1Parents(phone)).parents);

  const stateOf = (p: T1ParentRow) => {
    if (p.revoked) return p.charged ? '已收回，要重新付款' : '已收回（这家公司现在不收费）';
    if (p.source) return SOURCE_LABEL[p.source];
    return p.locked ? '还没付款' : '这家公司不收费';
  };

  return (
    <Panel title="手动开通或收回" description="用手机号找家长。退款要先在微信商户平台退，再到这里收回：收回后他的付款会记成已退款，之前的报告仍然看得到。">
      <form className="flex flex-wrap items-end gap-3" onSubmit={e => { e.preventDefault(); void action.run(search); }}>
        <Field label="手机号"><TextInput value={phone} inputMode="numeric" maxLength={11} onChange={e => setPhone(e.target.value.replace(/\D/g, ''))} /></Field>
        <Button type="submit" busy={action.busy} disabled={phone.length !== 11}>查找</Button>
      </form>
      {action.failure && <ErrorNote message={action.failure} />}
      {found?.length === 0 && <EmptyState title="没有这个手机号的家长" />}
      <ul className="mt-3 divide-y divide-brand-stone/60">
        {found?.map(p => {
          const unlocked = p.source !== null && !p.revoked;
          return (
            <li key={p.userId} className="flex flex-wrap items-center justify-between gap-3 py-3 text-sm">
              <span>
                {p.companyName ?? '没有归属公司'} · 家长 {p.userId} · {stateOf(p)}
                {p.paidOrders.length > 1 && (
                  <span className="mt-1 block text-xs font-bold text-brand-clay">
                    付了 {p.paidOrders.length} 笔：{p.paidOrders.join('、')}。在商户平台只退多的那一笔，不要按「收回」。
                  </span>
                )}
              </span>
              <Button variant="ghost" busy={action.busy} onClick={() => void action.run(async () => { await adminApi.setT1Parent(p.userId, !unlocked); await search(); onChanged(); })}>
                {unlocked ? '收回' : '开通'}
              </Button>
            </li>
          );
        })}
      </ul>
    </Panel>
  );
}

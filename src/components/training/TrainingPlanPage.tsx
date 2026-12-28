/**
 * 訓練計劃頁（客戶 10/22，#110，開關 `TRAINING_PLAN`）：首頁「线上家庭个性化训练」與續買入口在沒有有效使用權時到這裡。
 * 四張方案卡（六個月凸顯、標「最佳选择」，使用者 2026-11-10）＋底下「VIP 兑换」一格（簡報 11/03 第 8 頁；11/10 移到十二個月底下）＋（月數、價錢、權益清單、「部分功能限免生效中」，文字文稿16）、付款鈕（微信支付沒設齊時「暂未开放」，#111）。
 * 兌換成功當場說「已开通，到 X 月 X 日」，按鈕帶去居家訓練。
 */
import { useEffect, useState } from 'react';
import { Check, Gift, Loader2 } from 'lucide-react';
import { BEST_PLAN_MONTHS, TRAINING_PLAN_PAGE, planListPriceFen, planYuan } from '../../t2/trainingPlanCopy';
import RedeemCodeForm from './RedeemCodeForm';
import PayMethodPicker, { defaultPayMethod } from '../PayMethodPicker';
import type { PayMethod } from '../../utils/wechatPayClient';
import { useDesktopLayout } from '../../desktop/useDesktopLayout';

interface PlanCard {
  months: 1 | 3 | 6 | 12;
  priceFen: number | null;
  title: string;
  blurb: string;
  /** 權益清單（文字文稿16）；舊伺服器沒給就是空的，只畫 blurb。 */
  features: string[];
}

export function readPlans(body: unknown): { plans: PlanCard[]; payAvailable: boolean } {
  const b = typeof body === 'object' && body !== null ? (body as Record<string, unknown>) : {};
  const plans = Array.isArray(b.plans)
    ? (b.plans as any[]).filter(p => [1, 3, 6, 12].includes(p?.months) && typeof p.title === 'string' && typeof p.blurb === 'string')
        .map(p => ({
          months: p.months,
          priceFen: typeof p.priceFen === 'number' && p.priceFen > 0 ? p.priceFen : null,
          title: p.title,
          blurb: p.blurb,
          features: Array.isArray(p.features) ? p.features.filter((f: unknown): f is string => typeof f === 'string') : [],
        }))
    : [];
  return { plans, payAvailable: b.payAvailable === true };
}


/** 一張方案卡的權益清單＋底下那一行「部分功能限免生效中」；沒有清單時畫舊的一行說明。 */
function PlanFeatures({ plan }: { plan: PlanCard }) {
  if (plan.features.length === 0) return <p className="text-xs leading-relaxed text-ledo-ink-2">{plan.blurb}</p>;
  return (
    <div className="space-y-2">
      <ul className="space-y-1.5">
        {plan.features.map(f => (
          <li key={f} className="flex items-start gap-1.5 text-xs leading-relaxed text-ledo-ink">
            <Check size={13} className="mt-0.5 shrink-0 text-ledo-accent" />
            <span>{f}</span>
          </li>
        ))}
      </ul>
      <p className="text-xs text-ledo-ink-2">{TRAINING_PLAN_PAGE.limitedFree}</p>
    </div>
  );
}

/** 凸顯那張卡頂端的標籤（`BEST_PLAN_MONTHS`，參考圖「人气首选」那一條）。 */
function BestBadge() {
  return (
    <span className="absolute -top-3 left-4 rounded-full bg-ledo-accent px-3 py-1 text-xs font-black text-white shadow-sm">
      {TRAINING_PLAN_PAGE.bestChoice}
    </span>
  );
}

export default function TrainingPlanPage({
  loggedIn,
  onActivated,
  onGoTraining,
  onPay,
  active,
  alipay = false,
}: {
  loggedIn: boolean;
  /** 現在已經有使用權：`endsOn` 是迄日（免費期沒有迄日＝null）。沒有使用權不給。 */
  active?: { endsOn: string | null };
  /** 兌換或付款成功：上層重讀使用權。 */
  onActivated: () => void;
  onGoTraining: () => void;
  /** 付款（#111）；沒給或 `payAvailable` 是 false 時按鈕不能按。 */
  onPay?: (months: 1 | 3 | 6 | 12, method: PayMethod) => void;
  /** 伺服器開了支付寶（`/api/unlocks` 的 `alipay`）：方案卡上面多一格付款方式。 */
  alipay?: boolean;
}) {
  const [payMethod, setPayMethod] = useState<PayMethod>(() => defaultPayMethod(alipay));
  const [data, setData] = useState<{ plans: PlanCard[]; payAvailable: boolean } | null>(null);
  const [redeemOpen, setRedeemOpen] = useState(false);
  const [activatedTo, setActivatedTo] = useState<string | null>(null);

  useEffect(() => {
    let alive = true;
    fetch('/api/training/plans')
      .then(r => (r.ok ? r.json() : null))
      .then(body => alive && setData(readPlans(body)))
      .catch(() => alive && setData({ plans: [], payAvailable: false }));
    return () => {
      alive = false;
    };
  }, []);

  const desk = useDesktopLayout();
  // 有到期日＝買過（或兌換、附送過）：按鈕寫「续费」；免費期沒有到期日，照舊寫「开通」。
  const renewing = Boolean(active?.endsOn || activatedTo);
  const payLabel = renewing ? TRAINING_PLAN_PAGE.renew : TRAINING_PLAN_PAGE.pay;
  const payable = (p: PlanCard) => Boolean(data?.payAvailable && onPay && p.priceFen !== null);

  if (desk) {
    // 電腦版（VITE_DESKTOP_LAYOUT，客戶 11/03 第 8 頁的參考圖）：「VIP 兑换」一條在上面，四張方案卡橫排一列，
    // 每張由上而下：名稱、價錢、按鈕、權益清單（文字文稿16）。字與資料同手機版，沒有「推荐」標籤。
    const activeBox = (endsOnText: string) => (
      <div className="flex items-center justify-between gap-4 rounded-[28px] bg-ledo-ok px-6 py-4 text-ledo-ok-ink">
        <p className="text-sm font-black">{endsOnText}</p>
        <button type="button" onClick={onGoTraining} className="shrink-0 rounded-full bg-ledo-bar px-6 py-2.5 text-sm font-black text-white cursor-pointer">{TRAINING_PLAN_PAGE.goTraining}</button>
      </div>
    );
    return (
      <div id="training-plan-page" className="mx-auto w-full max-w-6xl space-y-5 text-left animate-fade-in">
        <div className="space-y-1 px-1">
          <h2 className="text-[26px] font-black text-ledo-ink">{TRAINING_PLAN_PAGE.title}</h2>
          <p className="text-sm leading-relaxed text-ledo-ink-2">{TRAINING_PLAN_PAGE.sub}{renewing && TRAINING_PLAN_PAGE.renewNote}</p>
        </div>

        {active && !activatedTo && <div id="training-plan-active">{activeBox(active.endsOn ? TRAINING_PLAN_PAGE.activated(active.endsOn) : TRAINING_PLAN_PAGE.activeNoEnd)}</div>}
        {activatedTo && <div id="training-plan-activated">{activeBox(TRAINING_PLAN_PAGE.activated(activatedTo))}</div>}

        {alipay && data?.payAvailable && <div className="max-w-md px-1"><PayMethodPicker value={payMethod} onChange={setPayMethod} /></div>}

        <div className="grid grid-cols-4 items-stretch gap-4">
          {data === null ? (
            <div className="col-span-4 grid place-items-center rounded-[28px] bg-white py-10"><Loader2 size={18} className="animate-spin text-ledo-ink-2" /></div>
          ) : data.plans.map(p => {
            const list = planListPriceFen(p.months, p.priceFen);
            return (
              <div key={p.months} id={`training-plan-${p.months}`} data-best={p.months === BEST_PLAN_MONTHS || undefined}
                className={`relative flex flex-col gap-4 rounded-[28px] bg-white shadow-[0_14px_34px_-26px_rgba(36,51,44,0.5)] ${p.months === BEST_PLAN_MONTHS ? 'border-2 border-ledo-accent p-[18px]' : 'p-5'}`}>
                {p.months === BEST_PLAN_MONTHS && <BestBadge />}
                <p className="text-sm font-black text-ledo-ink-2">{p.title}</p>
                <div className="flex flex-wrap items-baseline gap-x-2">
                  <span className="text-[30px] font-black leading-none text-ledo-ink tabular-nums">{p.priceFen === null ? TRAINING_PLAN_PAGE.priceTbd : planYuan(p.priceFen)}</span>
                  {list !== null && <span className="text-xs text-ledo-ink-2 line-through tabular-nums">{TRAINING_PLAN_PAGE.listPrice(planYuan(list))}</span>}
                </div>
                <button
                  type="button"
                  disabled={!payable(p)}
                  onClick={() => onPay?.(p.months, payMethod)}
                  className={`w-full rounded-full ${p.months === BEST_PLAN_MONTHS ? 'bg-ledo-accent' : 'bg-ledo-bar'} py-2.5 text-sm font-black text-white disabled:bg-ledo-field disabled:text-ledo-ink-2 cursor-pointer disabled:cursor-default`}
                >
                  {payable(p) ? payLabel : TRAINING_PLAN_PAGE.payUnavailable}
                </button>
                <div className="border-t border-ledo-line pt-4"><PlanFeatures plan={p} /></div>
              </div>
            );
          })}
        </div>

        <div id="training-plan-vip" className="flex items-center gap-4 rounded-[28px] border-[1.5px] border-ledo-accent bg-ledo-accent-soft/50 px-6 py-4">
          <p className="flex shrink-0 items-center gap-1.5 text-base font-black text-ledo-ink"><Gift size={16} />{TRAINING_PLAN_PAGE.vipTitle}</p>
          <p className="min-w-0 flex-1 text-xs leading-relaxed text-ledo-ink-2">{TRAINING_PLAN_PAGE.vipBlurb}</p>
          <button type="button" id="training-plan-redeem-entry" onClick={() => setRedeemOpen(o => !o)}
            className="shrink-0 rounded-full bg-ledo-accent px-6 py-2.5 text-sm font-black text-white cursor-pointer">
            {TRAINING_PLAN_PAGE.redeemSubmit}
          </button>
        </div>

        {/* 兌換表單在電腦版放在整排卡片底下（第一欄太窄放不下）。 */}
        {redeemOpen && (
          <div className="max-w-xl rounded-[28px] bg-white p-5 shadow-[0_14px_34px_-26px_rgba(36,51,44,0.5)]">
            <RedeemCodeForm loggedIn={loggedIn} onActivated={endsOn => { setActivatedTo(endsOn); setRedeemOpen(false); onActivated(); }} />
          </div>
        )}
      </div>
    );
  }

  return (
    <div id="training-plan-page" className="mx-auto w-full max-w-xl space-y-4 rounded-[32px] bg-white p-4 text-left shadow-[0_22px_50px_-28px_rgba(36,51,44,0.45)] sm:p-6 animate-fade-in">
      <div className="space-y-1">
        <h2 className="text-xl font-black text-ledo-ink">{TRAINING_PLAN_PAGE.title}</h2>
        <p className="text-xs leading-relaxed text-ledo-ink-2">{TRAINING_PLAN_PAGE.sub}{renewing && TRAINING_PLAN_PAGE.renewNote}</p>
      </div>

      {/* 已經有使用權（例如免費期、兌換過）：上面先說開通到哪天，按鈕直接去線上家庭訓練。 */}
      {active && !activatedTo && (
        <div id="training-plan-active" className="space-y-3 rounded-3xl bg-ledo-ok p-4 text-ledo-ok-ink">
          <p className="text-sm font-black">{active.endsOn ? TRAINING_PLAN_PAGE.activated(active.endsOn) : TRAINING_PLAN_PAGE.activeNoEnd}</p>
          <button type="button" onClick={onGoTraining} className="w-full rounded-full bg-ledo-bar py-3 text-sm font-black text-white cursor-pointer">{TRAINING_PLAN_PAGE.goTraining}</button>
        </div>
      )}

      {activatedTo && (
        <div id="training-plan-activated" className="space-y-3 rounded-3xl bg-ledo-ok p-4 text-ledo-ok-ink">
          <p className="text-sm font-black">{TRAINING_PLAN_PAGE.activated(activatedTo)}</p>
          <button type="button" onClick={onGoTraining} className="w-full rounded-full bg-ledo-bar py-3 text-sm font-black text-white cursor-pointer">{TRAINING_PLAN_PAGE.goTraining}</button>
        </div>
      )}

      {alipay && data?.payAvailable && <PayMethodPicker value={payMethod} onChange={setPayMethod} />}

      {data === null ? (
        <Loader2 size={16} className="animate-spin text-ledo-ink-2" />
      ) : (
        <div className="space-y-2.5">
          {data.plans.map(p => (
            <div key={p.months} id={`training-plan-${p.months}`} data-best={p.months === BEST_PLAN_MONTHS || undefined}
              className={`relative flex items-start gap-3 rounded-3xl p-4 ${p.months === BEST_PLAN_MONTHS ? 'mt-3 border-2 border-ledo-accent bg-ledo-accent-soft/30 pt-6' : 'border-[1.5px] border-ledo-line'}`}>
              {p.months === BEST_PLAN_MONTHS && <BestBadge />}
              <div className="min-w-0 flex-1 space-y-1">
                <p className="text-base font-black text-ledo-ink">{p.title}</p>
                <PlanFeatures plan={p} />
              </div>
              <div className="shrink-0 space-y-1.5 text-right">
                <p className="text-lg font-black text-ledo-ink">{p.priceFen === null ? TRAINING_PLAN_PAGE.priceTbd : planYuan(p.priceFen)}</p>
                {planListPriceFen(p.months, p.priceFen) !== null && (
                  <p className="text-xs text-ledo-ink-2 line-through tabular-nums">{TRAINING_PLAN_PAGE.listPrice(planYuan(planListPriceFen(p.months, p.priceFen)!))}</p>
                )}
                <button
                  type="button"
                  disabled={!data.payAvailable || !onPay || p.priceFen === null}
                  onClick={() => onPay?.(p.months, payMethod)}
                  className="rounded-full bg-ledo-accent px-3.5 py-1.5 text-xs font-black text-white disabled:bg-ledo-field disabled:text-ledo-ink-2 cursor-pointer disabled:cursor-default"
                >
                  {data.payAvailable && onPay && p.priceFen !== null ? payLabel : TRAINING_PLAN_PAGE.payUnavailable}
                </button>
              </div>
            </div>
          ))}
        </div>
      )}

      {/* 「VIP 兑换」一格（2026-11-10 移到十二個月底下；簡報 11/03 第 8 頁：參考圖「免费使用」那一格改成 VIP 兌換；取代原本右上角的「兑换码」小鈕）。 */}
      <div id="training-plan-vip" className="space-y-3 rounded-3xl border-[1.5px] border-ledo-accent bg-ledo-accent-soft/50 p-4">
        <div className="flex items-center gap-3">
          <div className="min-w-0 flex-1 space-y-1">
            <p className="flex items-center gap-1.5 text-base font-black text-ledo-ink"><Gift size={15} />{TRAINING_PLAN_PAGE.vipTitle}</p>
            <p className="text-xs leading-relaxed text-ledo-ink-2">{TRAINING_PLAN_PAGE.vipBlurb}</p>
          </div>
          <button type="button" id="training-plan-redeem-entry" onClick={() => setRedeemOpen(o => !o)}
            className="shrink-0 rounded-full bg-ledo-accent px-3.5 py-1.5 text-xs font-black text-white cursor-pointer">
            {TRAINING_PLAN_PAGE.redeemSubmit}
          </button>
        </div>
        {/* 兌換成功就收起來（上面的綠框寫開通到哪天）；再按「兑换」會開一個新的空表單，不必重新整理（2026-11-10） */}
        {redeemOpen && (
          <RedeemCodeForm loggedIn={loggedIn} onActivated={endsOn => { setActivatedTo(endsOn); setRedeemOpen(false); onActivated(); }} />
        )}
      </div>
    </div>
  );
}

/**
 * 「线上体适能训练」的方案與付款（`openFitness()` 才載入）。一個蓋在頁面上的視窗：手機貼底、電腦置中。
 *
 * - 有效會員：直接換票據進合作方的網頁；剩不到一週時先停在這裡，可以進去、也可以續費。
 * - 沒有會員：方案、付款方式、付款。金額只給人看，開單照伺服器的。
 * - 去支付寶或微信 H5 付款會離開這一頁，回來由 `PayReturnNotice` 查單，成功再打開這裡（`stay`）。
 */
import { useCallback, useEffect, useRef, useState } from 'react';
import { Loader2, X } from 'lucide-react';
import PayMethodPicker, { defaultPayMethod } from '../components/PayMethodPicker';
import { rememberPayReturn } from '../utils/payReturn';
import { isInWechat, startPayment, type PayMethod } from '../utils/wechatPayClient';
import { fitnessEntryLink, loadFitnessStatus, waitFitnessPaid, type FitnessStatus } from './client';
import { FITNESS_COPY as C } from './copy';
import { forgetFitness, rememberFitness } from './launcher';

/** 剩這幾天以內，按進來先提醒續費，不直接跳走。 */
export const RENEW_WINDOW_DAYS = 7;

export type FitnessPhase = 'loading' | 'ready' | 'busy' | 'failed';

export interface FitnessPlansViewProps {
  phase: FitnessPhase;
  status: FitnessStatus | null;
  message: string | null;
  method: PayMethod;
  /** `busy` 時在做什麼 */
  busyText?: string;
  onMethod: (m: PayMethod) => void;
  onBuy: (months: number) => void;
  onEnter: () => void;
  onRetry: () => void;
  onClose: () => void;
}

const PRIMARY = 'min-h-11 rounded-full bg-brand-forest px-5 text-sm font-bold text-white cursor-pointer disabled:cursor-default disabled:bg-brand-stone/60 disabled:text-brand-charcoal/80';

export function FitnessPlansView({ phase, status, message, method, busyText, onMethod, onBuy, onEnter, onRetry, onClose }: FitnessPlansViewProps) {
  const busy = phase === 'busy';
  const waiting = phase === 'loading' || busy;
  const priced = (status?.plans.length ?? 0) > 0;
  return (
    <div
      id="fitness-plans"
      role="dialog"
      aria-modal="true"
      aria-labelledby="fitness-plans-title"
      tabIndex={-1}
      className="max-h-[90dvh] w-full max-w-lg space-y-4 overflow-y-auto rounded-t-3xl bg-white p-5 pb-8 text-left shadow-xl outline-none sm:rounded-3xl sm:p-6"
    >
      <div className="flex items-start justify-between gap-3">
        <div className="space-y-1">
          <h2 id="fitness-plans-title" className="text-lg font-bold text-brand-forest">{C.title}</h2>
          <p className="text-xs leading-relaxed text-brand-charcoal/80">{C.about}</p>
        </div>
        <button type="button" onClick={onClose} aria-label={C.close} className="-mr-2 -mt-2 grid h-11 w-11 shrink-0 place-items-center rounded-full text-brand-charcoal cursor-pointer">
          <X size={18} aria-hidden="true" />
        </button>
      </div>

      {message && <p role="status" className="rounded-2xl bg-brand-cream p-3 text-sm leading-relaxed text-brand-charcoal">{message}</p>}
      {waiting && (
        <p role="status" className="flex items-center gap-2 text-sm text-brand-charcoal">
          <Loader2 size={16} aria-hidden="true" className="animate-spin" />
          {busy ? busyText ?? C.paying : C.loading}
        </p>
      )}
      {phase === 'failed' && <button type="button" onClick={onRetry} className={`${PRIMARY} w-full`}>{C.retry}</button>}

      {status && (phase === 'ready' || busy) && (
        <>
          {status.active && status.endsOn && (
            <div id="fitness-active" className="space-y-3 rounded-2xl bg-brand-sage/30 p-4">
              <p className="text-sm font-bold leading-relaxed text-brand-forest">
                {status.daysLeft !== null && status.daysLeft <= RENEW_WINDOW_DAYS ? C.endingSoon(status.endsOn) : C.activated(status.endsOn)}
              </p>
              <button type="button" disabled={busy} onClick={onEnter} className={`${PRIMARY} w-full`}>{C.enter}</button>
            </div>
          )}
          {!status.active && status.endsOn && <p id="fitness-ended" className="text-sm leading-relaxed text-brand-charcoal">{C.ended(status.endsOn)}</p>}

          {priced && status.payAvailable && status.alipay && <PayMethodPicker value={method} onChange={onMethod} />}

          <ul className="space-y-2.5">
            {(priced ? status.plans : [null]).map(p => {
              const payable = p !== null && status.payAvailable;
              return (
                <li key={p?.months ?? 'tbd'} className="flex items-center justify-between gap-3 rounded-2xl border border-brand-stone p-4">
                  <div className="min-w-0">
                    {p && <p className="text-sm font-bold text-brand-charcoal">{C.plan(p.months)}</p>}
                    <p className="text-lg font-bold tabular-nums text-brand-forest">{p ? C.yuan(p.priceFen) : C.priceTbd}</p>
                  </div>
                  <button type="button" disabled={!payable || busy} onClick={() => p && onBuy(p.months)} className={`${PRIMARY} shrink-0`}>
                    {!payable ? C.unavailable : status.endsOn ? C.buyMore : C.buy}
                    {p && <span className="sr-only"> {C.plan(p.months)}</span>}
                  </button>
                </li>
              );
            })}
          </ul>
        </>
      )}
    </div>
  );
}

const isLoggedIn = () => localStorage.getItem('senxinkang_token') !== null;

export default function FitnessPlans({ stay, onClose, onLogin }: { stay: boolean; onClose: () => void; onLogin: () => void }) {
  const [phase, setPhase] = useState<FitnessPhase>('loading');
  const [status, setStatus] = useState<FitnessStatus | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const [busyText, setBusyText] = useState<string | undefined>();
  const [method, setMethod] = useState<PayMethod>('wechat');
  const box = useRef<HTMLDivElement>(null);
  const alive = useRef(true);

  const enter = useCallback(async () => {
    try {
      const url = await fitnessEntryLink();
      // 同一個分頁：另開分頁會被手機瀏覽器擋掉。等的時候家長已經關掉視窗就不跳
      if (alive.current) location.href = url;
    } catch (err: any) {
      if (!alive.current) return;
      setMessage(err?.message || C.loadFailed);
      setPhase('ready');
    }
  }, []);

  /** 讀一次狀態；`auto` 時有效會員直接進去（剩不到一週的先停下來）。 */
  const load = useCallback(async (auto: boolean) => {
    setPhase('loading');
    try {
      const next = await loadFitnessStatus();
      if (!alive.current) return;
      if (next === 'unauthenticated') return onClose();
      if (next === null) {
        setMessage(C.loadFailed);
        return setPhase('failed');
      }
      setStatus(next);
      setMethod(defaultPayMethod(next.alipay));
      if (auto && next.active && (next.daysLeft ?? 0) > RENEW_WINDOW_DAYS) return void (await enter());
      setPhase('ready');
    } catch {
      if (!alive.current) return;
      setMessage(C.loadFailed);
      setPhase('failed');
    }
  }, [enter, onClose]);

  useEffect(() => {
    alive.current = true;
    void load(!stay);
    return () => { alive.current = false; };
  }, [load, stay]);

  useEffect(() => {
    const before = document.activeElement as HTMLElement | null;
    const overflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    box.current?.querySelector<HTMLElement>('#fitness-plans')?.focus();
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') return onClose();
      if (e.key !== 'Tab') return;
      // 焦點留在視窗裡
      const stops = [...(box.current?.querySelectorAll<HTMLElement>('button:not(:disabled), input') ?? [])];
      if (stops.length === 0) return;
      const [first, last] = [stops[0], stops[stops.length - 1]];
      const at = document.activeElement;
      if (e.shiftKey ? at === first || at?.id === 'fitness-plans' : at === last) {
        e.preventDefault();
        (e.shiftKey ? last : first).focus();
      }
    };
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('keydown', onKey);
      document.body.style.overflow = overflow;
      before?.focus?.();
    };
  }, [onClose]);

  const buy = async (months: number) => {
    if (!isLoggedIn()) return onLogin();
    setMessage(null);
    setBusyText(C.paying);
    setPhase('busy');
    // 在微信裡可能先跳去授權、再回到這一頁：先記著，回來接著打開
    if (isInWechat()) rememberFitness();
    try {
      const outcome = await startPayment({ scope: 'fitness', months }, rememberPayReturn, method);
      if (outcome.kind === 'redirecting') return;
      forgetFitness();
      if (!alive.current) return;
      if (outcome.kind === 'already') return void (await load(false));
      if (outcome.kind === 'jsapi') {
        if (outcome.result === 'cancel') setMessage(C.payCancelled);
        else {
          setBusyText(C.confirming);
          const paid = await waitFitnessPaid(outcome.outTradeNo);
          if (!alive.current) return;
          if (paid) return void (await load(false));
          setMessage(outcome.result === 'ok' ? C.confirmLater : C.payFailed);
        }
      } else {
        setMessage(outcome.reason || C.payFailed);
      }
      setPhase('ready');
    } catch (err: any) {
      forgetFitness();
      if (!alive.current) return;
      setMessage(err?.message || C.loadFailed);
      setPhase('ready');
    }
  };

  return (
    <div ref={box} className="fixed inset-0 z-[80] flex items-end justify-center bg-black/40 sm:items-center sm:p-4" onClick={e => { if (e.target === e.currentTarget && phase !== 'busy') onClose(); }}>
      <FitnessPlansView
        phase={phase}
        status={status}
        message={message}
        method={method}
        busyText={busyText}
        onMethod={setMethod}
        onBuy={buy}
        onEnter={() => { setMessage(null); setBusyText(C.loading); setPhase('busy'); void enter(); }}
        onRetry={() => { setMessage(null); void load(!stay); }}
        onClose={onClose}
      />
    </div>
  );
}

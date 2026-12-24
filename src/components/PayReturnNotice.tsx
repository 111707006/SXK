import { useCallback, useEffect, useRef, useState } from 'react';
import { Loader2 } from 'lucide-react';
import { authFetch } from '../utils/api';
import { clearPayReturn } from '../utils/payReturn';

/** 查幾次、隔多久：支付寶的通知可能比家長回到頁面慢一點。 */
const TRIES = 5;
const GAP_MS = 1500;

type State = 'login' | 'checking' | 'pending' | 'review' | 'other_account' | 'error';

const TEXT: Record<State, string> = {
  login: '登录后会自动确认刚才的付款结果。',
  checking: '正在确认付款结果…',
  pending: '还没有收到付款结果。已经付款的，请稍等一会儿再查一次，不要重复付款；没有付款的，关闭后可以重新选择。',
  review: '已收到付款，但与订单对不上，请联系客服核对，不要重复付款。',
  other_account: '这笔订单不属于现在登录的账号，请用付款时的账号登录。',
  error: '暂时查不到付款结果，请稍后再查一次，不要重复付款。',
};

/**
 * 從支付寶付完回來時浮在頁面上方的一條（`src/utils/payReturn.ts` 認出回來的單號才載入）。
 * 付了沒只聽伺服器的；確認成功就交給上層帶去買的那一樣東西。
 */
export default function PayReturnNotice({ order, loggedIn, onPaid, onClose }: {
  order: string;
  loggedIn: boolean;
  onPaid: (scope: 't2' | 't3' | 'plan' | 'fitness') => void;
  onClose: () => void;
}) {
  const [state, setState] = useState<State>(loggedIn ? 'checking' : 'login');
  const [round, setRound] = useState(0);
  const done = useRef({ onPaid, onClose });
  done.current = { onPaid, onClose };

  useEffect(() => {
    if (!loggedIn) { setState('login'); return; }
    let alive = true;
    (async () => {
      setState('checking');
      let last: State = 'pending';
      for (let i = 0; i < TRIES; i++) {
        if (i > 0) await new Promise(r => setTimeout(r, GAP_MS));
        if (!alive) return;
        const resp = await authFetch(`/api/payment/status?outTradeNo=${encodeURIComponent(order)}`).catch(() => null);
        const body = resp ? await resp.json().catch(() => null) : null;
        if (!alive) return;
        if (resp?.ok && body?.status === 'success') {
          clearPayReturn();
          done.current.onClose();
          done.current.onPaid(body.scope === 't2' || body.scope === 'plan' || body.scope === 'fitness' ? body.scope : 't3');
          return;
        }
        if (body?.review === true) { last = 'review'; break; }
        if (resp?.status === 404) { last = 'other_account'; break; }
        last = resp?.ok ? 'pending' : 'error';
      }
      if (alive) setState(last);
    })();
    return () => { alive = false; };
  }, [order, loggedIn, round]);

  const close = useCallback(() => { clearPayReturn(); onClose(); }, [onClose]);
  const canRetry = state === 'pending' || state === 'error';
  return (
    <div id="pay-return" role="status" className="fixed inset-x-3 top-3 z-[90] mx-auto max-w-md rounded-2xl border border-brand-stone bg-white p-4 text-left shadow-lg">
      <p className="flex items-start gap-2 text-sm font-bold leading-relaxed text-brand-forest">
        {state === 'checking' && <Loader2 size={16} className="mt-0.5 shrink-0 animate-spin" />}
        {TEXT[state]}
      </p>
      {state !== 'checking' && (
        <div className="mt-3 flex justify-end gap-2">
          <button type="button" onClick={close} className="min-h-10 rounded-full px-4 text-sm font-bold text-brand-charcoal/80 cursor-pointer">关闭</button>
          {canRetry && (
            <button type="button" onClick={() => setRound(n => n + 1)} className="min-h-10 rounded-full bg-brand-forest px-5 text-sm font-bold text-white cursor-pointer">再查一次</button>
          )}
        </div>
      )}
    </div>
  );
}

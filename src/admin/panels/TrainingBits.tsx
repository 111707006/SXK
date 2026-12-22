/**
 * 訓練狀態的小零件，「训练情况」總覽、家長列表、家長詳情共用（docs/specs/admin-training-status.md）。
 * 每一種狀態都有圖示與字，不只靠顏色分。
 */
import { AlarmClock, BellRing, CheckCircle2, CircleDashed, CircleOff, MinusCircle } from 'lucide-react';
import type { ReactNode } from 'react';
import { daysAgoLabel, trainingBadgeLabel, type TrainingBadge, type TrainingStatus } from '../trainingStatus';

const SKIN: Record<TrainingStatus, { icon: ReactNode; className: string }> = {
  silent: { icon: <BellRing size={11} aria-hidden />, className: 'border-red-200 bg-red-50 text-red-700' },
  not_started: { icon: <CircleDashed size={11} aria-hidden />, className: 'border-amber-200 bg-amber-50 text-amber-800' },
  practicing: { icon: <CheckCircle2 size={11} aria-hidden />, className: 'border-emerald-200 bg-emerald-50 text-emerald-800' },
  ended: { icon: <CircleOff size={11} aria-hidden />, className: 'border-stone-300 bg-stone-100 text-stone-700' },
  no_pass: { icon: <MinusCircle size={11} aria-hidden />, className: 'border-stone-300 bg-white text-stone-700' },
};

const PILL = 'inline-flex items-center gap-1 whitespace-nowrap rounded-lg border px-2 py-0.5 text-[11px] font-bold';

export function TrainingStatusPill({ state }: { state: TrainingBadge }) {
  const skin = SKIN[state.status];
  return (
    <span className={`${PILL} ${skin.className}`}>
      {skin.icon}
      {trainingBadgeLabel(state)}
    </span>
  );
}

export function ExpiringPill({ daysLeft }: { daysLeft: number | null }) {
  return (
    <span className={`${PILL} border-orange-300 bg-orange-50 text-orange-800`}>
      <AlarmClock size={11} aria-hidden />
      {daysLeftLabel(daysLeft)}
    </span>
  );
}

/** 「今天到期」「还剩 N 天」（含今天）。 */
export function daysLeftLabel(daysLeft: number | null): string {
  return daysLeft === null ? '—' : daysLeft <= 1 ? '今天到期' : `还剩 ${daysLeft} 天`;
}

/** 家長列表那一格：狀態，快到期再多一個；在練的補一句最近哪天打卡。從沒開通過也沒練過是「—」；伺服器這次沒帶（讀失敗）寫「读不到」，兩種不能混。 */
export function TrainingCell({ training }: { training: TrainingBadge | null | undefined }) {
  if (training === undefined) return <span className="text-brand-charcoal/60">读不到</span>;
  if (training === null) return <span className="text-brand-charcoal/40">—</span>;
  return (
    <span className="flex flex-wrap items-center gap-1">
      <TrainingStatusPill state={training} />
      {training.expiring && <ExpiringPill daysLeft={training.daysLeft} />}
      {training.status === 'practicing' && training.daysSinceCheckin !== null && (
        <span className="text-[11px] text-brand-charcoal/60">{daysAgoLabel(training.daysSinceCheckin)}打卡</span>
      )}
    </span>
  );
}

/** `2026-12-22` → `12/22`；不同年的寫全。 */
export function shortDate(date: string, today: string): string {
  return date.slice(0, 4) === today.slice(0, 4) ? `${Number(date.slice(5, 7))}/${Number(date.slice(8, 10))}` : date.replace(/-/g, '/');
}

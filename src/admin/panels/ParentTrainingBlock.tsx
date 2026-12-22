/**
 * 家長詳情裡的「训练情况」（docs/specs/admin-training-status.md）：打電話之前要知道的都在這一區 ——
 * 能練到哪天、這一週計劃的幾支練了哪幾支、最近 12 週哪幾天有打卡、孩子玩得怎麼樣。
 *
 * 自己打一支端點（`GET /parents/:id/training`），不併進詳情那一支：讀不到時只有這一區說讀不到，報告照看。
 * 判定與字都在 `trainingStatus.ts`，這裡只畫。
 */
import { useCallback, useState } from 'react';
import { Check } from 'lucide-react';
import { adminApi } from '../adminApi';
import type { AdminErrorView } from '../adminView';
import { CHECKIN_MOODS } from '../../t2/practice';
import { TRAINING_PAGE } from '../../t2/trainingCopy';
import { GRID_WEEKS, MOOD_LABEL, PASS_SOURCE_LABEL, RECENT_CHECKINS_MAX, daysAgoLabel, type TrainingDetail } from '../trainingStatus';
import { Button, ErrorNote, Spinner, useAsyncData } from '../ui';
import { ExpiringPill, TrainingStatusPill, daysLeftLabel, shortDate } from './TrainingBits';

const WEEKDAYS = ['一', '二', '三', '四', '五', '六', '日'];
/** 打卡紀錄先列幾筆，按「看全部」才展開。 */
const CHECKINS_SHOWN = 8;

export default function ParentTrainingBlock({ parentId, onError }: { parentId: number; onError: (view: AdminErrorView) => void }) {
  const load = useCallback(() => adminApi.parentTraining(parentId), [parentId]);
  const { data, loading, failure, reload } = useAsyncData(load, [parentId], onError);
  if (loading) return <Spinner label="读取训练情况…" />;
  if (failure || !data) return <ErrorNote message={failure ?? '读取训练情况失败。'} onRetry={reload} />;
  return <TrainingDetailView detail={data.training} />;
}

/** 這一位現在怎麼樣、下一步能做什麼。每一種狀態都有一句。 */
function headline(d: TrainingDetail): string {
  switch (d.status) {
    case 'silent':
      return `上次打卡是 ${shortDate(d.lastCheckinDate!, d.today)}，已经 ${d.daysSinceCheckin} 天没打卡。可以联络家长，问问是没时间练，还是练了没打卡。`;
    case 'practicing':
      return `${daysAgoLabel(d.daysSinceCheckin!)}打过卡${d.streak >= 2 ? `，连续 ${d.streak} 天` : ''}。`;
    case 'not_started':
      if (d.startsOn !== null && d.startsOn > d.today) return `使用权从 ${shortDate(d.startsOn, d.today)} 开始。`;
      return `${d.startsOn === null ? '还没打过卡' : `${shortDate(d.startsOn, d.today)} 开通，到现在还没打过卡`}。${
        d.plan ? '家长打开过训练计划。' : `家长还没打开过训练计划，可能不知道从哪里进去（家长端导览列「${TRAINING_PAGE.navLabel}」）。`
      }${d.totalSessions > 0 ? `之前的使用权期间打过 ${d.totalSessions} 次卡。` : ''}`;
    case 'ended':
      return d.totalSessions === 0
        ? `使用权 ${shortDate(d.endsOn!, d.today)} 到期，期间没有打过卡。`
        : `使用权 ${shortDate(d.endsOn!, d.today)} 到期。到期之前一共打过 ${d.totalSessions} 次卡。`;
    case 'no_pass':
      return d.totalSessions === 0
        ? '这位家长没有开通过家庭训练：没有付款、没用过兑换码、也没有代填开通。'
        : `现在没有使用权。以前免费期间打过 ${d.totalSessions} 次卡。`;
  }
}

export function TrainingDetailView({ detail: d }: { detail: TrainingDetail }) {
  const active = d.status !== 'ended' && d.status !== 'no_pass';
  const hasHistory = d.totalSessions > 0;
  return (
    <div className="space-y-4 rounded-2xl border border-brand-stone bg-brand-cream/30 p-3 sm:p-4">
      <div>
        <div className="flex flex-wrap items-center gap-1.5">
          <TrainingStatusPill state={d} />
          {d.expiring && <ExpiringPill daysLeft={d.daysLeft} />}
          {d.freeAccess && <span className="text-[11px] font-bold text-brand-moss">免费期间</span>}
        </div>
        <p className="mt-1.5 text-xs leading-relaxed text-brand-charcoal/80">{headline(d)}</p>
      </div>

      {(active || hasHistory) && (
        <dl className="grid grid-cols-2 gap-2 sm:grid-cols-4">
          <Figure label="还能练几天" value={d.daysLeft === null ? (d.freeAccess ? '不限' : '0 天') : `${d.daysLeft} 天`} note={d.daysLeft === null ? undefined : `到 ${shortDate(d.endsOn!, d.today)}`} />
          <Figure label="训练计划" value={planValue(d)} note={planNote(d)} />
          <Figure
            label="本周打卡"
            value={`${d.week.sessions} 次`}
            note={d.week.activities.length > 0 ? `计划 ${d.week.activities.length} 支，练过 ${d.week.activities.filter(a => a.times > 0).length} 支` : undefined}
          />
          <Figure label="累计打卡" value={`${d.totalSessions} 次`} note={d.lastCheckinDate ? `上次 ${shortDate(d.lastCheckinDate, d.today)}` : '还没打过卡'} />
        </dl>
      )}

      {active && <WeekPlan d={d} />}
      {hasHistory && <CheckinGrid d={d} />}
      {hasHistory && <Moods d={d} />}
      {hasHistory && <Checkins d={d} />}
      <Passes d={d} />
      {active && (
        <Sub title="练习提醒">
          <p className="text-xs leading-relaxed text-brand-charcoal/80">
            {d.reminder
              ? `每周${d.reminder.days.map(x => WEEKDAYS[x]).join('、')} ${d.reminder.time}（由家长自己手机的日历提醒，系统不会发讯息）`
              : '家长没有设提醒。'}
          </p>
        </Sub>
      )}
    </div>
  );
}

function planValue(d: TrainingDetail): string {
  if (d.plan === null) return d.status === 'ended' || d.status === 'no_pass' ? '已停' : '还没打开';
  return d.plan.weekIndex > d.plan.totalWeeks ? `已满 ${d.plan.totalWeeks} 周` : `第 ${d.plan.weekIndex}／${d.plan.totalWeeks} 周`;
}

function planNote(d: TrainingDetail): string | undefined {
  if (d.plan === null) return undefined;
  return d.plan.weekIndex > d.plan.totalWeeks ? '家长还没打开下一期' : `第 ${d.plan.periodNo} 期，${shortDate(d.plan.firstWeekStart, d.today)} 开始`;
}

function Figure({ label, value, note }: { label: string; value: string; note?: string }) {
  return (
    <div className="rounded-xl border border-brand-stone bg-white px-3 py-2">
      <dt className="text-[11px] text-brand-charcoal/60">{label}</dt>
      <dd className="mt-0.5 text-sm font-bold text-brand-forest">{value}</dd>
      {note && <dd className="text-[11px] leading-snug text-brand-charcoal/60">{note}</dd>}
    </div>
  );
}

function Sub({ title, note, children }: { title: string; note?: string; children: React.ReactNode }) {
  return (
    <div>
      <h5 className="mb-1.5 flex flex-wrap items-baseline gap-x-2 text-[11px] font-bold text-brand-forest">
        {title}
        {note && <span className="font-normal text-brand-charcoal/60">{note}</span>}
      </h5>
      {children}
    </div>
  );
}

function WeekPlan({ d }: { d: TrainingDetail }) {
  const range = `${shortDate(d.week.weekStart, d.today)}–${shortDate(d.week.weekEnd, d.today)}`;
  const note = d.week.planState === 'scheduled' ? `${range}，家长这周还没打开计划，下面是这周排好的` : range;
  return (
    <Sub title="本周计划" note={note}>
      {d.week.activities.length === 0 ? (
        <p className="text-xs text-brand-charcoal/60">{d.plan === null ? '家长打开训练计划之后，这里会列出每周排的活动。' : '这一周没有排好的活动。'}</p>
      ) : (
        <ul className="divide-y divide-brand-stone/60 rounded-xl border border-brand-stone bg-white">
          {d.week.activities.map(a => (
            <ActivityLine key={a.activityId} title={a.title} note={a.dimension} times={a.times} />
          ))}
          {d.week.others.map(a => (
            <ActivityLine key={a.activityId} title={a.title} note="计划外" times={a.times} />
          ))}
        </ul>
      )}
      {d.week.activities.length === 0 && d.week.others.length > 0 && (
        <p className="mt-1 text-xs text-brand-charcoal/80">本周练过：{d.week.others.map(a => `${a.title}（${a.times} 次）`).join('、')}</p>
      )}
    </Sub>
  );
}

function ActivityLine({ title, note, times }: { title: string; note: string; times: number }) {
  return (
    <li className="flex items-center justify-between gap-3 px-3 py-2 text-xs">
      <span className="min-w-0">
        <span className="font-bold text-brand-charcoal">{title}</span>
        <span className="ml-1.5 text-[11px] text-brand-charcoal/60">{note}</span>
      </span>
      {times > 0 ? (
        <span className="inline-flex shrink-0 items-center gap-1 font-bold text-emerald-800">
          <Check size={12} aria-hidden />
          练过 {times} 次
        </span>
      ) : (
        <span className="shrink-0 text-brand-charcoal/60">还没练</span>
      )}
    </li>
  );
}

/** 最近 12 週：一列一個星期幾、一欄一週。格子裡寫次數，沒練的是空格，還沒到的日子不畫框。 */
function CheckinGrid({ d }: { d: TrainingDetail }) {
  return (
    <Sub title={`最近 ${GRID_WEEKS} 周打卡`} note={`有打卡的 ${d.recent.days} 天，共 ${d.recent.sessions} 次；格子里的数字是那天打了几次`}>
      {/* 十二週一定塞得進手機寬度（格子跟著縮）：能橫捲的話，最右邊、最要緊的這幾週會藏在外面。 */}
        <table className="w-full max-w-[26rem] table-fixed border-separate border-spacing-0.5 text-center text-[11px]">
          <thead>
            <tr>
              <th className="w-5"><span className="sr-only">星期</span></th>
              {d.grid.map((w, i) => (
                <th key={w.weekStart} scope="col" className="overflow-visible whitespace-nowrap font-normal tabular-nums text-brand-charcoal/60">
                  {/* 十二個日期擠不下，隔一週寫一個；讀屏照樣唸得到。 */}
                  <span className={i % 2 === GRID_WEEKS % 2 ? 'sr-only' : ''}>{`${Number(w.weekStart.slice(5, 7))}/${Number(w.weekStart.slice(8, 10))}`}</span>
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {WEEKDAYS.map((label, day) => (
              <tr key={label}>
                <th scope="row" className="pr-1 text-right font-normal text-brand-charcoal/60">{label}</th>
                {d.grid.map(w => {
                  const n = w.days[day];
                  return (
                    <td key={w.weekStart} className="p-0">
                      <span
                        className={`flex h-6 items-center justify-center rounded-md tabular-nums ${
                          n === null ? '' : n === 0 ? 'border border-brand-stone bg-white' : 'bg-brand-forest font-bold text-white'
                        }`}
                      >
                        {n ? n : <span className="sr-only">{n === 0 ? '没有打卡' : '还没到'}</span>}
                      </span>
                    </td>
                  );
                })}
              </tr>
            ))}
          </tbody>
        </table>
    </Sub>
  );
}

function Moods({ d }: { d: TrainingDetail }) {
  return (
    <Sub title="孩子玩得怎样" note={`最近 ${GRID_WEEKS} 周，家长打卡时自己选的`}>
      {d.recent.sessions === 0 ? (
        <p className="text-xs text-brand-charcoal/60">最近 {GRID_WEEKS} 周没有打卡。</p>
      ) : (
        <p className="flex flex-wrap gap-x-4 gap-y-1 text-xs text-brand-charcoal/80">
          {CHECKIN_MOODS.map(m => (
            <span key={m}>
              {MOOD_LABEL[m]} <b className="tabular-nums text-brand-forest">{d.recent.moods[m]}</b> 次
            </span>
          ))}
          {d.recent.noMood > 0 && <span className="text-brand-charcoal/60">没选 {d.recent.noMood} 次</span>}
        </p>
      )}
    </Sub>
  );
}

function Checkins({ d }: { d: TrainingDetail }) {
  const [all, setAll] = useState(false);
  const rows = all ? d.checkins : d.checkins.slice(0, CHECKINS_SHOWN);
  return (
    <Sub title="打卡纪录" note={d.totalSessions > RECENT_CHECKINS_MAX ? `最近 ${RECENT_CHECKINS_MAX} 笔（一共 ${d.totalSessions} 笔）` : undefined}>
      {d.previousChild && (
        <p className="mb-1.5 text-[11px] leading-relaxed text-amber-900">
          这个帐号在 {shortDate(d.previousChild.since, d.today)} 重新建过孩子档案，之前的 {d.previousChild.sessions} 次打卡是上一份档案的。
        </p>
      )}
      <ul className="divide-y divide-brand-stone/60 rounded-xl border border-brand-stone bg-white">
        {rows.map(c => (
          <li key={c.id} className="px-3 py-2 text-xs">
            <div className="flex items-baseline justify-between gap-3">
              <span className="min-w-0">
                <span className="mr-2 inline-block tabular-nums text-brand-charcoal/60">{shortDate(c.date, d.today)}</span>
                <span className="font-bold text-brand-charcoal">{c.title}</span>
              </span>
              <span className={`shrink-0 ${c.mood === 'reluctant' ? 'font-bold text-amber-800' : c.mood ? 'text-brand-charcoal/80' : 'text-brand-charcoal/50'}`}>
                {c.mood ? MOOD_LABEL[c.mood] : '没选心情'}
              </span>
            </div>
            {c.progress.texts.map(t => (
              <p key={t} className="mt-0.5 text-[11px] leading-relaxed text-brand-charcoal/70">看到的进步：{t}</p>
            ))}
            {c.progress.unmatched > 0 && (
              <p className="mt-0.5 text-[11px] leading-relaxed text-brand-charcoal/60">
                {c.progress.texts.length > 0 ? '另外勾了' : '家长勾了'} {c.progress.unmatched} 项进步（活动内容后来更新过，对不到当时那一句）
              </p>
            )}
          </li>
        ))}
      </ul>
      {d.checkins.length > CHECKINS_SHOWN && (
        <Button variant="ghost" className="mt-2" onClick={() => setAll(v => !v)} aria-expanded={all}>
          {all ? '收起' : `看全部 ${d.checkins.length} 笔`}
        </Button>
      )}
    </Sub>
  );
}

function Passes({ d }: { d: TrainingDetail }) {
  if (d.passes.length === 0) {
    return d.freeAccess || d.totalSessions > 0 ? (
      <Sub title="使用权">
        <p className="text-xs leading-relaxed text-brand-charcoal/80">
          {d.freeAccess ? '没有买过或兑换过。现在是免费期间，登录就能练。' : '没有买过或兑换过。'}
        </p>
      </Sub>
    ) : null;
  }
  return (
    <Sub title="使用权" note={d.daysLeft !== null ? daysLeftLabel(d.daysLeft) : undefined}>
      <ul className="space-y-1 text-xs text-brand-charcoal/80">
        {d.passes.map((p, i) => (
          <li key={`${p.startsOn}-${i}`} className="flex flex-wrap gap-x-2">
            <span className="tabular-nums">{shortDate(p.startsOn, d.today)} – {shortDate(p.endsOn, d.today)}</span>
            <span>{p.months} 个月</span>
            <span>{PASS_SOURCE_LABEL[p.source]}</span>
            <span className="text-brand-charcoal/60">{p.endsOn < d.today ? '已到期' : p.startsOn > d.today ? '还没开始' : '使用中'}</span>
          </li>
        ))}
      </ul>
    </Sub>
  );
}


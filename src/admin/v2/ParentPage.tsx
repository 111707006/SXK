/**
 * 新版後台的家長詳情（使用者 2026-12-25：「變成按鈕式的，點哪個就彈出哪個」）：一頁幾顆大按鈕，每顆先寫一句現況，點了彈出那一塊。
 * 刪除收在「⋯」裡，按一次確認就刪、不用打字（ADR-0006 的 2026-12-25 補記）；確認框照舊列出會刪掉什麼。
 */
import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react';
import { ArrowLeft, ChevronRight, MoreHorizontal, Printer, Trash2 } from 'lucide-react';
import { adminApi, type AdminParentDetail } from '../adminApi';
import { formatDateTime, genderLabel, type AdminErrorView } from '../adminView';
import { relationLabel } from '../../serviceRelations/adminView';
import { formatAge } from '../../utils/dateUtils';
import { BookingsSection, ContactSection, DeepReport, DeleteParentModal, ParentReports } from '../panels/ParentsPanel';
import ParentTrainingBlock from '../panels/ParentTrainingBlock';
import ServiceRelationBlock from '../panels/ServiceRelationBlock';
import { ErrorNote, LinkButton, Spinner, useAsyncData } from '../ui';
import { trainingBadgeLabel, type TrainingBadge } from '../trainingStatus';
import { daysLeftLabel } from '../panels/TrainingBits';
import AdminDialog from './AdminDialog';
import { dayLabel, flagSummary } from './parentList';
import type { ParentPart } from './parentRoute';

export interface ParentPageProps {
  id: number;
  part: ParentPart | null;
  onOpenPart: (part: ParentPart) => void;
  onClosePart: () => void;
  onBack: () => void;
  /** 他不在了：刪掉，或改派之後不在這個視野。`notice` 由外面顯示。 */
  onGone: (notice: string) => void;
  /** 改過東西，列表要重讀。 */
  onDirty: () => void;
  onError: (view: AdminErrorView) => void;
  readOnly: boolean;
  serviceRelations: boolean;
  canRemoveRelation: boolean;
  showTraining: boolean;
  /** 「全部单位」才給：沒有「由谁服务」那一塊的系統，在名字下面寫出單位。 */
  unitName?: (companyId: number | null) => string;
}

interface Tile {
  part: ParentPart;
  title: string;
  /** 一句現況；null ＝ 還沒有東西可看，按鈕不能按。 */
  line: string | null;
  empty: string;
  body: () => ReactNode;
  wide?: boolean;
}

export default function ParentPage(props: ParentPageProps) {
  const { id, part, onOpenPart, onClosePart, onBack, onGone, onDirty, onError, readOnly, serviceRelations, canRemoveRelation, showTraining, unitName } = props;
  const load = useCallback(() => adminApi.parent(id), [id]);
  const { data, loading, failure, reload } = useAsyncData(load, [id], onError);
  const parent = data?.parent;
  const [deleting, setDeleting] = useState(false);

  // 改派之後他可能已經不在這個視野。等那個彈窗關掉再確認，才看得到「已改好」；不在了就帶回列表並說一句。
  const reassigned = useRef(false);
  useEffect(() => {
    if (part !== null || !reassigned.current) return;
    reassigned.current = false;
    let cancelled = false;
    adminApi.parent(id).then(
      () => { if (!cancelled) reload(); },
      () => { if (!cancelled) onGone('已改派。这位家长现在不在这个视野里，所以列表上看不到他了。'); },
    );
    return () => { cancelled = true; };
  }, [part, id, reload, onGone]);

  const back = (
    <button type="button" onClick={onBack} className="mb-2 inline-flex min-h-11 items-center gap-1.5 rounded-lg pr-3 text-xs text-brand-charcoal/80 outline-none hover:text-brand-forest focus-visible:ring-2 focus-visible:ring-brand-forest">
      <ArrowLeft size={16} aria-hidden />
      返回
    </button>
  );
  if (!parent) return <>{back}{loading ? <Spinner /> : <ErrorNote message={failure ?? '找不到该家长。'} onRetry={reload} />}</>;

  const tiles = tilesOf(parent, { showTraining, serviceRelations });
  const open = tiles.find(t => t.part === part && t.line !== null);

  function tilesOf(p: AdminParentDetail, on: { showTraining: boolean; serviceRelations: boolean }): Tile[] {
    const now = formatDateTime(new Date().toISOString());
    const summary = flagSummary(p);
    return [
      {
        part: 't1',
        title: '综合发展评估',
        line: summary && `${summary} · ${dayLabel(formatDateTime(p.screenedAt), now)}`,
        empty: '还没筛查',
        wide: true,
        body: () => <ParentReports parent={p} withDeep={false} />,
      },
      // 沒有深度評估的系統（篩查系統）伺服器不回這一欄：不擺。
      ...(p.t2Report !== undefined
        ? [{
            part: 't2' as const,
            title: '深度评估',
            line: p.t2Report && `报告 · ${dayLabel(formatDateTime(p.t2Report.createdAt), now)}`,
            empty: '还没生成报告',
            wide: true,
            body: () => <DeepReport parent={p} />,
          }]
        : []),
      ...(on.showTraining
        ? [{
            part: 'training' as const,
            title: '居家训练',
            line: p.training === null ? null : p.training === undefined ? '点开看' : trainingLine(p.training),
            empty: '没开通过，也没打过卡',
            wide: true,
            body: () => <ParentTrainingBlock parentId={id} onError={onError} />,
          }]
        : []),
      {
        part: 'contact',
        title: '联系与预约',
        line: [p.phone ?? p.email ?? '没有手机号', p.bookings.length > 0 && `${p.bookings.length} 笔预约`].filter(Boolean).join(' · '),
        empty: '',
        body: () => <><ContactSection parent={p} /><BookingsSection parent={p} /></>,
      },
      ...(on.serviceRelations
        ? [{
            part: 'service' as const,
            title: '由谁服务',
            line: relationLabel(p.service ?? null),
            empty: '',
            body: () => (
              <ServiceRelationBlock
                parentId={id}
                service={p.service ?? null}
                canEdit={!readOnly}
                canRemove={canRemoveRelation}
                onChanged={() => { reassigned.current = true; onDirty(); }}
                onError={onError}
              />
            ),
          }]
        : []),
    ];
  }

  return (
    <>
      {back}
      <div className="mb-5 flex flex-wrap items-center gap-x-4 gap-y-2">
        <div className="min-w-0">
          <h1 className="text-[22px] font-bold leading-tight text-brand-forest">{parent.childName ?? '未填姓名'}</h1>
          <p className="mt-1 text-xs text-brand-charcoal/80">
            {parent.childAgeMonth === null ? '月龄未填' : formatAge(parent.childAgeMonth)} · {genderLabel(parent.childGender)} · {formatDateTime(parent.registeredAt).slice(0, 10)} 注册{unitName && !serviceRelations && ` · ${unitName(parent.companyId)}`}
          </p>
        </div>
        {!readOnly && (
          <div className="ml-auto flex items-center gap-2">
            {/* 連結而不是 window.open：腳本開的視窗會被擋掉，看起來像按了沒反應。 */}
            <LinkButton href={`/admin/parents/${id}/print`} target="_blank" rel="noopener" className="min-h-11">
              <Printer size={15} aria-hidden />
              打印报告
            </LinkButton>
            <MoreMenu onDelete={() => setDeleting(true)} />
          </div>
        )}
      </div>

      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
        {tiles.map(t => (
          <button
            key={t.part}
            type="button"
            disabled={t.line === null}
            aria-haspopup="dialog"
            onClick={() => onOpenPart(t.part)}
            className="flex min-h-24 items-center gap-3 rounded-xl border border-brand-stone bg-white px-5 py-4 text-left outline-none transition-colors enabled:hover:border-brand-moss enabled:hover:bg-brand-sage focus-visible:ring-2 focus-visible:ring-brand-forest disabled:bg-transparent"
          >
            <span className="min-w-0 flex-1">
              <span className={`block text-base font-bold ${t.line === null ? 'text-brand-charcoal/80' : 'text-brand-forest'}`}>{t.title}</span>
              <span className="mt-1 block break-words text-xs text-brand-charcoal/80">{t.line ?? t.empty}</span>
            </span>
            {t.line !== null && <ChevronRight size={18} aria-hidden className="shrink-0 text-brand-charcoal/80" />}
          </button>
        ))}
      </div>

      {open && <AdminDialog key={open.part} title={open.title} wide={open.wide} onClose={onClosePart}>{open.body()}</AdminDialog>}
      {deleting && (
        <DeleteParentModal
          parent={parent}
          typedConfirm={false}
          onCancel={() => setDeleting(false)}
          onDeleted={() => { onDirty(); onGone(`已删除「${parent.childName ?? '未填姓名'}」的家长资料。`); }}
          onError={onError}
        />
      )}
    </>
  );
}

const trainingLine = (t: TrainingBadge) => [trainingBadgeLabel(t), t.daysLeft !== null && t.status !== 'ended' && daysLeftLabel(t.daysLeft)].filter(Boolean).join(' · ');

/** 「⋯」：少用、救不回來的事。Esc 或點外面收起來。 */
function MoreMenu({ onDelete }: { onDelete: () => void }) {
  const [open, setOpen] = useState(false);
  const box = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const outside = (e: PointerEvent) => { if (!box.current?.contains(e.target as Node)) setOpen(false); };
    const esc = (e: KeyboardEvent) => { if (e.key === 'Escape') setOpen(false); };
    document.addEventListener('pointerdown', outside);
    document.addEventListener('keydown', esc);
    return () => {
      document.removeEventListener('pointerdown', outside);
      document.removeEventListener('keydown', esc);
    };
  }, [open]);
  return (
    <div ref={box} className="relative">
      <button type="button" onClick={() => setOpen(!open)} aria-label="更多动作" aria-expanded={open} className="grid size-11 place-items-center rounded-xl border border-brand-stone bg-white text-brand-charcoal outline-none hover:bg-brand-cream focus-visible:ring-2 focus-visible:ring-brand-forest">
        <MoreHorizontal size={18} aria-hidden />
      </button>
      {open && (
        <div className="absolute right-0 top-12 z-20 min-w-44 rounded-xl border border-brand-stone bg-white p-1.5 shadow-lg">
          <button type="button" onClick={() => { setOpen(false); onDelete(); }} className="flex min-h-11 w-full items-center gap-2 rounded-lg px-3 text-left text-xs text-red-700 outline-none hover:bg-red-50 focus-visible:ring-2 focus-visible:ring-red-300">
            <Trash2 size={15} aria-hidden />
            删除家长资料
          </button>
        </div>
      )}
    </div>
  );
}

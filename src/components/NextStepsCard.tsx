import { ChevronRight, Compass } from 'lucide-react';
import { useFitnessEntry } from '../fitness/entry';
import type { T2FindingsV3 } from '../t2/findingsV3';
import type { NextSteps } from '../t2/nextSteps';
import {
  NEXT_STEP_BLURB,
  NEXT_STEP_OPTIONS,
  NEXT_STEP_RECOMMENDED,
  NEXT_STEP_SOON,
  NEXT_STEP_TO_FORMS,
  NEXT_STEPS_TITLE,
  nextStepFacts,
  recommendedOption,
  type NextStepOption,
} from '../t2/nextStepsCopy';

interface NextStepsCardProps {
  next: NextSteps;
  dimensions: T2FindingsV3['dimensions'];
  onOpenTraining?: () => void;
  onBookConsult?: () => void;
  /** 回問卷清單（結果是「先補齊」時才用到）。 */
  onOpenForms?: () => void;
}

/**
 * 深度評估報告最後的大框（docs/specs/client-changes-2026-12-25-four-items.md 第 2 節）。
 * 只畫快照裡存好的結果，不算；句子都在 `nextStepsCopy.ts`。三顆都是按鈕，所以只在家長端畫
 * （後台、列印不給動作，`T2ReportV3` 整塊不出；後台另有一行結果與原因）。
 */
export default function NextStepsCard({ next, dimensions, onOpenTraining, onBookConsult, onOpenForms }: NextStepsCardProps) {
  const fitness = useFitnessEntry();
  const options = NEXT_STEP_OPTIONS.filter(o => o.id !== 'fitness' || fitness.state !== 'hidden');
  const recommended = recommendedOption(next.result, fitness.state === 'open');
  const onSelect: Record<NextStepOption, (() => void) | undefined> = {
    training: onOpenTraining,
    consult: onBookConsult,
    fitness: fitness.state === 'open' ? fitness.open : undefined,
  };

  return (
    <section id="t2v3-next-steps" data-result={next.result} className="print:hidden rounded-3xl border border-brand-stone/60 bg-brand-cream/25 p-4 sm:p-6 space-y-4">
      <h3 className="text-base font-extrabold text-brand-forest flex items-center gap-1.5">
        <Compass size={17} />
        {NEXT_STEPS_TITLE}
      </h3>
      <div className="space-y-1.5">
        {nextStepFacts(next, dimensions).map(line => (
          <p key={line} className="text-sm text-brand-charcoal leading-relaxed">{line}</p>
        ))}
      </div>
      {next.result === 'complete' && onOpenForms && (
        <button
          type="button"
          id="t2v3-next-forms"
          onClick={onOpenForms}
          className="inline-flex min-h-[44px] items-center gap-1 rounded-xl bg-brand-forest px-5 py-2.5 text-sm font-bold text-white transition hover:opacity-90 active:scale-[0.98] cursor-pointer"
        >
          {NEXT_STEP_TO_FORMS}
          <ChevronRight size={15} aria-hidden="true" />
        </button>
      )}
      <ul className={`grid grid-cols-1 gap-3 ${options.length === 3 ? 'md:grid-cols-3' : 'md:grid-cols-2'}`}>
        {options.map(({ id, name }) => {
          const go = onSelect[id];
          const on = id === recommended;
          const look = !go
            ? 'border-brand-stone/60 bg-brand-cream/40 text-brand-charcoal/80 cursor-not-allowed'
            : on
              ? 'border-transparent bg-brand-forest text-white hover:opacity-90 active:scale-[0.99] cursor-pointer'
              : 'border-brand-stone/60 bg-white text-brand-forest hover:border-brand-moss active:scale-[0.99] cursor-pointer';
          return (
            <li key={id} className="flex">
              <button
                type="button"
                id={`t2v3-next-${id}`}
                disabled={!go}
                onClick={go}
                className={`flex min-h-[64px] w-full flex-col justify-center gap-1 rounded-2xl border px-4 py-3 text-left transition ${look}`}
              >
                <span className="flex w-full flex-wrap items-center gap-x-2 gap-y-1">
                  <span className="text-sm font-extrabold">{name}</span>
                  {on && <span className="rounded-full bg-white px-2 py-0.5 text-xs font-bold text-brand-forest">{NEXT_STEP_RECOMMENDED}</span>}
                  {go
                    ? <ChevronRight size={16} aria-hidden="true" className="ml-auto shrink-0" />
                    : id === 'fitness' && <span className="ml-auto shrink-0 text-xs font-bold">{NEXT_STEP_SOON}</span>}
                </span>
                {NEXT_STEP_BLURB[id] && <span className="text-xs leading-relaxed">{NEXT_STEP_BLURB[id]}</span>}
              </button>
            </li>
          );
        })}
      </ul>
    </section>
  );
}

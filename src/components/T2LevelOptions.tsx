import { Check } from 'lucide-react';
import type { KitV3Option } from '../t2/kitv3/types';

/**
 * T2 v3 作答：選項很多（超過四個）而且每個都帶說明的那一種，直向一行一個（客戶 2026-12-24）。
 * 現在只有生活自理功能量表的七級（`usesLevelRows` 對每一支題庫的結果釘在 `test/t2LevelOptions.test.ts`）。
 *
 * 只管長相：題庫與計分值不動，點下去送出的就是題庫那個選項的 `value`。
 */

/**
 * 縮短後的說明：工具代碼 → 選項的值 → 畫面上的字。題庫是腳本抽自客戶檔案、不能手改，所以縮短的字放在這裡；
 * 查不到就用題庫原本的說明。縮短只刪重複的話，不改意思（標題已經說過的不再說一次）。
 */
export const SHORT_HINTS: Readonly<Record<string, Readonly<Record<string, string>>>> = {
  'SXK-ADL': {
    7: '时间和安全都没问题，不用有人在旁',
    6: '要用辅具、改环境，或比同龄明显久',
    5: '大人看着、用说的提醒，但不动手',
    4: '大人动手帮开头或收尾，中间自己做',
    3: '大人和孩子都出力',
    2: '孩子只做其中一两步',
    1: '孩子几乎没有参与',
  },
};

export function shortHint(code: string, option: KitV3Option): string | undefined {
  return SHORT_HINTS[code]?.[String(option.value)] ?? option.hint;
}

/** 要不要一行一個：超過四個選項，而且每一個都有說明。 */
export function usesLevelRows(options: readonly KitV3Option[]): boolean {
  return options.length > 4 && options.every(o => !!o.hint);
}

export default function T2LevelOptions({ code, itemKey, options, chosen, ledo, disabled, onChoose }: {
  code: string;
  itemKey: string;
  options: readonly KitV3Option[];
  /** 這一題選了哪個值；還沒答是 `undefined`。 */
  chosen: number | null | undefined;
  ledo: boolean;
  disabled: boolean;
  onChoose: (value: number | null) => void;
}) {
  return (
    <div className="grid grid-cols-1 gap-2 sm:pl-8" data-testid="t2v3-level-options">
      {options.map(opt => {
        const on = chosen === opt.value;
        return (
          <button
            key={String(opt.value)}
            type="button"
            id={`t2v3-opt-${itemKey}-${opt.value ?? 'na'}`}
            aria-pressed={on}
            disabled={disabled}
            onClick={() => onChoose(opt.value)}
            className={`flex min-h-[56px] w-full items-center gap-3 rounded-[18px] border-[1.5px] px-3 py-2 text-left transition cursor-pointer ${
              on
                ? ledo ? 'border-ledo-accent bg-ledo-accent text-white shadow-md' : 'border-brand-moss bg-brand-sage text-brand-forest shadow-md'
                : ledo ? 'border-ledo-line bg-white text-ledo-ink' : 'border-brand-stone/40 bg-white text-brand-forest'
            }`}
          >
            <span className={`grid h-8 w-8 shrink-0 place-items-center rounded-full text-sm font-black tabular-nums ${
              on ? (ledo ? 'bg-white text-ledo-accent' : 'bg-brand-moss text-white') : ledo ? 'bg-ledo-field text-ledo-ink-2' : 'bg-brand-cream text-brand-charcoal'
            }`}>
              {opt.value}
            </span>
            <span className="min-w-0 flex-1">
              <span className="flex items-center justify-between gap-2 text-sm font-bold leading-snug sm:text-base">
                {opt.label}
                {/* 勾放在標題那一行：說明那一行不會因為選了就變窄、折行 */}
                {on && <Check size={18} strokeWidth={3} aria-hidden="true" className="shrink-0" />}
              </span>
              <span className={`mt-0.5 block text-xs font-normal leading-snug ${on ? '' : ledo ? 'text-ledo-ink-2' : 'text-brand-charcoal/80'}`}>{shortHint(code, opt)}</span>
            </span>
          </button>
        );
      })}
    </div>
  );
}

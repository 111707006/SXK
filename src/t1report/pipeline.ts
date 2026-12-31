/**
 * 「呼叫模型 → 驗證 → 補」的共用流程（中文 `report.ts`、英文 `en.ts` 各帶自己的提示、模板、驗證器）。
 *
 * 使用者 2026-12-31：T1 報告要等約 30 秒，而且約一半整份退模板（多半只錯一處）。兩件事各一個開關，都關著時與以前一樣：
 * - `salvage`（`T1_REPORT_SALVAGE`）：驗證沒過時，只把沒過的那一段換成模板的同一段，過的留著。
 *   規則一條都沒放鬆：每一段都是放進「模板那一份」裡用**同一支驗證器**單獨驗，最後整份再驗一次，還是不過就整份退模板。
 * - `split`（`T1_REPORT_SPLIT`）：結論與下一步一段、兩個建議清單一段、各方面說明每 `NOTES_PER_CALL` 個一段，同時叫模型再合起來。
 *   哪個方面是紅、黃由系統算好，每一段拿到的是同一份，不讓模型各自判斷。
 */
import { ALL_ENGINES_FAILED, templateEngineLabel, type ProseEngine } from '../t2/report/generate';

/** 拆開叫時，提示只要哪一部分：`'summary'`＝結論與下一步；`'lists'`＝兩個建議清單；陣列＝這幾個方面的說明。不帶＝整份。 */
export type T1PromptPart = 'summary' | 'lists' | ReadonlyArray<string>;

const PART_FIELDS = { summary: ['summary', 'nextSteps'], lists: ['rehabSuggestions', 'homeGuidance'] } as const;

/** 一次叫模型最多寫幾個方面的說明。 */
export const NOTES_PER_CALL = 3;

/** 拆開叫又會補的時候：第一段回來之後，其他段最多再等這麼久，沒回來的就用模板那幾段，不讓一段拖住整份。 */
export const STRAGGLER_MS = 20_000;

export interface T1PipelineSwitches {
  salvage?: boolean;
  split?: boolean;
}

type Validation<R> = { ok: true; report: R } | { ok: false; errors: string[] };
type ModelOutput = Record<string, unknown>;
type Note = { dimensionId: string; note: string };

export interface T1Pipeline<R> {
  prompt: (part?: T1PromptPart) => { system: string; user: string };
  validate: (value: unknown) => Validation<R>;
  template: () => R;
  asModelOutput: (report: R) => ModelOutput;
  /** 被標記的方面，照報告的順序。 */
  flaggedIds: ReadonlyArray<string>;
  listCount: { min: number; max: number };
}

export interface T1Outcome<R> {
  report: R;
  isAiGenerated: boolean;
  aiEngine: string;
  /** 驗證沒過的原因，只給日誌與測試，不給家長、不存。 */
  errors: string[];
  /** 換成模板的是哪幾段（`salvage`）；整份模型寫的、或整份模板都是空的。 */
  replaced: string[];
}

const isRecord = (v: unknown): v is ModelOutput => typeof v === 'object' && v !== null && !Array.isArray(v);

export function planParts(flaggedIds: ReadonlyArray<string>, perCall = NOTES_PER_CALL): T1PromptPart[] {
  const parts: T1PromptPart[] = ['summary', 'lists'];
  for (let i = 0; i < flaggedIds.length; i += perCall) parts.push(flaggedIds.slice(i, i + perCall));
  return parts;
}

/** 幾段的回應合成一份：每一段只收它該寫的欄位（說明只收那幾個方面的）。 */
export function mergeParts(answers: ReadonlyArray<{ part: T1PromptPart; value: unknown }>): ModelOutput {
  const out: ModelOutput = {};
  const notes: unknown[] = [];
  for (const { part, value } of answers) {
    if (!isRecord(value)) continue;
    if (typeof part === 'string') {
      for (const field of PART_FIELDS[part]) if (field in value) out[field] = value[field];
    } else if (Array.isArray(value.perDimension)) {
      notes.push(...value.perDimension.filter(e => isRecord(e) && part.includes(e.dimensionId as string)));
    }
  }
  return { ...out, perDimension: notes };
}

/** 沒過的那幾段換成模板的，過的留著。`kept` 是 0 表示模型寫的一段都不能用。 */
export function salvage<R>(raw: unknown, p: T1Pipeline<R>, template: R): { output: ModelOutput; kept: number; replaced: string[] } {
  const base = p.asModelOutput(template);
  const from = isRecord(raw) ? raw : {};
  const output: ModelOutput = { ...base };
  const replaced: string[] = [];
  let kept = 0;
  const ok = (field: string, value: unknown) => p.validate({ ...base, [field]: value }).ok;

  for (const field of ['summary', 'nextSteps']) {
    if (ok(field, from[field])) {
      output[field] = from[field];
      kept++;
    } else replaced.push(field);
  }

  for (const field of ['rehabSuggestions', 'homeGuidance']) {
    const spare = base[field] as string[];
    const items: unknown[] = Array.isArray(from[field]) ? (from[field] as unknown[]) : [];
    const good = items.filter((item, i) => ok(field, [item, ...spare.slice(1)]) || (replaced.push(`${field}[${i}]`), false)).slice(0, p.listCount.max);
    if (!good.length) {
      if (!items.length) replaced.push(field);
      continue;
    }
    kept += good.length;
    // 從後面補：模板清單前兩條常在點名方面，最後一條是一般的做法，比較不會跟模型寫的重複。
    for (const s of [...spare].reverse()) if (good.length < p.listCount.min) good.push(s);
    output[field] = good;
  }

  const spareNotes = base.perDimension as Note[];
  const written: unknown[] = Array.isArray(from.perDimension) ? from.perDimension : [];
  output.perDimension = spareNotes.map((spare, at) => {
    const found = written.find(e => isRecord(e) && e.dimensionId === spare.dimensionId) as ModelOutput | undefined;
    const mine = { dimensionId: spare.dimensionId, note: found?.note };
    if (found && ok('perDimension', spareNotes.map((n, i) => (i === at ? mine : n)))) {
      kept++;
      return mine;
    }
    replaced.push(`perDimension ${spare.dimensionId}`);
    return spare;
  });
  return { output, kept, replaced };
}

/** 等每一段都有結果；`graceMs`＝第一段成功之後最多再等多久，時間到還沒回來的算失敗。 */
async function settle<T>(calls: ReadonlyArray<Promise<T>>, graceMs?: number): Promise<PromiseSettledResult<T>[]> {
  if (graceMs === undefined) return Promise.allSettled(calls);
  let timer: ReturnType<typeof setTimeout> | undefined;
  let giveUp: (reason: Error) => void;
  const late = new Promise<never>((_, reject) => { giveUp = reject; });
  late.catch(() => {});
  const settled = await Promise.allSettled(calls.map(call => {
    call.then(() => { timer ??= setTimeout(() => giveUp(new Error(`其他段回來後又等了 ${graceMs / 1000} 秒`)), graceMs); }, () => {});
    return Promise.race([call, late]);
  }));
  clearTimeout(timer);
  return settled;
}

/** 永遠回得出一份報告。 */
export async function runT1Pipeline<R>(p: T1Pipeline<R>, engine: ProseEngine, switches: T1PipelineSwitches): Promise<T1Outcome<R>> {
  const parts: Array<T1PromptPart | undefined> = switches.split ? planParts(p.flaggedIds) : [undefined];
  const settled = await settle(parts.map(async part => {
    const { system, user } = p.prompt(part);
    return engine(system, user);
  }), switches.split && switches.salvage ? STRAGGLER_MS : undefined);
  const answers = settled.flatMap((s, i) => (s.status === 'fulfilled' ? [{ part: parts[i], value: s.value.report as unknown, aiEngine: s.value.aiEngine }] : []));
  const failures = settled.flatMap(s => (s.status === 'rejected' ? [`所有引擎皆失敗：${s.reason?.message ?? s.reason}`] : []));
  const template = p.template();
  if (!answers.length) return { report: template, isAiGenerated: false, aiEngine: ALL_ENGINES_FAILED, errors: failures, replaced: [] };

  const { aiEngine } = answers[0];
  const raw = switches.split ? mergeParts(answers as Array<{ part: T1PromptPart; value: unknown }>) : answers[0].value;
  const checked = p.validate(raw);
  if (checked.ok) return { report: checked.report, isAiGenerated: true, aiEngine, errors: [], replaced: [] };

  const errors = [...failures, ...checked.errors];
  if (switches.salvage) {
    const { output, kept, replaced } = salvage(raw, p, template);
    const again = p.validate(output);
    if (kept > 0 && again.ok) return { report: again.report, isAiGenerated: true, aiEngine: `repaired:${aiEngine}`, errors, replaced };
  }
  return { report: template, isAiGenerated: false, aiEngine: templateEngineLabel(aiEngine), errors, replaced: [] };
}

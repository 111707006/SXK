/**
 * 「呼叫模型 → 驗證 → 補」的共用流程（中文 `report.ts`、英文 `en.ts` 各帶自己的提示、模板、驗證器）。
 *
 * 使用者 2026-12-31：T1 報告要等約 30 秒，而且約一半整份退模板（多半只錯一處）。先做第一件，一個開關，關著時與以前一樣：
 * - `salvage`（`T1_REPORT_SALVAGE`）：驗證沒過時，只把沒過的那一段換成模板的同一段，過的留著。
 *   規則一條都沒放鬆：每一段都是放進「模板那一份」裡用**同一支驗證器**單獨驗，最後整份再驗一次，還是不過就整份退模板。
 */
import { ALL_ENGINES_FAILED, templateEngineLabel, type ProseEngine } from '../t2/report/generate';

export interface T1PipelineSwitches {
  salvage?: boolean;
}

type Validation<R> = { ok: true; report: R } | { ok: false; errors: string[] };
type ModelOutput = Record<string, unknown>;
type Note = { dimensionId: string; note: string };

export interface T1Pipeline<R> {
  prompt: () => { system: string; user: string };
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

/** 永遠回得出一份報告。 */
export async function runT1Pipeline<R>(p: T1Pipeline<R>, engine: ProseEngine, switches: T1PipelineSwitches): Promise<T1Outcome<R>> {
  const template = p.template();
  let raw: unknown;
  let aiEngine: string;
  try {
    const { system, user } = p.prompt();
    ({ report: raw, aiEngine } = await engine(system, user));
  } catch (err: any) {
    return { report: template, isAiGenerated: false, aiEngine: ALL_ENGINES_FAILED, errors: [`所有引擎皆失敗：${err?.message ?? err}`], replaced: [] };
  }
  const checked = p.validate(raw);
  if (checked.ok) return { report: checked.report, isAiGenerated: true, aiEngine, errors: [], replaced: [] };

  const { errors } = checked;
  if (switches.salvage) {
    const { output, kept, replaced } = salvage(raw, p, template);
    const again = p.validate(output);
    if (kept > 0 && again.ok) return { report: again.report, isAiGenerated: true, aiEngine: `repaired:${aiEngine}`, errors, replaced };
  }
  return { report: template, isAiGenerated: false, aiEngine: templateEngineLabel(aiEngine), errors, replaced: [] };
}

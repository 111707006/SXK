/**
 * 英文版 T1 報告（`T1_BILINGUAL`，客戶 2026-12-03，規格 `docs/specs/t1-bilingual.md`）：模板、提示、驗證器、
 * 「呼叫模型 → 驗證 → 不過退模板」。與中文版（`report.ts`）同一套做法、同一個快照形狀，快照多帶 `lang: 'en'`。
 *
 * 【寫法】只有一種：照客戶 10/22 的新寫法（`T1_REPORT_1022`）—— 結論恰好三句（整體、先關注哪幾方面、下一步）、
 * 被標記方面的說明以「What we saw:」開頭接練法、不寫題數。**暫採**：英文沒有舊寫法的家長，不必兩套。
 *
 * 【用字】英文沒有客戶的《用语对照表》，照它的三條原則對著寫（`EN_BANNED_PATTERNS`）：
 * 不貼標籤（disorder／autism／ADHD／diagnosis…）、不用缺陷框架（delay／behind／abnormal／deficit…）、
 * 不嚇人（risk／warning／severe／must…）。題目原文先挖掉再掃（同中文版）。
 * 預測（數字＋week／month、％、expect／catch up…）要接 `PREDICTION_DISCLAIMER_EN`，沒接整份退模板。
 *
 * 判定（哪一方面紅、黃、綠）與中文版同一份：`t1AnswersOf` 讀的是存下來的成績，語言只換字。
 */

import { getT1AgeBand } from '../t1Data';
import type { ProseEngine } from '../t2/report/generate';
import { runT1Pipeline, type T1Outcome, type T1PromptPart } from './pipeline';
import { flaggedDimensions, itemsAnswered, type T1Answers, type T1DimensionAnswers } from './answers';
import { T1_REPORT_REAL_VERSION, type T1RealReport } from './shape';
import type { T1ReportInput, T1ReportOptions } from './report';
import { DIMENSION_NAME_EN, OPTION_LABEL_EN, T1_BAND_NAME_EN, T1_QUESTION_TEXT_EN } from '../i18n/t1En';
import { STATUS_WORDING_EN, listEn } from '../i18n/common';

export type T1RealReportEn = T1RealReport & { lang: 'en' };

// ---------------------------------------------------------------------------
// 規則（模板、提示、驗證器共用）
// ---------------------------------------------------------------------------

/** 字數用「英文單字數」算。**暫採**：對著中文版的字數上限，英文一個字約一個半中文字。 */
export const T1_REPORT_LIMITS_EN = {
  summary: { min: 15, max: 140 },
  note: { min: 12, max: 120 },
  listItem: { min: 6, max: 80 },
  nextSteps: { min: 15, max: 140 },
  rehabCount: { min: 3, max: 4 },
  homeCount: { min: 3, max: 4 },
} as const;

export const NOTE_OPENING_EN = 'What we saw:';
export const PREDICTION_DISCLAIMER_EN = 'general experience; every child progresses differently';
export const PREDICTION_DISCLAIMER_TEXT_EN = `(${PREDICTION_DISCLAIMER_EN})`;
/** 紅燈才寫這一句（`STATUS_WORDING_EN.delay.tag`）。 */
export const DELAY_ADVICE_EN = STATUS_WORDING_EN.delay.tag;

/** 不寫的字（整字比對、不分大小寫）。題目原文先挖掉。 */
export const EN_BANNED_PATTERNS: ReadonlyArray<RegExp> = [
  /\bdisorders?\b/i, /\bautis(?:m|tic)\b/i, /\bADHD\b/, /\bASD\b/, /\bdiagnos(?:is|es|ed|e|tic)\b/i,
  /\bdelay(?:ed|s)?\b/i, /\bbehind\b/i, /\babnormal(?:ity|ities)?\b/i, /\bdeficits?\b/i, /\bimpair(?:ed|ment)?\b/i,
  /\bdisabilit(?:y|ies)\b/i, /\bdysfunction(?:al)?\b/i, /\bretard(?:ed|ation)?\b/i, /\blagging\b/i,
  /\brisks?\b/i, /\bwarnings?\b/i, /\bsevere(?:ly)?\b/i, /\bmust\b/i, /\btreatment\b/i, /\btherapy\b/i,
  /\bcorrect(?:ion|ive)\b/i, /\bproblem(?:s|atic)?\b/i, /\bfail(?:s|ed|ing|ure)?\b/i,
  /\bpercentile\b/i, /\bnorms?\b/i, /\bsynap(?:se|ses|tic)\b/i, /\bprefrontal\b/i, /\bcerebell(?:um|ar)\b/i,
];

export const PREDICTION_PATTERNS_EN: ReadonlyArray<RegExp> = [
  /\b\d+(?:\s*[-–to]+\s*\d+)?\s*(?:weeks?|months?)\b(?!\s*(?:from now\s*)?,?\s*(?:screen|re-?screen|do (?:the|another) screening))/i,
  /\d+(?:\.\d+)?\s*%|\bpercent\b/i,
  /\b(?:expect(?:ed)?|will catch up|catch up|back (?:on track|to (?:the )?normal)|within (?:the )?(?:normal|typical) range)\b/i,
];

export function wordCount(text: string): number {
  return text.trim().split(/\s+/).filter(Boolean).length;
}

function findPredictionEn(text: string): string | null {
  for (const re of PREDICTION_PATTERNS_EN) {
    const m = re.exec(text);
    if (m) return `"${m[0]}"`;
  }
  return null;
}

/** 違規：禁字、預測沒接免責。`questions` 是英文題目原文（先挖掉）。 */
export function findT1ReportViolationsEn(text: string, questions: ReadonlyArray<string> = []): string[] {
  let scrubbed = text;
  for (const q of questions) scrubbed = scrubbed.split(q).join('');
  const hits: string[] = [];
  for (const re of EN_BANNED_PATTERNS) {
    const m = re.exec(scrubbed);
    if (m) hits.push(`banned word "${m[0]}"`);
  }
  const p = findPredictionEn(scrubbed);
  if (p && !scrubbed.includes(PREDICTION_DISCLAIMER_EN)) hits.push(`prediction ${p} without "${PREDICTION_DISCLAIMER_TEXT_EN}"`);
  return hits;
}

/** 題數統計（「3 of 4 questions」「6/8」「scored 5 points」）。 */
const TALLY_PATTERNS_EN: ReadonlyArray<RegExp> = [
  /\b(?:\d+|one|two|three|four|five|six|seven|eight|nine)\s+(?:of|out of)\s+(?:the\s+)?(?:\d+|four|nine|36)\b/i,
  /\b\d+\s*\/\s*\d+\b/,
  /\b\d+\s+(?:questions?|items?|points?)\b/i,
];

function findTallyEn(text: string): string | null {
  for (const re of TALLY_PATTERNS_EN) {
    const m = re.exec(text);
    if (m) return `"${m[0]}"`;
  }
  return null;
}

/** 以 . ! ? 切句（不算縮寫，報告裡用不到）。 */
export function sentencesOfEn(text: string): string[] {
  return text.split(/(?<=[.!?])\s+/).map(s => s.trim()).filter(s => /[A-Za-z]/.test(s));
}

// ---------------------------------------------------------------------------
// 模板
// ---------------------------------------------------------------------------

type AgeGroup = 'young' | 'school';

function ageGroupOf(answers: T1Answers): AgeGroup {
  return answers.ageMonth !== null && answers.ageMonth >= 72 ? 'school' : 'young';
}

const nameEn = (d: Pick<T1DimensionAnswers, 'dimensionId' | 'dimensionName'>) => DIMENSION_NAME_EN[d.dimensionId] ?? d.dimensionName;
const questionEn = (id: string, zh: string) => T1_QUESTION_TEXT_EN[id] ?? zh;

/** 每一方面的練法（對著中文版 `DIMENSION_PRACTICE`）。 */
export const DIMENSION_PRACTICE_EN: Record<AgeGroup, Record<string, string>> = {
  young: {
    gross_motor: 'Take your child outside each day to run and jump: kicking a ball, going up and down steps, or walking along a line, for about 15 minutes at a time.',
    sensory_processing: "Let your child try new sensations through play: sand, water, play dough, or a new taste. If they don't want to, stop and try a smaller step next time.",
    cognitive: 'Play short games of matching, sorting, hide-and-find, and simple puzzles, and name colors, shapes, and uses as you play.',
    attention: "Keep a quiet playtime each day and finish one game together before starting the next. Say your child's name and get eye contact before you speak, and ask for one thing at a time.",
    learning_ability: 'Read a picture book together every day and talk about what happened. When drawing, building, or learning a new game, encourage your child to try first.',
    language: 'Talk face to face often. When your child tries to say something, say it back as a short, complete sentence. While reading, pause to ask "What\'s this?" and wait for an answer.',
    social_emotional: 'Set aside one-on-one playtime each day with back-and-forth games like rolling a ball or taking turns building, and arrange time with other children.',
    emotion_behavior: 'Keep routines steady. When feelings run high, get down to your child\'s level, offer a hug, and name the feeling ("You\'re angry"), then solve it together once they\'re calm.',
    self_care: 'Break dressing, handwashing, eating, and tidying up into small steps. Show each step first, and praise your child as soon as they manage one.',
  },
  school: {
    gross_motor: 'Exercise together a few times a week, such as skipping rope, cycling, or ball games. When writing, check pencil grip and posture, keep sessions short, and take breaks.',
    sensory_processing: 'Work out together which sounds, lights, or clothes bother your child and adjust the setting first. Give them a quiet, low-distraction corner when they need to focus.',
    cognitive: 'Use everyday thinking tasks: working out change when shopping, planning time with a clock, or following steps to finish a job, then look back on it together.',
    attention: "Split homework into 15 to 20 minute blocks with short breaks. Keep only what's needed on the desk, and tick off each block when it's done.",
    learning_ability: 'Set a regular time for reading and homework and start with the task your child feels surest about. When learning something new, ask your child to explain it to you.',
    language: 'At dinner or bedtime, ask your child to tell you about one thing from the day, with a beginning, middle, and end. Ask "why" and listen to the whole reason.',
    social_emotional: 'Create more chances to spend time with peers, and talk afterwards about what happened and how others might have felt. After a conflict, think of a few ways to say it together.',
    emotion_behavior: 'Keep a little time to chat each day, and let your child finish before giving advice. After a setback, help them name the feeling, then plan the next step together.',
    self_care: 'Use a checklist for getting ready in the morning and packing the school bag, and let your child follow it on their own. Give them one household job that is theirs.',
  },
};

const GENERAL_PRACTICE_EN: Record<AgeGroup, string[]> = {
  young: [
    "Keep a screen-free playtime each day that follows your child's interests, with plenty of talking and responding.",
    'Spend some time outdoors every day: running, climbing, and sand play all give the body and senses practice.',
    'Read picture books and chat about the day at bedtime, so talking and listening become a daily habit.',
  ],
  school: [
    'Keep a screen-free family time each day for exercise, chatting, or chores together.',
    'Keep a regular routine with enough sleep, and separate study time from rest.',
    'When your child manages something, say exactly what they did well so they know their effort was seen.',
  ],
};

const HOME_GENERAL_EN: Record<AgeGroup, string[]> = {
  young: [
    'Mealtimes, bath time, and going out are all chances to practice: slow down a little and let your child try one more step.',
    "Spend 10 to 15 minutes of focused play each day with your phone put away, following your child's lead.",
    'Praise small wins right away and say what your child did ("You put your shoes away by yourself").',
  ],
  school: [
    'Give your child one household job to own, and look at the result together so they feel a sense of achievement.',
    'Plan one family outing or sport each week so you get out and move together.',
    'Listen to what happens at school and hear your child out before giving advice, so they want to keep telling you.',
  ],
};

const PRACTICE_ARRANGEMENT_EN: ReadonlyArray<string> = [
  "Work on one area at a time, and move on to the next once it feels smoother. There's no need to start everything at once.",
  'Fit practice into a fixed time, such as after dinner or before bath time, when your child finds it easier to join in.',
  "If your child doesn't want to, stop and try again the next day, and always end while it's still fun.",
];

function practiceOf(group: AgeGroup, dimensionId: string): string {
  return DIMENSION_PRACTICE_EN[group][dimensionId] ?? GENERAL_PRACTICE_EN[group][0];
}

function nextStepSentenceEn(nextStep: T1ReportOptions['nextStep'], flagged: number): string {
  const which = flagged === 1 ? 'this area' : 'these areas';
  return nextStep === 'expert'
    ? `As a next step, we suggest a one-on-one talk with a specialist to look at ${which} more closely before deciding how to practice at home.`
    : `As a next step, we suggest the in-depth assessment to look at ${which} more closely before deciding how to practice at home.`;
}

function templateNoteEn(d: T1DimensionAnswers, group: AgeGroup): string {
  const q = (xs: ReadonlyArray<{ questionId: string; text: string }>) => xs.map(x => `"${questionEn(x.questionId, x.text)}"`).join(' and ');
  const seen = (quotes: number): string => {
    const notYet = itemsAnswered(d, 0).slice(0, quotes);
    const partly = itemsAnswered(d, 1).slice(0, quotes - notYet.length);
    if (notYet.length && partly.length) return `for ${q(notYet)}, the answer was "${OPTION_LABEL_EN[0]}"; for ${q(partly)}, "${OPTION_LABEL_EN[1]}".`;
    if (notYet.length) return `for ${q(notYet)}, the answer was "${OPTION_LABEL_EN[0]}".`;
    if (partly.length) return `for ${q(partly)}, the answer was "${OPTION_LABEL_EN[1]}", so it isn't steady yet.`;
    return `this area ${STATUS_WORDING_EN[d.status].describe}.`;
  };
  const noteOf = (n: number) => `${NOTE_OPENING_EN} ${seen(n)} How to practice: ${practiceOf(group, d.dimensionId)}`;
  const two = noteOf(2);
  return wordCount(two) <= T1_REPORT_LIMITS_EN.note.max ? two : noteOf(1);
}

function templateSummaryEn(input: T1ReportInput, nextStep: T1ReportOptions['nextStep'] = 't2'): string {
  const { answers } = input;
  const who = input.child.name || 'Your child';
  const red = answers.dimensions.filter(d => d.status === 'delay').map(nameEn);
  const yellow = answers.dimensions.filter(d => d.status === 'borderline').map(nameEn);
  const flagged = red.length + yellow.length;
  if (flagged === 0) {
    return [
      `In this screening, ${who} is developing steadily in every area, which makes a good baseline for later comparison.`,
      'No area needs special attention right now, so keep up the everyday play and time together.',
      'Screen again in three months and compare with this one to see how things have changed.',
    ].join(' ');
  }
  const stable = answers.dimensions.length - flagged;
  const overall = stable > flagged
    ? `In this screening, ${who} is developing steadily in most areas, with ${flagged === 1 ? 'one area' : 'a few areas'} that could use more practice together.`
    : stable > 0
      ? `In this screening, ${who} is steady in some areas, and ${flagged === 1 ? 'one area' : 'several areas'} could use more practice together.`
      : `In this screening, every area could use some more practice together.`;
  const parts: string[] = [];
  if (red.length) parts.push(`${listEn(red)} ${red.length === 1 ? 'differs' : 'differ'} from the pace most children this age show, so we suggest you ${DELAY_ADVICE_EN.toLowerCase()}`);
  if (yellow.length) {
    parts.push(yellow.length > 4
      ? `${yellow.length} other areas are still developing and are ${STATUS_WORDING_EN.borderline.tag.toLowerCase()}`
      : `${listEn(yellow)} ${yellow.length === 1 ? 'is' : 'are'} still developing and ${yellow.length === 1 ? 'is' : 'are'} ${STATUS_WORDING_EN.borderline.tag.toLowerCase()}`);
  }
  return [overall, `Areas to focus on first: ${parts.join('; ')}.`, nextStepSentenceEn(nextStep, flagged)].join(' ');
}

function templateHomeEn(answers: T1Answers, group: AgeGroup): string[] {
  const out: string[] = [];
  for (const d of flaggedDimensions(answers)) {
    if (out.length >= 2) break;
    const target = itemsAnswered(d, 0)[0] ?? itemsAnswered(d, 1)[0];
    if (!target) continue;
    out.push(`${nameEn(d)}: in everyday moments, notice how your child does with "${questionEn(target.questionId, target.text)}", and praise any small step forward.`);
  }
  for (const g of HOME_GENERAL_EN[group]) if (out.length < 3) out.push(g);
  return out;
}

function templateNextStepsEn(answers: T1Answers, group: AgeGroup): string {
  const red = answers.dimensions.filter(d => d.status === 'delay').map(nameEn);
  if (flaggedDimensions(answers).length === 0) {
    return group === 'young'
      ? 'Keep up daily reading, play, and outdoor time together. Screen again in three months to compare with this one and see how things have changed.'
      : 'Keep up a regular routine, exercise, and family chats. Screen again in three months to compare with this one and see how things have changed.';
  }
  return [
    "Start with one or two of the small activities above, 10 to 15 minutes a day as part of everyday life. There's no need to do everything at once.",
    red.length ? `For ${listEn(red)}, we suggest you ${DELAY_ADVICE_EN.toLowerCase()}.` : '',
    'Screen again in three months to see how things have changed.',
  ].filter(Boolean).join(' ');
}

export function templateT1ReportEn(input: T1ReportInput, options: T1ReportOptions = {}): T1RealReportEn {
  const { answers } = input;
  const group = ageGroupOf(answers);
  const flagged = flaggedDimensions(answers);
  const rehab = flagged.length > 0 ? [...PRACTICE_ARRANGEMENT_EN] : [...GENERAL_PRACTICE_EN[group]];
  return {
    version: T1_REPORT_REAL_VERSION,
    lang: 'en',
    summary: templateSummaryEn(input, options.nextStep),
    perDimension: flagged.map(d => ({ dimensionId: d.dimensionId, note: templateNoteEn(d, group) })),
    rehabSuggestions: rehab,
    homeGuidance: templateHomeEn(answers, group),
    prognosisPrediction: templateNextStepsEn(answers, group),
    neuralPathwayAnalysis: '',
  };
}

// ---------------------------------------------------------------------------
// 提示
// ---------------------------------------------------------------------------

const ANSWER_EN: Record<0 | 1 | 2, string> = { 2: OPTION_LABEL_EN[2], 1: OPTION_LABEL_EN[1], 0: OPTION_LABEL_EN[0] };

/** `part`：拆成幾段同時叫時只要哪一部分（`pipeline.ts`）；不帶＝整份。 */
export function buildT1ReportPromptEn(input: T1ReportInput, options: T1ReportOptions = {}, part?: T1PromptPart): { system: string; user: string } {
  const L = T1_REPORT_LIMITS_EN;
  const r = (x: { min: number; max: number }) => `${x.min}–${x.max} words`;
  const expert = options.nextStep === 'expert';
  const system = [
    "You write the parent-facing version of a child development screening report, in plain, warm English. The readers are the child's parents, not doctors.",
    'Your job: from how each question was answered, describe what was seen and how parents can practice with their child at home.',
    '',
    'MOST IMPORTANT RULES',
    '- The result for each area (developing steadily / needs a little support / needs more support) has already been decided. Do not change it or give your own judgement.',
    ...(part === undefined || part === 'summary' ? [`- Write "${DELAY_ADVICE_EN.toLowerCase()}" only for areas that need more support. For areas that need a little support, write "${STATUS_WORDING_EN.borderline.tag.toLowerCase()}". Never put both kinds of area in the same piece of advice.`] : []),
    '- Only use what is in the material: which questions were answered "Yes, can do it", "Sometimes / partly", or "Not yet". When quoting a question, copy its text exactly inside " ".',
    '- Describe everyday behavior parents can see. Do not explain brain mechanisms.',
    `- This screening is a checklist for an age band; it does not compare the child with other children. If you mention any prediction (what will happen in a number of weeks or months, a percentage of progress), add "${PREDICTION_DISCLAIMER_TEXT_EN}" right after that sentence. If unsure, do not predict.`,
    '- Do not invent any index or score, and do not count questions (no "3 of 4 questions", no totals).',
    '- Do not recommend anything that has to be bought.',
    `- Never use these words: disorder, autism, ADHD, diagnosis, delay, behind, abnormal, deficit, impairment, disability, risk, warning, severe, must, treatment, therapy, problem, fail, percentile, norm.`,
    '',
    'OUTPUT FORMAT',
    'Output a single JSON object and nothing else (no code fences). Fields, and no others:',
    ...(part !== undefined && part !== 'summary' ? [] : [
    `- summary: ${r(L.summary)}. The "specialist's conclusion" at the top of the report, exactly three sentences, each ending with a period:`,
    '  first, the overall picture;',
    `  second, which areas to focus on first — areas needing more support first, each named, followed by "${DELAY_ADVICE_EN.toLowerCase()}"; then areas needing a little support, followed by "${STATUS_WORDING_EN.borderline.tag.toLowerCase()}", separated by a semicolon;`,
    `  third, the next step: if any area is marked, ${expert ? 'suggest a one-on-one talk with a specialist' : 'suggest the "in-depth assessment"'} to look at those areas more closely; if every area is steady, suggest screening again in three months to compare.${expert ? ' Do not mention "T2" or an in-depth assessment.' : ''}`,
    '  If every area is steady, the first sentence says the child is developing steadily in every area, which makes a good baseline for later comparison.',
    ]),
    ...(typeof part === 'string' ? [] : [
    `- perDimension: an array of { dimensionId, note }. Write exactly the areas listed under "Areas that need a note", no more and no fewer, copying dimensionId. Each note ${r(L.note)}, starting with "${NOTE_OPENING_EN}": first one sentence on what was seen in this area (from the questions answered "Not yet" or "Sometimes / partly"), then how to practice at home (what, how long, how to join in).`,
    ]),
    ...(part !== undefined ? [] : [
    `- rehabSuggestions: ${L.rehabCount.min}–${L.rehabCount.max} items, each ${r(L.listItem)}. How to arrange practice for the marked areas at home; nothing to buy.`,
    `- homeGuidance: ${L.homeCount.min}–${L.homeCount.max} items, each ${r(L.listItem)}. Ways to fit practice into meals, bath time, going out, and bedtime.`,
    ]),
    ...(typeof part === 'object' ? [`- Do not write conclusions such as "${DELAY_ADVICE_EN.toLowerCase()}" or "${STATUS_WORDING_EN.borderline.tag.toLowerCase()}" in a note; the top of the report says it. After what was seen, go straight to how to practice. Keep each note to 45–90 words.`] : []),
    ...(part === 'lists' ? [
    `- rehabSuggestions: ${L.rehabCount.min} items, each 12–30 words. Only how to arrange practice: how many things at a time, what time of day, what to do when the child does not want to, how to notice progress. No specific activities, and do not name any area.`,
    '  Example: "Fit practice into a fixed time, such as after dinner, when your child finds it easier to join in."',
    `- homeGuidance: ${L.homeCount.min} items, each 12–30 words. Each item is one everyday moment (three of: meals, bath time, going out, bedtime) and what the parent can do in it, picked from what the child cannot do yet or does only sometimes. Nothing to buy.`,
    '  Example: "Before going out, let your child put on their own shoes and wait beside them, then say what they managed."',
    '- Output only these two fields. How to practice each area, the conclusion, and whether to talk with a specialist are written elsewhere in the report; leave them out.',
    ] : []),
    ...(part !== undefined && part !== 'summary' ? [] : [
    `- nextSteps: ${r(L.nextSteps)}. What to do next: which small things to start with${expert ? '' : ''}, for areas needing more support "${DELAY_ADVICE_EN.toLowerCase()}", and screen again in three months to see the change.`,
    ]),
    // 孩子的名字是中文時，模型偶爾整段用中文寫（2026-12-31 實測）
    ...(part !== undefined ? ["- Write everything in English, but keep the child's name exactly as given, even when it is in Chinese."] : []),
    ...(part === 'summary' ? ['- Output only summary and nextSteps. In nextSteps, just say which one or two areas to start with; do not add activities of your own, and do not list every area name again.'] : []),
  ].join('\n');

  const { child, answers } = input;
  const mine = (d: T1DimensionAnswers) => part === undefined || typeof part === 'string' || part.includes(d.dimensionId);
  const flagged = flaggedDimensions(answers).filter(mine);
  const lines: string[] = [];
  lines.push('Child:');
  lines.push(`- Name: ${child.name || 'your child'}`);
  lines.push(`- Age: ${typeof child.ageMonth === 'number' ? `${child.ageMonth} months` : 'not given'}`);
  lines.push(`- Sex: ${child.gender === 'boy' ? 'boy' : child.gender === 'girl' ? 'girl' : 'not given'}`);
  if (answers.ageMonth !== null) {
    const band = getT1AgeBand(answers.ageMonth);
    lines.push(`- Question set: ${T1_BAND_NAME_EN[band.id] ?? band.name}`);
  }
  lines.push('');
  lines.push('Answers by area:');
  for (const d of answers.dimensions.filter(mine)) {
    lines.push(`[${nameEn(d)}] (dimensionId: ${d.dimensionId}) result: ${STATUS_WORDING_EN[d.status].label}`);
    if (d.items) for (const it of d.items) lines.push(`  - "${questionEn(it.questionId, it.text)}": ${ANSWER_EN[it.answer]}`);
    else lines.push('  - (answers to individual questions were not saved for this area)');
  }
  lines.push('');
  if (part === 'lists') return { system, user: lines.join('\n').trimEnd() };
  if (part === 'summary') {
    const names = (status: string) => answers.dimensions.filter(d => d.status === status).map(nameEn).join(', ') || 'none';
    lines.push(flagged.some(d => d.status === 'delay')
      ? `Areas needing more support (the second sentence of summary must name every one of them, even if there are many): ${names('delay')}`
      : 'Areas needing more support: none. Do not mention talking with a specialist about any area, and do not explain why.');
    lines.push(`Areas needing a little support: ${names('borderline')}`);
    lines.push(`Areas developing steadily: ${names('normal')}`);
    lines.push(flagged.length
      ? `Not every area is steady: do not write that the child is developing steadily in every area, and make the third sentence of summary suggest ${expert ? 'a one-on-one talk with a specialist' : 'the "in-depth assessment"'}.`
      : 'Every area is steady.');
    return { system, user: lines.join('\n') };
  }
  lines.push(flagged.length
    ? `Areas that need a note (write perDimension for these, in this order): ${flagged.map(d => `${d.dimensionId} (${nameEn(d)}, ${STATUS_WORDING_EN[d.status].label})`).join(', ')}`
    : 'Areas that need a note: none (output perDimension as an empty array []).');
  return { system, user: lines.join('\n') };
}

// ---------------------------------------------------------------------------
// 驗證
// ---------------------------------------------------------------------------

const AI_FIELDS = ['summary', 'perDimension', 'rehabSuggestions', 'homeGuidance', 'nextSteps'] as const;
const isRecord = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);

function questionTextsEn(answers: T1Answers): string[] {
  if (answers.ageMonth === null) return [];
  return getT1AgeBand(answers.ageMonth).questions.map(q => T1_QUESTION_TEXT_EN[q.id] ?? q.text).sort((a, b) => b.length - a.length);
}

/** 免責句只留在有預測的那一句（同中文版 `tidyDisclaimers`，簡化：沒有預測的句子拿掉免責）。 */
/**
 * 彎引號換成直的：思源黑体的 ’ “ ” 是全形寬（1000 單位，' 只有 231），英文裡會變成「Child’ s」那種空一格。
 * 我們自己寫的英文一律用直引號（`test/t1Bilingual.test.ts` 掃）；模型寫回來的在這裡換掉。
 */
export function straightQuotesEn(text: string): string {
  return text.replace(/[‘’]/g, "'").replace(/[“”]/g, '"');
}

function tidyEn(text: string): string {
  if (!text.includes(PREDICTION_DISCLAIMER_EN)) return text;
  return sentencesOfEn(text).map(s => {
    const bare = s.replace(/\s*\(general experience; every child progresses differently\)/g, '');
    return findPredictionEn(bare) ? s : bare;
  }).join(' ');
}

export type T1ReportValidationEn = { ok: true; report: T1RealReportEn } | { ok: false; errors: string[] };

export function validateT1ReportEn(value: unknown, input: T1ReportInput, options: T1ReportOptions = {}): T1ReportValidationEn {
  const errors: string[] = [];
  const texts: Array<{ where: string; text: string }> = [];
  if (!isRecord(value)) return { ok: false, errors: ['whole: must be an object'] };
  const extra = Object.keys(value).filter(k => !(AI_FIELDS as ReadonlyArray<string>).includes(k));
  if (extra.length) errors.push(`whole: unknown fields ${extra.join(', ')}`);

  const text = (raw: unknown, where: string, range: { min: number; max: number }): string | null => {
    if (typeof raw !== 'string') {
      errors.push(`${where}: must be a string`);
      return null;
    }
    const v = tidyEn(straightQuotesEn(raw.trim()));
    const n = wordCount(v);
    if (n < range.min || n > range.max) errors.push(`${where}: ${n} words, outside ${range.min}–${range.max}`);
    // 孩子的名字可以是中文（家長填的就是中文名），其他地方不能有中文字。
    const childName = input.child.name?.trim();
    if (/[一-鿿]/.test(childName ? v.split(childName).join('') : v)) errors.push(`${where}: contains Chinese characters`);
    texts.push({ where, text: v });
    return v;
  };
  const list = (raw: unknown, where: string, count: { min: number; max: number }): string[] | null => {
    if (!Array.isArray(raw)) {
      errors.push(`${where}: must be an array`);
      return null;
    }
    if (raw.length < count.min || raw.length > count.max) errors.push(`${where}: ${raw.length} items, need ${count.min}–${count.max}`);
    const out: string[] = [];
    raw.forEach((v, i) => {
      const t = text(v, `${where}[${i}]`, T1_REPORT_LIMITS_EN.listItem);
      if (t !== null) out.push(t);
    });
    return out;
  };

  const L = T1_REPORT_LIMITS_EN;
  const summary = text(value.summary, 'summary', L.summary);
  const nextSteps = text(value.nextSteps, 'nextSteps', L.nextSteps);
  const rehab = list(value.rehabSuggestions, 'rehabSuggestions', L.rehabCount);
  const home = list(value.homeGuidance, 'homeGuidance', L.homeCount);

  const flagged = flaggedDimensions(input.answers);
  const notes: T1RealReport['perDimension'] = [];
  if (!Array.isArray(value.perDimension)) {
    errors.push('perDimension: must be an array');
  } else {
    value.perDimension.forEach((entry, i) => {
      if (!isRecord(entry)) {
        errors.push(`perDimension[${i}]: must be an object`);
        return;
      }
      const entryExtra = Object.keys(entry).filter(k => k !== 'dimensionId' && k !== 'note');
      if (entryExtra.length) errors.push(`perDimension[${i}]: unknown fields ${entryExtra.join(', ')}`);
      const id = typeof entry.dimensionId === 'string' ? entry.dimensionId : null;
      if (id === null) errors.push(`perDimension[${i}].dimensionId: must be a string`);
      const note = text(entry.note, `perDimension ${id ?? i}.note`, L.note);
      if (note !== null && !note.startsWith(NOTE_OPENING_EN)) errors.push(`perDimension ${id ?? i}.note: must start with "${NOTE_OPENING_EN}"`);
      if (id !== null && note !== null) notes.push({ dimensionId: id, note });
    });
    const got = value.perDimension.map(e => (isRecord(e) ? e.dimensionId : undefined)).filter((d): d is string => typeof d === 'string');
    const expected = flagged.map(d => d.dimensionId);
    if (got.some((d, i) => got.indexOf(d) !== i)) errors.push('perDimension: an area appears twice');
    const missing = expected.filter(d => !got.includes(d));
    const surplus = got.filter(d => !expected.includes(d));
    if (missing.length) errors.push(`perDimension: missing ${missing.join(', ')}`);
    if (surplus.length) errors.push(`perDimension: not marked ${surplus.join(', ')}`);
  }

  if (summary !== null) {
    for (const d of input.answers.dimensions.filter(x => x.status === 'delay')) {
      if (!summary.toLowerCase().includes(nameEn(d).toLowerCase())) errors.push(`summary: must name "${nameEn(d)}"`);
    }
    const n = sentencesOfEn(summary).length;
    if (n !== 3) errors.push(`summary: must be three sentences, got ${n}`);
  }

  // 只在補／拆段時擋（同中文版）
  if (options.salvage || options.split) {
    const noRed = !flagged.some(d => d.status === 'delay');
    for (const { where, text: t } of texts) {
      if (flagged.length && /\bstead(?:y|ily) in (?:every|all)\b/i.test(t)) errors.push(`${where}: says every area is steady, but some are marked`);
      if (noRed && t.toLowerCase().includes(DELAY_ADVICE_EN.toLowerCase())) errors.push(`${where}: "${DELAY_ADVICE_EN}" but no area needs more support`);
    }
  }

  const questions = questionTextsEn(input.answers);
  const scrub = (t: string) => questions.reduce((acc, q) => acc.split(q).join(''), t);
  for (const { where, text: t } of texts) {
    for (const hit of findT1ReportViolationsEn(t, questions)) errors.push(`${where}: ${hit}`);
    const s = scrub(t);
    const tally = findTallyEn(s);
    if (tally) errors.push(`${where}: counts questions ${tally}`);
    if (options.nextStep === 'expert' && /\bT2\b|in-depth assessment/i.test(s)) errors.push(`${where}: project B has no T2`);
  }

  // 「talk with a specialist first」只給紅燈：同一句裡點名的方面都要是紅燈。
  const advice = DELAY_ADVICE_EN.toLowerCase();
  for (const { where, text: t } of texts) {
    for (const sentence of sentencesOfEn(scrub(t))) {
      for (const clause of sentence.split(';')) {
        if (!clause.toLowerCase().includes(advice)) continue;
        for (const d of input.answers.dimensions) {
          if (d.status !== 'delay' && clause.toLowerCase().includes(nameEn(d).toLowerCase())) {
            errors.push(`${where}: "${nameEn(d)}" is not marked as needing more support but got "${DELAY_ADVICE_EN}"`);
          }
        }
      }
    }
  }

  if (errors.length) return { ok: false, errors };
  const order = flagged.map(d => d.dimensionId);
  notes.sort((a, b) => order.indexOf(a.dimensionId) - order.indexOf(b.dimensionId));
  return {
    ok: true,
    report: {
      version: T1_REPORT_REAL_VERSION,
      lang: 'en',
      summary: summary!,
      perDimension: notes,
      rehabSuggestions: rehab!,
      homeGuidance: home!,
      prognosisPrediction: nextSteps!,
      neuralPathwayAnalysis: '',
    },
  };
}

export function asModelOutputEn(report: T1RealReport): Record<string, unknown> {
  return {
    summary: report.summary,
    perDimension: report.perDimension,
    rehabSuggestions: report.rehabSuggestions,
    homeGuidance: report.homeGuidance,
    nextSteps: report.prognosisPrediction,
  };
}

// ---------------------------------------------------------------------------
// 呼叫模型
// ---------------------------------------------------------------------------

export type T1ReportOutcomeEn = T1Outcome<T1RealReportEn>;

export function generateT1ReportEn(input: T1ReportInput, engine: ProseEngine, options: T1ReportOptions = {}): Promise<T1ReportOutcomeEn> {
  return runT1Pipeline<T1RealReportEn>({
    prompt: part => buildT1ReportPromptEn(input, options, part),
    validate: value => validateT1ReportEn(value, input, options),
    template: () => templateT1ReportEn(input, options),
    asModelOutput: asModelOutputEn,
    flaggedIds: flaggedDimensions(input.answers).map(d => d.dimensionId),
    listCount: T1_REPORT_LIMITS_EN.rehabCount,
  }, engine, options);
}

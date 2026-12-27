/**
 * 8 歲以上增補冊（客戶 2026-12-27《居家训练影片脚本增补册·优化版》，135 支）→ 遷移檔裡的那一句 INSERT。
 *
 * 遷移檔 `deploy/migrations/2026-12-27-sx-activities.sql` 的說明與驗證句是手寫的，只有兩個標記之間由這裡印出來；
 * `test/sxActivities.test.ts` 每次重跑比對。客戶原文一個字都不改寫，只拿掉段落標籤與台詞外層那一對“”。
 *
 * 【哪一段放哪一欄】
 * - 本次目标 → `trains`；准备材料 → `need`；參與支持 → `tip`；简化／进阶 → `easier`／`harder`（與腳本的 `down`／`up`）。
 * - 四個鏡頭的「孩子做」→ `steps`；「成人说」→ `guide.shots[].say`：家長端那一區寫著「照着对孩子说就好」，
 *   增補冊的「旁白」是第三人稱講給觀眾聽的，不能照著對孩子說。
 * - 片头旁白 → `guide.intro`；片尾旁白 → `guide.outro`；本轮观察 → `guide.progress`。
 * - 「镜头拍」「字幕」「衔接」與鏡頭旁白是給拍片的人看的，留在 docx（同總冊的「画面」「拍摄提示」）。
 * - 「关注对象」是診斷名稱（学习障碍、抽动症……），**不進活動庫**：活動整支會送到家長端。
 *
 * `target_month`、`targets` 不填：片子上架後由後台「示范片与标签」標。
 */

import { readFileSync } from 'node:fs';
import path from 'node:path';
import { MODULE_DIMENSIONS, SX_ACTIVITY_COUNT, moduleOfActivityId, parseAgeRange } from '../../src/t2/activitySeed';
import type { Activity, ActivityGuide } from '../../src/t2/types';
import { str } from './activitySql';
import { readDocxBlocks } from './docx';
import type { DocxBlock } from './docx';

export const SX_DOCX = 'NEWT2/森心康_居家训练影片脚本增补册_8岁以上_135支.docx';
export const SX_MIGRATION = 'deploy/migrations/2026-12-27-sx-activities.sql';
export const SX_BEGIN = '-- ── 增補冊 BEGIN（scripts/t2-extract-sx-activities.ts 產生，請勿手改）';
export const SX_END = '-- ── 增補冊 END';

const HEAD = /^SX-(\d{3})\s*\/\s*维度[一二三四五六七八九]\s*(.+)$/;
/** 九個維度的章名，依增補冊的順序；第 1 章是模組 16。家長端的模組名（`MODULE_TITLES_SC`）由測試比對同一組字。 */
export const SX_CHAPTERS = [
  '高阶认知', '执行功能', '注意力与工作记忆', '感觉统合与感官适配', '情绪识别与表达',
  '学习技巧', '叙事能力', '自我调节', '动作适配与日常参与',
] as const;
const META = /^建议(\d+岁起)\s*·\s*练习约 (\d+)–(\d+) 分钟\s*·\s*[^·]+·\s*成片约 .+$/;

/** 「标签　内容」→ 内容；標籤不對就丟例外，不猜。 */
function labelled(text: string, label: string, where: string): string {
  const prefix = `${label}　`;
  if (!text.startsWith(prefix)) throw new Error(`${where}：這裡應該是「${label}」，讀到「${text.slice(0, 20)}」`);
  const value = text.slice(prefix.length).trim();
  if (!value) throw new Error(`${where}：「${label}」是空的`);
  return value;
}

/** 「片头　0:00–0:07　旁白　…　字幕　…」→ 旁白那一段。 */
function narration(text: string, label: string, where: string): string {
  const m = new RegExp(`^${label}　\\d+:\\d\\d–\\d+:\\d\\d　旁白　(.+?)　字幕　.+$`).exec(text);
  if (!m) throw new Error(`${where}：看不懂「${label}」：${text.slice(0, 40)}`);
  return m[1].trim();
}

/** 整句台詞外層的一對“”拿掉（裡面可以再有引號）；開頭那個“不是在句尾關上的，照原文。 */
export function unquote(s: string): string {
  if (!s.startsWith('“') || !s.endsWith('”')) return s;
  let depth = 0;
  for (let i = 0; i < s.length; i++) {
    if (s[i] === '“') depth++;
    if (s[i] === '”' && --depth === 0) return i === s.length - 1 ? s.slice(1, -1) : s;
  }
  return s;
}

export function parseSxActivities(blocks: ReadonlyArray<DocxBlock>): Activity[] {
  const starts = blocks.flatMap((b, i) => (b.kind === 'p' && HEAD.test(b.text) ? [i] : []));
  return starts.map((at, k) => {
    const [, no, chapter] = HEAD.exec((blocks[at] as { text: string }).text)!;
    const id = `SX-${no}`;
    if (Number(no) !== k + 1) throw new Error(`編號不連續：第 ${k + 1} 支是 ${id}`);
    const moduleNo = moduleOfActivityId(id);
    if (!moduleNo || SX_CHAPTERS[moduleNo - 16] !== chapter.trim()) {
      throw new Error(`${id}：維度「${chapter}」與模組對不上`);
    }
    const p = (offset: number): string => {
      const b = blocks[at + offset];
      if (!b || b.kind !== 'p') throw new Error(`${id}：第 ${offset} 段不是文字`);
      return b.text.trim();
    };
    const table = blocks[at + 7];
    if (!table || table.kind !== 'table' || table.rows.length !== 5) throw new Error(`${id}：分鏡表不是四個鏡頭`);

    const meta = META.exec(p(2));
    if (!meta) throw new Error(`${id}：看不懂這一行：${p(2)}`);
    const [, ageLabel, lo, hi] = meta;

    const shots = table.rows.slice(1).map((row, i) => {
      const where = `${id} 鏡頭 ${i + 1}`;
      if (row[0].split('\n')[0] !== `镜头 ${i + 1}`) throw new Error(`${where}：鏡次讀到「${row[0]}」`);
      const lines = row[1].split('\n');
      return { say: unquote(labelled(lines[0], '成人说', where)), child: labelled(lines[1], '孩子做', where) };
    });

    const easier = labelled(p(11), '简化', id);
    const harder = labelled(p(12), '进阶', id);
    const guide: ActivityGuide = {
      length: `${lo}–${hi} 分钟`,
      intro: narration(p(6), '片头', id),
      principles: [],
      prep: {},
      shots: shots.map((s, i) => ({ name: `镜头 ${i + 1}`, say: s.say })),
      reactions: [],
      mistakes: [],
      down: easier,
      up: harder,
      progress: [labelled(p(13), '本轮观察', id)],
      outro: narration(p(8), '片尾', id),
    };
    return {
      id,
      title: p(1),
      moduleNo,
      targetMonth: null,
      ageMonths: parseAgeRange(ageLabel),
      ageLabel,
      people: '',
      dimensions: [...MODULE_DIMENSIONS[moduleNo]],
      targets: [],
      avoidIf: [],
      durationMin: Number(hi),
      equipment: [],
      need: labelled(p(4), '准备材料', id),
      trains: labelled(p(3), '本次目标', id),
      steps: shots.map(s => ({ imageUrl: null, instruction: s.child })),
      easier,
      harder,
      tip: labelled(p(10), '参与支持', id),
      deeper: '',
      guide,
      videoUrl: null,
      posterUrl: null,
      videoSeconds: null,
      active: true,
    };
  });
}

export function readSxActivities(root: string): Activity[] {
  const list = parseSxActivities(readDocxBlocks(readFileSync(path.join(root, SX_DOCX))));
  if (list.length !== SX_ACTIVITY_COUNT) throw new Error(`增補冊應有 ${SX_ACTIVITY_COUNT} 支，讀到 ${list.length} 支`);
  return list;
}

/** 示範片網址與封面不寫：留 NULL（從沒設過），由後台上傳。 */
export function renderSxSql(list: ReadonlyArray<Activity>): string {
  const json = (v: unknown) => str(JSON.stringify(v));
  const rows = list.map(a => {
    return '  (' + [
      str(a.id), str(a.title), a.moduleNo, a.ageMonths.min, a.ageMonths.max, str(a.ageLabel),
      json(a.dimensions), json(a.targets), json(a.avoidIf), a.durationMin, json(a.equipment),
      str(a.need), str(a.trains), json(a.steps), str(a.easier), str(a.harder), str(a.tip), json(a.guide), 1,
    ].join(', ') + ')';
  });
  const columns = [
    'id', 'title', 'module_no', 'age_min_month', 'age_max_month', 'age_label',
    'dimensions', 'targets', 'avoid_if', 'duration_min', 'equipment',
    'need', 'trains', 'steps', 'easier', 'harder', 'tip', 'guide', 'active',
  ];
  return [
    'INSERT INTO `activities`',
    `  (${columns.map(c => `\`${c}\``).join(', ')})`,
    'VALUES',
    rows.join(',\n'),
    'ON DUPLICATE KEY UPDATE `id` = `activities`.`id`;',
    '',
  ].join('\n');
}

/** 換掉兩個標記之間的區段；標記不在就丟例外。 */
export function replaceSxBlock(migration: string, sql: string): string {
  const text = migration.replace(/\r\n/g, '\n');
  const begin = text.indexOf(SX_BEGIN);
  const end = text.indexOf(SX_END);
  if (begin < 0 || end < begin) throw new Error(`${SX_MIGRATION} 找不到增補冊的標記`);
  return `${text.slice(0, begin)}${SX_BEGIN}\n${sql}${text.slice(end)}`;
}

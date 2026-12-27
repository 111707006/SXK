import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { SX_CHAPTERS, SX_MIGRATION, readSxActivities, renderSxSql, replaceSxBlock, unquote } from '../scripts/t2/sxActivities';
import { activityFromRow } from '../src/db/activities';
import { MODULE_DIMENSIONS, moduleOfActivityId, parseAgeRange } from '../src/t2/activitySeed';
import { DIM_MOD } from '../src/t2/activityMatch';
import { planPeriod } from '../src/t2/trainingPush';
import { MODULE_TITLES_SC, moduleHeading } from '../src/t2/trainingCopy';
import { DIMENSION_CODES } from '../src/t2/types';
import type { ModuleNo } from '../src/t2/types';
import { readCheckinCreate } from '../src/t2/practice';
import { ACTIVITY_ID_PATTERN, planActivityImport } from '../src/utils/activityAdmin';
import { readGuide } from '../src/utils/activityGuide';

/** 8 歲以上增補冊 135 支（客戶 2026-12-27）。 */
const list = readSxActivities(process.cwd());
const migration = readFileSync(SX_MIGRATION, 'utf8').replace(/\r\n/g, '\n');

describe('增補冊 → 活動庫', () => {
  it('遷移檔就是腳本重跑的結果', () => {
    expect(replaceSxBlock(migration, renderSxSql(list))).toBe(migration);
  });

  it('135 支、編號連續、九個維度各 15 支、起齡 8／10／12 歲', () => {
    expect(list.map(a => a.id)).toEqual(Array.from({ length: 135 }, (_, i) => `SX-${String(i + 1).padStart(3, '0')}`));
    for (let m = 16; m <= 24; m++) expect(list.filter(a => a.moduleNo === m)).toHaveLength(15);
    const byAge = (label: string) => list.filter(a => a.ageLabel === label).length;
    expect([byAge('8岁起'), byAge('10岁起'), byAge('12岁起')]).toEqual([41, 56, 38]);
  });

  it('第一支逐欄對原文', () => {
    const a = list[0];
    expect(a.title).toBe('两条路哪条赶得上');
    expect(a.ageMonths.min).toBe(120);
    expect(a.trains).toBe('结合路程与开放时间，为同伴选择可行路线。');
    expect(a.need).toBe('两条纸带画路线，写上图书馆和时间，准备两个箭头。');
    expect(a.steps[2]).toEqual({ imageUrl: null, instruction: '沿乙路移箭头到东门，算出四点十五分。' });
    expect(a.guide!.length).toBe('6–8 分钟');
    expect(a.guide!.shots[1]).toEqual({ name: '镜头 2', say: '甲路走十分钟，西门三点半关。能走吗？' });
    expect(a.guide!.down).toBe('先把已关的门用叉号标出。');
    expect(a.guide!.progress).toEqual(['一次选路中，记录孩子是否核对了路程和开门时间。']);
  });

  it('每一支四步、四句台詞，腳本過得了後台的檢查（在後台改一個字存檔不會被退）', () => {
    for (const a of list) {
      expect(a.steps, a.id).toHaveLength(4);
      expect(a.guide!.shots.every(s => s.say), a.id).toBe(true);
      expect(readGuide(a.guide), a.id).toEqual({ ok: true, guide: a.guide });
      expect(a.need.length <= 255 && a.trains.length <= 255 && a.title.length <= 128, a.id).toBe(true);
    }
  });

  it('關注對象（診斷名稱）與給拍片的人看的段落不進活動庫', () => {
    const sql = renderSxSql(list);
    for (const w of ['关注对象', '注意力不足、', '学习障碍', '抽动症', '情绪障碍', '镜头拍', '字幕　', '衔接　']) {
      expect(sql.includes(w), w).toBe(false);
    }
  });

  it('重跑不覆蓋：只有新增，沒有 UPDATE／DELETE，示範片網址不寫', () => {
    const sql = renderSxSql(list);
    expect(sql).toContain('ON DUPLICATE KEY UPDATE `id` = `activities`.`id`;');
    expect(sql.match(/;/g)).toHaveLength(1);
    expect(sql).not.toContain('video_url');
  });

  it('讀得回來：一列 → 活動', () => {
    const a = list[134];
    const row = {
      id: a.id, title: a.title, module_no: a.moduleNo, target_month: null, age_min_month: a.ageMonths.min,
      age_max_month: a.ageMonths.max, age_label: a.ageLabel, dimensions: a.dimensions, targets: [], avoid_if: [],
      duration_min: a.durationMin, equipment: [], need: a.need, trains: a.trains, steps: a.steps, easier: a.easier,
      harder: a.harder, tip: a.tip, guide: a.guide, active: 1,
    };
    expect(activityFromRow(row)).toEqual(a);
  });
});

describe('編號與模組', () => {
  it('章名＝家長端的模組名；片庫標題到二十四', () => {
    SX_CHAPTERS.forEach((name, i) => expect(MODULE_TITLES_SC[(16 + i) as ModuleNo]).toBe(name));
    expect(moduleHeading(24)).toBe('模组二十四 · 动作适配与日常参与');
  });

  it.each([['A001', 1], ['A300', 15], ['SX-001', 16], ['SX-015', 16], ['SX-016', 17], ['SX-135', 24]])('%s → 模組 %i', (id, m) => {
    expect(moduleOfActivityId(id)).toBe(m);
  });
  it.each(['A000', 'A301', 'SX-000', 'SX-136', 'SX001', 'B001'])('%s 不在範圍', id => {
    expect(moduleOfActivityId(id)).toBeNull();
  });

  it('推送看的維度 → 模組，與新模組的維度是同一種對法', () => {
    for (let m = 16 as ModuleNo; m <= 24; m = (m + 1) as ModuleNo) {
      expect(DIMENSION_CODES.filter(d => DIM_MOD[d].includes(m)).sort()).toEqual([...MODULE_DIMENSIONS[m]].sort());
    }
  });

  it('後台與打卡都收 SX 編號；帶路徑符號的不收', () => {
    expect(ACTIVITY_ID_PATTERN.test('SX-001')).toBe(true);
    for (const bad of ['SX-1', 'SX-0001', '../x', 'SX-001/', 'sx-001']) expect(ACTIVITY_ID_PATTERN.test(bad), bad).toBe(false);
    expect(readCheckinCreate({ activityId: 'SX-001' })).toEqual({ ok: true, value: { activityId: 'SX-001' } });
  });

  it('批量匯入標籤：SX 的模組對得上才收', () => {
    const ids = new Set(['SX-016']);
    const plan = (moduleNo: number) => planActivityImport({ rows: [{ id: 'SX-016', moduleNo, targetMonth: 96 }] }, ids);
    expect(plan(17)).toMatchObject({ ok: true, ready: [{ id: 'SX-016' }], failed: [] });
    expect(plan(1)).toMatchObject({ ok: true, ready: [], failed: [{ id: 'SX-016' }] });
  });

  it('「8岁起」→ 96 個月到平台上限', () => {
    expect(parseAgeRange('8岁起').min).toBe(96);
    expect(() => parseAgeRange('起')).toThrow();
  });

  it('台詞外層的引號', () => {
    expect(unquote('“好”')).toBe('好');
    expect(unquote('“念“开始”。”')).toBe('念“开始”。');
    expect(unquote('“甲”和“乙”')).toBe('“甲”和“乙”');
  });
});

describe('推送：片子上架之後才排得到', () => {
  const withClip = (id: string, over = {}) => ({ ...list.find(a => a.id === id)!, videoUrl: `/media/activities/${id}.mp4?v=1`, ...over });
  const pushed = (ageMonth: number, library: typeof list) =>
    new Set(
      planPeriod({
        dimensions: DIMENSION_CODES.map(d => ({ dimensionId: d, band: d === 'COG' ? ('refer' as const) : ('clear' as const), t1Flag: 0 as const })),
        ageMonth,
        library,
        tagged: true,
      }).weeks.flat().map(s => s.activityId).filter(Boolean),
    );

  it('沒有示範片的一支都不排', () => {
    expect(pushed(120, list).size).toBe(0);
  });

  it('有片：九歲多的孩子排得到「8岁起」，五歲的排不到', () => {
    expect(pushed(115, [withClip('SX-002')])).toEqual(new Set(['SX-002']));
    expect(pushed(60, [withClip('SX-002')]).size).toBe(0);
  });
});

it('nginx：SX 編號的示範片、封面、步驟圖上傳也放寬上限（不然正式站回 413）', () => {
  const conf = readFileSync('deploy/nginx.conf', 'utf8');
  const rule = /location ~ "(\^\/api\/admin\/activities\/[^"]+)"/.exec(conf)![1];
  for (const p of ['A001/video', 'SX-001/video', 'SX-135/poster', 'SX-002/steps/1/image']) {
    expect(new RegExp(rule).test(`/api/admin/activities/${p}`), p).toBe(true);
  }
  expect(new RegExp(rule).test('/api/admin/activities/SX-001')).toBe(false);
});

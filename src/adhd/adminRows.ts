/**
 * 成人 ADHD 後台：列表與導出的一行（設計第 2.3、5 節）。一筆評估一行。
 *
 * 導出的數字**直接讀存下的那份個案 JSON**（客戶頁面 `APP.d.s2.summary` 算好的），不重算；讀不到的格子留空。
 * 前後端共用（列表的型別；導出的欄位只有伺服器用）。
 */

import { PSYCH_AREAS, PSYCH_CHILD_TIERS, PSYCH_TIERS, psychChildResult, psychResult } from './psychPayload';
import { CHILD_TIERS, childDoneIds, childSummaryOf, childTopTier } from './childPayload';

export const ADHD_PAGE_SIZE = 100;

export interface AdhdAdminListItem {
  id: number;
  /** 成人篩查平台的模組（`ADULT_MODULES`，2026-12-02）。 */
  module: string;
  userId: number;
  subjectName: string;
  phone: string | null;
  companyName: string | null;
  conclusionStatus: string;
  conclusionTitle: string;
  createdAt: string | null;
  updatedAt: string | null;
}

export interface AdhdAdminPage {
  rows: AdhdAdminListItem[];
  total: number;
  page: number;
  pageSize: number;
}

/** 九個面向（客戶頁面 `DOMAINS` 的 key 與短名，依頁面順序）。 */
export const OBS_DOMAIN_COLUMNS: readonly { key: string; name: string }[] = [
  { key: 'att', name: '注意容易分散' },
  { key: 'ini', name: '事情难开始' },
  { key: 'org', name: '安排与排序' },
  { key: 'wm', name: '记事与时间感' },
  { key: 'mot', name: '持续投入与完成' },
  { key: 'hyp', name: '坐不住／小动作' },
  { key: 'imp', name: '冲动与打断' },
  { key: 'noi', name: '脑中思绪不停' },
  { key: 'emo', name: '情绪起伏／易生气' },
];

export const EXPORT_HEADER: readonly string[] = [
  '姓名', '电话', '单位', '评估日期', '年龄', '性别', '用药状态', '主要结论',
  'ADHD筛查 达标（/6）', 'ADHD量表 注意（/9）', 'ADHD量表 多动冲动（/9）',
  '症状量表 填写来源', '症状量表 明显／严重（/30）',
  ...OBS_DOMAIN_COLUMNS.map(d => `${d.name}（明显／严重）`),
  '三项资料有提示（/3）', '想改善的事（件）',
];

const obj = (v: unknown): Record<string, any> | null => (typeof v === 'object' && v !== null && !Array.isArray(v) ? (v as Record<string, any>) : null);
const num = (v: unknown): number | null => (typeof v === 'number' && Number.isFinite(v) ? v : null);
const str = (v: unknown): string => (typeof v === 'string' ? v : '');

/** 一份個案 JSON → 導出那一行從「年龄」之後的欄位（姓名、電話、單位、日期由呼叫端給）。 */
export function exportCellsOf(payload: unknown): (string | number | null)[] {
  const p = obj(payload);
  const basics = obj(p?.basics);
  const s2 = obj(obj(p?.data)?.s2);
  const sum = obj(s2?.summary);
  const asrs6 = obj(sum?.asrs6);
  const asrs18 = obj(sum?.asrs18);
  const obs = obj(sum?.obs30);
  const domains = (Array.isArray(obs?.domains) ? obs!.domains.map(obj) : []).filter((d: Record<string, any> | null): d is Record<string, any> => d !== null);
  const conv = obj(sum?.convergence);
  const copm = obj(sum?.copm);

  const obsSource = !obs
    ? ''
    : obs.mode === 'observer'
      ? `知情人${str(obs.relation) ? `（${str(obs.relation)}）` : ''}`
      : obs.mode === 'self'
        ? '本人'
        : '';
  const obsTotal = domains.length ? domains.reduce((n, d) => n + (num(d.notableCount) ?? 0), 0) : null;
  const domainCell = (key: string) => {
    const d = domains.find(x => x.key === key);
    const n = num(d?.notableCount);
    const of = num(d?.itemCount);
    return n === null || of === null ? null : `${n}/${of}`;
  };

  return [
    str(basics?.age) || str(basics?.ageYears),
    str(basics?.sex),
    str(basics?.med),
    str(obj(s2?.conclusion)?.title),
    num(asrs6?.shadedCount),
    num(asrs18?.frequentAttention),
    num(asrs18?.frequentHyperactiveImpulsive),
    obsSource,
    obsTotal,
    ...OBS_DOMAIN_COLUMNS.map(d => domainCell(d.key)),
    num(conv?.hits),
    num(copm?.completeCount),
  ];
}

// ── 成人心理（2026-12-02）：導出的欄位。一樣直接讀存下的個案 JSON；整體關注程度與各方面分數照頁面的規則算（`psychPayload.ts`）。


export const PSYCH_EXPORT_HEADER: readonly string[] = [
  '姓名', '电话', '单位', '评估日期', '年龄', '生活状态', '填写人', '整体关注程度', '总分（/140）',
  ...PSYCH_AREAS.map(a => `${a.name}（/20）`),
];

const PSYCH_GROUPS: Record<string, string> = {
  study: '大学与学习',
  work: '工作与日常生活',
  primary: '小学',
  middle: '初中',
  high: '高中',
};

/** 兒童青少年版（2026-12-17）：欄位同成人版，「生活状态」換成「就读学段」、結論照兒童版的規則。 */
export const PSYCH_CHILD_EXPORT_HEADER: readonly string[] = PSYCH_EXPORT_HEADER.map(h =>
  h === '生活状态' ? '就读学段' : h === '整体关注程度' ? '结果' : h,
);

/** 一份個案 JSON → 導出那一行從「年龄」之後的欄位。形狀不對的格子留空。 */
export function psychExportCellsOf(payload: unknown, child = false): (string | number | null)[] {
  const p = obj(payload);
  const screen = obj(p?.screen);
  const ok = !!screen && PSYCH_AREAS.every(a => Array.isArray(obj(screen[a.key])?.a) && obj(screen[a.key])!.a.length === 5);
  const answers = screen as Record<string, { a: (number | null)[] }>;
  const r = !ok ? null : child ? psychChildResult(answers) : psychResult(answers);
  const tiers: readonly { title: string }[] = child ? PSYCH_CHILD_TIERS : PSYCH_TIERS;
  const role = str(p?.role);
  return [
    num(p?.age),
    PSYCH_GROUPS[str(p?.group)] ?? str(p?.group),
    role === '家属' ? `家属${str(p?.filler) ? `（${str(p?.filler)}）` : ''}` : role,
    r ? tiers[r.tier].title : '',
    r?.total ?? null,
    ...PSYCH_AREAS.map(a => r?.domains.find(d => d.key === a.key)?.score ?? null),
  ];
}

// ── 兒少 ADHD（2026-12-13）：導出的欄位。孩子的基本資料讀客戶頁面的備份；分數讀 bridge 用頁面自己的計分算好、
// 一起存下的摘要（`childPayload.ts` 的 `summary`，同報告「本次结果一览」），伺服器不重算。每個孩子適用的量表不同，
// 所以分數放在一格裡、一份量表一行。
export const CHILD_EXPORT_HEADER: readonly string[] = [
  '孩子称呼', '电话', '单位', '评估日期', '出生日期', '性别', '在读年级', '填写人', '关注方向', '已完成量表（份）',
  '最高关注程度', ...CHILD_TIERS.slice(0, 3).map(t => `${t.title}（项）`), '各量表分数',
];
const CHILD_FOCUS: Record<string, string> = { both: '注意力与学习', attention: '注意力与多动', learning: '学习困难' };
const CHILD_SEX: Record<string, string> = { male: '男', female: '女' };
const CHILD_GRADES = ['未入小学', '小学一年级', '小学二年级', '小学三年级', '小学四年级', '小学五年级', '小学六年级', '初一', '初二', '初三', '高一', '高二', '高三'];
/** 一份備份 → 導出那一行從「出生日期」之後的欄位。形狀不對的格子留空。 */
export function childExportCellsOf(payload: unknown): (string | number | null)[] {
  const s = obj(obj(payload)?.session);
  const grade = num(s?.grade);
  const done = childDoneIds(payload);
  const forms = childSummaryOf(payload);
  const nodes = forms ? forms.flatMap(f => f.nodes) : [];
  return [
    str(s?.dob),
    CHILD_SEX[str(s?.sex)] ?? '',
    grade === null ? '' : grade === -1 ? '其他学段' : (CHILD_GRADES[grade] ?? ''),
    str(s?.role),
    CHILD_FOCUS[str(s?.focus)] ?? str(s?.focus),
    done.length,
    childTopTier(forms)?.title ?? '',
    ...CHILD_TIERS.slice(0, 3).map(t => (forms ? nodes.filter(n => n.level === t.title).length : null)),
    forms
      ? forms.map(f => `${f.title}：${f.nodes.map(n => `${n.label} ${n.value}（${n.level}）`).join('；')}`).join('\n')
      : '',
  ];
}

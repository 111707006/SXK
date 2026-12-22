/**
 * 「训练情况」的 `.xlsx`（使用者 2026-12-22）：與畫面同一份 `TrainingOverview`，照當下的篩選與排序，不分頁。
 * ⚠️ 只給伺服器載（exceljs 不進前端 bundle）。
 */
import ExcelJS from 'exceljs';
import { MOOD_LABEL, PASS_SOURCE_LABEL, TRAINING_STATUS_LABEL, type TrainingOverview, type TrainingRow } from './trainingStatus';

const HEADER = [
  '孩子名字', '手机', '状态', '快到期', '第几期', '第几周', '本周打卡次数', '本周练了几支', '累计打卡次数',
  '最近打卡', '几天没打卡', '最近心情', '使用权开始', '使用权到期', '还剩几天', '来源',
];

/** `serviceRelations` 開著才有「推荐人」一欄（同畫面）。 */
export function trainingHeader(serviceRelations: boolean): string[] {
  return serviceRelations ? [...HEADER, '推荐人'] : HEADER;
}

export function trainingCells(r: TrainingRow, serviceRelations: boolean): Array<string | number | null> {
  const cells = [
    r.childName ?? '',
    r.phone ?? '',
    TRAINING_STATUS_LABEL[r.status],
    r.expiring ? '是' : '',
    r.plan?.periodNo ?? null,
    r.plan?.weekIndex ?? null,
    r.weekSessions,
    r.weekActivities,
    r.totalSessions,
    r.lastCheckinDate ?? '',
    r.daysSinceCheckin,
    r.lastMood ? MOOD_LABEL[r.lastMood.mood] : '',
    r.startsOn ?? '',
    r.endsOn ?? '',
    r.daysLeft,
    r.passSource ? PASS_SOURCE_LABEL[r.passSource] : '',
  ];
  return serviceRelations ? [...cells, r.service?.referrerName ?? ''] : cells;
}

/** `训练情况-YYYYMMDD.xlsx`；`today` 是上海的日曆日。 */
export function trainingFileName(today: string): string {
  return `训练情况-${today.replace(/-/g, '')}.xlsx`;
}

export async function trainingWorkbook(overview: TrainingOverview, serviceRelations: boolean): Promise<Buffer> {
  const wb = new ExcelJS.Workbook();
  const sheet = wb.addWorksheet('训练情况');
  sheet.addRow(trainingHeader(serviceRelations)).font = { bold: true };
  sheet.views = [{ state: 'frozen', ySplit: 1 }];
  for (const r of overview.rows) {
    // 電話當文字：數字格會被 Excel 寫成 1.38E+10。
    sheet.addRow(trainingCells(r, serviceRelations)).getCell(2).numFmt = '@';
  }
  sheet.columns.forEach(col => { col.width = 14; });
  return Buffer.from(await wb.xlsx.writeBuffer());
}

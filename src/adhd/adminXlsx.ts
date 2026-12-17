/**
 * 成人篩查後台導出的 `.xlsx`（設計第 5 節）：一次導出一個模組（兩個模組的欄位不同），一筆評估一行。
 * ⚠️ 只給伺服器載（exceljs 不進前端 bundle）。
 */
import ExcelJS from 'exceljs';
import { shanghaiDate } from '../admin/summaryXlsx';
import {
  CHILD_EXPORT_HEADER,
  EXPORT_HEADER,
  PSYCH_CHILD_EXPORT_HEADER,
  PSYCH_EXPORT_HEADER,
  childExportCellsOf,
  exportCellsOf,
  psychExportCellsOf,
  type AdhdAdminListItem,
} from './adminRows';
import type { AdultModule } from './page';

const SHEET: Record<
  AdultModule,
  { name: string; header: readonly string[]; cells: (p: unknown) => (string | number | null)[]; wrapLast?: boolean }
> = {
  adhd: { name: '成人ADHD评估', header: EXPORT_HEADER, cells: exportCellsOf },
  psych: { name: '情绪行为筛查', header: PSYCH_EXPORT_HEADER, cells: psychExportCellsOf },
  child: { name: '儿少ADHD评估', header: CHILD_EXPORT_HEADER, cells: childExportCellsOf, wrapLast: true },
  psych_child: { name: '儿少情绪行为筛查', header: PSYCH_CHILD_EXPORT_HEADER, cells: p => psychExportCellsOf(p, true) },
};

/** `成人ADHD评估-YYYYMMDD.xlsx`／`情绪行为筛查-YYYYMMDD.xlsx`，日期是中國時間的今天。 */
export function adhdExportFileName(now: Date, module: AdultModule = 'adhd'): string {
  return `${SHEET[module].name}-${shanghaiDate(now).replace(/-/g, '')}.xlsx`;
}

export async function adhdWorkbook(
  rows: Array<AdhdAdminListItem & { payload: unknown }>,
  module: AdultModule = 'adhd',
): Promise<Buffer> {
  const spec = SHEET[module];
  const wb = new ExcelJS.Workbook();
  const sheet = wb.addWorksheet(spec.name);
  sheet.addRow([...spec.header]).font = { bold: true };
  for (const r of rows) {
    // 分數格寫成文字（`2/3` 不會被 Excel 當成日期）；整數照數字。
    sheet.addRow([
      r.subjectName,
      r.phone ?? '',
      r.companyName ?? '',
      r.createdAt ? shanghaiDate(r.createdAt) : '',
      ...spec.cells(r.payload).map(v => (v === null ? '' : v)),
    ]);
  }
  sheet.columns.forEach(c => {
    c.width = 14;
  });
  // 兒少最後一欄「各量表分数」一份量表一行：加寬、自動換行、靠上。
  if (spec.wrapLast) {
    const last = sheet.getColumn(spec.header.length);
    last.width = 70;
    last.alignment = { wrapText: true, vertical: 'top' };
  }
  sheet.views = [{ state: 'frozen', ySplit: 1 }];
  return Buffer.from(await wb.xlsx.writeBuffer());
}

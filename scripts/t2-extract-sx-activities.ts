/**
 * 8 歲以上增補冊 135 支（客戶 2026-12-27）：`NEWT2/` 的 docx → 遷移 `2026-12-27-sx-activities.sql` 標記之間的 INSERT。
 *
 *   npx tsx scripts/t2-extract-sx-activities.ts           # 寫檔
 *   npx tsx scripts/t2-extract-sx-activities.ts --check   # 只比對，有差異就 exit 1
 */
import { readFileSync, writeFileSync } from 'node:fs';
import { SX_MIGRATION, readSxActivities, renderSxSql, replaceSxBlock } from './t2/sxActivities';

const list = readSxActivities(process.cwd());
const current = readFileSync(SX_MIGRATION, 'utf8').replace(/\r\n/g, '\n');
const next = replaceSxBlock(current, renderSxSql(list));
console.log(`增補冊 ${list.length} 支`);
if (process.argv.includes('--check')) {
  if (current !== next) {
    console.error(`✗ ${SX_MIGRATION} 與重跑結果不同。`);
    process.exit(1);
  }
  console.log(`✓ ${SX_MIGRATION} 與重跑結果一致`);
} else {
  writeFileSync(SX_MIGRATION, next, 'utf8');
  console.log(`✓ 寫出 ${SX_MIGRATION}`);
}

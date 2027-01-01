/**
 * 重做成人篩查的小字檔 `src/fonts/noto-sans-sc-<版本>-adhd.woff2`：
 *
 *   python -m pip install fonttools brotli     # 第一次
 *   npx tsx scripts/font-site-subset.ts
 *
 * 什麼時候要跑：`test/siteFont.test.ts` 說少了哪個字的時候（登入、首頁、結果列表的文案改了），
 * 或升級 `@fontsource-variable/noto-sans-sc` 的時候。來源就是套件裡的那 101 片，不必另外下載字型。
 */
import { spawnSync } from 'node:child_process';
import { createRequire } from 'node:module';
import path from 'node:path';
import { siteCodePoints } from './font/siteChars';
import { SITE_FONT_FILE } from './font/siteFont';

const root = process.cwd();
const pkg = path.dirname(createRequire(path.join(root, 'package.json')).resolve('@fontsource-variable/noto-sans-sc/package.json'));
const points = siteCodePoints(root);
const run = spawnSync(
  process.env.PYTHON || 'python',
  [path.join(root, 'scripts/font/merge_slices.py'), path.join(pkg, 'files'), path.join(root, SITE_FONT_FILE)],
  { input: JSON.stringify(points), stdio: ['pipe', 'inherit', 'inherit'] },
);
if (run.error) console.error(`✗ 找不到 Python（${run.error.message}）。裝好之後可以用環境變數 PYTHON 指定。`);
process.exit(run.status ?? 1);

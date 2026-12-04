-- ============================================================
-- 迁移：成人筛查平台的「模组」（2026-12-02）
-- 日期：2026-12-02
-- ============================================================
--
-- 成人 ADHD 扩充成成人筛查平台，成人心理是第二个模组（src/adhd/page.ts 的 ADULT_PAGES）。
-- 两个模组的评估存在同一张 adhd_assessments，用 module 分；既有的列都是 ADHD（DEFAULT 'adhd'）。
-- 后台帐号能看哪些模组：admin_users.adult_modules（逗号分隔；NULL ＝ 全部，既有帐号照旧看得到全部）。
--
-- 只加不删。**可以重复执行**：栏位或索引已经在，deploy/migrate.mjs 认得「已存在」的错误码（ER_DUP_FIELDNAME、
-- ER_DUP_KEYNAME），跳过、继续。
--
--   node deploy/migrate.mjs            ← 只检查
--   node deploy/migrate.mjs --confirm  ← 真的执行
--
-- 【什么时候跑】
-- 成人 ADHD 的资料库 sxk_adhd_db，在部署新版程式码之前。专案 A、B 的库不必跑（跑了只多两个用不到的栏位）。

ALTER TABLE `adhd_assessments`
  ADD COLUMN `module` VARCHAR(20) NOT NULL DEFAULT 'adhd' AFTER `user_id`;

ALTER TABLE `adhd_assessments`
  ADD INDEX `idx_module_created` (`module`, `created_at`);

ALTER TABLE `admin_users`
  ADD COLUMN `adult_modules` VARCHAR(100) NULL DEFAULT NULL;

-- 验证（deploy/migrate.mjs 跑这几句，_ok 必须大于 0、_gone 必须是 0）
SELECT COUNT(*) AS adhd_assessments_module_ok
  FROM information_schema.COLUMNS
 WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'adhd_assessments'
   AND COLUMN_NAME = 'module' AND COLUMN_DEFAULT IN ('adhd', '''adhd''');

SELECT COUNT(*) AS adhd_assessments_module_index_ok
  FROM information_schema.STATISTICS
 WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'adhd_assessments' AND INDEX_NAME = 'idx_module_created';

SELECT COUNT(*) AS admin_users_adult_modules_ok
  FROM information_schema.COLUMNS
 WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'admin_users' AND COLUMN_NAME = 'adult_modules';

-- 既有的列都由 DEFAULT 填成 adhd，一列都不该是空的。
SELECT COUNT(*) AS adhd_assessments_unmoduled_gone
  FROM `adhd_assessments`
 WHERE `module` IS NULL OR `module` = '';

-- ============================================================
-- 迁移：home_media 的 slot 多一个值 card_report（客户 2026-12-21：「评估报告」页「这次的报告」那张大卡的图要能在后台换）
-- 日期：2026-12-22
-- ============================================================
--
-- 只把 ENUM 加长，不删、不改既有资料。**完全可以重复执行**：slot 已经有 card_report 就什么都不做。
--
--   node deploy/migrate.mjs            ← 只检查
--   node deploy/migrate.mjs --confirm  ← 真的执行
--
-- 【什么时候跑】
-- **部署新版程式码之前**：专案 A 与篩查系统（B）两个库都要跑（A 要先跑过 2026-10-23-home-media.sql，B 要先跑过
-- 2026-12-21-home-media-login-ad.sql）。新版后台多一块「评估报告页 · 「这次的报告」卡的图」；没跑这份就上传，
-- INSERT 会因 ENUM 不认得而 500。反过来（先跑迁移、还没部署）是安全的：旧版程式码不写、也不读 card_report。
--
-- 写法同 2026-12-21-home-media-card-plan.sql：从栏位现在的定义接着加，不写死整串 ENUM，跟别的往同一栏加值的迁移
-- 谁先谁后都可以。deploy/schema.sql 的 CREATE TABLE `home_media` 写的是加完之后的样子。

SET @slot_type := (
  SELECT COLUMN_TYPE FROM information_schema.COLUMNS
   WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'home_media' AND COLUMN_NAME = 'slot'
);
SET @sql := IF(
  @slot_type IS NULL OR LEFT(@slot_type, 5) <> 'enum(' OR LOCATE('''card_report''', @slot_type) > 0,
  'SELECT 1',
  CONCAT('ALTER TABLE `home_media` MODIFY `slot` ', LEFT(@slot_type, CHAR_LENGTH(@slot_type) - 1), ',''card_report'') NOT NULL')
);
PREPARE stmt FROM @sql;
EXECUTE stmt;
DEALLOCATE PREPARE stmt;

-- 验证（deploy/migrate.mjs 跑这几句，_ok 必须回 1）。只看「有没有 card_report」，不比对整串：别的迁移加的值不该让这一句变红。
SELECT COUNT(*) AS home_media_card_report_slot_ok FROM information_schema.COLUMNS
 WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'home_media' AND COLUMN_NAME = 'slot'
   AND LOCATE('''card_report''', COLUMN_TYPE) > 0 AND IS_NULLABLE = 'NO';

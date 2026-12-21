-- ============================================================
-- 迁移：home_media 的 slot 多两个值 card_t1、card_training（客户 11/03 第 7 页，规格 docs/specs/client-changes-2026-11-03.md）
-- 日期：2026-11-07
-- ============================================================
--
-- 只把 ENUM 加长（原本两个值的顺序与意思不变），不删、不改既有资料。**完全可以重复执行**：已经有的值不再加。
--
--   node deploy/migrate.mjs            ← 只检查
--   node deploy/migrate.mjs --confirm  ← 真的执行
--
-- 【什么时候跑】
-- **部署新版程式码之前**（只有专案 A，要先跑过 2026-10-23-home-media.sql）。新版后台「首页素材」多两块：
-- 首页 T1 卡与「线上家庭个性化训练」卡的图；没跑这份就上传，INSERT 会因 ENUM 不认得而 500。
-- 反过来（先跑迁移、还没部署）是安全的：旧版程式码只写 splash／banner。
--
-- 【两个新值】
-- card_t1、card_training：只收图片，取启用中排序最前的一张；没有就首页照旧用内建的图。

-- 【2026-12-21 改写】原本是一句写死整串的
--   ALTER TABLE `home_media` MODIFY `slot` ENUM('splash','banner','card_t1','card_training') NOT NULL
-- migrate.mjs 每次都把全部迁移再跑一遍，后来的迁移往同一栏加了值（2026-12-21 的 card_plan 等）之后，这一句重跑会把那些值拿掉。
-- 改成「从栏位现在的定义接着加、已经有就不动」（说明见 2026-12-21-home-media-card-plan.sql）。
-- 在还没跑过的库上结果与原本一字不差：enum('splash','banner','card_t1','card_training')。

SET @slot_type := (
  SELECT COLUMN_TYPE FROM information_schema.COLUMNS
   WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'home_media' AND COLUMN_NAME = 'slot'
);
SET @sql := IF(
  @slot_type IS NULL OR LEFT(@slot_type, 5) <> 'enum(' OR LOCATE('''card_t1''', @slot_type) > 0,
  'SELECT 1',
  CONCAT('ALTER TABLE `home_media` MODIFY `slot` ', LEFT(@slot_type, CHAR_LENGTH(@slot_type) - 1), ',''card_t1'') NOT NULL')
);
PREPARE stmt FROM @sql;
EXECUTE stmt;
DEALLOCATE PREPARE stmt;

SET @slot_type := (
  SELECT COLUMN_TYPE FROM information_schema.COLUMNS
   WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'home_media' AND COLUMN_NAME = 'slot'
);
SET @sql := IF(
  @slot_type IS NULL OR LEFT(@slot_type, 5) <> 'enum(' OR LOCATE('''card_training''', @slot_type) > 0,
  'SELECT 1',
  CONCAT('ALTER TABLE `home_media` MODIFY `slot` ', LEFT(@slot_type, CHAR_LENGTH(@slot_type) - 1), ',''card_training'') NOT NULL')
);
PREPARE stmt FROM @sql;
EXECUTE stmt;
DEALLOCATE PREPARE stmt;

-- 验证（deploy/migrate.mjs 跑这几句，_ok 必须回 1）。只看两个值在不在，不比对整串（后来的迁移会再加值）。
SELECT COUNT(*) AS home_media_card_slots_ok FROM information_schema.COLUMNS
 WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'home_media' AND COLUMN_NAME = 'slot'
   AND LOCATE('''card_t1''', COLUMN_TYPE) > 0 AND LOCATE('''card_training''', COLUMN_TYPE) > 0;

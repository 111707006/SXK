-- ============================================================
-- 迁移：home_media 的 slot 多两个值 login、ad，多一栏 company_id（客户 12/21：筛查系统的登录页图片与广告横幅，ADR-0024）
-- 日期：2026-12-21
-- ============================================================
--
-- 只把 ENUM 加长（原本四个值的顺序与意思不变）、加一个可空的栏位；不删、不改既有资料。
-- **完全可以重复执行**：MODIFY 成同一个定义没有副作用；加栏位先查 information_schema，已经有了就跳过。
--
--   node deploy/migrate.mjs            ← 只检查
--   node deploy/migrate.mjs --confirm  ← 真的执行
--
-- 【什么时候跑】
-- **部署新版程式码之前**，A、B、成人筛查三个库都跑（三个库的 schema 保持一致；要先跑过 2026-10-23-home-media.sql
-- 与 2026-11-07-home-media-cards.sql）。新版后台「首页素材」新增素材时 INSERT 会写 company_id；栏位不在就 500。
-- 反过来（先跑迁移、还没部署）是安全的：旧版程式码只写原本四个 slot、不知道 company_id，NULL 留着。
--
-- 【两个新值】
-- login：登录页的图（只收图片，取启用中排序最前的一张；没有就用内建的图）。
-- ad：广告横幅（只收图片，带连结；只有筛查系统用）。
--
-- 【company_id】
-- 只有 slot='ad' 用：NULL＝预设广告（没有归属的家长、以及没有自己广告的合作公司看到的）；
-- 填了＝那一家合作公司自己的广告（有启用中的就只看自己的）。其他 slot 一律 NULL。
-- 不设外键：这张表不含任何家长资料，公司不在了那几列只是再也对不上任何人。

-- 与 deploy/schema.sql 的 CREATE TABLE `home_media` 一致（test/homeMediaShape.test.ts 比对）。
ALTER TABLE `home_media` MODIFY `slot` ENUM('splash','banner','card_t1','card_training','login','ad') NOT NULL;

SET @has_col := (
  SELECT COUNT(*) FROM information_schema.COLUMNS
   WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'home_media' AND COLUMN_NAME = 'company_id'
);
SET @sql := IF(@has_col = 0, 'ALTER TABLE `home_media` ADD COLUMN `company_id` INT UNSIGNED NULL AFTER `link`', 'SELECT 1');
PREPARE stmt FROM @sql;
EXECUTE stmt;
DEALLOCATE PREPARE stmt;

-- 验证（deploy/migrate.mjs 跑这几句，_ok 必须回 1）
SELECT COUNT(*) AS home_media_login_ad_slots_ok FROM information_schema.COLUMNS
 WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'home_media' AND COLUMN_NAME = 'slot'
   AND COLUMN_TYPE = 'enum(''splash'',''banner'',''card_t1'',''card_training'',''login'',''ad'')';
SELECT COUNT(*) AS home_media_company_id_ok FROM information_schema.COLUMNS
 WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'home_media' AND COLUMN_NAME = 'company_id' AND IS_NULLABLE = 'YES';

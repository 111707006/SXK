-- ============================================================
-- 迁移：home_media 的 slot 多两个值 login、ad，多一栏 company_id（客户 12/21：筛查系统的登录页图片与广告横幅，ADR-0024）
-- 日期：2026-12-21
-- ============================================================
--
-- 只把 ENUM 加长（原有的值、顺序与意思不变）、加一个可空的栏位；不删、不改既有资料。
-- **完全可以重复执行**：slot 已经有 login、ad 就不动；加栏位先查 information_schema，已经有了就跳过。
--
-- 【为什么不直接写 MODIFY ... ENUM(整串)】
-- 同一天另一份迁移（2026-12-21-home-media-card-plan.sql）也在加长这个 ENUM。MODIFY 写死整串的话，后跑的那一份
-- 会把先跑的那一份加的值删掉（那个 slot 的列会写不进去）。所以这里**读栏位现在的定义**，缺哪个值就接在最后面，
-- 别人加的值原样留着，两份谁先谁后都可以。三个库的值顺序因此可能不一样，不影响：程式只认值的名字。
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
-- ⚠️ 依賴：`2026-11-07-home-media-cards.sql` 要是「只補缺的值」那一版（分支 feat/training-plan-image-1221 改寫的）。
--    `deploy/migrate.mjs` 每次都把全部遷移重跑一遍；舊的 11-07 寫死四個值的 ENUM，重跑會把這裡加的 login、ad 拿掉。
--    那個改寫合進來之前，這一份不要上任何一個庫。驗證句只看 login、ad 在不在，不管別的值（別的分支會再加）。

-- 加完之后 slot 含 deploy/schema.sql 的 CREATE TABLE `home_media` 列的这几个值（test/homeMediaShape.test.ts 比对）。
SET @slot_now := (
  SELECT COLUMN_TYPE FROM information_schema.COLUMNS
   WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'home_media' AND COLUMN_NAME = 'slot'
);
SET @slot_new := @slot_now;
SET @slot_new := IF(LOCATE('''login''', @slot_new) = 0, CONCAT(LEFT(@slot_new, CHAR_LENGTH(@slot_new) - 1), ',''login'')'), @slot_new);
SET @slot_new := IF(LOCATE('''ad''', @slot_new) = 0, CONCAT(LEFT(@slot_new, CHAR_LENGTH(@slot_new) - 1), ',''ad'')'), @slot_new);
SET @sql := IF(@slot_new <> @slot_now, CONCAT('ALTER TABLE `home_media` MODIFY `slot` ', @slot_new, ' NOT NULL'), 'SELECT 1');
PREPARE stmt FROM @sql;
EXECUTE stmt;
DEALLOCATE PREPARE stmt;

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
   AND COLUMN_TYPE LIKE 'enum(%' AND COLUMN_TYPE LIKE '%''login''%' AND COLUMN_TYPE LIKE '%''ad''%';
SELECT COUNT(*) AS home_media_company_id_ok FROM information_schema.COLUMNS
 WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'home_media' AND COLUMN_NAME = 'company_id' AND IS_NULLABLE = 'YES';

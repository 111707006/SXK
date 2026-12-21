-- ============================================================
-- 迁移：home_media 的 slot 多一个值 card_plan（客户 2026-12-21：线上家庭训练页那张「活动计划」大卡的图要能在后台换）
-- 日期：2026-12-21
-- ============================================================
--
-- 只把 ENUM 加长，不删、不改既有资料。**完全可以重复执行**：slot 已经有 card_plan 就什么都不做。
--
--   node deploy/migrate.mjs            ← 只检查
--   node deploy/migrate.mjs --confirm  ← 真的执行
--
-- 【什么时候跑】
-- **部署新版程式码之前**（只有专案 A，要先跑过 2026-10-23-home-media.sql）。新版后台「首页素材」多一块
-- 「线上家庭训练页 · 活动计划卡的图」；没跑这份就上传，INSERT 会因 ENUM 不认得而 500。
-- 反过来（先跑迁移、还没部署）是安全的：旧版程式码不写、也不读 card_plan。
--
-- 【新值】
-- card_plan：只收图片，取启用中排序最前的一张；没有就照旧用内建插画。与首页训练卡的 card_training 分开。
--
-- 【为什么不直接写 MODIFY ... ENUM('splash','banner',...,'card_plan')】
-- 把整串值写死的 MODIFY 会把「这份迁移不知道的值」拿掉：别的迁移也在往同一栏加值（例如另一条分支的 login、ad），
-- 谁后跑谁就把对方的值删掉，那几列素材的 slot 会变成空字串或整句失败。所以这里**从栏位现在的定义接着加**：
-- 读 information_schema 的 COLUMN_TYPE（例如 enum('splash','banner','card_t1','card_training')），
-- 去掉最后的右括号、接上 ,'card_plan')，原有的值与顺序一个不动。和别的迁移谁先谁后都可以，重跑也不动。
-- （ENUM 的值里没有右括号，最后一个字元一定是收尾的那个。）
-- 2026-11-07-home-media-cards.sql 原本就是写死整串的那种，同一天改成一样的写法 —— migrate.mjs 每次都会把全部迁移
-- 再跑一遍，不改的话它会把 card_plan 拿掉。
-- deploy/schema.sql 的 CREATE TABLE `home_media` 写的是加完之后的样子（test/homeMediaShape.test.ts 比对）。

SET @slot_type := (
  SELECT COLUMN_TYPE FROM information_schema.COLUMNS
   WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'home_media' AND COLUMN_NAME = 'slot'
);
SET @sql := IF(
  @slot_type IS NULL OR LEFT(@slot_type, 5) <> 'enum(' OR LOCATE('''card_plan''', @slot_type) > 0,
  'SELECT 1',
  CONCAT('ALTER TABLE `home_media` MODIFY `slot` ', LEFT(@slot_type, CHAR_LENGTH(@slot_type) - 1), ',''card_plan'') NOT NULL')
);
PREPARE stmt FROM @sql;
EXECUTE stmt;
DEALLOCATE PREPARE stmt;

-- 验证（deploy/migrate.mjs 跑这几句，_ok 必须回 1）。只看「有没有 card_plan」，不比对整串：别的迁移加的值不该让这一句变红。
SELECT COUNT(*) AS home_media_card_plan_slot_ok FROM information_schema.COLUMNS
 WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'home_media' AND COLUMN_NAME = 'slot'
   AND LOCATE('''card_plan''', COLUMN_TYPE) > 0 AND IS_NULLABLE = 'NO';

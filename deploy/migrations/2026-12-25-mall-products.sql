-- ============================================================
-- 迁移：商城商品 mall_products（规格 docs/specs/client-changes-2026-12-25-four-items.md 第 3 节）
-- 日期：2026-12-25
-- ============================================================
--
-- 一张新表，没有任何 ALTER。**完全可以重复执行**：CREATE TABLE IF NOT EXISTS。
--
--   node deploy/migrate.mjs            ← 只检查
--   node deploy/migrate.mjs --confirm  ← 真的执行
--
-- 【什么时候跑】
-- **打开开关 MALL_V2 之前**（只有专案 A 用；筛查系统与成人筛查照例一起跑，三个库的结构要一致）。
-- 开关关着时程式码不碰这张表；开着而表不在，后台「商城商品」会 500、家长端当成没有商品。
--
-- 【一列是什么】
-- 一件商品，后台管。全站一套，不属于任何一家合作公司，也没有家长资料。
-- **这份迁移不放任何商品**：原来商城那 4 件由后台那一颗按钮带入（带入时全部是停用的）。
-- 站内下单（收件地址、付款、出货）是下一步，届时另开订单表指到这里的 id。

CREATE TABLE IF NOT EXISTS `mall_products` (
  `id` INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  `name` VARCHAR(60) NOT NULL,
  -- 一句简介（卡片上）；没有是空字串
  `summary` VARCHAR(200) NOT NULL DEFAULT '',
  -- 详细说明，纯文字可换行
  `details` TEXT NULL,
  -- 规格，字串阵列，一项一行
  `specs` JSON NOT NULL,
  -- /media/mall/<档名>?v=<时间>（档案在 MEDIA_DIR/mall/），或原来商城那四张内建图
  `image_url` VARCHAR(255) NOT NULL,
  -- 分；NULL＝价格待定
  `price_fen` INT UNSIGNED NULL,
  -- 原价（分）；NULL＝不显示
  `original_price_fen` INT UNSIGNED NULL,
  -- 购买连结：站内路径或 https 网址（src/homeMedia/shape.ts 的 isSafeMediaLink）；NULL＝暂未开放购买
  `link` VARCHAR(500) NULL,
  -- 居家训练里什么时候出现（src/mall/shape.ts），都是字串阵列：指定的活动编号、方面九码（T1 报告也看它）、拿去比对活动「需要什么」的关键词
  `activity_ids` JSON NOT NULL,
  `dimensions` JSON NOT NULL,
  `keywords` JSON NOT NULL,
  `sort_order` INT NOT NULL DEFAULT 0,
  `active` TINYINT(1) NOT NULL DEFAULT 0,
  -- 从原来商城带入的那一件是哪一件（src/mall/starter.ts）；自己新增的是 NULL。唯一：重按不会带进第二份
  `starter_key` VARCHAR(40) NULL,
  `created_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  `updated_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  UNIQUE KEY `uq_mall_products_starter` (`starter_key`),
  INDEX `idx_mall_products_active` (`active`, `sort_order`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- 验证（deploy/migrate.mjs 跑这几句，_ok 必须回 1）
SELECT COUNT(*) AS mall_products_table_ok FROM information_schema.TABLES WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'mall_products';

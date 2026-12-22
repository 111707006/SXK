-- ============================================================
-- 迁移：payments 多一栏 channel（支付方式：wechat／alipay；使用者 2026-12-22 接支付宝）
-- 日期：2026-12-22
-- ============================================================
--
-- **只加不删**：一栏，预设 'wechat'（既有的订单都是微信付的）。支付宝的交易号沿用 transaction_id。
-- 重复执行结果一样（加之前先看 information_schema）。
--
--   node deploy/migrate.mjs            ← 只检查
--   node deploy/migrate.mjs --confirm  ← 真的执行
--
-- 【什么时候跑】**设定 ALIPAY_* 之前**。没设支付宝时程式码不读写这一栏，旧库照样能用。
-- 只有专案 A 收款，但三个库都跑（表结构保持一致）。

SET @has_col := (
  SELECT COUNT(*) FROM information_schema.COLUMNS
   WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'payments' AND COLUMN_NAME = 'channel'
);
SET @sql := IF(@has_col = 0, 'ALTER TABLE `payments` ADD COLUMN `channel` VARCHAR(16) NOT NULL DEFAULT ''wechat'' AFTER `split_snapshot`', 'SELECT 1');
PREPARE stmt FROM @sql;
EXECUTE stmt;
DEALLOCATE PREPARE stmt;

SELECT COUNT(*) AS payments_channel_ok
  FROM information_schema.COLUMNS
 WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'payments' AND COLUMN_NAME = 'channel';

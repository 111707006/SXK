-- ============================================================
-- 迁移：T1 筛查站收费（使用者 2026-12-30，docs/specs/t1-paywall-2026-12-30.md，开关 T1_PAYWALL）
-- 日期：2026-12-30
-- ============================================================
--
-- **只加不删**：payments.scope 的列举值多 't1'，四张新表。**完全可以重复执行**。
--
--   node deploy/migrate.mjs            ← 只检查
--   node deploy/migrate.mjs --confirm  ← 真的执行
--
-- 【什么时候跑】**打开 T1_PAYWALL 之前**。关着时程式码不碰这四张表、也不会产生 scope='t1' 的列。
-- 只有专案 B 收，但三个库都跑（表结构保持一致）。要先跑过 2026-12-25-fitness.sql。
--
-- scope 的写法同 2026-12-25-fitness.sql：从栏位现在的定义接着加，不写死整串 ENUM。

SET @scope_type := (
  SELECT COLUMN_TYPE FROM information_schema.COLUMNS
   WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'payments' AND COLUMN_NAME = 'scope'
);
SET @sql := IF(
  @scope_type IS NULL OR LEFT(@scope_type, 5) <> 'enum(' OR LOCATE('''t1''', @scope_type) > 0,
  'SELECT 1',
  CONCAT('ALTER TABLE `payments` MODIFY COLUMN `scope` ', LEFT(@scope_type, CHAR_LENGTH(@scope_type) - 1), ',''t1'') NOT NULL DEFAULT ''t3''')
);
PREPARE stmt FROM @sql;
EXECUTE stmt;
DEALLOCATE PREPARE stmt;

CREATE TABLE IF NOT EXISTS `t1_paywall_targets` (
  -- 'c:<公司 id>'，或 'unassigned'＝没有归属公司的家长。没有列＝没开。
  `target_key` VARCHAR(32) NOT NULL PRIMARY KEY,
  `company_id` INT UNSIGNED NULL,
  `enabled` TINYINT(1) NOT NULL DEFAULT 0,
  -- 这一家自己的价钱（分）；NULL＝用预设（T1_PRICE_FEN）
  `price_fen` INT UNSIGNED NULL,
  -- 最近一次打开的时间
  `enabled_at` DATETIME NULL,
  -- 谁改的（后台帐号 id）
  `updated_by` INT UNSIGNED NULL,
  `updated_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  CONSTRAINT `fk_t1_paywall_targets_company` FOREIGN KEY (`company_id`) REFERENCES `companies` (`id`) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `t1_unlocks` (
  -- 一位家长一列，永久有效
  `user_id` INT UNSIGNED NOT NULL PRIMARY KEY,
  -- payment 付款／code 兑换码／earlier 开收费之前就做过／grant 后台手动
  `source` ENUM('payment','code','earlier','grant') NOT NULL,
  `payment_id` BIGINT UNSIGNED NULL,
  `code_id` INT UNSIGNED NULL,
  `granted_by` INT UNSIGNED NULL,
  `created_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  -- 收回（退款）的时间；再买一次会清掉
  `revoked_at` DATETIME NULL,
  CONSTRAINT `fk_t1_unlocks_user` FOREIGN KEY (`user_id`) REFERENCES `users` (`id`) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `t1_code_batches` (
  `id` INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  -- 只有这家公司的家长能用；NULL＝不限公司
  `company_id` INT UNSIGNED NULL,
  `quantity` INT UNSIGNED NOT NULL,
  `note` VARCHAR(40) NULL,
  `created_by` INT UNSIGNED NULL,
  `created_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  INDEX `idx_t1_code_batches_company` (`company_id`),
  -- 公司删掉时码一起删：改成 NULL 会让那家的码变成谁都能用
  CONSTRAINT `fk_t1_code_batches_company` FOREIGN KEY (`company_id`) REFERENCES `companies` (`id`) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `t1_codes` (
  `id` INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  `batch_id` INT UNSIGNED NOT NULL,
  `code` CHAR(10) NOT NULL,
  `status` ENUM('unused','used','void') NOT NULL DEFAULT 'unused',
  `used_by` INT UNSIGNED NULL,
  `used_at` DATETIME NULL,
  `voided_at` DATETIME NULL,
  UNIQUE KEY `uk_t1_codes_code` (`code`),
  INDEX `idx_t1_codes_batch` (`batch_id`, `status`),
  CONSTRAINT `fk_t1_codes_batch` FOREIGN KEY (`batch_id`) REFERENCES `t1_code_batches` (`id`) ON DELETE CASCADE,
  CONSTRAINT `fk_t1_codes_user` FOREIGN KEY (`used_by`) REFERENCES `users` (`id`) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- 验证（deploy/migrate.mjs 跑这几句，_ok 必须回 1）
SELECT COUNT(*) AS payments_scope_t1_ok FROM information_schema.COLUMNS
 WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'payments' AND COLUMN_NAME = 'scope' AND COLUMN_TYPE LIKE '%''t1''%';
SELECT COUNT(*) = 4 AS t1_paywall_tables_ok FROM information_schema.TABLES
 WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME IN ('t1_paywall_targets','t1_unlocks','t1_code_batches','t1_codes');

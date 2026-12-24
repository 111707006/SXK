-- ============================================================
-- 迁移：线上体适能训练会员（docs/specs/client-changes-2026-12-25-four-items.md 第 4 节）
-- 日期：2026-12-25
-- ============================================================
--
-- **只加不删**：payments.scope 的列举值多 'fitness'，两张新表 fitness_passes（会员，一段一列）、fitness_tickets（一次性跳转票据）。
-- **完全可以重复执行**：scope 已经有 fitness 就什么都不做；CREATE TABLE IF NOT EXISTS。
--
--   node deploy/migrate.mjs            ← 只检查
--   node deploy/migrate.mjs --confirm  ← 真的执行
--
-- 【什么时候跑】
-- **设定 FITNESS_H5_URL、FITNESS_PARTNER_SECRET 之前**。没设时程式码不碰这两张表、也不会产生 scope='fitness' 的列。
-- 只有专案 A 卖，但三个库都跑（表结构保持一致）。要先跑过 2026-10-24-payments-plan.sql。
--
-- scope 的写法同 2026-12-24-home-media-card-t2.sql：从栏位现在的定义接着加，不写死整串 ENUM；跟原本一样 NOT NULL DEFAULT 't3'。

SET @scope_type := (
  SELECT COLUMN_TYPE FROM information_schema.COLUMNS
   WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'payments' AND COLUMN_NAME = 'scope'
);
SET @sql := IF(
  @scope_type IS NULL OR LEFT(@scope_type, 5) <> 'enum(' OR LOCATE('''fitness''', @scope_type) > 0,
  'SELECT 1',
  CONCAT('ALTER TABLE `payments` MODIFY COLUMN `scope` ', LEFT(@scope_type, CHAR_LENGTH(@scope_type) - 1), ',''fitness'') NOT NULL DEFAULT ''t3''')
);
PREPARE stmt FROM @sql;
EXECUTE stmt;
DEALLOCATE PREPARE stmt;

CREATE TABLE IF NOT EXISTS `fitness_passes` (
  `id` INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  `user_id` INT UNSIGNED NOT NULL,
  -- 给合作方看的会员编号（乱数，跟使用者编号、手机号没有关系）。同一位家长的每一段都是同一个，第一次开通时产生。
  `member_id` VARCHAR(40) NOT NULL,
  `starts_on` DATE NOT NULL,
  `ends_on` DATE NOT NULL,
  `months` TINYINT UNSIGNED NOT NULL,
  -- 哪一笔付款发的（payments.id）。唯一：同一笔重复结算只发一段；人工补发填 NULL。
  `payment_id` BIGINT UNSIGNED NULL,
  `created_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  UNIQUE KEY `uk_fitness_pass_payment` (`payment_id`),
  INDEX `idx_fitness_passes_user` (`user_id`, `ends_on`),
  INDEX `idx_fitness_passes_member` (`member_id`),
  CONSTRAINT `fk_fitness_passes_user` FOREIGN KEY (`user_id`) REFERENCES `users` (`id`) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `fitness_tickets` (
  `id` INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  `user_id` INT UNSIGNED NOT NULL,
  -- 跳转票据的 SHA-256（hex）；明码只在家长的网址上，不进资料库。
  `ticket_hash` CHAR(64) NOT NULL,
  -- 2 分钟、只能用一次：兑换那一句 UPDATE 同时看 used_at 与 expires_at。
  `expires_at` DATETIME NOT NULL,
  `used_at` DATETIME NULL,
  `created_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  UNIQUE KEY `uk_fitness_ticket` (`ticket_hash`),
  INDEX `idx_fitness_tickets_user` (`user_id`, `expires_at`),
  CONSTRAINT `fk_fitness_tickets_user` FOREIGN KEY (`user_id`) REFERENCES `users` (`id`) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- 验证（deploy/migrate.mjs 跑这几句，_ok 必须回 1）。scope 只看「有没有 fitness」与原本的预设值还在不在，不比对整串。
SELECT COUNT(*) AS payments_scope_fitness_ok FROM information_schema.COLUMNS
 WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'payments' AND COLUMN_NAME = 'scope'
   AND LOCATE('''fitness''', COLUMN_TYPE) > 0 AND IS_NULLABLE = 'NO' AND COLUMN_DEFAULT = 't3';
SELECT COUNT(*) AS fitness_passes_table_ok FROM information_schema.TABLES WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'fitness_passes';
SELECT COUNT(*) AS fitness_tickets_table_ok FROM information_schema.TABLES WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'fitness_tickets';

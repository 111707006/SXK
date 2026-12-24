-- ============================================================
-- 迁移：全域管理员一次看全部单位（ADR-0025，新版后台第二批）
-- 日期：2026-12-25
-- ============================================================
--
-- 两件事，都只加不删，可以重复执行：
--   1. admin_company_switches.selection 多一个值 'all'（既有的列不受影响）。
--   2. 新表 admin_parent_views：从「全部单位」打开一位家长的纪录。
--
--   node deploy/migrate.mjs            ← 只检查
--   node deploy/migrate.mjs --confirm  ← 真的执行
--
-- 【什么时候跑】**先于新版程式码部署**，三个库（A、筛查系统、成人筛查）都跑。
-- 没跑就上程式码的话：选「全部单位」会失败、从全部单位打不开家长；选单一单位照常能用。

ALTER TABLE `admin_company_switches` MODIFY COLUMN `selection` ENUM('company','unassigned','all') NOT NULL;

CREATE TABLE IF NOT EXISTS `admin_parent_views` (
  `id` BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  `admin_user_id` INT UNSIGNED NOT NULL,
  -- 被打开的那位家长。帐号删掉，纪录跟着删（ADR-0006：硬删、不留纪录）。
  `user_id` INT UNSIGNED NOT NULL,
  -- 打开当时他的单位；直属（未归属）是 NULL。
  `company_id` INT UNSIGNED DEFAULT NULL,
  -- 看了哪一块：detail＝详情（含列印），training＝居家训练。
  `part` VARCHAR(16) NOT NULL,
  `request_ip` VARCHAR(45) DEFAULT NULL,
  `created_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  INDEX `idx_parent_views_admin` (`admin_user_id`, `created_at`),
  INDEX `idx_parent_views_user` (`user_id`, `created_at`),
  CONSTRAINT `fk_parent_views_admin` FOREIGN KEY (`admin_user_id`) REFERENCES `admin_users` (`id`),
  CONSTRAINT `fk_parent_views_user` FOREIGN KEY (`user_id`) REFERENCES `users` (`id`) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- 验证（deploy/migrate.mjs 跑这几句，_ok 必须回 1）
SELECT COUNT(*) AS admin_switches_all_ok FROM information_schema.COLUMNS
 WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'admin_company_switches' AND COLUMN_NAME = 'selection' AND COLUMN_TYPE LIKE '%''all''%';

SELECT COUNT(*) AS admin_parent_views_table_ok FROM information_schema.TABLES
 WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'admin_parent_views';

SELECT COUNT(*) AS admin_parent_views_user_fk_ok FROM information_schema.REFERENTIAL_CONSTRAINTS
 WHERE CONSTRAINT_SCHEMA = DATABASE() AND CONSTRAINT_NAME = 'fk_parent_views_user' AND DELETE_RULE = 'CASCADE';

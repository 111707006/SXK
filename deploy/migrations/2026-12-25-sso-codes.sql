-- ============================================================
-- 迁移：A 的家长免重新登录转到成人筛查的一次性码 sso_codes（12/24 会议后续第 1 项）
-- 日期：2026-12-25
-- ============================================================
--
-- 一张新表，没有任何 ALTER。**完全可以重复执行**：CREATE TABLE IF NOT EXISTS。
--
--   node deploy/migrate.mjs            ← 只检查
--   node deploy/migrate.mjs --confirm  ← 真的执行
--
-- 【什么时候跑】
-- 设 SSO_SECRET（打开跨站免登录）之前，专案 A 的库一定要跑；没设时程式码不碰这张表。
-- 筛查系统（B）与成人筛查不写这张表，但三个库的结构要一致，照例一起跑。
--
-- 【一列是什么】
-- 一次「在 A 点了首页的心理情绪连结」。码只存 SHA-256 杂凑；2 分钟到期、只能用一次
-- （兑换是一句带 used_at IS NULL 的 UPDATE，两个请求同时来只有一个改得到）。
-- 不存手机号：兑换时照 user_id 现读 users。

CREATE TABLE IF NOT EXISTS `sso_codes` (
  `id` INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  -- 一次性码的 SHA-256（hex）。
  `code_hash` CHAR(64) NOT NULL,
  -- A 的家长；帐号删掉，码跟着删。
  `user_id` INT UNSIGNED NOT NULL,
  -- 发给哪一站：adhd＝adhd.arscreen.cn，psy＝psy.arscreen.cn。
  `target` ENUM('adhd','psy') NOT NULL,
  `created_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  -- 由资料库的时钟算（NOW() 加 120 秒）。
  `expires_at` DATETIME NOT NULL,
  -- 有值＝已经用过，不能再用。
  `used_at` DATETIME NULL,
  UNIQUE KEY `uk_sso_code_hash` (`code_hash`),
  INDEX `idx_sso_codes_user` (`user_id`, `created_at`),
  CONSTRAINT `fk_sso_codes_user` FOREIGN KEY (`user_id`) REFERENCES `users` (`id`) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- 验证（deploy/migrate.mjs 跑这几句，_ok 必须回 1）
SELECT COUNT(*) AS sso_codes_table_ok FROM information_schema.TABLES
 WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'sso_codes';

SELECT COUNT(*) AS sso_codes_used_at_ok FROM information_schema.COLUMNS
 WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'sso_codes' AND COLUMN_NAME = 'used_at';

SELECT COUNT(*) AS sso_codes_expiry_required_ok FROM information_schema.COLUMNS
 WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'sso_codes' AND COLUMN_NAME = 'expires_at' AND IS_NULLABLE = 'NO';

SELECT COUNT(*) AS sso_codes_fk_ok FROM information_schema.REFERENTIAL_CONSTRAINTS
 WHERE CONSTRAINT_SCHEMA = DATABASE() AND CONSTRAINT_NAME = 'fk_sso_codes_user' AND DELETE_RULE = 'CASCADE';

-- ============================================================
-- 迁移：邮箱验证码登入与帐号绑定（ADR-0022，开关 EMAIL_LOGIN）
-- 日期：2026-12-17
-- ============================================================
--
-- **只加不删**：一张新表 email_codes、users 一个新栏位 login_email 与它的唯一键。没有 DROP、没有改资料。
-- **A、B 两个库都跑**（同一份 schema）；ADHD 的库跑了也无害（ADHD 不开邮箱登入）。
-- **先于新版程式码部署**：登入查帐号与后台读 users 时程式码会选到 login_email，栏位不在时会失败。
--
--   node deploy/migrate.mjs            ← 只检查
--   node deploy/migrate.mjs --confirm  ← 真的执行
--
-- 【可重复执行吗】可以：表用 IF NOT EXISTS；栏位与索引已存在时 MySQL 回 1060／1061，migrate.mjs 当成「已经跑过」略过。
--
-- 【为什么不用 users.email】那是 #27 下线的旧版邮箱＋密码登入留下的栏位，既有资料列刻意走不回去（ADR-0002）。
-- 新的邮箱登入另开一栏 login_email，旧资料照旧碰不到。
--
-- 【login_email】去头尾空白、转小写之后存（应用层做）。唯一性同手机号：（归属，邮箱）这一组（company_key 是既有的生成栏位），
-- NULL 不受约束（没有绑邮箱的帐号都是 NULL）。

CREATE TABLE IF NOT EXISTS `email_codes` (
  `id` BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  `email` VARCHAR(254) NOT NULL,
  -- 只存杂凑，不存明码验证码
  `code_hash` VARCHAR(255) NOT NULL,
  `expires_at` DATETIME NOT NULL,
  -- 错误次数，达上限即锁定该笔验证码
  `attempts` TINYINT UNSIGNED NOT NULL DEFAULT 0,
  `consumed_at` DATETIME DEFAULT NULL,
  -- 防刷用：同来源每日上限（与简讯分开计）。收敛过的键，同 sms_codes.request_ip
  `request_ip` VARCHAR(45) DEFAULT NULL,
  -- login＝登入；bind＝已登入的家长绑定这个邮箱（两种的码互不通用）
  `purpose` ENUM('login','bind') NOT NULL DEFAULT 'login',
  `created_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  INDEX `idx_email_purpose_created` (`email`, `purpose`, `created_at`),
  INDEX `idx_ip_created` (`request_ip`, `created_at`),
  INDEX `idx_expires` (`expires_at`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

ALTER TABLE `users` ADD COLUMN `login_email` VARCHAR(254) NULL AFTER `phone`;
ALTER TABLE `users` ADD UNIQUE KEY `uk_company_login_email` (`company_key`, `login_email`);

-- 验证（deploy/migrate.mjs 跑这几句，_ok 必须回 1）
SELECT COUNT(*) AS email_codes_table_ok FROM information_schema.TABLES WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'email_codes';
SELECT COUNT(*) AS users_login_email_ok FROM information_schema.COLUMNS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'users' AND COLUMN_NAME = 'login_email';
SELECT COUNT(DISTINCT INDEX_NAME) AS users_login_email_key_ok FROM information_schema.STATISTICS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'users' AND INDEX_NAME = 'uk_company_login_email';

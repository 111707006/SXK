-- 森心康 MySQL 建表脚本
-- 适用于阿里云 RDS MySQL 8.0
--
-- 两个专案各自使用独立数据库，schema 相同：
--   专案 A（完整版，含深度评估付费与商城）:
--     CREATE DATABASE sxk_db    CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;
--   专案 B（T1-only，止于联系专家）:
--     CREATE DATABASE sxk_t1_db CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;
--
-- 专案 B 不会用到 payments / unlocks，建了留着无害，保持两边 schema 一致最省事。
-- 名词定义见项目根目录 CONTEXT.md。

-- ============================================================
-- 合作公司（专案 B 多公司）
-- ============================================================
-- 一套部署同时服务多家合作公司，靠 users.company_id 区隔。
-- 架构决定见 docs/adr/0001-project-b-multi-company.md。

CREATE TABLE IF NOT EXISTS `companies` (
  `id` INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  -- 后台显示用的名称。家长端不显示 —— 家长端维持中性品牌。
  `name` VARCHAR(128) NOT NULL,
  -- 进站连结的识别码：https://<域名>/?c=<slug>
  -- UNIQUE 是归属正确性的前提：两家公司共用一个 slug 等于把家长送给错的公司。
  `slug` VARCHAR(64) NOT NULL UNIQUE,
  -- 该公司自己的企业微信群机器人 webhook。未设定时退回全域 WECOM_WEBHOOK_URL。
  `wecom_webhook_url` VARCHAR(512) DEFAULT NULL,
  -- 家长端页首与登入卡上的 LOGO 网址。**这是唯一会显示在家长端的公司资料** ——
  -- `name` 仍然只给后台看。留空则用建置内建的字标（src/productConfig.ts 的 logoMark）。
  -- 只收 https:// 或站内的 /… 路径，理由见 src/utils/assetUrl.ts。
  `logo_url` VARCHAR(512) DEFAULT NULL,
  -- 合作单位的类型（#117，ADR-0020，专案 A）：institution＝机构（底下可以有好几位推荐人）、therapist＝个人治疗师
  -- （恰好一位推荐人，他同时是单位管理者）。旧列与 B 的每一家都是机构。迁移 deploy/migrations/2026-11-23-units-and-referrer-codes.sql。
  `kind` ENUM('institution','therapist') NOT NULL DEFAULT 'institution',
  `active` TINYINT(1) NOT NULL DEFAULT 1,
  `created_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- ============================================================
-- 帐号（家长）
-- ============================================================

CREATE TABLE IF NOT EXISTS `users` (
  `id` INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  --
  -- 手机号是主要身分：纯短信验证码登入，不设密码。
  --
  -- **刻意没有全域 UNIQUE。** 家长的身分是（归属，手机号）这一组，不是手机号
  -- 本身 —— 同一个人在两家合作公司进站是**两位家长**，各自独立的孩子档案与
  -- 筛查结果。唯一性建在下面的 uk_company_phone 上，理由见
  -- docs/adr/0002-parent-identity-is-company-plus-phone.md。
  `phone` VARCHAR(20) DEFAULT NULL,
  -- 邮箱验证码登入（ADR-0023，开关 EMAIL_LOGIN；迁移 2026-12-17-email-login.sql）：去空白、转小写后存。
  -- 唯一性同手机号：（归属，邮箱）这一组，见下面的 uk_company_login_email。**不是**下面那个旧的 email 栏。
  `login_email` VARCHAR(254) NULL,
  -- email / password：**旧版邮箱登入的遗迹，已无任何程式码读写这两栏**（#27）。
  -- 刻意留着而不 DROP：那是既有邮箱家长的资料，删掉等于把他们的孩子档案
  -- 与筛查结果一并抹掉。新帐号两栏皆为 NULL。
  `email` VARCHAR(255) DEFAULT NULL UNIQUE,
  `password` VARCHAR(255) DEFAULT NULL,
  `device_id` VARCHAR(255) DEFAULT NULL,
  --
  -- 归属：这位家长属于哪一家合作公司。注册时写入，此后不再改变。
  -- NULL = 未归属（没带识别码、或识别码无效直接进站的家长）。
  --
  -- 归属**只定义在这一栏**。筛查结果、报告、专家预约都已经以 user_id 为外键，
  -- 各自再复制一份归属只会制造两份可能不一致的事实。
  --
  -- ON DELETE SET NULL 而非 CASCADE：删掉一家合作公司不该连带删掉家长与
  -- 孩子的健康资料，那些资料的掌管方是森心康，不是合作公司。
  `company_id` INT UNSIGNED DEFAULT NULL,
  --
  -- 归属并成一个具体的值，未归属为 0。存在的唯一理由是让下面的唯一索引
  -- **对未归属也生效** —— MySQL 的唯一索引允许重复 NULL，直接写
  -- UNIQUE (company_id, phone) 的话，未归属家长完全不受约束，
  -- 而**专案 A 的家长全部都是未归属**（A 没有合作公司）。
  --
  -- 生成栏位而非应用层的「先查再写」：后者在两个请求同时进来时就会漏，
  -- 而漏掉的后果是同一支手机号建出两个帐号，¥19.9 买的解锁权益留在
  -- 家长再也走不回去的那一个上面。
  --
  -- ⚠️ **必须是 VIRTUAL，不能是 STORED**，否则这张 CREATE TABLE 会以
  -- `ERROR 1215 Cannot add foreign key constraint` 失败 —— 底下的
  -- fk_users_company 是 ON DELETE SET NULL，而 company_id 是这个生成栏位的
  -- 来源栏位，MySQL 不允许这个组合（见 2026-08-10 那份迁移里的完整说明）。
  -- 建 sxk_t1_db 时会撞到同一面墙。
  `company_key` INT UNSIGNED AS (COALESCE(`company_id`, 0)) VIRTUAL,
  --
  -- 停用与并入（#116，ADR-0020；迁移 deploy/migrations/2026-11-23-users-merged.sql）：专案 A 合并重复手机号时，
  -- 被并掉的帐号写 disabled_at 与 merged_into（并入哪一个 users.id），登入时换成它并入的那一个。不删列。
  --
  -- ⚠️ 专案 A 另外有手机号唯一（生成栏位 active_phone ＋ uk_a_active_phone，停用的帐号不占号），
  -- **不写在这里**：这份 schema 两个库共用，B 照旧是下面的（归属，手机号）唯一。
  -- A 的由 deploy/merge-duplicate-phones.mjs 在合并完之后加；全新的 A 库套完这份之后也跑一次那支脚本。
  `disabled_at` DATETIME NULL,
  `merged_into` INT UNSIGNED NULL,
  `created_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  -- email 的 UNIQUE 本身已建索引，不另加 INDEX（避免重复索引）
  INDEX `idx_device_id` (`device_id`),
  -- 后台的家长列表永远带 company_id 条件，这个索引是它的主要存取路径
  INDEX `idx_company_created` (`company_id`, `created_at`),
  --
  -- 家长的身分：（归属，手机号）这一组。见 docs/adr/0002-...。
  -- phone 为 NULL 的列不受约束（唯一索引允许重复 NULL），所以既有的
  -- 电子邮件家长不必先补手机号。
  UNIQUE KEY `uk_company_phone` (`company_key`, `phone`),
  -- 邮箱登入的身分：（归属，邮箱）这一组（ADR-0023）。NULL 不受约束（没绑邮箱的帐号）。
  UNIQUE KEY `uk_company_login_email` (`company_key`, `login_email`),
  CONSTRAINT `fk_users_company` FOREIGN KEY (`company_id`) REFERENCES `companies` (`id`) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `user_data` (
  `id` INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  `user_id` INT UNSIGNED NOT NULL,
  `device_id` VARCHAR(255) DEFAULT NULL,
  `child` JSON DEFAULT NULL,
  `completed_scores` JSON DEFAULT NULL,
  `orders` JSON DEFAULT NULL,
  `report_history` JSON DEFAULT NULL,
  `updated_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  UNIQUE KEY `uk_user_id` (`user_id`),
  INDEX `idx_device_id` (`device_id`),
  CONSTRAINT `fk_user_data_user` FOREIGN KEY (`user_id`) REFERENCES `users` (`id`) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- ============================================================
-- 短信验证码（纯验证码登入）
-- ============================================================

CREATE TABLE IF NOT EXISTS `sms_codes` (
  `id` BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  `phone` VARCHAR(20) NOT NULL,
  -- 只存杂凑，不存明码验证码
  `code_hash` VARCHAR(255) NOT NULL,
  `expires_at` DATETIME NOT NULL,
  -- 错误次数，达上限即锁定该笔验证码
  `attempts` TINYINT UNSIGNED NOT NULL DEFAULT 0,
  `consumed_at` DATETIME DEFAULT NULL,
  -- 防刷用：同来源每日发送上限。存的是**收敛过的键**而不是原始位址 ——
  -- IPv4-mapped 併回纯 IPv4，IPv6 截到 /64（见 server.ts 的 normalizeRequestIp）。
  `request_ip` VARCHAR(45) DEFAULT NULL,
  `created_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  INDEX `idx_phone_created` (`phone`, `created_at`),
  INDEX `idx_ip_created` (`request_ip`, `created_at`),
  INDEX `idx_expires` (`expires_at`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- ============================================================
-- 邮箱验证码（ADR-0023，开关 EMAIL_LOGIN；迁移 2026-12-17-email-login.sql）
-- ============================================================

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

-- ============================================================
-- 深度评估付费（仅专案 A 使用）
-- ============================================================

-- 付款：一次微信支付交易的纪录。与 unlocks 分开，见 CONTEXT.md。
CREATE TABLE IF NOT EXISTS `payments` (
  `id` BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  `user_id` INT UNSIGNED NOT NULL,
  -- 这笔付款买的是整份 T2，还是单一维度的 T3。结算时唯一知道「买了什么」的地方
  -- 就是这一列 —— settlePayment 只拿得到订单号。
  -- 'plan'＝训练计划（客户 10/22，#111），买几个月记在 months。'fitness'＝线上体适能训练会员（2026-12-25-fitness.sql），同样记 months。
  `scope` ENUM('t2','t3','plan','fitness','t1') NOT NULL DEFAULT 't3',
  -- 商户订单号，由我方产生，微信以此对帐
  `out_trade_no` VARCHAR(64) NOT NULL UNIQUE,
  -- 微信支付订单号，付款成功后由回调回填
  `transaction_id` VARCHAR(64) DEFAULT NULL,
  -- 金额单位为「分」，避免浮点误差（¥19.9 = 1990）
  `amount_fen` INT UNSIGNED NOT NULL,
  `status` ENUM('pending','success','failed','refunded') NOT NULL DEFAULT 'pending',
  -- 此次付款要解锁的维度。scope='t2' 时为 NULL —— T2 是整份买一次，没有维度，
  -- 硬塞一个假维度进去会在对帐时变成查不出来的脏资料。
  `dimension_id` VARCHAR(64) DEFAULT NULL,
  -- 训练计划、体适能会员买几个月；T2／T3 是 NULL。
  `months` TINYINT UNSIGNED NULL,
  -- T2 订单用了哪一张优惠券（coupon_codes.id）、折前多少（分）；没用券是 NULL（2026-11-07）。
  `coupon_code_id` INT UNSIGNED NULL,
  `list_amount_fen` INT UNSIGNED NULL,
  -- 清分（客户 11/03，ADR-0016，REVENUE_SPLIT）：开单那一刻的对方与比例；开关打开之前的订单是 NULL。
  `split_snapshot` JSON NULL,
  -- 支付方式：wechat／alipay（2026-12-22）。transaction_id 依它是微信或支付宝的交易号。
  `channel` VARCHAR(16) NOT NULL DEFAULT 'wechat',
  `created_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  `paid_at` DATETIME DEFAULT NULL,
  INDEX `idx_user` (`user_id`),
  INDEX `idx_transaction` (`transaction_id`),
  INDEX `idx_status_created` (`status`, `created_at`),
  CONSTRAINT `fk_payments_user` FOREIGN KEY (`user_id`) REFERENCES `users` (`id`) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- 解锁权益：某使用者对深度评估的永久使用权。
-- 不绑筛查批次：家长重做筛查后权益依然有效，可免费重做。
--
-- 两种范围（2026-09-11，票 #45）：
--   scope='t2' → **整份 T2 买一次**，一位家长最多一列，dimension_id 为 NULL
--   scope='t3' → 单一维度，dimension_id 是那个维度（旧的九张卡片就是这种）
CREATE TABLE IF NOT EXISTS `unlocks` (
  `id` BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  `user_id` INT UNSIGNED NOT NULL,
  `scope` ENUM('t2','t3') NOT NULL DEFAULT 't3',
  -- scope='t2' 时为 NULL
  `dimension_id` VARCHAR(64) DEFAULT NULL,
  -- 取得来源：付款，或由客服／行销免费发放
  `source` ENUM('payment','grant') NOT NULL DEFAULT 'payment',
  `payment_id` BIGINT UNSIGNED DEFAULT NULL,
  `created_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  -- 退款或人工撤销时填入；非 NULL 代表权益已失效
  `revoked_at` DATETIME DEFAULT NULL,
  --
  -- 唯一键用的衍生值：把 NULL 换成哨兵 `*`。MySQL 的唯一键**不管 NULL**，
  -- 少了这一栏，同一位家长可以有无限多列 t2 权益。
  -- 维度 id 全是 snake_case 的英数字，撞不到 `*`。
  `entitlement_key` VARCHAR(64) AS (IFNULL(`dimension_id`, '*')) STORED,
  --
  -- 幂等关键：微信支付回调会重复送达。此唯一键让第二次开通直接失败，
  -- 因此正确的判断是「这笔 unlock 是否已存在」，而不是「付款是否成功」。
  -- 退款后重新购买时，应 UPDATE 既有列把 revoked_at 设回 NULL，而非再 INSERT。
  --
  UNIQUE KEY `uk_user_scope_entitlement` (`user_id`, `scope`, `entitlement_key`),
  INDEX `idx_payment` (`payment_id`),
  CONSTRAINT `fk_unlocks_user` FOREIGN KEY (`user_id`) REFERENCES `users` (`id`) ON DELETE CASCADE,
  CONSTRAINT `fk_unlocks_payment` FOREIGN KEY (`payment_id`) REFERENCES `payments` (`id`) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- ============================================================
-- 专家预约（两个专案都会用，专案 B 是主要场景）
-- ============================================================

CREATE TABLE IF NOT EXISTS `expert_bookings` (
  `id` BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  -- 专案 B 采匿名流程，未注册时 user_id 为 NULL，以 device_id 追踪
  `user_id` INT UNSIGNED DEFAULT NULL,
  `device_id` VARCHAR(255) DEFAULT NULL,
  -- specialists.id 的字串形式。刻意保留 VARCHAR 而非改成外键：
  -- 专家停用或被删除之后，这笔预约仍然要说得出「当时预约的是谁」。
  `specialist_id` VARCHAR(64) NOT NULL,
  `parent_name` VARCHAR(64) NOT NULL,
  `parent_phone` VARCHAR(20) NOT NULL,
  `child_age_month` INT UNSIGNED DEFAULT NULL,
  `child_gender` VARCHAR(16) DEFAULT NULL,
  -- 提供给专家的 T1 报告摘要
  `report_summary` TEXT,
  `preferred_slot` VARCHAR(64) DEFAULT NULL,
  -- 四种服务共用这一张表（issue #21）。字串与 src/utils/serviceTypes.ts 的
  -- ServiceType 逐字对应。
  --
  -- DEFAULT 是 'online_consult' 而不是不给预设：这个栏位是后加的，既有的每一列
  -- 都是线上咨询说明，而旧版程式码的 INSERT 不会带这一栏。
  --
  -- **线下的地点不在这张表里，也不在任何一张表里** —— 据点资讯常变，写进系统
  -- 只会多一张要维护的表。下面那个 status 流转本来就是为「由客服接手安排」
  -- 设计的：new → contacted（客服打过电话了）→ scheduled（时间地点谈定了）→ done。
  `service_type` ENUM('online_consult','online_training','offline_training','offline_consult')
    NOT NULL DEFAULT 'online_consult',
  `status` ENUM('new','contacted','scheduled','done','cancelled') NOT NULL DEFAULT 'new',
  -- 短信／企业微信通知送出的时间
  `notified_at` DATETIME DEFAULT NULL,
  `created_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  INDEX `idx_status_created` (`status`, `created_at`),
  INDEX `idx_parent_phone` (`parent_phone`),
  INDEX `idx_device_id` (`device_id`),
  -- 客服照服务类型分工（线上排连线、线下排时间地点），后台会照这个筛。
  INDEX `idx_service_created` (`service_type`, `created_at`),
  CONSTRAINT `fk_bookings_user` FOREIGN KEY (`user_id`) REFERENCES `users` (`id`) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- ============================================================
-- 后台成员（管理中心）
-- ============================================================
-- 刻意与 `users` 分表，不加一个 is_admin 栏位：家长与后台成员是两种主体，
-- 混在一张表里意味着任何一次家长端的写入错误都可能造成后台提权。

CREATE TABLE IF NOT EXISTS `admin_users` (
  `id` INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  `email` VARCHAR(255) NOT NULL UNIQUE,
  -- bcrypt 杂凑。此表**不接受**明码退路（家长端为了旧资料而保留的那条）。
  `password` VARCHAR(255) NOT NULL,
  -- 三种角色。合作公司无法自行增删员工帐号，由森心康代为处理；推荐人（referrer，#93）也由森心康开。
  `role` ENUM('global_admin','company_member','referrer') NOT NULL,
  -- global_admin 为 NULL；company_member 必须有值（由应用层保证）
  `company_id` INT UNSIGNED DEFAULT NULL,
  -- 停用：对方有人离职时立刻切断存取。停用后既有 token 也必须失效，
  -- 因此每次请求都要回查这一栏，不能只信 token。
  `active` TINYINT(1) NOT NULL DEFAULT 1,
  `created_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  -- 成人筛查平台：这个帐号看得到哪些模组（逗号分隔，例如 'adhd'、'adhd,psych'）；NULL ＝ 全部。
  -- 只有 APP_MODE=adhd 读它（2026-12-02 迁移加的）。
  `adult_modules` VARCHAR(100) NULL DEFAULT NULL,
  INDEX `idx_company` (`company_id`),
  CONSTRAINT `fk_admin_users_company` FOREIGN KEY (`company_id`) REFERENCES `companies` (`id`) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- 全域管理员的公司切换纪录。
-- 「看得到所有公司」若是日常状态，误看永远不会被发现；切换是一个明确的动作，
-- 明确的动作才留得下痕迹。
CREATE TABLE IF NOT EXISTS `admin_company_switches` (
  `id` BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  `admin_user_id` INT UNSIGNED NOT NULL,
  -- selection = 'unassigned' 时为 NULL（切到「未归属家长」视野）
  `company_id` INT UNSIGNED DEFAULT NULL,
  `selection` ENUM('company','unassigned') NOT NULL,
  `request_ip` VARCHAR(45) DEFAULT NULL,
  `created_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  INDEX `idx_admin_created` (`admin_user_id`, `created_at`),
  CONSTRAINT `fk_switches_admin` FOREIGN KEY (`admin_user_id`) REFERENCES `admin_users` (`id`) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- 后台的导出纪录（#69，2026-10-18-admin-exports.sql）。
-- 每导出一次「家长汇总」就记一列：谁、何时、范围（公司成员是自家；全域管理员是当下切到的那一家或未归属）、
-- 几笔、用了哪组筛选。不存导出的内容。记不下来就不给档。
CREATE TABLE IF NOT EXISTS `admin_exports` (
  `id` BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  `admin_user_id` INT UNSIGNED NOT NULL,
  -- 'all'：兑换码对帐汇出（#113），跨所有推荐人、只有全域管理员（迁移 2026-10-24-admin-exports-all.sql）。
  `scope_kind` ENUM('company','unassigned','all') NOT NULL,
  `company_id` INT UNSIGNED DEFAULT NULL,
  `kind` VARCHAR(32) NOT NULL,
  `row_count` INT UNSIGNED NOT NULL,
  `filters` VARCHAR(255) DEFAULT NULL,
  `request_ip` VARCHAR(45) DEFAULT NULL,
  `created_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  INDEX `idx_admin_exports_admin` (`admin_user_id`, `created_at`),
  INDEX `idx_admin_exports_company` (`company_id`, `created_at`),
  CONSTRAINT `fk_admin_exports_admin` FOREIGN KEY (`admin_user_id`) REFERENCES `admin_users` (`id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- ============================================================
-- 专家（隶属于合作公司）
-- ============================================================
-- 从写死在 AnalysisReport.tsx 的三位森心康医师，变成各公司自备的资料。

CREATE TABLE IF NOT EXISTS `specialists` (
  `id` INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  `company_id` INT UNSIGNED NOT NULL,
  `name` VARCHAR(64) NOT NULL,
  `title` VARCHAR(128) DEFAULT NULL,
  -- 专长与资历分开：前者是「他看什么」，后者是「他凭什么」，家长端分段呈现
  `specialty` TEXT,
  `experience` TEXT,
  `avatar_url` VARCHAR(512) DEFAULT NULL,
  -- 可预约时段，字串阵列，例如 ["周四上午","周五下午"]
  `slots` JSON DEFAULT NULL,
  `active` TINYINT(1) NOT NULL DEFAULT 1,
  `created_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  INDEX `idx_company_active` (`company_id`, `active`),
  CONSTRAINT `fk_specialists_company` FOREIGN KEY (`company_id`) REFERENCES `companies` (`id`) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- ============================================================
-- 干预素材库（仅专案 A 使用，T2 深度评估）
-- ============================================================
-- 以（维度，年龄段，严重度）为索引键的一张 90 格的表：9 × 5 × 2。
-- 内容以**图文为主、影片链接为辅**——因此这张表不需要任何文件上传或对象储存，
-- 决定与理由见 docs/adr/0003-intervention-materials-are-images-and-text.md。
--
-- 刻意**没有 company_id**：素材是森心康的干预内容，不是家长资料，
-- 也不属于任何一家合作公司。取资料仍须经过 src/admin/adminStore.ts 这个单一入口。

CREATE TABLE IF NOT EXISTS `intervention_materials` (
  `id` INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  -- 九维之一。字串而非外键：维度是程式码里的常数（src/data.ts），不是资料表。
  `dimension_id` VARCHAR(64) NOT NULL,
  -- 年龄段 A–E，来自 src/t1Data.ts。
  `age_band_id` VARCHAR(8) NOT NULL,
  -- 与报告上的判定同一组字串。normal 不在其中：没被标记的维度不需要干预素材。
  `severity` ENUM('borderline','delay') NOT NULL,
  `title` VARCHAR(128) NOT NULL,
  -- 分解步骤，有序阵列：[{"imageUrl":"…","instruction":"…"}, …]
  -- 阵列顺序就是家长照着做的顺序，因此顺序是资料的一部分，不是显示时才决定的事。
  `steps` JSON NOT NULL,
  -- 选填的影片链接。NULL = 这一格没有影片，不是「还没填」。
  `video_url` VARCHAR(512) DEFAULT NULL,
  -- 停用而非删除：家长端不再取到它，但内容还在，可以再打开。
  `active` TINYINT(1) NOT NULL DEFAULT 1,
  `created_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  `updated_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  -- 一格一笔。少了这个唯一键，同一格会有两笔素材，而配对逻辑（issue #26）
  -- 取到哪一笔要看资料库的心情——两个孩子会拿到不同的训练步骤。
  UNIQUE KEY `uk_material_cell` (`dimension_id`, `age_band_id`, `severity`),
  INDEX `idx_active` (`active`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- ============================================================
-- 活动库（仅专案 A 使用，T2 深度评估；票 #44，ADR-0005）
-- ============================================================
-- 一个活动库，每支活动带维度、发现标签、适龄区间，配对演算法依孩子的 T2Findings
-- 每周选四支。取代上面一格一份的 intervention_materials（那张表不删，ADR-0005）。
-- 规格 v2 §7.1 在 ADR-0005 的栏位上加了 module_no 与 target_month。
--
-- 300 支种子由 deploy/migrations/2026-09-11-activities.sql 写入（来源是旧原型的
-- ACT300，经 src/t2/activitySeed.ts 算出模组、月龄区间与维度初值）。这里只建表。
--
-- 同样刻意**没有 company_id**：活动是森心康的内容，不是家长资料，
-- 也不属于任何一家合作公司。取资料仍须经过 src/admin/adminStore.ts 这个单一入口。
--
-- 2026-09-23 加了内容栏位（Keep 规格 §4.1，deploy/migrations/2026-09-23-activity-content.sql）：
-- 客户手册那张卡的原文（age_label 到 deeper）与模组一的脚本（guide），由那份迁移写入；
-- 示范片的网址、封面与片长（video_url、poster_url、video_seconds）由
-- deploy/migrations/2026-09-24-activity-media.sql 填（十七支，片子放主机的 /media/activities/）。
-- 文字栏位与 video_url、poster_url：NULL ＝ 迁移还没填，'' ＝ 后台清掉的 —— 迁移重跑只填 NULL，
-- 清掉的不会被填回来。

CREATE TABLE IF NOT EXISTS `activities` (
  -- 沿用原型 ACT300 的编号：'A017'。之后新增的活动也照这个格式往后编。
  `id` VARCHAR(8) NOT NULL PRIMARY KEY,
  `title` VARCHAR(128) NOT NULL,
  -- 客户的 15 模组（规格 v2 §7.2），1–15。配对用它对 DIM_MOD，不用 dimensions。
  `module_no` INT NOT NULL,
  -- 这支活动「做得到的孩子」的发展月龄。NULL = 内容团队还没填，没填的活动配不到（§7.4）。
  `target_month` INT NULL DEFAULT NULL,
  -- 从原型「3–8岁」解析出来的区间（月），只当硬闸。
  `age_min_month` INT NOT NULL,
  `age_max_month` INT NOT NULL,
  -- 手册标题列的适龄原文「6个月–3岁」。画面显示它；上面两栏由它解析（parseAgeRange）。
  `age_label` VARCHAR(32) DEFAULT NULL,
  -- 手册的人物配置：「亲子」「亲子或全家」「全家」……
  `people` VARCHAR(16) DEFAULT NULL,
  -- 九码阵列 ["MOT","ADL"]。附录 B.3 从模组推的初值，内容团队在后台改。
  `dimensions` JSON NOT NULL,
  -- 练什么。只认 ★ 发现标签（src/t2/findingTags.ts 的 ACTIVITY_TAGS）。
  `targets` JSON NOT NULL,
  -- 孩子带着这些标签时不派这支。
  `avoid_if` JSON NOT NULL,
  -- 分钟。0 = 还没填。
  `duration_min` INT NOT NULL DEFAULT 0,
  -- 器材，字串阵列。给配对与后台用；画面「要准备」显示的是下面 need 的原文。
  `equipment` JSON NOT NULL,
  -- 手册「需要什么」原文。
  `need` VARCHAR(255) DEFAULT NULL,
  -- 手册「练什么」。
  `trains` VARCHAR(255) DEFAULT NULL,
  -- 分解步骤，有序阵列：[{"imageUrl":"…"或 null,"instruction":"…"}, …]。
  -- 文字是底、图选填（ADR-0008，取代 ADR-0003／0005 的「每步一张图」）。
  `steps` JSON NOT NULL,
  -- 手册「简单／难一点」的两半、「小提醒」、「想深入练」（不含「想深入练：」）。
  `easier` TEXT NULL,
  `harder` TEXT NULL,
  `tip` TEXT NULL,
  `deeper` VARCHAR(255) DEFAULT NULL,
  -- 模组一的影片导引脚本（src/t2/types.ts 的 ActivityGuide）；没有脚本是 NULL。
  `guide` JSON NULL,
  -- 示范片，选填。只收 https:// 或站内 /… 路径（ADR-0005）。GO 之后的主画面，仍是选填（ADR-0008）。
  `video_url` VARCHAR(512) DEFAULT NULL,
  -- 示范片的封面（同 video_url 的网址规则）与片长（秒）。Keep 规格 §6。
  `poster_url` VARCHAR(512) DEFAULT NULL,
  `video_seconds` INT DEFAULT NULL,
  -- 只有停用，没有删除（ADR-0005）。
  `active` TINYINT(1) NOT NULL DEFAULT 1,
  `created_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  `updated_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  INDEX `idx_module` (`module_no`),
  INDEX `idx_active` (`active`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- ============================================================
-- T2 入口的状态（票 #56，规格 v2 §4.3）
-- ============================================================
-- ⚠️ 2026-09-29 起程式不再读写这张表：诊断方向依使用者要求前后端一起拿掉。表与旧资料留着不动
-- （删表是动资料，要另外决定），新装的库照旧建出来，让全新库与既有库长得一样。
--
-- 家长这一轮第二层深度评估的状态，目前只有一个栏位：入口选的「医师是否已告知诊断方向」。
-- 一位家长一列、改了就覆盖、没有历史 —— 历史在 t2_findings 的快照里（#59 生成报告时把它
-- 带进 T2Findings.diagnosisDirection，写下后不改）。
--
-- 不放进 user_data：那一列是前端整包同步的（child／completed_scores／orders／report_history），
-- T2 的东西混进去，每一次存档都可能把它盖掉。
--
-- diagnosis_direction 的十个值＝ src/t2/types.ts 的 DiagnosisDirection（规格 §4.3 十选一）。
-- NULL ＝「未告知」，是正常答案，不是缺漏（§4.3：没填不得阻挡流程）。

CREATE TABLE IF NOT EXISTS `t2_intake` (
  `user_id` INT UNSIGNED NOT NULL PRIMARY KEY,
  `diagnosis_direction` ENUM('cp','dd','id','ld','adhd','lang','emo','psych','tic','asd') DEFAULT NULL,
  `updated_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  CONSTRAINT `fk_t2_intake_user` FOREIGN KEY (`user_id`) REFERENCES `users` (`id`) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- ============================================================
-- T2 交卷纪录（票 #57，规格 v2 §9.1）
-- ============================================================
-- 家长答完一支工具、按交卷时的一笔纪录。**每次交卷一笔，不覆盖**（§5.1「重做会是新的一笔」）：
-- 同一支工具重做就多一列，「最新且完整的一笔」是读的时候挑的（src/t2/findings.ts 的
-- latestCompleteResults），不是写的时候盖的。
--
-- 原始答案（pre、answers）与算出来的结果（result ＝ ToolResult）都存；**result 由伺服器算**
-- （src/t2/scoring），前端送上来的只有答案。pre／answers 与 result 里的是同一份，另外拆成
-- 两栏只是为了不解开 result 也查得到原始作答 —— 读的一律以 result 为准。
--
-- child_snapshot 是交卷当下孩子档案的快照（名字、出生日期、性别、当天的实足月龄）：
-- user_data 那一列会被前端整包覆盖，快照让「这笔是几个月大时答的」有据可查。
-- assessed_age_month 是**作答用的**月龄（出题依它），快照里的 ageMonth 是交卷当天算的，
-- 两者可以不同（表单开着跨了月）。
--
-- rater 的五个值 ＝ src/t2/types.ts 的 RATERS。没有治疗师（T2 没有治疗师在场）。

CREATE TABLE IF NOT EXISTS `t2_tool_results` (
  `id` BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  `user_id` INT UNSIGNED NOT NULL,
  -- 交卷当下的孩子档案：{"name","birthDate","gender","ageMonth"}。
  `child_snapshot` JSON NOT NULL,
  -- 22 支工具的代号（src/t2/toolkit 的 ToolId）：'sxk-lang'、'mchat-rf'……
  `tool_id` VARCHAR(16) NOT NULL,
  -- 题库版本（ToolResult.toolkitVersion）。题库换版之后旧列记着旧版本。
  `toolkit_version` VARCHAR(32) NOT NULL,
  -- 作答用的实足月龄（整数月，不进位）。出题与计分都依它。
  `assessed_age_month` SMALLINT UNSIGNED NOT NULL,
  -- 填表人身份 ＝ src/t2/types.ts 的 RATERS。没有治疗师（T2 没有治疗师在场）。
  `rater` ENUM('father','mother','caregiver','teacher','other') NOT NULL,
  -- 填表人选「其他」时的选填说明（T2_RATER_V2，#70）：去头尾空白、最多 10 字；没填是 NULL。
  `rater_note` VARCHAR(10) DEFAULT NULL,
  -- 前置题答案（ToolResult.pre），原样。
  `pre` JSON NOT NULL,
  -- 逐题答案（ToolResult.answers）：题 key → 值。
  `answers` JSON NOT NULL,
  -- 伺服器算出来的整份 ToolResult（含 sections／overall／native／computedAt）。读的以这栏为准。
  `result` JSON NOT NULL,
  `created_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  -- 读取永远是「这位家长的全部」：一位家长 22 支 × 重做几次，几十列而已。
  INDEX `idx_user_created` (`user_id`, `created_at`),
  CONSTRAINT `fk_t2_tool_results_user` FOREIGN KEY (`user_id`) REFERENCES `users` (`id`) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- ============================================================
-- T2 报告快照（票 #59，规格 v2 §9.1）
-- ============================================================
-- 家长按「生成」时的快照，与 T1 报告同一个哲学：**写下后不改**。一次生成一列，
-- 不覆盖、不重算 —— 门槛改版（rules_version 换了）之后回头看半年前那份报告，
-- 读到的仍是当时那一份。rules_version 与 toolkit_version 各自一栏，因为报告上要
-- 写得出「这份是依哪一版的题库与门槛算的」，而那不该靠解开 findings 的 JSON 去翻。
--
-- findings ＝ 整份 T2Findings（§5.8）：九个维度、每支工具最新且完整的一笔、T1 九码、
-- 诊断方向、30 天内重做的那几支（redos，§10.2 第 2 项）。
-- prose ＝ 整份 T2ReportProse（§6.3）；可为 NULL，见迁移档档头。
--
-- ai_engine：is_ai_generated = 1 时是产出这份文字的模型代号；= 0 时记退路的来源
-- （'template:<引擎>' ＝ 那个引擎写了但没过验证器；'template:all_engines_failed' ＝ 三段全挂）。
-- 排查「家长为什么拿到模板报告」时这一栏是唯一的线索。
--
-- 完整的迁移与验证语句见：deploy/migrations/2026-09-12-t2-findings.sql

CREATE TABLE IF NOT EXISTS `t2_findings` (
  `id` BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  `user_id` INT UNSIGNED NOT NULL,
  `rules_version` VARCHAR(32) NOT NULL,
  `toolkit_version` VARCHAR(32) NOT NULL,
  `findings` JSON NOT NULL,
  `prose` JSON NULL,
  `is_ai_generated` TINYINT(1) NOT NULL DEFAULT 0,
  `ai_engine` VARCHAR(64) NULL,
  `created_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  INDEX `idx_user_created` (`user_id`, `created_at`),
  CONSTRAINT `fk_t2_findings_user` FOREIGN KEY (`user_id`) REFERENCES `users` (`id`) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- ============================================================
-- T2 每周活动（票 #60，规格 v2 §9.1）
-- ============================================================
-- 一周一笔：查的那周没有，就用最新的 T2Findings 快照＋当周实足月龄＋前四周派过的编号
-- 算一份存起来，之后同一周回同一份。(user_id, week_start) 唯一 —— 家长在同一周里重整
-- 两次页面必须拿到同一份四支活动，而配对函式对「前四周派过的」会扣分，重算就可能换掉一支。
--
-- week_start 是那一周的星期一（Asia/Shanghai）。算法在 src/t2/weeks.ts，伺服器与画面共用一份。
-- findings_id 记这一周是照哪一份快照配的：家长下周重新生成报告时，这一周已经派出去的四支
-- 不该跟着变。
--
-- activities 存的是 §9.1 那个 {id, reason}[] 的超集：
--   {"picks":[{"id","dimension","reason"}],"preparing":["SEN"]}
-- dimension 是「这一支是为哪个维度挑的」（模组 7 同时属于四个维度，光看活动不知道）；
-- preparing 是「这个维度配不到活动」，从 picks 反推会把「有候选但没抢到名额」误判成准备中。
-- 活动的内容（标题、时长、步骤）不存 —— 那是活动库的事，内容团队改完家长这周就该看到改好的。
--
-- Keep 规格 K08（2026-09-23）起多一个键 "alternates":{"LANG":["A005",…]}（换着玩，每个维度最多
-- 5 支备选的编号，只放有备选的维度）。JSON 栏位，不必迁移；K08 之前存的周次没有这个键，
-- 端点据此不出换着玩，旧周次不回头重配。
--
-- 完整的迁移与验证语句见：deploy/migrations/2026-09-12-t2-weekly-plans.sql

CREATE TABLE IF NOT EXISTS `t2_weekly_plans` (
  `id` BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  `user_id` INT UNSIGNED NOT NULL,
  `findings_id` BIGINT UNSIGNED NOT NULL,
  `week_start` DATE NOT NULL,
  `activities` JSON NOT NULL,
  `created_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  UNIQUE KEY `uniq_user_week` (`user_id`, `week_start`),
  CONSTRAINT `fk_t2_weekly_plans_user` FOREIGN KEY (`user_id`) REFERENCES `users` (`id`) ON DELETE CASCADE,
  CONSTRAINT `fk_t2_weekly_plans_findings` FOREIGN KEY (`findings_id`) REFERENCES `t2_findings` (`id`) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- t2_training_periods：线上干预的「一期」（T2 v3 规格 §6.1，客户 2026-10-06《推送规则说明书》）。
-- 12 周 × 每周 3 支，开期时一次排好存进 plan（只存编号）；每一周仍另写一列 t2_weekly_plans。
-- 同一份快照第 12 周过完、没有新报告时依完成率开下一期（period_no + 1）；新报告从第 1 期重来。
-- 只有 TRAINING_PUSH_V3 打开时读写。
--
-- 完整的迁移与验证语句见：deploy/migrations/2026-10-07-t2-training-periods.sql

CREATE TABLE IF NOT EXISTS `t2_training_periods` (
  `id` BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  `user_id` INT UNSIGNED NOT NULL,
  `findings_id` BIGINT UNSIGNED NOT NULL,
  `period_no` INT UNSIGNED NOT NULL,
  `first_week_start` DATE NOT NULL,
  `age_month` INT UNSIGNED NOT NULL,
  `adjustment` VARCHAR(8) NOT NULL,
  `completion` DECIMAL(5,4) NULL,
  `plan` JSON NOT NULL,
  `rules_version` VARCHAR(32) NOT NULL,
  `created_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  UNIQUE KEY `uniq_user_findings_period` (`user_id`, `findings_id`, `period_no`),
  CONSTRAINT `fk_t2_training_periods_user` FOREIGN KEY (`user_id`) REFERENCES `users` (`id`) ON DELETE CASCADE,
  CONSTRAINT `fk_t2_training_periods_findings` FOREIGN KEY (`findings_id`) REFERENCES `t2_findings` (`id`) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- ============================================================
-- T2 家庭活动的打卡与提醒（Keep 规格 K06、K07，§4.4）
-- ============================================================
-- t2_checkins：家长带孩子做完一次活动记一笔。同一支活动一天可以打好几次卡（没有唯一键）。
-- 日期由伺服器照 Asia/Shanghai 算（src/t2/weeks.ts），不收前端送来的日期。
-- findings_id 是打卡当下最新的报告快照，不设外键（见迁移档档头）。
-- progress 存的是脚本「怎么看出有进步」的第几条（0 起）—— 后台改了那几条的顺序，旧打卡会对错条。
-- 心情与进步现在只记录，配对不看。
--
-- t2_practice_prefs：提醒的星期几与时间，一位家长一列。提醒是手机日历发的（下载的 .ics），不是我们发的。
--
-- 两张都是家长资料：ON DELETE CASCADE（ADR-0006）。
--
-- 完整的迁移与验证语句见：deploy/migrations/2026-09-24-t2-checkins.sql

CREATE TABLE IF NOT EXISTS `t2_checkins` (
  `id` BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  `user_id` INT UNSIGNED NOT NULL,
  `activity_id` VARCHAR(8) NOT NULL,
  -- 打卡当下最新的报告快照；片库里的活动也记，算不算进计划由活动是否在那一周的四支里决定。
  `findings_id` BIGINT UNSIGNED NULL,
  -- Asia/Shanghai 的日历日与那一周的星期一（src/t2/weeks.ts）。
  `checkin_date` DATE NOT NULL,
  `week_start` DATE NOT NULL,
  `mood` ENUM('engaged','ok','reluctant') NULL,
  -- 勾了脚本「怎么看出有进步」的第几条（0 起）。
  `progress` JSON NOT NULL,
  `created_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  `updated_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  INDEX `idx_user_date` (`user_id`, `checkin_date`),
  CONSTRAINT `fk_t2_checkins_user` FOREIGN KEY (`user_id`) REFERENCES `users` (`id`) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `t2_practice_prefs` (
  `user_id` INT UNSIGNED NOT NULL PRIMARY KEY,
  -- 0 = 星期一 … 6 = 星期日
  `reminder_days` JSON NOT NULL,
  -- 'HH:MM'，只收 08:30／12:30／19:30／20:30。
  `reminder_time` CHAR(5) NULL,
  `updated_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  CONSTRAINT `fk_t2_practice_prefs_user` FOREIGN KEY (`user_id`) REFERENCES `users` (`id`) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- ============================================================
-- 扫码带走的报告连结（issue #22）
-- ============================================================
-- 家长在合作公司的 iPad 上看完报告，扫画面上的二维码就能在自己手机上打开
-- 同一份报告。手机没有登入，所以**连结本身就是凭据**。
--
-- ⚠️ 已知取舍：**永久有效，没有撤回手段**。二维码被拍到、萤幕被录影、连结被
-- 转传，那份报告就永久公开。此取舍在规格阶段被明确提出并由产品端选定
-- （见 issue #22 与 #14），不是遗漏。既然没有撤回，唯一剩下的防线就是猜不到 ——
-- token 是 32 位元组的密码学乱数（见 src/utils/reportLink.ts）。

CREATE TABLE IF NOT EXISTS `report_links` (
  `id` BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  -- 32 位元组的乱数，base64url 后恰好 43 个字元。
  `token` VARCHAR(64) NOT NULL,
  `user_id` INT UNSIGNED NOT NULL,
  -- report_history 里那一笔的 id（AssessmentRecord.id，客户端产生的字串）。
  -- 不是外键：报告存在 user_data.report_history 这个 JSON 栏位里，不是一张表。
  `report_id` VARCHAR(128) NOT NULL,
  `created_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  UNIQUE KEY `uk_report_link_token` (`token`),
  -- 一份报告一条连结。少了这个唯一键，家长每次打开报告页都会产生一个新的
  -- token，而**旧的每一个都还永久有效** —— 一份报告散出十几条撤不回的连结。
  UNIQUE KEY `uk_user_report` (`user_id`, `report_id`),
  CONSTRAINT `fk_report_links_user` FOREIGN KEY (`user_id`) REFERENCES `users` (`id`) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- ============================================================
-- B 的家长免登入转到 A 做 T2（ADR-0009、docs/specs/b-to-a-handoff.md）
-- ============================================================
-- 两边都建：handoff_codes、handoff_invites 只有专案 B（发出端）用，handoff_imports 只有专案 A（接收端）用。
-- 来源与说明见 deploy/migrations/2026-09-28-handoffs.sql。

CREATE TABLE IF NOT EXISTS `handoff_codes` (
  `id` INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  -- 交接码的 SHA-256（hex）。
  `code_hash` CHAR(64) NOT NULL,
  `user_id` INT UNSIGNED NOT NULL,
  -- button＝B 报告页的按钮；sms＝后台发的邀请简讯。
  `kind` ENUM('button','sms') NOT NULL,
  -- 家长按下时看到的同意文字版本。
  `consent_version` VARCHAR(32) NULL,
  `created_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  -- NULL＝不过期（现在全部都是）。
  `expires_at` DATETIME NULL,
  `use_count` INT UNSIGNED NOT NULL DEFAULT 0,
  `last_used_at` DATETIME NULL,
  UNIQUE KEY `uk_handoff_code_hash` (`code_hash`),
  INDEX `idx_handoff_codes_user` (`user_id`, `created_at`),
  CONSTRAINT `fk_handoff_codes_user` FOREIGN KEY (`user_id`) REFERENCES `users` (`id`) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `handoff_imports` (
  `id` INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  `user_id` INT UNSIGNED NOT NULL,
  -- B 的帐号 id（sxk_t1_db.users.id）。
  `source_user_id` INT UNSIGNED NOT NULL,
  -- 来源公司当下的快照；B 的家长可能未归属，三栏都是 NULL。
  `source_company_id` INT UNSIGNED NULL,
  `source_company_slug` VARCHAR(64) NULL,
  `source_company_name` VARCHAR(255) NULL,
  `kind` ENUM('button','sms') NOT NULL,
  `consent_version` VARCHAR(32) NULL,
  -- 1＝孩子档案与 T1 成绩带进去了；0＝A 已经有筛查，没有覆盖，只记来源。
  `imported` TINYINT(1) NOT NULL,
  `created_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  INDEX `idx_handoff_imports_user` (`user_id`, `created_at`),
  INDEX `idx_handoff_imports_company` (`source_company_id`, `created_at`),
  CONSTRAINT `fk_handoff_imports_user` FOREIGN KEY (`user_id`) REFERENCES `users` (`id`) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `handoff_invites` (
  `id` INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  `user_id` INT UNSIGNED NOT NULL,
  -- 这一则简讯里的那组交接码；送失败就没有码（NULL）。
  `code_id` INT UNSIGNED NULL,
  -- 谁按的（后台帐号）；帐号删掉留 NULL，纪录还在。
  `admin_user_id` INT UNSIGNED NULL,
  `status` ENUM('sent','failed') NOT NULL,
  -- 失败时简讯通道回的原因（截短）。
  `detail` VARCHAR(255) NULL,
  `sent_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  INDEX `idx_handoff_invites_user` (`user_id`, `sent_at`),
  CONSTRAINT `fk_handoff_invites_user` FOREIGN KEY (`user_id`) REFERENCES `users` (`id`) ON DELETE CASCADE,
  CONSTRAINT `fk_handoff_invites_code` FOREIGN KEY (`code_id`) REFERENCES `handoff_codes` (`id`) ON DELETE SET NULL,
  CONSTRAINT `fk_handoff_invites_admin` FOREIGN KEY (`admin_user_id`) REFERENCES `admin_users` (`id`) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- A 的家长免重新登录转到成人筛查的一次性码（12/25；迁移 deploy/migrations/2026-12-25-sso-codes.sql，只有专案 A、SSO_SECRET 用）。
-- CREATE TABLE IF NOT EXISTS。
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

-- 后台可编辑的条款（客户 11/03 第 14 页；迁移 deploy/migrations/2026-11-07-legal-documents.sql，只有专案 A、LEGAL_DOCS 用）。
CREATE TABLE IF NOT EXISTS `legal_documents` (
  `doc_key` ENUM('service','privacy') NOT NULL PRIMARY KEY,
  `markdown` MEDIUMTEXT NOT NULL,
  -- UTC（src/db/legalDocs.ts 写 UTC_TIMESTAMP()）
  `updated_at` DATETIME NOT NULL,
  -- 最后一次存档的后台帐号（admin_users.id）；帐号删了留着数字，不设外键
  `updated_by` INT UNSIGNED NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- 首页素材（客户 10/22，#87；迁移 deploy/migrations/2026-10-23-home-media.sql）。2026-12-21 起筛查系统也用（登录页的图、广告横幅，ADR-0024）。
CREATE TABLE IF NOT EXISTS `home_media` (
  `id` INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  `slot` ENUM('splash','banner','card_t1','card_training','card_plan','login','ad','card_report','card_t2') NOT NULL,
  `kind` ENUM('image','video') NOT NULL,
  `url` VARCHAR(255) NOT NULL,
  -- 短片的封面（后台浏览器抽的一格）；图片是 NULL。
  `poster_url` VARCHAR(255) NULL,
  -- 点下去去哪里：站内路径或 https 网址（src/homeMedia/shape.ts 的 isSafeMediaLink）；NULL＝不连。
  `link` VARCHAR(500) NULL,
  -- 只有 slot='ad' 用：NULL＝预设广告；填了＝那一家合作公司自己的广告（迁移 2026-12-21-home-media-login-ad.sql）。
  `company_id` INT UNSIGNED NULL,
  `sort_order` INT NOT NULL DEFAULT 0,
  `active` TINYINT(1) NOT NULL DEFAULT 1,
  `created_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  INDEX `idx_home_media_slot` (`slot`, `active`, `sort_order`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- 商城商品（2026-12-25；迁移 deploy/migrations/2026-12-25-mall-products.sql，只有专案 A、MALL_V2 用）。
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

-- 居家训练使用权（客户 10/22，#91；迁移 deploy/migrations/2026-10-23-training-passes.sql，只有专案 A、TRAINING_PLAN 用）。
CREATE TABLE IF NOT EXISTS `training_passes` (
  `id` INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  `user_id` INT UNSIGNED NOT NULL,
  `starts_on` DATE NOT NULL,
  `ends_on` DATE NOT NULL,
  `months` TINYINT UNSIGNED NOT NULL,
  `source` ENUM('payment','code','proxy','t2_bonus') NOT NULL,
  `ref_id` INT UNSIGNED NULL,
  `unique_key` VARCHAR(64) NULL,
  `created_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  UNIQUE KEY `uk_training_pass_key` (`unique_key`),
  INDEX `idx_training_passes_user` (`user_id`, `ends_on`),
  CONSTRAINT `fk_training_passes_user` FOREIGN KEY (`user_id`) REFERENCES `users` (`id`) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- 推荐人与推荐绑定（客户 10/22，#93；迁移 deploy/migrations/2026-10-23-referrers.sql）。
CREATE TABLE IF NOT EXISTS `referrers` (
  `id` INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  -- 推荐人用来登入后台的帐号（角色 referrer）；一个帐号一位推荐人。
  `admin_user_id` INT UNSIGNED NOT NULL,
  `name` VARCHAR(50) NOT NULL,
  `phone` VARCHAR(20) NOT NULL,
  -- 渠道商／治疗师
  `kind` ENUM('channel','therapist') NOT NULL,
  -- 可选：隶属哪一家合作公司（代填建帐号时，家长的归属＝这一家；没有就是未归属）。
  `company_id` INT UNSIGNED NULL,
  -- 推荐人代号（#117）：个人连结 `?c=<单位代号>&t=<推荐人代号>`，格式同进站代号，在同一个单位里唯一；旧的推荐人是 NULL。
  `code` VARCHAR(64) NULL,
  `active` TINYINT(1) NOT NULL DEFAULT 1,
  `created_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  UNIQUE KEY `uk_referrers_admin_user` (`admin_user_id`),
  UNIQUE KEY `uk_referrers_company_code` (`company_id`, `code`),
  CONSTRAINT `fk_referrers_admin_user` FOREIGN KEY (`admin_user_id`) REFERENCES `admin_users` (`id`) ON DELETE CASCADE,
  CONSTRAINT `fk_referrers_company` FOREIGN KEY (`company_id`) REFERENCES `companies` (`id`) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `referrer_bindings` (
  -- 一位家长只绑一位推荐人：第一次用掉某位推荐人的兑换码（或被代填）就固定，之后不改（家长为主键）。
  `user_id` INT UNSIGNED NOT NULL PRIMARY KEY,
  `referrer_id` INT UNSIGNED NOT NULL,
  `source` ENUM('code','proxy') NOT NULL,
  -- 兑换码的编号（source=code）；代填是 NULL。
  `ref_id` INT UNSIGNED NULL,
  `created_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  INDEX `idx_referrer_bindings_referrer` (`referrer_id`),
  CONSTRAINT `fk_referrer_bindings_user` FOREIGN KEY (`user_id`) REFERENCES `users` (`id`) ON DELETE CASCADE,
  CONSTRAINT `fk_referrer_bindings_referrer` FOREIGN KEY (`referrer_id`) REFERENCES `referrers` (`id`) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- 兑换码（客户 10/22，#110；迁移 deploy/migrations/2026-10-24-redeem-codes.sql）。
CREATE TABLE IF NOT EXISTS `redeem_batches` (
  `id` INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  -- 一批码发给谁（#124，2026-11-24-unit-redeem-codes.sql）：推荐人的码 referrer_id 有值；单位层的码 company_id 有值、referrer_id NULL。
  `referrer_id` INT UNSIGNED NULL,
  `company_id` INT UNSIGNED NULL,
  `months` TINYINT UNSIGNED NOT NULL,
  `quantity` INT UNSIGNED NOT NULL,
  -- 谁产的（后台帐号）；帐号删掉留 NULL，纪录还在。
  `created_by` INT UNSIGNED NULL,
  `created_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  INDEX `idx_redeem_batches_referrer` (`referrer_id`),
  INDEX `idx_redeem_batches_company` (`company_id`),
  CONSTRAINT `fk_redeem_batches_referrer` FOREIGN KEY (`referrer_id`) REFERENCES `referrers` (`id`) ON DELETE CASCADE,
  CONSTRAINT `fk_redeem_batches_company` FOREIGN KEY (`company_id`) REFERENCES `companies` (`id`) ON DELETE CASCADE,
  CONSTRAINT `fk_redeem_batches_admin` FOREIGN KEY (`created_by`) REFERENCES `admin_users` (`id`) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `redeem_codes` (
  `id` INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  `batch_id` INT UNSIGNED NOT NULL,
  `code` CHAR(10) NOT NULL,
  `status` ENUM('unused','used','void') NOT NULL DEFAULT 'unused',
  -- 用掉它的家长；家长帐号删掉留 NULL（对帐时仍看得到这组码用过了）。
  `used_by` INT UNSIGNED NULL,
  `used_at` DATETIME NULL,
  `voided_at` DATETIME NULL,
  UNIQUE KEY `uk_redeem_codes_code` (`code`),
  INDEX `idx_redeem_codes_batch` (`batch_id`, `status`),
  CONSTRAINT `fk_redeem_codes_batch` FOREIGN KEY (`batch_id`) REFERENCES `redeem_batches` (`id`) ON DELETE CASCADE,
  CONSTRAINT `fk_redeem_codes_user` FOREIGN KEY (`used_by`) REFERENCES `users` (`id`) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- T2 优惠券（客户 11/03，开关 T2_COUPON，迁移 2026-11-07-t2-coupons.sql）：与兑换码（VIP 兑换）分开的两张表。
CREATE TABLE IF NOT EXISTS `coupon_batches` (
  `id` INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  -- 这一批发给哪位推荐人（2026-11-25-coupon-referrer.sql）：新产的每一批都有；之前的几批（含测试优惠码那一批）是 NULL。
  -- 推荐人删掉留 NULL：家长用掉的券还要照折后价付款。
  `referrer_id` INT UNSIGNED NULL,
  -- 后台自己认批次用的备注（例「11 月门诊」），不给家长看。
  `note` VARCHAR(40) NULL,
  -- percent：打几折，discount_value 是实付的百分比（50＝五折＝半价）；amount：减固定金额，discount_value 是分。
  `discount_kind` ENUM('percent','amount') NOT NULL DEFAULT 'percent',
  `discount_value` INT UNSIGNED NOT NULL DEFAULT 50,
  `quantity` INT UNSIGNED NOT NULL,
  -- 最后一天可以兑换（含当天）；NULL＝不过期。
  `expires_on` DATE NULL,
  `created_by` INT UNSIGNED NULL,
  `created_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  INDEX `idx_coupon_batches_referrer` (`referrer_id`),
  CONSTRAINT `fk_coupon_batches_admin` FOREIGN KEY (`created_by`) REFERENCES `admin_users` (`id`) ON DELETE SET NULL,
  CONSTRAINT `fk_coupon_batches_referrer` FOREIGN KEY (`referrer_id`) REFERENCES `referrers` (`id`) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `coupon_codes` (
  `id` INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  `batch_id` INT UNSIGNED NOT NULL,
  `code` CHAR(10) NOT NULL,
  `status` ENUM('unused','used','void') NOT NULL DEFAULT 'unused',
  -- 用掉它的家长。UNIQUE：每位家长只能用一张（NULL 不算重复）。家长帐号删掉留 NULL。
  `used_by` INT UNSIGNED NULL,
  `used_at` DATETIME NULL,
  `voided_at` DATETIME NULL,
  UNIQUE KEY `uk_coupon_codes_code` (`code`),
  UNIQUE KEY `uk_coupon_codes_used_by` (`used_by`),
  INDEX `idx_coupon_codes_batch` (`batch_id`, `status`),
  CONSTRAINT `fk_coupon_codes_batch` FOREIGN KEY (`batch_id`) REFERENCES `coupon_batches` (`id`) ON DELETE CASCADE,
  CONSTRAINT `fk_coupon_codes_user` FOREIGN KEY (`used_by`) REFERENCES `users` (`id`) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- ============================================================
-- 既有数据库的迁移（sxk_db 已建过旧版 users 时执行）
-- ============================================================
-- 多公司相关（专案 B）：companies 必须先建立，users.company_id 才加得上去。
--
-- ALTER TABLE `users` ADD COLUMN `company_id` INT UNSIGNED DEFAULT NULL AFTER `device_id`;
-- ALTER TABLE `users` ADD INDEX `idx_company_created` (`company_id`, `created_at`);
-- ALTER TABLE `users` ADD CONSTRAINT `fk_users_company`
--   FOREIGN KEY (`company_id`) REFERENCES `companies` (`id`) ON DELETE SET NULL;
--
-- 既有家长一律留在 company_id = NULL（未归属）。**不可**批次指派给任何一家公司 ——
-- 那等于把一批人的健康资料送给一家他们从未接触过的机构。

-- 手机号登入相关（#17 / #25）：手机号栏位、归属合并唯一索引、验证码表。
-- 完整的迁移与验证语句见：
--   deploy/migrations/2026-08-10-phone-login.sql
--
-- ⚠️ 那份迁移会 DROP 掉旧版建过的**全域** phone UNIQUE 索引。全域唯一在单库
-- 多公司的架构下是错的（见 docs/adr/0002-...），留着会让家长在乙公司登入时
-- 进到她在甲公司的既有帐号。

-- ============================================================
-- 展示用测试帐号：已于 #27 移除
-- ============================================================
-- 原本这里会种一列 test@test.com / 明文 123456，对应登录页的「一键填充」按钮。
-- 电子邮件登入下线之后，那一列既进不来（没有路由收它）也不该留着 ——
-- 一组印在登录页上的明文帐密，配上「储存值不像雜湊就当明文比」的旧退路，
-- 等于任何对外站台都人人可登入。两者都在 #27 一起消失。
--
-- 已经跑过旧版 schema 的资料库里那一列还在，**本档不删它** ——
-- 这份脚本不碰既有资料列。要清掉的话请自行确认后手动执行：
--   DELETE FROM `users` WHERE `email` = 'test@test.com';
-- 它现在是一列没有任何登入路径走得到的资料。

-- 清分的比例（客户 11/03，ADR-0016；迁移 deploy/migrations/2026-11-07-revenue-split.sql）。
CREATE TABLE IF NOT EXISTS `revenue_split_rates` (
  -- default：预设那一组（ref_id 固定 0）；company：某家合作公司（companies.id）；referrer：某位推荐人（referrers.id）。
  `scope` ENUM('default','company','referrer') NOT NULL,
  `ref_id` INT UNSIGNED NOT NULL DEFAULT 0,
  -- 万分比（2000＝20%）；NULL＝没设，往上一层找（推荐人 → 公司 → 预设 → 程式里的 20%）。
  -- platform_bp：平台拿扣掉微信手续费之后的几成；company_bp：三方时合作公司拿「对方那一份」的几成（其余给治疗师）。
  `platform_bp` SMALLINT UNSIGNED NULL,
  `company_bp` SMALLINT UNSIGNED NULL,
  -- screening_bp：筛查渠道比例（#122，2026-11-24-split-screening.sql）：这个单位当筛查渠道时从对方那一份切几成；只在 company 那几列，NULL＝0。
  `screening_bp` SMALLINT UNSIGNED NULL,
  `updated_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (`scope`, `ref_id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- 微信分账（ADR-0017，PROFIT_SHARING，deploy/migrations/2026-11-17-profit-sharing.sql）
CREATE TABLE IF NOT EXISTS `profit_sharing_receivers` (
  `id` INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  -- 对方是谁：company＝合作公司（companies.id）；referrer＝推荐人（referrers.id）。一个对方一个接收方。
  `party_kind` ENUM('company','referrer') NOT NULL,
  `ref_id` INT UNSIGNED NOT NULL,
  -- MERCHANT_ID：对方的微信支付商户号；PERSONAL_OPENID：个人在服务号底下的 openid（钱进微信零钱）。
  `account_type` ENUM('MERCHANT_ID','PERSONAL_OPENID') NOT NULL,
  `account` VARCHAR(64) NOT NULL,
  -- 商户全称（MERCHANT_ID 必填，送给微信前加密）；个人不存姓名。
  `name` VARCHAR(128) NULL,
  `relation_type` VARCHAR(32) NOT NULL DEFAULT 'PARTNER',
  `active` TINYINT(1) NOT NULL DEFAULT 1,
  -- 微信那边「添加分账接收方」成功的时间；NULL＝还没加成功，不能分。
  `wx_added_at` DATETIME NULL,
  `created_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  `updated_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  UNIQUE KEY `uniq_party` (`party_kind`, `ref_id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `profit_sharing_orders` (
  `id` INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  -- 一笔订单一列（payments.id）。开单时带了 profit_sharing 的订单才有这一列。
  `payment_id` BIGINT UNSIGNED NOT NULL,
  -- awaiting：开单时记下、等付款与退款期；created：金额算好、微信还没受理；processing：微信处理中；
  -- finished：分完（个别接收方失败写在 error）；failed：没分出去（看 error）。
  `state` ENUM('awaiting','created','processing','finished','failed') NOT NULL DEFAULT 'awaiting',
  -- share＝请求分账（剩下的同时解冻）；unfreeze＝没有可分的，只解冻。
  `kind` ENUM('share','unfreeze') NULL,
  -- 第几次送（失败重试换一个商户分账单号 PS<订单 id>A<第几次>）。
  `attempt` SMALLINT UNSIGNED NOT NULL DEFAULT 0,
  `out_order_no` VARCHAR(64) NULL,
  -- 微信分账单号；NULL＝微信没受理过。
  `wx_order_id` VARCHAR(64) NULL,
  -- 每一方该拿多少、这次分了多少、没分的原因（src/profitSharing/plan.ts 的 PlanLine[]）。
  `detail` JSON NULL,
  `shared_fen` INT UNSIGNED NOT NULL DEFAULT 0,
  -- 该给对方、但没从微信分出去的（超过最高分账比例、对方没登记接收方、分账失败）：线下结。
  `offline_fen` INT UNSIGNED NOT NULL DEFAULT 0,
  `error` VARCHAR(255) NULL,
  `created_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  `updated_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  UNIQUE KEY `uniq_payment` (`payment_id`),
  UNIQUE KEY `uniq_out_order_no` (`out_order_no`),
  INDEX `idx_state` (`state`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- 家长在服务号底下的微信 openid（JSAPI 支付，2026-11-08，deploy/migrations/2026-11-08-wechat-openids.sql）
CREATE TABLE IF NOT EXISTS `wechat_openids` (
  `user_id` INT UNSIGNED NOT NULL,
  `appid` VARCHAR(32) NOT NULL,
  `openid` VARCHAR(64) NOT NULL,
  `updated_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (`user_id`, `appid`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- 成人 ADHD 的评估纪录（APP_MODE=adhd，2026-11-24，deploy/migrations/2026-11-24-adhd-assessments.sql）
CREATE TABLE IF NOT EXISTS `adhd_assessments` (
  `id` INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  `user_id` INT UNSIGNED NOT NULL,
  -- 成人筛查平台的模组（adhd／psych，src/adhd/page.ts 的 ADULT_PAGES；2026-12-02 迁移加的）
  `module` VARCHAR(20) NOT NULL DEFAULT 'adhd',
  `client_case_id` VARCHAR(100) NOT NULL,
  `page_version` VARCHAR(40) NOT NULL,
  `payload` JSON NOT NULL,
  `subject_name` VARCHAR(100) NOT NULL,
  `conclusion_status` VARCHAR(20) NOT NULL,
  `conclusion_title` VARCHAR(100) NOT NULL,
  `created_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  `updated_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  UNIQUE KEY `uk_user_case` (`user_id`, `client_case_id`),
  INDEX `idx_user_created` (`user_id`, `created_at`),
  INDEX `idx_module_created` (`module`, `created_at`),
  CONSTRAINT `fk_adhd_user` FOREIGN KEY (`user_id`) REFERENCES `users` (`id`) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- 服务关系与改派纪录（#118，ADR-0020，只有专案 A；迁移 deploy/migrations/2026-11-23-service-relations.sql）
CREATE TABLE IF NOT EXISTS `service_relations` (
  -- 一位家长最多一列；没有列＝森心康直属。
  `user_id` INT UNSIGNED NOT NULL PRIMARY KEY,
  -- 现在服务这位家长的合作单位（companies.id）。
  `company_id` INT UNSIGNED NOT NULL,
  -- 现在服务的推荐人（referrers.id）；NULL＝单位里还没标注（只有单位管理者看得到）。
  `referrer_id` INT UNSIGNED NULL,
  `updated_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  INDEX `idx_service_relations_company` (`company_id`, `referrer_id`),
  INDEX `idx_service_relations_referrer` (`referrer_id`),
  CONSTRAINT `fk_service_relations_user` FOREIGN KEY (`user_id`) REFERENCES `users` (`id`) ON DELETE CASCADE,
  -- 删掉一个单位：这位家长回到森心康直属（与 users.company_id 同理：家长资料不跟着单位删）。
  CONSTRAINT `fk_service_relations_company` FOREIGN KEY (`company_id`) REFERENCES `companies` (`id`) ON DELETE CASCADE,
  -- 删掉一位推荐人：回到单位里还没标注。
  CONSTRAINT `fk_service_relations_referrer` FOREIGN KEY (`referrer_id`) REFERENCES `referrers` (`id`) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `service_relation_changes` (
  `id` INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  `user_id` INT UNSIGNED NOT NULL,
  -- 改之前、改之后。单位是 NULL＝没有服务关系（森心康直属）；推荐人是 NULL＝还没标注。
  -- 刻意不设外键：单位或推荐人之后删掉，纪录照样留着。
  `from_company_id` INT UNSIGNED NULL,
  `from_referrer_id` INT UNSIGNED NULL,
  `to_company_id` INT UNSIGNED NULL,
  `to_referrer_id` INT UNSIGNED NULL,
  -- 谁改的：admin＝后台帐号（admin_user_id）；parent＝家长自己（连结、兑换码、换人提示选「换」）；system＝迁移。
  `actor` ENUM('admin','parent','system') NOT NULL,
  -- 原因：连结／兑换码／后台改派／迁移／优惠券（src/serviceRelations/rules.ts 的 CHANGE_REASONS；coupon 由 2026-11-25-coupon-referrer.sql 加）。
  `reason` ENUM('link','code','admin','migration','coupon') NOT NULL,
  -- actor=admin 时是改的那个后台帐号；其他是 NULL。不设外键，理由同上。
  `admin_user_id` INT UNSIGNED NULL,
  `created_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  INDEX `idx_service_relation_changes_user` (`user_id`, `created_at`),
  CONSTRAINT `fk_service_relation_changes_user` FOREIGN KEY (`user_id`) REFERENCES `users` (`id`) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- 代填短信的发送纪录（只有专案 A；迁移 deploy/migrations/2026-11-26-proxy-sms.sql）
CREATE TABLE IF NOT EXISTS `proxy_sms` (
  `id` INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  `user_id` INT UNSIGNED NOT NULL,
  -- 谁送出的代填（或按了重发）。不设外键：后台帐号删掉，纪录照样留着。
  `admin_user_id` INT UNSIGNED NOT NULL,
  -- pending＝占位还没有结果（程序中断会留下，当作送过）。手机号不另存，看 users。
  `status` ENUM('pending','sent','failed') NOT NULL,
  `detail` VARCHAR(200) NULL,
  `created_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  INDEX `idx_proxy_sms_user` (`user_id`, `created_at`),
  CONSTRAINT `fk_proxy_sms_user` FOREIGN KEY (`user_id`) REFERENCES `users` (`id`) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- 线上体适能训练会员与跳转票据（只有专案 A；迁移 deploy/migrations/2026-12-25-fitness.sql）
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

-- ============================================================
-- T1 筛查站收费（2026-12-30-t1-paywall.sql，开关 T1_PAYWALL，只有专案 B 用）
-- ============================================================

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

// PM2 进程配置：两个产品，两个进程。
//
// 用法: pm2 start deploy/ecosystem.config.cjs               （两个都起）
//       pm2 start deploy/ecosystem.config.cjs --only sxk-b
//
// 【副档名必须是 .cjs，不要改回 .js】
// package.json 里有 "type": "module"，所以 .js 会被当成 ES module，而这个文件用
// 的是 CommonJS 的 module.exports —— PM2 载入时会直接报
// `ReferenceError: module is not defined in ES module scope`，而且报错发生在
// 部署脚本的最后一步，前面三步全部成功，看起来像是快好了。
//
// 【为什么是两个进程而不是一个】
// `VITE_APP_MODE` 在**构建期**决定前端 bundle 渲染什么，`APP_MODE` 在**运行期**
// 决定进程注册哪些路由（见 server.ts 的 resolveAppMode）。前者是构建期的，
// 所以 A 和 B 是两份不同的 dist/ —— 同一份产物跑两个进程办不到。
//
// 因此两个产品各自有独立的目录、独立的 .env、独立的数据库、独立的端口：
//
//   /var/www/sxk     APP_MODE=full     MYSQL_DATABASE=sxk_db      :5000  (sxk-app)
//   /var/www/sxk-b   APP_MODE=t1only   MYSQL_DATABASE=sxk_t1_db   :5001  (sxk-b)
//
// 【为什么 A 的目录与进程名不对称】
// A 在双产品拆分之前就上线了，现在 sxkscreen.com 上跑的就是它：目录
// /var/www/sxk、PM2 名称 sxk-app、cluster 模式。这里照实写，**不改成好看的
// sxk-a** —— 一份与现场不符的配置文件，会在某个人照着它执行 `pm2 delete sxk-a`
// 却什么都没停掉、然后以为自己停了的时候出事。要搬家是另一件事，搬完再改这里。
//
// 【密钥不要写在这里】
// 本文件会被 git 跟踪，写进来就等于提交到版本库。每个产品目录各自建一份 .env
// （已被 .gitignore 排除），server.ts 启动时用 dotenv 自动读取：
//
//   DASHSCOPE_API_KEY=sk-xxxxx
//   MYSQL_HOST=xxx.mysql.rds.aliyuncs.com
//   MYSQL_PORT=3306
//   MYSQL_USER=sxk_user
//   MYSQL_PASSWORD=xxxxx
//   MYSQL_DATABASE=sxk_db            ← A 与 B 必须不同
//   SESSION_SECRET=一段足够长的随机字符串
//   ALI_SMS_ACCESS_KEY_ID=LTAI...    ← 四项缺一，家长就登不进来
//   ALI_SMS_ACCESS_KEY_SECRET=...
//   ALI_SMS_SIGN_NAME=森心康
//   ALI_SMS_TEMPLATE_CODE=SMS_xxxxxxxxx
//
// ⚠️ 从阿里云控制台复制粘贴的值会带进看不见的定位字元。贴完跑一次：
//      npx tsx scripts/sms-smoke.ts --check
//
// 【APP_MODE 写在这里，不写在 .env】
// 它不是密钥，而且它决定这个进程「是哪一个产品」—— 放在版本库里看得见的地方，
// 比散在两台机器的 .env 里更难搞错。写错的值会让进程直接起不来（fail-closed），
// 但两个 .env 互相复制时把 MYSQL_DATABASE 也一起带过去，是不会有任何声响的。

const base = {
  script: 'dist/server.cjs',
  instances: 1,
  autorestart: true,
  watch: false,
  // 記憶體（2026-12-08，主機 1.6 GB 跑三個程序，各約 160–180 MB）：
  // - 堆積上限 320 MB：平時用不到，擋的是尖峰（大量匯出）把整台主機吃光；超過時這個程序自己 OOM、PM2 重開，
  //   不會拖垮另外兩個產品。
  // - 常駐記憶體到 400 MB 就重開（以前 512）：擋慢慢漏的那一種。重開那一兩秒的請求會失敗。
  // 主機另有 2 GB swap 接尖峰（deploy/README.md）。
  node_args: '--max-old-space-size=320',
  max_memory_restart: '400M',
  log_date_format: 'YYYY-MM-DD HH:mm:ss',
};

module.exports = {
  apps: [
    {
      ...base,
      // 专案 A：深度评估 + 付费解锁 + 商城端点全部注册。
      // 名称与目录照现场（见文件头），不是笔误。
      name: 'sxk-app',
      cwd: '/var/www/sxk',
      exec_mode: 'cluster',
      env: {
        NODE_ENV: 'production',
        DEPLOY_RUN_PORT: 5000,
        APP_MODE: 'full',
      },
      error_file: '/var/log/sxk/a-error.log',
      out_file: '/var/log/sxk/a-out.log',
    },
    {
      ...base,
      // 专案 B：那些端点不注册，路径等同不存在；后台是多公司模式。
      name: 'sxk-b',
      cwd: '/var/www/sxk-b',
      env: {
        NODE_ENV: 'production',
        DEPLOY_RUN_PORT: 5001,
        APP_MODE: 't1only',
      },
      error_file: '/var/log/sxk/b-error.log',
      out_file: '/var/log/sxk/b-out.log',
    },
    {
      // 成人 ADHD（arscreen.cn，2026-11-24，docs/specs/adhd-product-design.md）：登入與後台照 B，
      // 作答與報告是客戶的頁面（dist/assess/）。資料庫 sxk_adhd_db，與 B 不共用。
      ...base,
      name: 'sxk-adhd',
      cwd: '/var/www/sxk-adhd',
      env: {
        NODE_ENV: 'production',
        DEPLOY_RUN_PORT: 5002,
        APP_MODE: 'adhd',
      },
      error_file: '/var/log/sxk/adhd-error.log',
      out_file: '/var/log/sxk/adhd-out.log',
    },
  ],
};

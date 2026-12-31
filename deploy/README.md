# 森心康 阿里云轻量服务器部署指南

## 一、购买服务器

| 配置项 | 推荐值 |
|--------|--------|
| 地域 | 华东 (上海/杭州) 或就近地域 |
| 系统 | Ubuntu 22.04 |
| 规格 | 2核2G 起步 (推荐 2核4G) |
| 磁盘 | 50G SSD |
| 带宽 | 3-5Mbps |

## 二、服务器初始化

SSH 登录服务器后执行:

```bash
# 上传 setup-server.sh 到服务器后执行
chmod +x setup-server.sh
sudo bash setup-server.sh
```

安装内容: Node.js 20 + pnpm + Nginx + PM2

## 三、上传代码（两个产品，两个目录）

两个产品共用同一份源码，但 `VITE_APP_MODE` 是**构建期**常数（见 `src/productConfig.ts`），
所以 A 和 B 是两份不同的 `dist/` —— 同一个目录跑两个进程办不到。

| 目录 | 产品 | PM2 名称 | `APP_MODE` | 数据库 | 端口 | 域名 |
|---|---|---|---|---|---|---|
| `/var/www/sxk` | 专案 A | `sxk-app` | `full` | `sxk_db` | 5000 | `sxkscreen.com` |
| `/var/www/sxk-b` | 专案 B | `sxk-b` | `t1only` | `sxk_t1_db` | 5001 | `t1.sxkscreen.com` |
| `/var/www/sxk-adhd` | 成人筛查平台（成人 ADHD＋成人心理） | `sxk-adhd` | `adhd` | `sxk_adhd_db` | 5002 | `arscreen.cn`、`adhd.arscreen.cn`、`psy.arscreen.cn`（2026-12-08 备案通过；旧的 `adhd.`／`psy.sxkscreen.com` 301 转过来） |

> 成人 ADHD（2026-11-24 已部署，临时网址 `https://adhd.sxkscreen.com`，后台 `/admin`，`docs/specs/adhd-product-design.md`）：
> nginx 在 `/etc/nginx/sites-available/sxk-adhd`，证书 certbot webroot 自动续期。更新：本机
> `VITE_APP_MODE=adhd VITE_ICP_BEIAN=... pnpm run build`，整个 `dist/`（含 `dist/assess/`）传到 `/var/www/sxk-adhd/`（不是 git repo），
> 有新迁移先跑 `node deploy/migrate.mjs --confirm`，再 `bash deploy/deploy-app.sh adhd`。
> `/var/www/arscreen/` 与 `sxkscreen.com/adhd/`（纯静态的客户页面）照旧。
>
> 2026-12-02 起是「成人筛查平台」（ADR-0022，成人 ADHD＋成人心理）。网址第一段决定首页显示哪一项（`moduleForHost`）：
> `adhd.sxkscreen.com` 只显示成人 ADHD、`psy.sxkscreen.com` 只显示成人心理；备案通过后 `arscreen.cn` 是总入口、
> `adhd.arscreen.cn`／`psy.arscreen.cn` 各一个入口。同一个程序、资料库与后台（`/admin` 在哪个网址都一样）。
> 第一次上 `psy.sxkscreen.com`：
> 1. DNS 加一笔 `psy` 的 A 记录，指到同一台主机；
> 2. `/etc/nginx/sites-available/sxk-adhd` 的 `server_name`（443 与 80 两段）加上 `psy.sxkscreen.com`；
> 3. `certbot certonly --webroot -w <同 adhd 那一份的 webroot> --expand -d adhd.sxkscreen.com -d psy.sxkscreen.com`，
>    `nginx -t && systemctl reload nginx`；
> 4. 跑迁移 `2026-12-02-adult-assessment-module.sql`（`sxk_adhd_db`）后再换 `dist/`、`bash deploy/deploy-app.sh adhd`。
>
> **成人筛查平台换到 arscreen.cn**（2026-12-08 备案通过；nginx 照 `deploy/nginx.conf` 最后一段）：
> 1. 阿里云 DNS（arscreen.cn）加 `adhd`、`psy` 两笔 A 记录，指到同一台主机（`arscreen.cn`、`www` 已经有）；
> 2. 停用原本给 `/var/www/arscreen/` 纯静态客户页面的那一份 nginx 站点（`server_name` 会撞）；`/var/www/arscreen/` 目录留着不删；
> 3. `/etc/nginx/sites-available/sxk-adhd` 先只放 arscreen.cn 的 80 端口那一段（`/.well-known/acme-challenge/` 走 webroot），
>    `mkdir -p /var/www/certbot`、`nginx -t && systemctl reload nginx`；
> 4. `certbot certonly --webroot -w /var/www/certbot -d arscreen.cn -d www.arscreen.cn -d adhd.arscreen.cn -d psy.arscreen.cn`；
> 5. 再放 443 那一段与旧网址 301 那几段（旧网址的证书路径、webroot 照伺服器上现在写的），`nginx -t && systemctl reload nginx`；
> 6. **用 arscreen.cn 自己的备案号重建**（`沪ICP备2026009790号-4`，与 sxkscreen.com 的 `-3` 同一个主体、网站序号不同，**照抄**）：
>    `VITE_APP_MODE=adhd VITE_ICP_BEIAN="沪ICP备2026009790号-4" pnpm run build`，
>    整个 `dist/` 传到 `/var/www/sxk-adhd/`；`.env` 的 `ICP_BEIAN` 也换成 `沪ICP备2026009790号-4`；`bash deploy/deploy-app.sh adhd`。
>    同一份 `dist/` 只能挂一个号码，所以旧网址只转址、不再自己出页面。
> 7. 验收（每一项都实际打开）：
>    - 受评者端：`https://arscreen.cn` 首页两项都列、`https://adhd.arscreen.cn` 只有成人 ADHD、`https://psy.arscreen.cn` 只有成人心理；
>      各登入一次，作答到报告存得进去，`/assess/`、`/psych/` 页首「返回首页」回到同一个网址的首页；页尾是 arscreen.cn 的备案号。
>    - 后台：`https://arscreen.cn/admin` 登入（另外两个网址的 `/admin` 是同一个后台）；受评者列表两个模组都看得到，
>      「查看报告」的只读画面打得开（成人 ADHD 与成人心理各点一笔）；「合作单位」的进站连结是 `adhd.arscreen.cn`／`psy.arscreen.cn`。
>    - 旧网址：`https://adhd.sxkscreen.com/?c=<代号>` 转到 `https://adhd.arscreen.cn/?c=<代号>`、`https://psy.sxkscreen.com/admin` 转到 `https://psy.arscreen.cn/admin`。
>
> ⚠️ 登入通行证存在浏览器、跟着网域走：从旧网址转过来的人要重新用手机验证码登入一次，资料都在。
>
> **儿少、成人各自的网址**（使用者 2026-12-25）：`adhd-child.`／`adhd-adult.`／`psy-child.`／`psy-adult.arscreen.cn`，进去直接是那一份，
> 不出选择页；`adhd.`／`psy.` 照旧先选。同一个程序、资料库、后台，没有迁移。
> 1. 阿里云 DNS（arscreen.cn）加 `adhd-child`、`adhd-adult`、`psy-child`、`psy-adult` 四笔 A 记录，指到同一台主机，等解析生效；
> 2. 备份后在 `/etc/nginx/sites-available/sxk-adhd` 的 `server_name`（443 与 80 两段）加上四个网址，`nginx -t && systemctl reload nginx`；
> 3. `certbot certonly --webroot -w /var/www/letsencrypt --cert-name arscreen.cn --expand` 加上原来四个与新的四个 `-d`，再 `systemctl reload nginx`；
> 4. 四个网址用 https 都打得开之后，建置多带 `VITE_SCREENING_AGE_HOSTS=1`（后台的进站连结改给四条），换 `dist/`。

**A 已经在服务了**（2026-08-11 实测：`https://sxkscreen.com` 回 200）。它的目录与
进程名不对称，是因为它在双产品拆分之前就上线了。这里照实记录，不改成好看的
`sxk-a` —— 一份与现场不符的文档，会在某个人照着它 `pm2 delete sxk-a` 却什么都
没停掉、然后以为自己停了的时候出事。

只需要新建 B：

```bash
sudo mkdir -p /var/www/sxk-b /var/log/sxk
git clone https://github.com/111707006/SXK.git /var/www/sxk-b
```

## 四、配置环境变量（密钥写入 .env，不要写进 ecosystem.config.cjs）

`ecosystem.config.cjs` 会被 Git 跟踪，密钥写在那里会泄露。改为在项目根目录创建 `.env`（已被 `.gitignore` 排除），`server.ts` 启动时用 dotenv 自动读取：

```bash
nano /var/www/sxk/.env
```

填入以下内容：

```ini
# 阿里 DashScope (千問模型 + ASR)，启用真实 AI 报告与语音识别
DASHSCOPE_API_KEY=sk-xxxxx

# Google Gemini 备用报告引擎（可选，境内不可直连）
# GEMINI_API_KEY=xxxxx

# MySQL（可指向已有的阿里云 RDS，表结构见 deploy/schema.sql）
MYSQL_HOST=xxx.mysql.rds.aliyuncs.com
MYSQL_PORT=3306
MYSQL_USER=sxk_user
MYSQL_PASSWORD=xxxxx
MYSQL_DATABASE=sxk_db

# 登录令牌签名密钥：务必设置一段足够长的随机串，否则每次重启后所有登录都会失效
# 生成方法： openssl rand -hex 32
SESSION_SECRET=在此粘贴一段随机字符串
```

> 数据库：若使用已有的阿里云 RDS，表已存在无需重建；全新库请先执行 `deploy/schema.sql`。
> 已经在跑的库请依日期顺序执行 `deploy/migrations/` 底下还没跑过的迁移，每一份的开头都写明了它可不可以重复执行、以及要在部署前还是部署后跑。
> 用 `node deploy/migrate.mjs` 跑：**预设只检查不改动**，会逐份列出哪些还没跑完；
> 备份完数据库、确认目标主机无误之后再加 `--confirm`。它跑完会验证每一份迁移自己
> 结尾的那几句检查，没有全过就明说「先不要部署」。
> 家长端**没有密码**：登入只有手机号验证码一条路（#27 起）。验证码只存 bcrypt 哈希，
> 且短信通道要 `ALI_SMS_*` 四项齐全才会开放 —— 缺任何一项，家长会收到「短信通道尚未开放」，
> 而不是一个假装送出去的成功。旧版 `schema.sql` 种下的测试账号（test@test.com / 123456）
> 已不再种、也没有任何路由走得到它；既有的那一列留在库里不动。

## 五、部署应用

**先在本机构建再上传** —— 主机只有 2 GiB，vite + esbuild 容易 OOM，而 OOM 杀掉的
可能是正在服务的另一个产品。`VITE_APP_MODE` 必须显式指定，认不得的值会让构建直接
失败（fail-closed，打错字不会静静建出一份专案 A 交给合作公司）：

```bash
# 本机：专案 A
VITE_ICP_BEIAN="沪ICP备2026009790号-3" VITE_APP_MODE=full pnpm run build \
  && scp -r dist root@你的IP:/var/www/sxk/

# 本机：专案 B
VITE_ICP_BEIAN="沪ICP备2026009790号-3" VITE_APP_MODE=t1only pnpm run build \
  && scp -r dist root@你的IP:/var/www/sxk-b/
```

> 备案号末尾的 `-3` 是网站序号（同一主体下的第三个网站），**必须照抄** ——
> 漏掉就与工信部的记录对不上，抽查时等同没挂。

> ⚠️ `VITE_ICP_BEIAN` 是**构建期**常数，设在服务器的 `.env` 里不会有任何效果。
> 备案通过却没在页面底部挂号码，阿里云的处理是要求整改乃至关停接入 ——
> 也就是说漏了这一项，域名会打不开。未设定时整段不渲染（见 `src/components/BeianFooter.tsx`）。
>
> **2026-09-01 实测：子域 `t1.sxkscreen.com` 的页脚没有备案号，主站有。**
> 两边跑的是同一份代码、同一个 `BeianFooter`，所以原因只有一个 —— 专案 B 那次
> 构建漏了 `VITE_ICP_BEIAN=`。照上面的指令重构一次 B 并重新部署即可，无需改代码。
> 这正是「未设定就整段不渲染」的代价：漏了不会报错，只是页脚少一行。

> ⚠️ 服务器的 `.env` 另外还要设一个 **`ICP_BEIAN`**（没有 `VITE_` 前缀）：
>
> ```
> ICP_BEIAN="沪ICP备2026009790号-3"
> ```
>
> 它给**服务器自己吐出的那几页 HTML** 用 —— 家长扫码带走的报告页（`/r/:token`）
> 与链接失效页。那些页面不是 React 产生的，读不到构建期常数。
> 两个变量值一样，但一个设在本机构建时、一个设在服务器 `.env`，
> 因为本专案是在本机构建再 scp 上去的，产物离开本机之后就改不动了。
> 漏掉 `ICP_BEIAN` 的症状：家长端页脚有备案号，扫码打开的报告页没有。

### 后台家长汇总与导出（#69；A、B 都有）

后台「家长」分页的「汇总」检视与「导出 xlsx」：每导出一次在 `admin_exports` 记一列（谁、何时、范围、笔数）。
**迁移先于程式码**：表不在，导出会失败（500、不给档），汇总检视本身照常。

```bash
# ① 两个库都跑迁移：建 admin_exports（2026-10-18-admin-exports.sql）
cd /var/www/sxk   && node deploy/migrate.mjs            # 看清单 → 备份 → 加 --confirm
cd /var/www/sxk-b && node deploy/migrate.mjs
# ② 再部署两边的程式码（deploy-app.sh a、deploy-app.sh b）
```

> 导出的是孩子名字与家长手机号，**所有后台帐号**（含公司成员，只拿得到自家）都按得下去。
> 谁导过什么，查 `admin_exports`。

### T2 填表人说明（#70；只有专案 A 用到）

开关 `T2_RATER_V2=1` 时，T2 作答画面拿掉「老师」，选「其他」可以选填是谁（最多 10 字），存在 `t2_tool_results.rater_note`。
**迁移先于程式码**：栏位不在时，开关开着、家长又写了说明的那一次交卷会 500（开关关着或没写说明，INSERT 与旧版一字不差，不碰这一栏）。
B 没有 T2，但两边 schema 保持一致，一起跑。

```bash
# ① 两个库都跑迁移：t2_tool_results 加 rater_note（2026-10-18-t2-rater-note.sql，可重跑）
cd /var/www/sxk   && node deploy/migrate.mjs            # 看清单 → 备份 → 加 --confirm
cd /var/www/sxk-b && node deploy/migrate.mjs
# ② 部署程式码；验收完才在 A 的 .env 设 T2_RATER_V2=1、重启
```

> 开关关回 `0` 即退回：画面恢复「老师」，已存的说明留在资料库里不动；报告快照是生成当下存的，照存的样子画。

### 示范片与封面（只有专案 A；Keep 规格 K05）

片子与封面**不在 `dist/` 里、也不进 git**：`dist/` 每次部署整个换掉。它们放在主机的
`/var/www/sxk/media/activities/`，由 `server.ts` 挂在 `/media`（网址 `/media/activities/A001.mp4`）。
目录可以用 `.env` 的 `MEDIA_DIR` 改，预设就是 `<进程目录>/media` ＝ `/var/www/sxk/media`，不用设。
专案 B 没有这条路，不用传。

第一次上线，或客户补了片子：

```bash
# ① 本机：从客户的 zip 产出 media/activities/（要 ffmpeg／ffprobe）；--check 确认要传的就是清单上那几支
npx tsx scripts/t2-prepare-media.ts --zip <T2视频_20260923.zip 的路径>
npx tsx scripts/t2-prepare-media.ts --check --zip <T2视频_20260923.zip 的路径>

# ② 本机 → 主机（2026-09-24 那一批：17 支片＋17 张封面，约 24 MB）
ssh root@你的IP mkdir -p /var/www/sxk/media
scp -r media/activities root@你的IP:/var/www/sxk/media/
```

③ 跑迁移（`2026-09-24-activity-media.sql` 把十七支的网址、封面、片长写进活动库），④ 部署程式码。

> **片子先传、迁移后跑。** 反过来，片库会列出十七支打不开的片。③ 跑完到 ④ 部署完之间，旧版程式码
> 没有 `/media`（会回 `index.html`），封面与片子是破的 —— 两步接着做。
>
> scp 只会覆盖、不会删：清单拿掉的片（例如客户要换掉某一支）要到主机上手动删那两个档。
>
> 部署完验：`curl -I https://sxkscreen.com/media/activities/A001.mp4` 回 200、`Content-Type: video/mp4`；
> 加 `-H 'Range: bytes=0-1'` 回 206（iPhone 播 mp4 靠它）。

**后台直接上传（2026-10-08 起）**：客户在后台「示范片与标签」分页自己传，写进同一个 `/var/www/sxk/media/activities/`，
不用再走上面的 scp。要先做两件事：

1. nginx 预设一次只收 1 MB —— 把 `deploy/nginx.conf` 里「后台上传示范片与封面」那一段 `location` 加进
   `/etc/nginx/sites-enabled/sxk`（放在 `location /` 前后都可以，正则 location 优先），`sudo nginx -t && sudo systemctl reload nginx`。
   没加的话，上传会在画面上显示「档案太大，主机拒收」。
2. 跑 Node 的使用者要能写 `/var/www/sxk/media/activities/`（`ls -ld` 看一下，不对就 `chown`）。

传上去的网址带版本（`?v=…`），换片后家长不会看到快取里的旧片。备份：这个目录不在 git 里，要另外备份。

**首页素材（客户 10/22，#87／#88，开关 `HOME_MEDIA`，只有 A）**：后台「首页素材」上传开屏与首页轮播，档案写进
`/var/www/sxk/media/home/`。打开开关之前：① 跑 `deploy/migrations/2026-10-23-home-media.sql`；② 把 `deploy/nginx.conf` 里
「后台上传首页素材」那一段 `location`（30 MB）加进 `/etc/nginx/sites-enabled/sxk` 并 reload；③ 跑 Node 的使用者要能写
`/var/www/sxk/media/home/`（目录会自己建，上一层要可写）。开关关着时程式码不碰那张表与那个目录。

**T1 筛查站收费（使用者 2026-12-30，开关 `T1_PAYWALL`，只有 B）**：
1. 三个库先跑 `2026-12-30-t1-paywall.sql`，再换 B 的程式。这时开关关着，画面与端点照旧。
2. 微信（要使用者登入操作）：商户平台 JSAPI 支付授权目录加 `https://t1.sxkscreen.com/`。服务号「网页授权域名」只有两格，已给 `sxkscreen.com` 与 `www`，所以 T1 不另外登记：B 的 `.env` 设 `WECHAT_OAUTH_REDIRECT_URI=https://sxkscreen.com/wechat/t1-callback`，A 的 nginx 把它转回 T1（`deploy/nginx.conf` 的 `location = /wechat/t1-callback`）。
3. B 的 `.env` 照 A 填 `WECHATPAY_*`、`WECHAT_MP_APPSECRET`，但 `WECHATPAY_NOTIFY_URL=https://t1.sxkscreen.com/api/pay/wechat/notify`、`PAY_RECONCILE_MINUTES=5`；加 `T1_PAYWALL=1`，重启 B。没填微信那几项也能开，家长只能用兑换码。
4. 后台「评估收费」先只打开「测试机构（内部验收用）」，在微信里实付一笔、用掉一组码，确认重新评估不再收，再开真的公司。
5. 要停：后台把那一家关掉。**不要直接拿掉 `T1_PAYWALL`**：微信回调也会跟着消失，刚付款的人解不了锁。
6. **付款连结（使用者 2026-12-31，开关 `T1_PAY_LINK`）**：不用迁移，nginx、服务号、商户平台都不用改（借上面第 2 点的授权回呼与支付目录）。换 B 的程式（前端与 `server.cjs` 要一起换）→ B 的 `.env` 加 `T1_PAY_LINK=1` → 重启 B，日志要有 `T1 PAY LINK on: outside WeChat…`。
   只用「测试机构」验：① 电脑打开收费页，另一支微信扫码付款，电脑自动进入答题；② 手机浏览器复制连结到微信付款，回浏览器自动继续；③ 换一个人代付之后，帐号本人在微信里付款仍用自己的微信；④ 付款中途取消、重新整理各一次。
   要停：拿掉 `T1_PAY_LINK` 重启 B，收费页回到「复制网址」；已经开出去的单照常结算。

**筛查系统的图片与广告（客户 12/21，ADR-0024，开关 `B_HOME_MEDIA`，只有 B）**：后台「图片与广告」换评估面板与登录页的图、上传广告横幅，
档案写进 B 的 `<MEDIA_DIR>/home/`（没设 `MEDIA_DIR` 就是 B 的进程目录底下的 `media/home/`，跟企业微信二维码的 `media/wecom/` 同一层；**不要在 `dist/` 里面**）。照这个顺序：

1. 确认 `deploy/migrations/2026-11-07-home-media-cards.sql` 已经是「只补缺的值」那一版（分支 `feat/training-plan-image-1221` 改写的）。
   `migrate.mjs` 每次重跑全部迁移，旧版写死四个值的 ENUM，重跑会把 `login`、`ad` 拿掉。**还是旧版就先不要做下面几步。**
2. A、B、成人筛查三个库都跑迁移（`2026-12-21-home-media-login-ad.sql`；先不带 `--confirm` 看检查结果）。
3. 部署新版程式码（A、B、成人筛查；开关没开，画面与端点都不变）。
4. 把 `deploy/nginx.conf` 里 B 那一段「后台上传图片与广告」的 `location`（3 MB）加进 B 的站台设定并 reload；跑 Node 的使用者要能写 B 的 `media/`。
5. B 的环境档加 `B_HOME_MEDIA=1`、重启 B。验：`curl -s https://t1.sxkscreen.com/api/home/promos` 回 `{"items":[]}`（没开是 404）。

回退＝拿掉开关重启（传过的档与资料列留着，不影响）。A 想让登录页的图也能换：A 本来就开着 `HOME_MEDIA` 的话，部署后后台「首页素材」会多一区「登录页的图」，不用另外开。

### B→A 交接（ADR-0009；规格 `docs/specs/b-to-a-handoff.md`）

B 的家长在报告页按「到森心康做深度评估」，不用再登入就到 A、带着孩子档案与 T1 成绩停在 T2 入口。
两个数据库**不合并**：A 在那一刻用交接码向 B（`127.0.0.1:5001`，不经公网）拿资料。交接码不过期、可以重复用
（使用者 2026-09-28），B 的帐号删掉就失效。后台另有「发送邀请简讯」：全域管理员勾选家长一次发送（见下）。

**没设 `HANDOFF_SECRET` ＝ 功能关闭**：B 的报告页不出现那张卡、A 的 `/handoff` 回登入页。
ADR-0009「待定」第 1 项（合作公司同意在他们的报告页放这颗按钮）有答案之前，**先不要设**。

要开的时候：

```bash
# ① 两个库都跑迁移（A、B 共用同一份 schema）：建 handoff_codes、handoff_imports
cd /var/www/sxk   && node deploy/migrate.mjs            # 看清单 → 备份 → 加 --confirm
cd /var/www/sxk-b && node deploy/migrate.mjs

# ② 产生一把共用的密钥（A、B 两边的 .env 填同一串）
openssl rand -hex 32
```

```ini
# /var/www/sxk/.env（专案 A，接收端）
HANDOFF_SECRET=上面那一串
HANDOFF_SOURCE_ORIGIN=http://127.0.0.1:5001

# /var/www/sxk-b/.env（专案 B，发出端）
HANDOFF_SECRET=上面那一串
HANDOFF_TARGET_ORIGIN=https://sxkscreen.com
# HANDOFF_CONSENT_VERSION=handoff-consent-v1   # 改了按钮下那行同意文字才换
```

```ini
# /var/www/sxk-b/.env（专案 B）——后台的「发送邀请简讯」要用：阿里云另外审过的推广范本
# 范本里网址写死、只有交接码是变数，例：
#   您好，孩子的筛查结果可以带到森心康继续做深度评估，点击 https://sxkscreen.com/handoff#invite=${code} 进入，不用重新登录。拒收请回复R
ALI_SMS_INVITE_TEMPLATE_CODE=SMS_xxxxxxx
```

③ nginx 的 B 那一段要有 `location /internal/ { return 404; }`（见 `deploy/nginx.conf`；A 直接打 5001，不受影响）。
④ 两边都重新部署（`deploy-app.sh a`、`deploy-app.sh b`）。

> 设错会**起不来**，不会半开：密钥短于 32 字、有密钥没网址、对外网址不是 https，`server.ts` 启动就丢错。
>
> 部署完验：
> `curl https://t1.sxkscreen.com/api/handoff/config` 回 `{"enabled":true,...}`；
> `curl -X POST https://t1.sxkscreen.com/internal/handoff/redeem` 回 nginx 的 404；
> 用一位 B 的测试家长做完筛查、按那颗按钮，应该直接落在 sxkscreen.com 的 T1 报告、捲到 T2 入口。
>
> 关掉：两边的 `.env` 拿掉 `HANDOFF_SECRET` 再重启（已经发出去的连结跟着失效）。已经转过去的家长留在 A（那是他们自己的帐号了）。
>
> 后台发邀请：B 的管理中心用全域管理员登入 → 选定一家合作公司（或未归属）→ 家长列表勾选 →「发送邀请简讯」。
> 同一位家长 7 天一封；没手机、没做筛查、已经去过 A 的勾不起来。**简讯按条计费、送出收不回。**
> ADR-0009 待定第 2 项（没勾过同意的旧家长能不能发）法务答复之前，建议先不要对旧家长发。

### 合并重复手机号、A 的手机号唯一（#116，ADR-0020；只有专案 A 合并）

A 改成「家长身分只看手机号」之前，同一支手机号在 A 可能有两个帐号（正式站已知一组：#9 公网注册、#13 从治疗师的连结进来）。
合并脚本 `deploy/merge-duplicate-phones.mjs`（规则在 `deploy/userMerge.mjs`）：保留有报告／订单／T2 作答的那一个，
把另一个的使用权（`training_passes`）、解锁（`unlocks`）、推荐人绑定搬过去，另一个写 `disabled_at`、`merged_into`（**不删**，其他资料原地留着）；
两个都有报告或订单、或绑了不同的推荐人，**不自动合并**，印出来等人决定。全部合并完才加 A 的手机号唯一键（`uk_a_active_phone`，停用的帐号不占号）。
B 照旧是（归属，手机号）唯一；脚本看 `APP_MODE=full`，在 B 拒跑。

**顺序**（每一步看完输出再走下一步）：

```bash
# ① 两个库都跑迁移：users 加 disabled_at、merged_into（2026-11-23-users-merged.sql，可重跑）
cd /var/www/sxk   && node deploy/migrate.mjs            # 看清单 → 备份 → 加 --confirm
cd /var/www/sxk-b && node deploy/migrate.mjs
# ② 部署两边的程式码（登入查帐号会读这两栏：被并掉的帐号换成它并入的那一个）
# ③ 只在 A：预演。只读，逐组印出保留哪个、搬哪些列；看清楚每一组
cd /var/www/sxk && node deploy/merge-duplicate-phones.mjs
# ④ 只在 A：备份 → 执行。合并完、没有待决的组才加唯一键；有待决的组结束码是 2
cd /var/www/sxk && node deploy/merge-duplicate-phones.mjs --execute
# ⑤ 唯一键加上之后，才打开身分开关（#115，登入只看手机号）
```

> 可以重跑：停用过的帐号不再算重复，唯一键已经在就不加。待决的组人工处理完（例如决定保留哪一个、手动搬资料）再跑一次 ④，唯一键才会加上。
> 预演到执行之间某一组的资料变了（例如家长刚好登入做了报告），那一组不做、印出来，再跑一次看新的结果。
> ⚠️ 被并掉的帐号**已发出的通行证**在到期前照样有效（通行证只验签章）；它的使用权与绑定已经搬走。
> 新建的 A 库：套完 `schema.sql` 之后也跑一次 ④（没有重复，只加唯一键）。

### 服务关系（#118 起，ADR-0020；只有专案 A）

家长「现在由哪个合作单位、哪位推荐人服务」记在 `service_relations`，每次变动记一列 `service_relation_changes`；
开关 `SERVICE_RELATIONS` 打开后，后台范围、头部 Logo、清分、连结与兑换码挂上、改派、换人提示全部看它。
旧资料用 `deploy/migrate-service-relations.mjs`（规则在 `deploy/serviceRelationsMigration.mjs`，#123）转过来：

- 绑了推荐人的家长 → 那位推荐人与他的单位（就算帐号归属另一家公司）；推荐人停用＝他的单位、推荐人空；单位停用＝不挂
- 没绑推荐人、帐号归属某家单位 → 那个单位、推荐人空（单位管理者再标注）
- 未归属 → 没有服务关系（森心康直属）
- 没有单位的推荐人（停用的也算）→ 每人建一个个人治疗师单位（代号 `therapist-r<编号>`）并挂上
- 原本当成合作公司开的独立治疗师（例：「杨智翔」）→ 用 `--therapist-unit <单位编号>` 指名改类型（看资料猜不出来，要人指名）

已经有服务关系的家长不动（可以重跑）；每挂上一位写一列纪录（system／migration）。

**顺序**（每一步看完输出再走下一步；接在上一节「合并重复手机号」之后）：

```bash
# ① 两个库都跑迁移：service_relations、service_relation_changes（2026-11-23-service-relations.sql，只加表）
#    以及清分的筛查渠道比例（2026-11-24-split-screening.sql，#122）、单位层兑换码（2026-11-24-unit-redeem-codes.sql，#124）、
#    优惠券绑推荐人（2026-11-25-coupon-referrer.sql，ADR-0020 第 10 点；产券要带推荐人，没跑就产不出券），都只加
cd /var/www/sxk   && node deploy/migrate.mjs            # 看清单 → 备份 → 加 --confirm
cd /var/www/sxk-b && node deploy/migrate.mjs
# ② 只在 A：确认上一节的合并已经做完（唯一键 uk_a_active_phone 在）、身分开关 A_PHONE_IDENTITY=1 已经开着
# ③ 只在 A：预演。只读，逐位家长印出：原归属、原推荐人 → 新单位 · 新推荐人；看清楚每一位
cd /var/www/sxk && node deploy/migrate-service-relations.mjs --therapist-unit <杨智翔那家的编号>
# ④ 只在 A：备份 → 执行（参数与预演一样）
cd /var/www/sxk && node deploy/migrate-service-relations.mjs --execute --therapist-unit <同上>
# ⑤ 最后一行要是「还没有单位的推荐人：0 位」，才在 A 的 .env 加 SERVICE_RELATIONS=1（同时要 A_COMPANIES=1、A_PHONE_IDENTITY=1）并重启
```

> ③ 到 ⑤ 之间家长自己点连结或兑换码挂上的，④ 不覆盖（`INSERT IGNORE`，不写纪录）。
> 转成个人治疗师单位的旧推荐人帐号**角色维持推荐人**（只看标注给自己的家长）；要不要改成单位管理者待决定（#114）。
> 回退＝把 `SERVICE_RELATIONS` 拿掉重启：两张表留着不删，后台范围与登入回到看归属与推荐绑定。

### 12/24 会议后续四项（2026-12-25，预设全关，可以分开开）

1. **先跑迁移，三个库都跑**：`2026-12-25-sso-codes.sql`、`2026-12-25-fitness.sql`、`2026-12-25-mall-products.sql`。
   ⚠️ `2026-10-24-payments-plan.sql` 已改写成「接着加值」，迁移一定要用这一版的档案；旧档重跑会把 `fitness` 拿掉。
2. A 的 nginx 加两段（照 `deploy/nginx.conf`）：`location /internal/ { return 404; }`、`location = /api/admin/mall-products/image`（图片上传 3 MB）；`nginx -t` 通过再 reload。
3. 部署程式码（三个站同一份伺服器档）。到这里画面一行不变。
4. 逐项打开：
   - **报告推荐**：A 加 `T2_NEXT_STEPS=1`、重启。只有新生成的报告会有。
   - **商城商品**：A 加 `MALL_V2=1`、重启；后台「商城商品」放好商品并启用，家长端才出现。
   - **免重新登入**：先在成人筛查设 `SSO_SECRET`、`SSO_SOURCE_ORIGIN=http://127.0.0.1:5000` 并重启，**再**在 A 设同一串 `SSO_SECRET` 并重启。验：从外面 `POST https://sxkscreen.com/internal/sso/redeem` 是 404。
   - **体适能**：拿到对方网址后，A 设 `FITNESS_H5_URL`、`FITNESS_PARTNER_SECRET` 并重启；照 `docs/integration/fitness-partner-api.md` 跟对方走完，价格确认后才设 `FITNESS_PRICES_FEN`，实付一笔最小金额验收。

关掉某一项＝拿掉它的环境变数、重启。⚠️ 体适能卖出去之后不要直接关：合作方的两支端点会变 404，已买的人进不去。
### 支付宝（只有专案 A，开关 `ALIPAY`）

顺序不能换：

1. 三个库都跑 `2026-12-22-payments-channel.sql`（只加一栏），再部署程式码。到这里画面与付款都跟以前一样。
2. 把应用私钥、支付宝公钥各存成一个档放到 `/etc/sxk/`（权限 600，不经过聊天或邮件），A 的 `.env` 填 `ALIPAY_APP_ID`、
   `ALIPAY_SELLER_ID`、两个 `_PATH`、`ALIPAY_NOTIFY_URL`，**先不设 `ALIPAY=1`**。重启后日志要写 `Alipay configured (live)`；
   写 `NOT configured` 就照它列的补。
3. 设 `ALIPAY=1` 重启，用真钱各付一笔最便宜的（手机浏览器、电脑浏览器），看有没有自动开通、后台对帐有没有这一笔，再到支付宝后台退款，
   看订单有没有变成已退款。
4. 同一天把「服务与价格」页（`src/servicesPage/copy.ts`）的「使用微信支付付款」改成两种都写。

要停用：拿掉 `ALIPAY=1` 重启就好，密钥留着（停用前开的单还付得进来，要收得到通知）。

### 邮箱验证码登入与帐号绑定（ADR-0023；A、B 适用，成人 ADHD 不开）

1. **先跑迁移，再部署程式码**：`2026-12-17-email-login.sql`（新表 `email_codes`、`users.login_email` 与唯一键，只加不删）。
   A、B 两个库都要跑（程式码会读这一栏）；ADHD 的库跑了也无害。`node deploy/migrate.mjs` 看清单 → 备份 → `--confirm`。
2. **邮件通道**（二选一，`.env.example` 有完整名单）：
   - 阿里云邮件推送（`EMAIL_PROVIDER=aliyun`，预设）：控制台先**验证寄信域名**（照它给的 SPF、DKIM、MX/TXT 记录加 DNS，
     没过验证寄不出去或进垃圾信）、建「发信地址」（触发类），填 `ALI_DM_ACCOUNT_NAME`；金钥没另设就用简讯那一组（RAM 要有邮件推送权限）。
   - SMTP（`EMAIL_PROVIDER=smtp`）：企业邮箱或其他服务商，填 `SMTP_HOST`／`SMTP_PORT`／`SMTP_SECURE`／`SMTP_USER`／`SMTP_PASS`／`SMTP_FROM`。
     寄件网域同样要设 SPF／DKIM。
3. 先用 `EMAIL_PROVIDER=console` 以外的真通道**自己寄一封试**（登入页「邮箱」分页 → 获取验证码），收得到再对家长开：`.env` 加 `EMAIL_LOGIN=1` 重启。
4. 回退＝拿掉 `EMAIL_LOGIN` 重启（栏位与表留着；已经绑了邮箱的帐号照样能用手机号登入，只有邮箱的帐号会暂时登不进来）。

主机上各跑一次（脚本会检查 `.env` 与 `dist/` 在不在，缺了就地停下）：

```bash
cd /var/www/sxk && bash deploy/deploy-app.sh a
cd /var/www/sxk-b && bash deploy/deploy-app.sh b

# 第一次部署跑一次开机自启，照它印出来的那行 sudo 命令执行
pm2 startup
```

> 实在要在主机上构建：`bash deploy/deploy-app.sh a --build`（脚本会先警告 OOM 风险）。

## 六、配置 Nginx

```bash
# 复制 Nginx 配置
sudo cp deploy/nginx.conf /etc/nginx/sites-available/sxk
sudo ln -s /etc/nginx/sites-available/sxk /etc/nginx/sites-enabled/
sudo rm -f /etc/nginx/sites-enabled/default

# 编辑域名 (替换 your-domain.com 为你的域名或 IP)
sudo nano /etc/nginx/sites-available/sxk

# 测试并重载
sudo nginx -t
sudo systemctl reload nginx
```

## 七、配置防火墙

在阿里云控制台 → 轻量应用服务器 → 防火墙，添加规则:

| 端口 | 协议 | 说明 |
|------|------|------|
| 80 | TCP | HTTP |
| 443 | TCP | HTTPS |
| 22 | TCP | SSH (默认已开) |

## 八、SSL 证书 (可选但建议)

```bash
# 方式1: 阿里云免费 SSL 证书
# 控制台 → SSL证书 → 申请免费证书 → 下载 Nginx 格式

# 方式2: Let's Encrypt 免费证书
sudo apt install certbot python3-certbot-nginx
sudo certbot --nginx -d your-domain.com

# 自动续期
sudo certbot renew --dry-run
```

## 九、常用运维命令

```bash
# 查看服务状态
pm2 status

# 查看日志
pm2 logs sxk

# 重启服务
pm2 restart sxk

# 重新部署 (更新代码后)
cd /var/www/sxk
git pull  # 或重新上传代码
pnpm install
pnpm run build
pm2 restart sxk

# 查看 Nginx 错误日志
sudo tail -f /var/log/nginx/error.log
```

## 十、DashScope API Key 获取

1. 访问 https://dashscope.console.aliyun.com/
2. 开通 DashScope 服务
3. 在「API-KEY 管理」中创建 Key
4. 复制到 ecosystem.config.cjs 的 DASHSCOPE_API_KEY

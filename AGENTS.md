# AGENTS.md - 森心康儿童发育评估系统

## 项目概览

森心康（SenXinKang）是一个儿童发育评估系统，基于"9维3层分层神经系统检测"理念，提供儿童发育筛查、AI评估报告生成、康复建议及智能穿戴设备商城功能。

## 技术栈

- **前端**: React 19 + TypeScript 5 + Vite 6 + Tailwind CSS 4
- **后端**: Express 4 + tsx (开发模式)
- **UI 库**: Lucide React (图标) + Motion (动画)
- **AI 集成**: Google Gemini API + 阿里通义千问 (DashScope)
- **数据库**: 腾讯云 CloudBase (可选，未配置时降级为本地内存存储)
- **构建**: esbuild (服务端打包) + Vite (前端打包)

## 目录结构

```
.
├── server.ts              # Express 服务端 (API + 静态文件服务)
├── vite.config.ts         # Vite 配置
├── index.html             # 入口 HTML
├── src/
│   ├── main.tsx           # React 入口
│   ├── App.tsx            # 主应用组件 (路由/状态管理)
│   ├── types.ts           # TypeScript 类型定义
│   ├── data.ts            # 维度配置数据 (9维度3层级)
│   ├── t1Data.ts          # T1筛查数据
│   ├── index.css          # 全局样式 (Tailwind)
│   ├── components/        # React 组件
│   │   ├── AuthScreen.tsx           # 登录/注册
│   │   ├── ChildProfileForm.tsx     # 儿童档案表单
│   │   ├── DimensionGrid.tsx        # 维度网格展示
│   │   ├── AssessmentPanel.tsx      # 评估面板（只剩 T3；T2 五题占位在 #58 拿掉）
│   │   ├── T1Screening.tsx          # T1筛查
│   │   ├── T2Entrance.tsx           # T2 入口（题量、开始作答；挂在即时 T1 报告上，#56）；诊断方向那一格 2026-09-29 拿掉
│   │   ├── T2Assessment.tsx         # T2 逐支作答：工具清单（已完成／加测提示）＋ 作答表单（#58）；底下「生成报告／查看上次的报告」（#61）
│   │   ├── T2CouponField.tsx        # T2 价钱下面的「优惠码兑换」（`T2_COUPON`，客户 11/03）：独立一块，T2 卡与解锁页共用；`GET /api/coupon` 404 就不画
│   │   ├── T2EntranceV3.tsx         # T2 v3 入口（`T2_RECOMMEND_V3`）：plan 是 `version: 'v3'` 时 T2Entrance 改画它；只画 parentPlanV3 组好的字
│   │   ├── T2AssessmentV3.tsx       # T2 v3 逐支作答：推荐清单（第一次／第二次＋近 90 天做过的）、题库打开才载、formV3、交卷带 toolkitVersion
│   │   ├── T2LevelOptions.tsx       # 生活自理七级选项一行一个（2026-12-24）：缩短的说明放这里（题库不改），点下去送的仍是题库的 value
│   │   ├── T2ReportV3.tsx           # T2 v3 报告页：快照是 kit-20260923 时 T2Report 改画它；提示、九宫格、各方面段落（伺服器存的 prose）、生活品质、气质偏向、作答回顾；页面本身不叫模型
│   │   ├── T2Report.tsx             # T2 报告页：按「生成」打 POST /api/t2/findings；§6.3 段落顺序、no_tool 专属段、第六段只留一行连到「线上干预」页（2026-09-28 起线上干预不在报告里）、可摺叠作答回顾（#61）；`T2ReportSnapshot` 不给 actions＝只读（后台家长详情与列印画最新一份快照，#67）
│   │   ├── training/                # 线上干预（Keep 式，Keep 规格 K11 起）：导览列「线上干预」那一页（2026-09-28 使用者：不放在报告里）＋盖在上面的计划页、详情、抽屉
│   │   │   ├── TrainingPage.tsx     # 导览列「线上干预」那一页：自己读最新报告快照（没报告／没解锁时说要先做什么、带到 T2 入口），挂 TrainingSection
│   │   │   ├── TrainingSection.tsx  # TrainingPage 只挂它：资料（useTrainingData）＋页面堆叠（useLayerStack）＋context
│   │   │   ├── layerStack.ts        # 页面堆叠：推一层＝pushState 一格，返回键／实体返回键关最上面那一层；Route、SheetState 型别；打卡后「回到计划」走 returnTo
│   │   │   ├── useTrainingData.ts   # 读 weekly-plan 与 checkins（checkinRanges 切 62 天）；reloadCheckins 给打卡后刷新；提醒 prefs 用到才读（loadPrefs）
│   │   │   ├── trainingData.ts      # 纯函式：第几周、打卡要查哪几段、换着玩排序、评估结果（走 gridDimensions）、12 周打卡格；详情的系列列／年龄提醒（ageFit）；打卡成功的数字（checkinSummary）
│   │   │   ├── ReportEntry.tsx      # 报告入口（§3.1）；PlanScreen.tsx 计划页（§3.2）
│   │   │   ├── PlanHeroArt.tsx      # 入口（LedoEntry，1022 与旧 Ledo 版、手机与电脑版共用）那张计划大卡的图：首页素材的 `card_plan`（`cards.plan`，自己的一格；与首页同一次读取 `useHomeMedia`），没有／载不下来就是内建插画（客户 2026-12-21）
│   │   │   ├── DetailScreen.tsx     # 活动详情（§3.3，票 7）：大图进画面才载片、系列列、年龄提醒、四个图示；脚本那几区有脚本才出（客户总册 300 支都有）
│   │   │   ├── PlayerScreen.tsx     # 按 GO 之后（§3.4、§3.5）：样式 A（放大的示范片＋旁白＋一颗打卡，不列步骤；先带声音→静音→播放钮）与图文模式（最后一步打卡）
│   │   │   ├── CheckinScreen.tsx    # 打卡成功（§3.6）：第 N 次、本周次数、x/4、七天格、心情与进步（PATCH，依序送）
│   │   │   ├── DetailSheets.tsx     # 抽屉：动作列表、要准备、跟练方式、投屏说明；ReminderSheet.tsx 加到日历（PUT prefs＋.ics 短时效连结）
│   │   │   ├── useActivity.ts       # 这一支活动：先找每周活动那一份，找不到读 /api/t2/activities/:id（留快取）；片库清单
│   │   │   ├── trainingApi.ts       # 单次动作：读单支／片库、打卡、改心情进步、读写提醒、换 .ics 连结
│   │   │   ├── followMode.ts        # 跟练方式存 localStorage（读写包 try/catch，读不到＝看示范片）；device.ts 微信判断、投屏先试浏览器自己的
│   │   │   ├── CalendarScreen.tsx   # 打卡日历（§3.7，票 8）：三个数字、月历（练过／今天／提醒虚线／第 12 周末）、提醒列（→ ReminderSheet）、最近 8 笔
│   │   │   ├── useCalendarData.ts   # 日历一个月一个月查 checkins（每段 ≤31 天）、连续天数不够再往前补一个月、最近打卡的活动单支读（用 useActivity 的快取）
│   │   │   ├── calendarData.ts      # 纯函式：月历格、切月、要查哪一段、calendarSummary（本月几天、连续天数、最近 8 笔）、第 12 周末
│   │   │   ├── LibraryScreen.tsx    # 示范片库（§3.9，票 8）：片库清单（useActivity 的 useLibraryLoad，与详情的系列列同一次读取），依模组分组、三个筛选、本周／换着玩标记、空状态
│   │   │   ├── libraryData.ts       # 纯函式：适合现在／再大一点（走 ageFit）、依模组分组、本周／换着玩
│   │   │   └── TrainingOverlay.tsx  # 各层怎么叠（portal、fixed、max-w-3xl）；详情知道自己是不是最上面那一页；route → 页、SheetState → 抽屉
│   │   ├── AnalysisReport.tsx       # 分析报告
│   │   ├── SpecializedReportView.tsx # 专项报告视图
│   │   ├── LanguageSpecialAssessment.tsx # 语言专项评估
│   │   ├── ReportCharts.tsx         # 报告图表（每周课表带 `plain`：新版 T1 报告不加固定的第三张卡与设备标签）
│   │   ├── ReportRealBlocks.tsx     # 新版 T1 报告（`T1_REPORT_REAL`）的两块：「这次作答的样子」（取代仪表与同龄比较条）、「历次筛查对照」（取代预测曲线）
│   │   ├── AbilityLinksMap.tsx      # 新版 T1 报告的「九大能力关联图」（取代脑区拓扑图）：内联 SVG，点能力／连线看说明
│   │   ├── WearablesMall.tsx        # 穿戴设备商城
│   │   ├── ScanReportPage.tsx       # 扫码报告页 `/r/<token>`（`REPORT_SCAN_SPA`，#65）：打 `/api/r/:token`、画 `ReportBody`，只读、不放插槽；`main.tsx` 看路径分流
│   │   ├── HandoffCard.tsx          # 专案 B 报告页「到森心康做深度评估」那张卡（ADR-0009）：放在 T2 插槽的位置，`/api/handoff/config` 开了才画
│   │   ├── ScanReportPage.tsx       # 扫码报告页（`REPORT_SCAN_SPA`，#65）：读 `GET /api/r/:token` 的那一笔快照、画同一个 ReportBody，不放插槽
│   │   └── EditProfileModal.tsx     # 编辑档案弹窗
│   ├── admin/             # 管理中心（后台）；activityMedia.ts 上传示范片与封面（伺服器）、videoTagging.ts／videoFrame.ts 与 panels/VideoTaggingPanel.tsx「示范片与标签」分页
│   │                      # adminNav.ts（纯函式）＋AdminSidebar.tsx：左侧边栏（<1024px 是顶列＋抽屉，原生 dialog）。每个分页属于哪一组写在 `NAV_GROUP_OF`（新增分页没写就编译不过），
│   │                      #   谁看得到仍只由 adminView.ts 的 `visibleTabs` 决定；≤5 项不分组；目前分页写在网址 `/admin?tab=…`（看不到的退回第一页），折叠状态存 localStorage `sxk_admin_nav_groups`
│   │                      # parentSummary.ts＋summaryXlsx.ts＋panels/ParentSummaryView.tsx：家长汇总与导出（#69、#73；所有后台帐号、走 withScope、看与导出都记进 admin_exports）
│   │                      # trainingStatus.ts（判定、门槛、排序，纯函式）＋trainingXlsx.ts＋panels/TrainingPanel.tsx、ParentTrainingBlock.tsx（打卡月历的格子在 checkinCalendar.ts）、TrainingBits.tsx：「训练情况」总览、家长详情那一区、家长列表的状态标签（2026-12-22，只在 A、`TRAINING_PLAN` 开着；只读）
│   │                      # panels/AdminUserBlocks.tsx：后台帐号的列表、开帐号表单（信箱＋初始密码）、停用／启用，「后台帐号」分页与合并后的「合作单位」共用
│   │                      # panels/UnitAccounts.tsx＋unitAccounts.ts（分组纯函式）：`VITE_ADMIN_UNITS_MERGED` 开着时合作单位每列展开看帐号、机构加单位管理者、最下面全域管理员与未挂单位的帐号
│   │                      # units.ts：A 的合作单位（#117，ADR-0020，`A_COMPANIES` 开着才有）——类型（机构／个人治疗师）、推荐人代号、个人连结 `?c=<单位>&t=<代号>`；个人治疗师单位的帐号是 company_member＋一列 referrers（同时有兑换码与代填）
│   │                      # v2/：新版後台（`VITE_ADMIN_V2`）：sections.ts 入口、AdminShellV2.tsx 外框、ParentTab.tsx（列表 ParentsListV2＋詳情 ParentPage）、parentRoute.ts 網址、parentList.ts 篩選、adminV2.css 字級
│   ├── developmentIndex/  # 发育指数（#68）：passRates.ts 180 题通过率表（丹佛 II-Jimma／CDC／AI）＋ developmentIndex.ts（同龄估算）＋ attainment.ts（达成率）＋ basis.ts（开关 `DEV_INDEX_BASIS`）；**只给伺服器**，家长端 import 不到（结构测试）
│   ├── home/              # 专案 A 新版首页（`HOME_V2`，#72）：HomePage、OfflineServicePage、homeNav（去向与字的纯函式）；bannerVideo.ts 大图短片先只画封面，页面与图都载完才下载（2026-12-22；省流量／2G 不载）
│   ├── home/              # 新版首页（`HOME_V2`，#72，只在专案 A）：homeNav.ts 卡的去向（1022：T1 大卡＋心理情绪／训练／体适能三格，外站网址 HOME_PSYCH_LINKS、HOME_FITNESS_URL）、登入后停哪（纯函式）；HomePage.tsx banner＋三张卡；OfflineServicePage.tsx 线下服务点（医院名称、占位照、「即将开放」）
│   ├── i18n/              # T1 中英双语（`T1_BILINGUAL`，docs/specs/t1-bilingual.md）：lang.ts 语言（localStorage、开关关着一律中文）、LangToggle.tsx 切换钮、common.ts 判定用语／年龄英文、t1En.ts 180 题英文（取自客户英文版 App）与方面名
│   ├── t1report/          # 新版 T1 报告（`T1_REPORT_REAL`，只在专案 A）；en.ts 英文报告（模板、验证器、提示，快照带 `lang: 'en'`）
│   │   ├── answers.ts     # 逐题作答对到题目、三种作答各几题、历次报告的关注分（前端与伺服器共用；读不到回 null，不补数字）
│   │   ├── shape.ts       # 快照形状 `version: 't1-real-1'`、`perDimension`；画面看它换版（`isRealT1Report`）
│   │   ├── report.ts      # 模板（照这个孩子的作答组）、验证器、「呼叫模型 → 验证 → 不过退模板」
│   │   ├── pipeline.ts    # 中英文共用的「叫模型 → 验证 → 补」（ADR-0026）：没过的那几段换模板（`T1_REPORT_SALVAGE`）、拆成几段同时叫（`T1_REPORT_SPLIT`）
│   │   ├── rules.ts       # 验证器与提示共用的字数、禁字检查、预测要接的免责句（不进用字扫描）
│   │   ├── abilityLinks.ts # 九大能力关联图的 12 条关联、粗线规则（两头都被标记）与句子（进用字扫描）
│   │   ├── relatedProducts.ts # 新版报告最底下「相关产品」：照被标记的方面从商城清单挑（最多 2 个，全绿不出现；不进提示与模型的字）
│   │   ├── legacy.ts      # 旧版本地模板（原样从 server.ts 搬来，输出不变；开关关着与专案 B 用、对照脚本用；含旧文案，不进用字扫描）
│   │   └── prompt.ts      # 给模型的提示：逐题作答＋用字规范（含禁止清单，不进用字扫描）
│   ├── developmentIndex/  # 发育指数（#68，规格 client-changes-2026-10-17 §3.2）：**只给伺服器**，家长端走不到（test/developmentIndex.structure.test.ts）
│   │   ├── passRates.ts   # 180 题逐题通过率：denver（Denver II-Jimma Table 3，CC BY 4.0）／cdc（2022 里程碑）／ai；档头写出处与已知限制
│   │   └── developmentIndex.ts # T1 逐题作答＋篩查月龄 → 100／90／80／75／70（题目独立卷积）；读不到逐题作答回 null
│   ├── revenueSplit/      # 清分（ADR-0016）：split.ts 对方与比例的快照、金额怎么取整；ledger.ts 对帐列与合计（前端也载）；`.xlsx` 在 src/admin/splitXlsx.ts
│   ├── profitSharing/     # 微信分账（ADR-0017，`PROFIT_SHARING`）：plan.ts 一笔实际分多少（最高分账比例、线下结）与设定；wechatApi.ts 四支 APIv3（添加接收方、请求分账、解冻、查询）与敏感栏位加密；run.ts 执行一轮；adminRoutes.ts 后台端点；资料层 src/db/profitSharing.ts；画面 src/admin/panels/ProfitSharingSection.tsx
│   ├── sso/               # 跨站免重新登入（`SSO_SECRET`，A → 成人筛查）：core.ts 设定与码、routes.ts 两端端点、link.ts 网址形状、openSsoLink.ts 首页连结的点击、ssoClient.ts 落地；资料层 src/db/ssoCodes.ts
│   ├── fitness/           # 线上体适能会员（`FITNESS_H5_URL`，只在专案 A）：pass.ts 会员起迄、order.ts 开单与发会员、routes.ts 家长端与合作方端点、entry.ts 首页与报告共用的入口；资料层 src/db/fitness.ts；对接说明 docs/integration/fitness-partner-api.md
│   ├── mall/              # 商城商品（`MALL_V2`，只在专案 A）：shape.ts 形状与活动配对、adminInput.ts 后台输入检查、routes.ts／adminRoutes.ts；资料层 src/db/mallProducts.ts；画面 MallPage.tsx、src/admin/panels/MallProductsPanel.tsx
│   ├── adhd/              # 成人 ADHD（`APP_MODE=adhd`，arscreen.cn，設計 docs/specs/adhd-product-design.md、ADR-0021）
│   │   ├── page.ts        # 客戶頁面（ADHD/）＋在 </body> 前插 bridge 那一行；探針（bridge 依賴的全域變數）；pageFiles.ts 讀檔組檔（建置與伺服器）
│   │   ├── bridge.js      # 插進客戶頁面的唯一一支（純 ES5）：擋未登入、走到報告存 casePayload()、?view=／?admin-view= 只讀；換人清本機草稿
│   │   ├── routeGate.ts   # adhd 這個程序只開哪些路徑（白名單，fail-closed）
│   │   ├── payload.ts     # 存檔前的形狀檢查（不重算分數）；routes.ts 受評者三支；adminRoutes.ts／adminRows.ts／adminXlsx.ts 後台
│   │   ├── AdhdShell.tsx  # 受評者端外殼：登入（B 的 AuthScreen、?c=）、歷次結果、開始新的評估；「添加医助」二維碼（`/api/wecom-qr`）只在各報告結尾、不在首頁（2026-12-23）；`VITE_ADHD_AGE_HOME` 開著時 `adhd.` 子網域先選「儿少／成人」（選了哪個就只列那個的卡與結果）；選擇頁兩張卡的圖在 `public/age/`（`child.jpg`、`adult.jpg`，`adhd.`／`psy.` 共用，檔案不在就是白卡，客戶 2026-12-21）
│   │   ├── childPage.ts   # 兒少 ADHD（第三個模組 `child`，2026-12-13）：客戶單頁 `CHILD/` 開離線版（`OFFLINE_FAMILY` 換成 true）＋`<head>` 插 `childBridge.js`（要登入、每完成一份量表就把那一次評估存進 `adhd_assessments`、`?view=`／`?admin-view=` 只讀）；`childPayload.ts` 存檔前的形狀檢查
│   │   └── AdhdPeoplePanel.tsx # 後台「受评者列表」：列表、iframe 只讀報告、導出
│   ├── security/          # csp.ts（CSP 指令、客戶單頁的雜湊政策）；staticGuard.ts（`dist/` 裡不給下載的檔：`server.cjs`、`.map`、點開頭的；SPA 兜底只回「像一頁」的路徑，像檔案的 404）
│   ├── serviceRelations/  # 服务关系（ADR-0020，开关 `SERVICE_RELATIONS`，只在专案 A）：rules.ts 挂上／问家长／不动、改派与代填权限（纯函式）；
│   │                      # scope.ts 后台范围看服务关系；switch.ts 开关；switchSource.ts／promptStore.ts／parentCopy.ts 换人提示；adminView.ts 后台改派画面的字
│   ├── handoff/           # B→A 交接（ADR-0009、docs/specs/b-to-a-handoff.md）
│   │   ├── core.ts        # 产码、杂凑、设定（HANDOFF_*）、两端之间那一包的形状（伺服器专用）
│   │   ├── routes.ts      # 发出端三支（B）＋接收端一支（A）；server.ts 只注册、注入依赖
│   │   ├── fragment.ts    # `/handoff#code=`（按钮）与 `#invite=`（简讯）的形状（前端与伺服器共用）
│   │   ├── invite.ts      # 后台邀请简讯的规则：谁能收（有手机、做过 T1、没到过 A、7 天一封）、一批几位（前端与伺服器共用）
│   │   └── handoffCopy.ts # 卡、落地、简讯同意画面的字；**不写品牌名**（进 B 的建置），名字由 config 或 PRODUCT 给
│   ├── t2/
│   │   ├── toolkit/       # T2 题库：22 支工具的题目、选项、分段（脚本产出，勿手改）
│   │   ├── kitv3/         # T2 v3 完整版题库 24 支（客户 9/23 zip，脚本产出，勿手改）＋计分 score.ts、登录表 index.ts、延迟载入 lazy.ts、交卷 submit.ts
│   │   ├── recommend/     # T2 v3 量表推荐引擎（客规 10/06）：config.ts（脚本抽）、engine.ts、input.ts（T1＋孩子资料→输入）、parentPlan.ts（家长端的字）
│   │   ├── judgeV3.ts     # v3 维度判定（题库规格 §5.1）；findingsV3.ts 报告快照 T2FindingsV3（近 90 天、notices）
│   │   ├── answeringV3.ts # v3 作答表单与状态（formV3、整段略过、年级、缺答）；reportCopyV3.ts v3 报告的句子（提示、生活品质、气质、回顾）
│   │   ├── types.ts       # 规则引擎的型别（规格 v2 附录 A）
│   │   ├── toolSpecs.ts   # 工具登录表 22 笔：月龄窗口、计分族、喂哪个维度（v2.1：可带月龄段／只能当加测／最高留意）、固定 caveat
│   │   ├── facetTagsV3.ts # 完整版量表的「面向 → 孩子的细项」对照（ADR-0018，手写；草稿 docs/specs/t2-v3-facet-tags-draft.md）；childTagsV3.ts 照它从快照算孩子的细项（只给伺服器）
│   │   ├── findingTags.ts # 发现标签的受控词汇 59 个（v3 加 emo.anxiety、mot.motor_planning，ADR-0018）（★ 配活动／只进报告）（中文短名 `FINDING_TAG_LABELS` 在 `src/admin/findingTagLabels.ts`，只给后台，含禁字，不进家长端 bundle）
│   │   ├── caveats.ts     # caveat 的受控值 19 个（v2 的 17 个＋v2.1 的 facet_only、no_star_tool）
│   │   ├── sectionTags.ts # §5.9 的面向→标签、chexi 因素、气质向度、前置题
│   │   ├── itemTags.ts    # §5.9 的逐题标签表（asb／asr／adl／mchat 四支＋gm／asq／warn 几条）
│   │   ├── act300.ts      # 旧原型 300 支活动的名称与适龄原文（脚本产出，勿手改）
│   │   ├── activitySeed.ts # 活动库种子：模组＝ceil(编号/20)、适龄字串→月龄、附录 B.3 的维度初值
│   │   ├── activityContent.ts # 客户手册 300 张卡＋脚本总册 300 支的原文（脚本产出，勿手改；Keep 规格 K03、v3 P15）
│   │   ├── activityMedia.ts # 示范片清单 17 支：网址、封面、片长、sha256（脚本产出，勿手改；Keep 规格 K05）
│   │   ├── trainingPush.ts # v3 推送规则（客户 10/06）：颜色（T2 分级／T1 推定）、PUSH_ORDER、每月名额、交错、月龄窗、依编号挑、一期 36 格、换着玩、停用补位、期末判档（纯函式）
│   │   ├── trainingPeriodService.ts # v3 一期的生命周期（开期、同期取周、期末开下一期、补位）、格子 → 每周活动那一列、计划页位置；server.ts 只接资料层
│   │   ├── interimPlan.ts # 暂行题量（使用者 2026-09-29）：每个被标记的维度只列一份（星号工具）、全部必做；选做／加测／补充问卷先不出，只套在 `GET /api/t2/plan`
│   │   ├── raterV2.ts     # T2 填表人 v2（`T2_RATER_V2`，#70）：拿掉老师、「其他」的选填说明（≤10 字）；前端与伺服器共用
│   │   ├── coupon.ts      # T1→T2 优惠券（`T2_COUPON`，客户 11/03）：折法（打几折／减固定金额，预设半价）、折后价（至少 1 分）、到期日、家长端的字；前端与伺服器共用（资料层 `src/db/coupons.ts`，后台 `panels/CouponsPanel.tsx`）
│   │   ├── trainingGate.ts # 「线上干预」自己的收费站（2026-09-29）：哪几支算线上干预、`TRAINING_PRICE_FEN`（现在只能 0＝免费）
│   │   ├── nextSteps.ts   # 报告结尾「接下来怎么做」的规则（`T2_NEXT_STEPS`，只给伺服器算、存进快照）；nextStepsCopy.ts 家长端的字；画面 src/components/NextStepsCard.tsx、后台 src/admin/nextStepView.ts
│   │   ├── entrance.ts    # T2 入口的纯函式：T1 成绩→九码、入口要不要出现、题量怎么讲（#56）、没有工具的维度怎么讲（6 岁以上认知／语言／动作用客户固定句，v2.1 S05）
│   │   ├── answering.ts   # 逐支作答的纯函式：表单（走 askedItems）、缺答、前置题互斥、M-CHAT 简体显示、ASR 注解、加测提示（#58）
│   │   ├── weeklyCopy.ts  # 每周活动画面的句子：「因为……所以练……」、年龄段、准备中（#60）
│   │   ├── trainingCopy.ts # 线上干预新画面自己的字（Keep K16）：按钮、标题、12 周的说法；判定仍走 statusWording、理由句仍走 weeklyCopy；后面两段是票 7（详情、播放器、打卡成功、抽屉，含 15 个模组的简体名 MODULE_TITLES_SC）与票 8（打卡日历、示范片库）
│   │   ├── reportCopy.ts  # 报告页的句子与作答回顾：维度状态句（partial／not_assessed／no_tool 与 clear 分开；没做的带 T1 红／黄、no_tool 灰，v2.1 S02；6 岁以上的固定句，S05）、九宫格不出「不筛」的维度（gridDimensions，v2.1 S08）、「三个月后重评」（S14）、逐族的「尚未稳定」题目、距上次 N 天（#61）
│   │   ├── advice.ts      # CONSEQ／PLAN 的取句规则（v2.1 §6.3，S09）：从快照取题库 `advice` 原文，不经 AI；题库现在没有这一栏，报告上两段不出现（内容等 S23）
│   │   ├── trainingPlan.ts # 家庭训练的「第几周」（Keep §4.5）：`PLAN_TOTAL_WEEKS = 12`（暂采）、`planPosition`
│   │   ├── libraryRoutes.ts # 示范片库与单支活动的两支路由（Keep K09）；`server.ts` 只注册、注入登入检查与读活动库
│   │   ├── practice.ts    # 打卡与提醒的形状、选项与输入检查：心情三选一、提醒四个时间、星期 0＝一…6＝日、62 天上限（Keep 票 4，伺服器与画面共用）
│   │   ├── practiceStats.ts # 打卡统计纯函式：本周次数、本周练过的计划活动 x/4、连续天数、本月天数、完成率（§8 暂采，未接配对）
│   │   ├── ics.ts         # 提醒的 .ics：每周重复、TZID=Asia/Shanghai＋VTIMEZONE、CRLF、按位元组折行（RFC 5545）
│   │   ├── icsLink.ts     # .ics 的短时效连结（Keep 票 7）：AES-256-GCM 加密 {使用者 id, 到期}，钥匙由 SESSION_SECRET 导出；10 分钟、不透明（伺服器专用）
│   │   └── practiceRoutes.ts # 打卡与提醒的七支端点（Express Router，server.ts 只挂上去；含记忆体模式退路；.ics 认 Bearer 或连结）
│   ├── db/
│   │   ├── mysql.ts       # 连线池与家长端资料层
│   │   ├── activities.ts  # 一列 activities → Activity（后台与家长端共用，只认受控词汇里的标签）
│   │   ├── t2Checkins.ts  # t2_checkins：打卡一笔一列，读改都带 user_id（Keep 票 4）
│   │   ├── t2PracticePrefs.ts # t2_practice_prefs：提醒的星期与时间，一位家长一列
│   │   ├── t2TrainingPeriods.ts # t2_training_periods：v3 的「一期」，plan 存 36 格编号（TRAINING_PUSH_V3 开着才读写）
│   │   └── handoffs.ts    # handoff_codes（B 发的交接码，只存杂凑、不过期、每次兑换记一次使用）、handoff_imports（A 记转入）
│   └── utils/
│       ├── dateUtils.ts   # 日期工具函数
│       ├── reportUtils.ts # 报告生成工具
│       ├── activitySteps.ts # 分解步骤怎么读：指令必填、图选填（ADR-0008）、最多 20 步
│       ├── activityGuide.ts # 影片导引脚本（ActivityGuide）怎么读：后台送的 readGuide、资料库读回的 guideFromStored、编辑画面的草稿
│       └── reportLayout.ts # 报告版面的伺服器开关（`T1_NO_WEEKLY_PLAN`，#71）：`GET /api/report-config`，整个分页问一次；逾时或失败照关画、下次再问
├── ADHD/                  # 成人 ADHD 客戶單頁：20261111 原檔（取自正式站 /var/www/arscreen/，一個位元組不改）；20261202＝照客戶 12/02 簡報改字的那一份（站上用它，`src/adhd/page.ts`）；.gitattributes 不轉換行
├── NEWT2/                 # 客户 2026-09-08 评估工具包 zip 与 09-10 纸本版 zip（题库的来源）；
│                          # 09-23 活动内容包里的两份 docx（手册总册、模组一脚本，原封不动取出；zip 与 mp4 不进 git）；
│                          # 10-06 的《影片导引脚本·总册·300 支》（取代模组一单册当抽取来源）
├── media/                 # 示范片与封面（scripts/t2-prepare-media.ts 产出，不进 git；部署时另传到主机，server.ts 挂在 /media）
└── assets/                # 静态资源
```

## 构建与运行命令

```bash
# 安装依赖
pnpm install

# 开发模式 (Vite HMR + Express)
pnpm run dev        # tsx server.ts

# 生产构建
pnpm run build      # vite build + esbuild server.ts

# 生产启动
pnpm run start      # node dist/server.cjs

# 类型检查
pnpm run lint       # tsc --noEmit

# T2 题库：从工具包 zip 重新抽出 src/t2/toolkit/<id>.ts（--check 只比对不写）
npx tsx scripts/t2-extract-toolkit.ts
npx tsx scripts/t2-extract-toolkit.ts --check

# T2 题库对纸本版逐题比对，印出每支的差异
npx tsx scripts/t2-diff-paper.ts

# T2 v3 完整版题库：从 NEWT2/森心康评估工具包_完整版_20260923.zip 抽出 src/t2/kitv3/<code>.ts（--check 只比对不写）
npx tsx scripts/t2-extract-kitv3.ts
npx tsx scripts/t2-extract-kitv3.ts --check

# T2 v3 完整版题库对纸本版逐句比对，印给客户的 Markdown 清单（存到 docs/reference/）
npx tsx scripts/t2-diff-paper.ts --kit v3

# 活动库种子（#44）：从旧原型 files/sxk_t2_activities.js 抽 ACT300 → src/t2/act300.ts
npx tsx scripts/t2-extract-act300.ts --check

# 活动库种子 → 迁移档 deploy/migrations/2026-09-11-activities.sql 标记之间的 INSERT
npx tsx scripts/t2-activity-seed-sql.ts --check

# 活动内容（Keep 规格 K03；v3 P15）：NEWT2/ 的手册总册与脚本总册 docx → src/t2/activityContent.ts
# ＋ 迁移档 deploy/migrations/2026-09-23-activity-content.sql 标记之间的 UPDATE；顺便列出与 act300.ts 不一致的标题／适龄
npx tsx scripts/t2-extract-activity-content.ts
npx tsx scripts/t2-extract-activity-content.ts --check

# 示范片与封面（Keep 规格 K05）：客户的 NEWT2/T2视频_20260923.zip（不进 git）→ media/activities/（不进 git，部署时传上主机）
# ＋ src/t2/activityMedia.ts ＋ 迁移档 deploy/migrations/2026-09-24-activity-media.sql 标记之间的 UPDATE；要 ffmpeg／ffprobe
npx tsx scripts/t2-prepare-media.ts --zip <zip 的路径>
npx tsx scripts/t2-prepare-media.ts --check --zip <zip 的路径>

# T1 报告新旧对照（使用者 2026-10-08）：同一份输入各跑一次旧版模板（src/t1report/legacy.ts，tag t1-report-legacy 那一版的输出）
# 与新版模板（templateT1Report），并排写成 Markdown。只走模板，不打网路、不叫模型；--out 不给就写到作业系统暂存目录（不进 repo）
npx tsx scripts/t1-report-compare.ts --list                       # 内建的孩子（不同年龄段、全绿、一红、多黄、带历史）
npx tsx scripts/t1-report-compare.ts --all [--out <路径>] [--mode t1only]
npx tsx scripts/t1-report-compare.ts --sample one-red
npx tsx scripts/t1-report-compare.ts --input <json>               # {child, scores（含 items）, history?}
npx tsx scripts/t1-report-compare.ts --all --writing 1022 --out <路径>   # 现行与客户 10/22 新写法（T1_REPORT_1022）并排，给客户看的样本
```

> 活动库（ADR-0005）的 300 支种子是**算**出来的，不是手抄的：`act300.ts` 由脚本抽自旧原型，
> `activitySeed.ts` 算出模组、月龄区间与维度初值，迁移档里的 INSERT 由种子印出。三层都有
> 护栏：`test/activitySeed.test.ts` 重跑脚本、重印 SQL、比对 `deploy/schema.sql` 的 CREATE TABLE ＝
> 09-11 迁移建的表＋09-23 迁移加的栏位（定义与位置一字不差）。**种子全部 `target_month = NULL`**，没填的活动配不到（规格 v2 §7.4），
> 由内容团队在后台「活动库」分页补（#62）。活动库不吃 `company_id`，列在 `test/adminScope.structure.test.ts`
> 的 `GLOBAL_TABLES`。
>
> 后台标记页（#62）：`GET /api/admin/activities` 回 300 支、`PATCH /api/admin/activities/:id` 局部更新
> （**带了才改**：`targetMonth`／`targets`／`dimensions`／`avoidIf`／`active`／`title`／`durationMin`／
> `equipment`／`steps`／`videoUrl`，Keep 规格 K17 加上 `ageLabel`／`people`／`need`／`trains`／`easier`／`harder`／
> `tip`／`deeper`／`guide`／`posterUrl`／`videoSeconds`），两支都在 `requireGlobal` 之下、不经过 `withScope`；没有新增、没有删除。
> 输入检查在 `src/utils/activityAdmin.ts`（`targets` 只认 ★ 标签，链接沿用 `assetUrl.ts`，步骤走 `readSteps`：
> 允许零步、**图选填**（ADR-0008）；`ageLabel` 改了伺服器连带改配对硬闸 `ageMonths`，`ageMonths` 不能直接送；
> 手册文字与示范片／封面网址清掉存空字串不存 NULL、`guide` 不能整份删掉 —— 内容与示范片的迁移重跑只填 NULL；
> 读回时空字串的网址就是 `null`，见 `src/db/activities.ts`）；画面
> `src/admin/panels/ActivitiesPanel.tsx`，四个进度数字 `activityCoverage`；`targets`／`avoidIf` 的勾选显示
> 「中文短名 · 英文码」（v2.1 S15），存的仍是英文码。
>
> 示范片与标签（使用者 2026-10-08：客户之后自己在后台传 300 支片、给非技术人员下标签，不用 JSON）：后台分页「示范片与标签」
> （`src/admin/panels/VideoTaggingPanel.tsx`，只在专案 A、全域管理员）—— 一次选很多个 mp4，档名认编号（`activityIdFromFileName`：
> `A001.mp4`、`001 我们来爬行.mp4`），一支接一支传、有进度；封面与片长由**后台的浏览器**抽（`src/admin/videoFrame.ts`，主机不保证有 ffmpeg）。
> 右边看片、选「适合几个月」（下拉附几岁几个月、手册适龄给建议值）与「练什么」（中文短名、依能力分组，不显示英文码），按「存档，下一支」。
> 存的是同一组 `targetMonth`／`targets`（PATCH）。上传端点在 `src/admin/activityMedia.ts`：串流写暂存档、看档头、原子改名；
> 网址带 `?v=` 版本（`/media` 快取一小时）。⚠️ 正式站 nginx 要放宽这两支的上传上限（`deploy/nginx.conf`、`deploy/README.md`）。
> ⚠️ v3 推送（`TRAINING_PUSH_V3`）**不读** `targetMonth`／`targets`（看模组与手册适龄 `ageMonths`），所以画面不说「标了才会推给家长」。
> 护栏：`test/activityMediaUpload.http.test.ts`、`test/videoTagging.test.ts`、`test/activitiesAdmin.structure.test.ts`（两支 PUT 也在 `requireGlobal` 之下）。
>
> 批量汇入（v2.1 S25，客户 E 表用；**E 表还没来，只用假资料测过**）：`POST /api/admin/activities/import`，
> 每列检查在 `planActivityImport`（`src/utils/activityAdmin.ts`）：`id` 格式对且活动库里有、`moduleNo` 必填且等于
> `moduleNoOf`、`targetMonth` 必填 0–216 整数（**不收 null**，PATCH 可以），其余栏位走同一个 `readActivityPatch`
> （所以 K17 的内容栏位、只有文字的步骤都收得下，规则同 PATCH）；同一个 `id` 出现两次那几列全退；认不得的栏位
> （含「草稿」标记、`ageMonths`）忽略并进 `warnings`。写入逐列 `updateActivity`，一列写不进去记进 `failed`、不整份 500。
> 画面：活动库分页的「批量汇入」—— 选 JSON 档 → 试跑 → 看退回清单与忽略的栏位 → 确认汇入 → 重读列表。
> 要汇入的标签档放在 `deploy/activity-tags/`（第一份：17 支示范片的 `targetMonth`＋`targets` 草稿，理由表在同目录 README，
> 待治疗师看过再汇入）；`test/activityTagsImport.test.ts` 用同一个 `planActivityImport` 先跑，退一列或忽略一栏就失败。
> 护栏：`test/activitiesAdmin.http.test.ts`、`test/activitiesAdmin.structure.test.ts`（唯一的 POST 是 `/activities/import`）、
> `test/activityAdmin.test.ts`、`test/activityGuide.test.ts`。
>
> 活动内容（Keep 规格 K02／K03，2026-09-23）：手册每张卡的原文（`age_label` 到 `deeper`）、影片导引脚本（`guide`，2026-10-06 起 300 支都有，来源是脚本总册；人物配置 A017／A030／A040 取脚本，由 `2026-10-07-activity-people.sql` 改；分镜旁白可以空；
> 形状见 `src/t2/types.ts` 的 `ActivityGuide`）与示范片封面／片长（`poster_url`／`video_seconds`，这份只加栏位，下一段的迁移才填）
> 由 `deploy/migrations/2026-09-23-activity-content.sql` 加栏位并写入；**可重跑**：文字与 `guide` 只填 NULL、
> `steps` 只填还是空阵列的。`src/t2/activityContent.ts` 与那份迁移的 UPDATE 都由抽取脚本从 `NEWT2/` 的两份 docx
> 产出，`test/activityContent.test.ts` 重跑比对（同 `toolkit.structure` 的护栏）。客户原文一个字都不改写，
> 含《用语对照表》的禁字（规格 §7、§9 第 3 题）。⚠️ 这份迁移**先于新版程式码部署**。
>
> 示范片与封面（Keep 规格 K05，§6.2 甲，使用者 2026-09-24 定）：片子放在**正式站主机的静态目录**，不放物件储存、
> 不进 git。`scripts/t2-prepare-media.ts` 从客户 zip 挑片（007 与 006 **位元组相同**，用 sha256 挡；
> `008-不太好` 看档名注记挡），原封不动写到 `media/activities/A0xx.mp4`，并用 ffmpeg 在固定时间点抽一格当封面
> `A0xx.jpg`（960×540，时间点对过样品的 17 张封面）；片长由 ffprobe 读。清单 `src/t2/activityMedia.ts` 与迁移
> `deploy/migrations/2026-09-24-activity-media.sql` 的 UPDATE 由同一支脚本产出，`test/activityMedia.test.ts`
> 重印比对（CI 不需要 zip；有 zip 的机器上另外整批重挑比 sha256）。与手册文字同一套规则：**NULL ＝ 从没设过、
> 空字串 ＝ 后台刻意清掉**，UPDATE 只填 NULL —— 后台下架一支片（清掉网址存 `''`）不会在下一次部署被填回来；
> 片长另外要那支片还是清单上这一支才补，不会出现「有片长、没有片」。
> `server.ts` 把 `MEDIA_DIR`（预设 `<cwd>/media`）挂在 `/media`：只在专案 A、**公开不验登入**（网址只出现在付费闸门
> 后面的活动资料里，`<video>` 也带不了 token）、Range 回 206（iOS 必要）、快取一小时＋ETag、找不到一律 404
> 不落到 SPA 兜底、目录不在也起得来。护栏：`test/activityMedia.http.test.ts`、`test/activityMediaProjectB.http.test.ts`。
> ⚠️ 上线顺序：本机跑准备脚本 → 把 `media/activities/` 传到 `/var/www/sxk/media/activities/` → 跑迁移 → 部署程式码
> （见 `deploy/README.md` 第五节）。片子没传上去就跑迁移，片库会列出十七支打不开的片。

> `src/t2/toolkit/` 里的 22 份是脚本从 `NEWT2/森心康评估工具包_20260908.zip` 抽出来的常数，
> **不要手改** —— `test/toolkit.structure.test.ts` 会重跑脚本比对。工具包的 HTML 一行都不执行：
> 只取 `<script>` 开头的纯资料宣告在沙箱求值，分段函式用正则读（`scripts/t2/literals.ts`、`scripts/t2/kit.ts`）。
> 同一支 HTML 里有三套分级，常数只抄报告那一套（＝纸本「分数解读」），规格 v2 附录 D 第一栏。

> `src/t2/` 其余几档是**手写的资料表**（#42）：`toolSpecs.ts` 的分段与前置题直接转出题库那一份，
> 不另抄一次；`findingTags.ts`／`caveats.ts` 是受控词汇，量表规则表与活动库两边贴的必须是同一组字。
> 护栏测试：`test/t2ToolSpecs.structure.test.ts`（登录表逐格对规格 §3／附录 F）、
> `test/t2FindingTags.test.ts`（每个标签至少一个来源、每个维度的标签数、中文短名逐字对 v2.1 附录 B 且只出现在后台）、
> `test/t2ItemTags.test.ts`（逐题表的题号在该面向范围内）。

## API 接口清单

| 路径 | 方法 | 功能 | 必需参数 |
|------|------|------|----------|
| `/api/report` | POST | AI 评估报告生成 | `child`, `scores[]` |
| `/api/ali-language-eval` | POST | 语言专项评估 | `audioData`, `context` |
| `/api/asr` | POST | 语音识别 | `audioData` |
| `/api/db/status` | GET | 数据库状态 | 无 |
| `/api/report-config` | GET | 报告版面的伺服器开关（#71）：回 `{noWeeklyPlan, bilingual}`（`T1_NO_WEEKLY_PLAN`、`T1_BILINGUAL`），`MALL_V2` 开着时多带 `mallV2: true`。家长端、后台、扫码页画同一个 `ReportBody`，都读这一支，所以**公开、不需登入**，只带开关 | 无 |
| `/api/auth/sms/request` | POST | 索取登录验证码 | `phone`, `companySlug`（选填） |
| `/api/auth/sms/verify` | POST | 核对验证码并登录 | `phone`, `code`, `companySlug`（选填） |
| `/api/auth/config` | GET | 邮箱登入开了没（ADR-0023）：回 `{emailLogin}`（`EMAIL_LOGIN`）。**公开**；成人 ADHD 的白名单不放行（404，前端当关着） | 无 |
| `/api/auth/email/request` | POST | `EMAIL_LOGIN` 开着才注册：寄一封邮箱验证码（用途 login）。防护同简讯（先写再寄、杂凑、60 秒冷却、每邮箱 10 封／天、每来源 `EMAIL_IP_DAILY_MAX`）；通道没开 503「邮件验证码暂未开放」 | `email`, `lang`（选填） |
| `/api/auth/email/verify` | POST | 同上：核对并登入，第一次即建帐号（`users.login_email`，归属那一刻写入）；回应同简讯登入，带 `email`（绑了手机号另带 `phone`） | `email`, `code`, `companySlug`／`referrerCode`／`visitLink`（选填） |
| `/api/account/identity` | GET | 同上：这个帐号绑了哪些登入方式，回 `{phone, email}` | `Authorization: Bearer <token>` |
| `/api/account/email/request`、`/verify` | POST | 同上：已登入的家长绑定邮箱（用途 bind 的码）。已绑 409 `ALREADY_BOUND`；邮箱属于同一身分范围的别的帐号 409 `EMAIL_TAKEN`（核对通过之后才说，不合并帐号） | `email`（`code`）；`Authorization: Bearer <token>` |
| `/api/account/phone/request`、`/verify` | POST | 同上：绑定手机号（送的就是登入那一则简讯、同一张 `sms_codes`）。已绑 409 `ALREADY_BOUND`、被用了 409 `PHONE_TAKEN` | `phone`（`code`）；`Authorization: Bearer <token>` |
| `/api/db/load` | GET | 加载用户数据 | 已登录：`Authorization: Bearer <token>`；未登录：`deviceId` (query) |
| `/api/db/save` | POST | 保存用户数据 | `deviceId`, `child`, `completedScores`, `orders`, `reportHistory`（身分取自 token） |
| `/api/report-link` | POST | 取得该份报告的扫码连结与二维码 | `reportId`；`Authorization: Bearer <token>` |
| `/r/:token` | GET | 扫码后打开的报告页（**公开，不需登入**）。开关 `REPORT_SCAN_SPA` 关：伺服器拼的 HTML（`renderParentExportHtml`）；开：交给 SPA（`ScanReportPage`） | 无 |
| `/api/r/:token` | GET | **只在 `REPORT_SCAN_SPA` 开着时注册**（#65）：扫码页的资料，回 `{child: {name, ageMonth, gender}, record}`（`record` 是那一笔快照，经 `renderableReportOf` 收干净）；**不带手机号、帐号、其他报告**。token 形状错、查无、报告已不在历史 → 404，不退回最新一份。**公开，不需登入** | 无 |
| `/api/expert-booking` | POST | 送出专家预约（四种服务共用） | `specialistId`, `parentName`, `parentPhone`；`serviceType` 选填 |
| `/api/t2/plan` | GET | T2 题量预估：依这位家长的孩子与最新筛查算 `planT2()`（套暂行规则），附 `t1Flags`／`entrance`／`pricing`（2026-10-13：照卡上「N 项深度评估」分档，每 3 项一档 ¥19.9／29.9／39.9，原价 ¥400＋100×(N−1)，`src/t2/pricing.ts`；`/api/payment/create` 的 T2 照同一份 plan 收，没有要做的 409 `NOTHING_TO_BUY`）。**开了 `T2_RECOMMEND_V3`** 改回量表推荐：回 `{version: 'v3', status, tools, totalMinutes, sessions, notices, gaps, noT2Text?, ageMonth, answerAgeMonth, context, completed}`（`PlanV3Response`，`src/t2/recommend/parentPlan.ts`），画面看 `version` 分流 | `Authorization: Bearer <token>` |
| `/api/t2/tool-results` | POST | 交一支工具的答案；**伺服器算分**（`scoreTool`），窗口外／缺答／多题／值域外 400 且不落表；每次交卷一笔不覆盖。回 `{id, createdAt, result, bands}` | `toolId`, `assessedAgeMonth`, `rater`, `pre`, `answers`；`Authorization: Bearer <token>` |
| `/api/t2/tool-results` | GET | 这位家长每支工具**最新且完整**的一笔，各附该支对它喂的维度的 band（加测提示用） | `Authorization: Bearer <token>` |
| `/api/t2/findings` | GET | 历次深度评估报告（客户 12/24，报告页第二份清单）：新的在前、最多 50 份，回 `{reports: [{id, createdAt, byTherapist, refer, watch}]}`；「只有 T1」推定的快照不列。在 T2 闸门后面 | `Authorization: Bearer <token>` |
| `/api/t2/findings/:id` | GET | 其中一次的完整快照（形状同 `/latest`）；别人的、查无都是 404 `T2_FINDINGS_NONE` | `Authorization: Bearer <token>` |
| `/api/t2/weekly-plan` | GET | 这一周的四支活动（#60，一周一笔：没有就用最新快照配一份存起来）。Keep K08／§5.1 起另回 `alternates`（换着玩：维度 → 最多 5 支备选的完整活动，只放有备选的维度；**K08 之前存的旧周次不回这一栏**）与 `plan: {weekIndex, totalWeeks: 12, firstWeekStart}`（第 1 周＝同一个 `findings_id` 最早的一周）；报告生成之前、没存过的周次 400 `WEEK_OUT_OF_RANGE`，不补一列 | `Authorization: Bearer <token>`；`week` (query，`YYYY-MM-DD`) 选填 |
| `/api/t2/training-period` | GET | 整期 12 週的計劃（列印用，推送說明第九節）：只讀最新快照已存的那一期（`periodSheetOf`），回 `{periodNo, firstWeekStart, perWeek, adjustment, weeks: [{week, weekStart, variant, activities: [{activity, dimension, reason, push}]}]}`；不是 v3 推送 404 `PERIOD_NOT_AVAILABLE`、還沒開期 404 `PERIOD_NOT_STARTED`。線上干預的收費站 | `Authorization: Bearer <token>` |
| `/api/t2/library` | GET | 示范片库（Keep K09）：有示范片的**启用**活动，回 `{activities: [{id, title, moduleNo, ageLabel, ageMonths, posterUrl, videoSeconds}]}`，依编号排；还没有片子时是空阵列 | `Authorization: Bearer <token>` |
| `/api/t2/activities/:id` | GET | 单支活动的完整内容（Keep K09；手册栏位、`guide`、步骤、示范片），回 `{activity}`；**停用或不存在都是 404** `ACTIVITY_NOT_FOUND` | `Authorization: Bearer <token>` |
| `/api/t2/checkins` | POST | 打一次卡（Keep 票 4）：活动要存在且启用；**日期由伺服器照 Asia/Shanghai 算**，不收前端的；记下当下最新的报告快照。回 `{id, checkinDate, timesForActivity, checkin}` | `activityId`；`Authorization: Bearer <token>` |
| `/api/t2/checkins/:id` | PATCH | 改心情／勾进步，只能改自己的（别人的 404）。`progress` 每个数要小于该活动 `guide.progress` 的条数，没有脚本的活动只收 `[]` | `mood`（`engaged`／`ok`／`reluctant`／null）、`progress` 至少带一个；`Authorization: Bearer <token>` |
| `/api/t2/checkins` | GET | 一段日期的打卡（头尾都含，**最多 62 天**），由早到晚 | `from`, `to`（`YYYY-MM-DD`，query）；`Authorization: Bearer <token>` |
| `/api/t2/practice-prefs` | GET／PUT | 提醒的星期几（0＝星期一…6＝星期日，可复选）与时间（只收 08:30／12:30／19:30／20:30）；两样要嘛都有、要嘛清成 `[]` 与 null | PUT：`reminderDays`, `reminderTime`；`Authorization: Bearer <token>` |
| `/api/t2/practice-prefs.ics` | GET | 依提醒产生每周重复的 `.ics`（`RRULE:FREQ=WEEKLY`、`TZID=Asia/Shanghai`、标题「陪孩子做家庭活动」）；没设提醒 404。**两种身分**：Bearer，或 `?t=` 带下一支发的短时效连结（带了 `t` 就只看连结，坏的／过期的 401，不退回 Bearer） | `Authorization: Bearer <token>` 或 `t` (query) |
| `/api/t2/practice-prefs/ics-link` | POST | 换一条上面那一支的短时效连结（Keep 票 7）：回 `{url: "/api/t2/practice-prefs.ics?t=…"}`，10 分钟内有效、`Cache-Control: no-store`；没设提醒 404 `REMINDER_NOT_SET`。前端拿到用 `location.href` 开（手机「加入日历」那一次请求带不了 Bearer） | `Authorization: Bearer <token>` |
| `/api/service-relation/link` | POST | 专案 A、`SERVICE_RELATIONS` 开着才注册（#120）：已登入的家长这次点了单位／推荐人连结。还没有服务关系就挂上 `{attached: true}`；已经有了而来源不同回 `{attached: false, serviceSwitch: {currentName, toName, source}}`（换人提示）；其他 `{attached: false}` | `companySlug`, `referrerCode`（选填）；`Authorization: Bearer <token>` |
| `/api/service-relation/switch` | POST | 同上（#120）：家长在换人提示选「换」。`source` 是提示原样送回的来源（连结或兑换码编号），伺服器照来源重查、用同一份规则重算，要换才写（纪录：家长自己、原因＝连结／兑换码），回 `{changed}`；兑换码只认这位家长自己用掉的；中间被改过 409 `STALE`；形状不对 400 | `source`；`Authorization: Bearer <token>` |
| `/api/pay/alipay/notify` | POST | 专案 A、支付宝设定齐了才注册：异步通知（表单）。验签 → 核对 app_id、seller_id、金额、订单自己记的付款方式 → 结算，做完才回 `success`；全额退款通知把订单标成已退款并告警，不收回权益 | 支付宝签名 |
| `/api/home/config` | GET | 专案 A：新版首页开了没（开关 `HOME_V2`，issue #72），回 `{enabled}`；**公开，不需登入**。B 是 404 | 无 |
| `/api/home/media` | GET | 专案 A：首页素材（`HOME_MEDIA`，#87）：回 `{splash, banners, cards: {t1, training}}`（启用中的开屏一张、轮播依排序；`cards` 是首页 T1 卡与「线上家庭个性化训练」卡的图，各取启用中排序最前的一张、没设是 `null`＝用内建的图，11/03 第 7 页；`src/homeMedia/shape.ts`）。2026-12-21 起 `cards` 多 `plan`：线上家庭训练页入口那张「查看…的活动计划」大卡的图（槽位 `card_plan`，与首页训练卡的 `card_training` 分开；`null`＝内建插画，`src/components/training/PlanHeroArt.tsx`）。开关关着、没有资料库、读失败一律回空。**公开，不需登入**。B 是 404 | 无 |
| `/api/home/media`（12/21 补充） | GET | ADR-0024：**专案 B 开了 `B_HOME_MEDIA` 也有这一支**；有启用中的登录页图（`login`）时多带 `login`（没有就不带这一栏，没设时回的东西一个位元组不变）；广告不在这里 | 无 |
| `/api/home/promos` | GET | **只在专案 B、`B_HOME_MEDIA` 开着才注册**（12/21，ADR-0024）：广告横幅，回 `{items: [{id, url, link}]}`。带通行证看帐号归属的合作公司、没带看 `?c=`：那家有自己启用中的广告就只回它的，没有回预设那一组（`company_id` NULL）；公司停用、认不得的通行证＝当成没有归属。`no-store`。没有资料库或读失败回空。**公开**；A 是 404 | `c`（query，未登入时） |
| `/api/admin/home-media` | GET／POST | 后台首页素材（全域管理员，`HOME_MEDIA` 开着才注册）：GET 回全部（含停用）；POST `?slot=splash｜banner｜card_t1｜card_training｜card_plan&kind=image｜video`（三个 `card_*` 只收图片，短片 400），本体就是档案（jpg／png ≤2 MB、mp4 ≤30 MB，看档头），存成 `MEDIA_DIR/home/<槽位>-<时间>-<乱数>.<副档名>`、网址带 `?v=`。不对的 415、太大 413，都不写档 | `Authorization: Bearer <后台 token>` |
| `/api/admin/home-media`（12/21 补充） | GET／POST | ADR-0024：GET 多回 `slots`（这个系统开了哪几个位置：A＝原本的＋`login`＋`card_report`＋`card_t2`；B 开了 `B_HOME_MEDIA`＝`card_t1`／`card_report`／`login`／`ad`；`card_report`＝「评估报告」页「这次的报告」大卡的图，12/22，要先跑 `2026-12-22-home-media-card-report.sql`，A、B 两个库；`card_t2`＝深度评估页问卷清单上的插图，12/24，只有 A，要先跑 `2026-12-24-home-media-card-t2.sql`），不在里面的位置 POST 回 400；`login`、`ad` 只收图片；`ad` 可带 `?company=<合作公司 id>`（不带＝预设广告；公司不存在 400；别的位置带了 400），档名 `promo-…`。B 没开时这几支照旧 404 | 同上 |
| `/api/admin/home-media/:id` | PATCH | 改连结（只收站内路径或 https，`isSafeMediaLink`；`null` 清掉）、排序、启用（带了才改） | 同上 |
| `/api/admin/home-media/:id` | DELETE | 删一张素材（使用者 2026-11-23）：删那一列，尽力删 `MEDIA_DIR/home/` 里它的档与封面（`src/homeMedia/files.ts`：只认 `/media/home/<一段档名>`、解出来要在 `home/` 里面；删不掉记一行 log、请求照样成功）。找不到 404。画面按两次（「删除」→「确认删除？」） | 同上 |
| `/api/admin/companies/:id/active` | POST | 停用／启用合作单位（使用者 2026-11-23，ADR-0020 第 10 点；**只在专案 A 开了合作单位时注册**，B 是 404）：停用后进站连结、兑换码、页首 Logo 不再挂到它，单位管理者与旗下推荐人登不进来（既有工作阶段下一个请求就失效）。找不到 404 | `active`（布林）；`Authorization: Bearer <后台 token>`（全域管理员） |
| `/api/admin/companies/:id/delete-preview` | GET | 删单位之前的数字（不写）：会转回直属的家长、改成直属的筛查渠道、作废的未用码、保留的已用码、会删的帐号与推荐人、`blockers`（没停用、有订单、帐号有导出纪录、直属有同手机号帐号）。`src/admin/unitDeletion.ts` | 同上 |
| `/api/admin/companies/:id` | DELETE | 删一个**已停用**的合作单位（一个交易，伺服器重算一次）：服务关系全部拿掉（每位一笔改派纪录）、筛查渠道改直属、未用码作废、码的批次脱钩（已用的码与使用权保留，对帐写「已删除」）、删推荐人与帐号、删单位。有 `blockers` 回 409 `DELETE_BLOCKED`＋原因与预览；找不到 404 | 同上 |
| `/api/admin/admin-users/:id` | DELETE | 完全删除一个**已停用**的单位管理者帐号；全域管理员、自己、推荐人的帐号（走下一支）、个人治疗师单位的帐号（走删单位）、有导出纪录的都 409 并说原因。只在专案 A 开了合作单位时注册 | 同上 |
| `/api/admin/referrers/:id` | DELETE | 删一位**已停用**的推荐人（连帐号）：有绑定或由他服务的家长、有任何兑换码（含已用）、有订单、帐号有导出纪录、是个人治疗师单位的那一位，都 409 并说原因。只在专案 A 开了合作单位时注册 | 同上 |
| `/api/admin/home-media/:id/poster` | PUT | 短片的封面（jpg ≤2 MB，后台浏览器抽的一格）；图片 404 | 同上 |
| `/api/legal` | GET | 专案 A：后台编辑过的两份条款（`LEGAL_DOCS`，11/03 第 14 页）：回 `{service, privacy}`，各是 `{markdown, updatedAt}` 或 `null`（没存过＝家长端画内建条款）。开关关着、没有资料库、读失败都回两份 `null`。**公开，不需登入**。B 是 404 | 无 |
| `/api/admin/legal` | GET | 后台读两份条款（全域管理员，`LEGAL_DOCS` 开着才注册） | `Authorization: Bearer <后台 token>` |
| `/api/admin/legal/:doc` | PUT | 存一份条款（`service`／`privacy`）：Markdown（标题、条列、粗体、换行，`src/legal/markdown.ts`），去头尾空白、不能空、≤30000 字；最后更新日期由伺服器填（UTC 存、照 Asia/Shanghai 显示）；改了不要求家长重新勾同意。认不得的那一份 404、内容不对 400 | `markdown`；同上 |
| `/api/company-badge` | GET | 专案 A、`A_COMPANIES` 开着才注册（#90）：头部的合作公司徽章，回 `{company: {name, logoUrl} \| null}`；带通行证看帐号上的归属，没带看 `?c=`。没归属、停用、逾时都是 `null`。**公开**。B 没有这一支（B 的家长端只拿得到 LOGO：`/api/company-brand`） | `c`（query，未登入时） |
| `/api/wecom-qr` | GET | 「1 对 1 专家咨询」的企业微信客服二维码（使用者 2026-11-10，`src/wecomQr/store.ts`）：回 `{url}`。`A_COMPANIES` 开着时先看家长归属那家公司自己的（带通行证看帐号、没带看 `?c=`），没有退预设那张，都没有回 `null`（前端用内建的 `/kefu-qr.jpg`，`src/components/useWecomQrSrc.ts`）。`no-store`。**公开**。B 2026-11-19 起也有（B 本来就分合作公司，不看 `A_COMPANIES`；只挂 `/media/wecom`） | `c`（query，未登入时） |
| `/api/admin/wecom-qr` | GET | 后台「合作公司」分页的客服二维码（全域管理员，A、B 都有；B 2026-11-19 起）：回 `{default, companies: {<公司 id>: url}}`，网址 `/media/wecom/<default｜company-id>.<jpg｜png>?v=<修改时间>`。档案就是资料，不另开资料表、不用迁移 | `Authorization: Bearer <后台 token>` |
| `/api/admin/wecom-qr/:key` | PUT／DELETE | `key` 是 `default` 或公司 id（不存在 404）。PUT 本体就是图（jpg／png ≤2 MB，看档头；不对 415、太大 413，都不写档），换副档名时删掉旧的；DELETE 拿掉，回到上一层（公司 → 预设 → 内建）。都回整份清单 | 同上 |
| `/api/coupon` | GET／POST | 专案 A、`T2_COUPON` 开着才注册：T1→T2 优惠券（客户 11/03，`src/t2/coupon.ts`、`src/db/coupons.ts`；与 VIP 兑换／兑换码是两条线）。GET 回 `{coupon: {code, discount, label} | null}`（这位家长用了哪一张）；POST 兑一张，**兑到就算用掉**、绑在这位家长身上，之后 `/api/payment/create` 的 T2 照折后价开单（`applyCouponDiscount`，至少 1 分；订单记 `coupon_code_id`／`list_amount_fen`）。已用／作废／不存在／过期／形状不对同一句 400 `COUPON_INVALID`；**每位家长只能用一张** 409 `COUPON_ALREADY_CLAIMED`；限流同兑换码（429）。路径不在 `/api/t2` 底下：还没买 T2 的家长要先兑得到。服务关系开关开着时（ADR-0020 第 10 点），券的推荐人规则同兑换码：还没有服务关系就挂上、已经由别人服务回 `serviceSwitch`（来源 `{kind: 'coupon', couponId}`）。B 是 404 | POST：`code`；`Authorization: Bearer <token>` |
| `/api/admin/my/coupons`（`.csv`） | GET | 推荐人与单位管理者自己的优惠券（`T2_COUPON` 开着才注册，只读）：推荐人（含个人治疗师单位的帐号）看自己的、单位管理者看本单位推荐人的，回 `{batches, codes}`；`.csv` 只给未用的。范围取自工作阶段、不收参数；全域管理员 403。在推荐人白名单上 | `Authorization: Bearer <后台 token>` |
| `/api/admin/coupons` | GET／POST | 后台「优惠券」（全域管理员，`T2_COUPON` 开着才注册）：GET 每一批与未用／已用／作废张数、`referrerId`／`referrerName`；POST 产一批（**`referrerId` 必填**，推荐人要存在且启用，否则 400／404（ADR-0020 第 10 点，要先跑 `2026-11-25-coupon-referrer.sql`）、`quantity` 1–500、`discountKind` `percent`（`discountValue`＝实付百分比 1–99，50＝五折）或 `amount`（分，≤¥1000），不带＝预设半价；`expiresOn` 选填、含当天；`note` ≤40 字） | `Authorization: Bearer <后台 token>` |
| `/api/wechat/oauth/status` | GET | 专案 A：在微信里付款（JSAPI，2026-11-08）要不要先走一次服务号网页授权，回 `{enabled, needed}`；`WECHAT_MP_APPSECRET` 没设回 `enabled:false` | `Authorization: Bearer <token>` |
| `/api/wechat/oauth/link` | POST | 专案 A：换一条服务号网页授权网址（snsapi_base，静默；`state` 签过、10 分钟，`src/wechatOauth.ts`），前端 `location.href` 过去 | `returnPath`（只收站内路径）；`Authorization: Bearer <token>` |
| `/api/wechat/oauth/callback` | GET | 专案 A：微信带 `code` 回来，验 state、换 openid、存进 `wechat_openids`、302 回原页；任何失败都导回原页或首页。**公开**（顶层导页带不了 Bearer，家长是谁只看签过的 state） | `code`, `state`（query） |
| `/api/admin/revenue-split` | GET | 清分（`REVENUE_SPLIT`，ADR-0016，全域管理员）：回 `{feeBp, fallback, rates, companies, referrers}` | `Authorization: Bearer <后台 token>` |
| `/api/admin/revenue-split/rates` | PUT | 改一组比例：`scope`（default／company／referrer）、`refId`、`platformPercent`／`companyPercent`（0–100，最多两位小数；`null` 或空＝沿用上一层），整组换掉；两个都空就删掉那一组。只对之后的新订单生效 | 同上 |
| `/api/admin/revenue-split/orders` | GET | 一段日期（`from`、`to`，含头尾，最多一年）付款成功／已退款的订单，每笔各方金额（`ledgerRows`）、合计、依对方合计；开关打开之前的订单写「未记录」 | 同上 |
| `/api/admin/revenue-split/export` | POST | 同上导出 `.xlsx`（订单明细＋按对方汇总，档名 `清分对帐-起-迄.xlsx`），每次记一笔 `admin_exports`（`revenue_split`），记不下就 500 | `from`, `to`（body）；同上 |
| `/api/admin/profit-sharing` | GET | 微信分账（`PROFIT_SHARING`，ADR-0017，全域管理员）：回 `{config: {maxBp, delayDays, autoMinutes}, ready, receivers, records}`（最近 200 张分账单；还没送的附「现在送会怎么分」的试算） | `Authorization: Bearer <后台 token>` |
| `/api/admin/profit-sharing/receivers` | PUT | 存一个对方的分账接收方（`partyKind` company／referrer、`refId`、`type` `MERCHANT_ID`（要 `name` 商户全称，送微信前加密）／`PERSONAL_OPENID`、`account`），接着向微信「添加分账接收方」；微信没加成功照存、回 `{registered: false, wechatError}`（不能分）。`/receivers/active` POST 停用／启用 | 同上 |
| `/api/admin/profit-sharing/openid` | GET | 用手机号查那个人在服务号底下的 openid（个人接收方用；他要先用微信在站上走过一次付款授权），回 `{openid}` 或 `null` | `phone`（query）；同上 |
| `/api/admin/profit-sharing/run` | POST | 跑一轮分账（`src/profitSharing/run.ts`：到期的算好、送出；处理中的查到终态），回 `{started, requested, finished, failed, retryLater}`。**真的把钱转出去**。微信支付没设好 503、上一轮还在跑 409 | 同上 |
| `/api/admin/profit-sharing/orders/:id/retry` | POST | 被微信拒绝、还没受理过的分账单：`mode: 'share'` 重新算再送（换单号）、`'unfreeze'` 放弃分账只解冻（全部线下结）；其他状态 409 | `mode`；同上 |
| `/api/admin/coupons/:id` | PATCH | 改一批的折法、到期日、备注（带了才改；之后开的订单照新的收） | 同上 |
| `/api/admin/coupons/:id/codes`（`.csv`） | GET | 一批的每一张（状态、家长编号、用的时间；不 JOIN users）；`.csv` 只给未用的 | 同上 |
| `/api/admin/coupon-codes/:id/void` | POST | 作废一张未用的（其他 409） | 同上 |
| `/api/adhd/assessments` | POST | **只在 `APP_MODE=adhd`**：存一次評估 `{clientCaseId, payload}`（payload 是客戶頁面的 `casePayload()`），以（帳號, clientCaseId）upsert，回 `{id}`；伺服器只檢查形狀（`src/adhd/payload.ts`），不重算分數（ADR-0021）。形狀不符 400 不落表 | `Authorization: Bearer <token>` |
| `/api/adhd/assessments` | GET | 同上：自己的歷次（`id, subjectName, conclusionStatus, conclusionTitle, createdAt, updatedAt`） | `Authorization: Bearer <token>` |
| `/api/adhd/assessments/:id` | GET | 同上：自己的一筆 `{payload}`；別人的 404 | `Authorization: Bearer <token>` |
| `/api/admin/adhd/assessments` | GET／`/:id` GET／`/export` POST | 同上，後台：列表（一頁 100）、單筆 payload（`/assess/?admin-view=` 用）、導出 `.xlsx`（記 `admin_exports`，kind `adhd_assessments`）；都走 `withScope` | `Authorization: Bearer <後台 token>` |
| `/api/t1/access` | GET | 专案 B（A、成人筛查 404）：T1 要不要先付（使用者 2026-12-30，`src/t1pay/`，规格 `docs/specs/t1-paywall-2026-12-30.md`）。`T1_PAYWALL` 关着回 `{enabled: false, locked: false}`（不需登入）；开着回 `{enabled, locked, companySlug, priceFen, payReady}` | 开着时 `Authorization: Bearer <token>` |
| `/api/t1/redeem` | POST | 专案 B、`T1_PAYWALL` 开着才注册：兑一组「T1 评估」码（与训练码分开），永久解锁这个帐号。别家公司的码与错的、用过的同一句 400 `REDEEM_INVALID`；已经能做的人不用掉码；限流 429。同时注册的还有 `/api/payment/create`（只收 `scope: 't1'`、只收 `channel: 'jsapi'`，微信外 409 `WECHAT_ONLY`）、`/api/payment/status`、微信回调与服务号授权。`/api/report` 要登入，还没解锁 403 `T1_LOCKED` | `code`；`Authorization: Bearer <token>` |
| `/api/t1/pay-link` | POST | 专案 B、`T1_PAY_LINK` 开着才注册（A、成人筛查 404）：T1 付款连结（使用者 2026-12-31，`src/t1pay/payLink.ts`、`payLinkRoutes.ts`，同一份规格第 11 节）。替自己的帐号产一条 30 分钟的连结，回 `{url: "…/pay#<凭证>", expiresInSec}`；已经不用付回 `{alreadyUnlocked: true}` | `Authorization: Bearer <token>` |
| `/api/t1/pay-link/open`、`/pay`、`/status` | POST | 同上，**公开**（只认连结上的凭证，放本体不放网址）：看金额与帐号手机尾号＋微信授权网址；用付款人的 openid（伺服器加密的 HttpOnly cookie，不写进 `wechat_openids`）替那个帐号开单；查那一张单付了没。过期／被改过 410 `LINK_EXPIRED`、不用付 `{state: 'unlocked'}`、还没授权 409 `OPENID_REQUIRED`、价钱变了 409 `PRICE_CHANGED`。四支共用一格限流 `RATE_T1_PAY_LINK_MAX`（预设 300／15 分钟）；这时 `/api/t1/access` 多回 `payLink: true`、限流改按帐号算 | `token`；`/pay` 另要 `priceFen`，`/status` 另要 `outTradeNo` |
| `/api/admin/t1-paywall`（`/target`、`/price`、`/codes`、`/parents`） | GET／PUT／POST | 同上，后台「评估收费」（全域管理员）：每家公司（与没有归属的家长）的收费开关、各自的价钱（`/price`，null＝用 `T1_PRICE_FEN`）、人数与金额、兑换码（产、列、作废）、用手机号手动开通或收回。由关变开时，已经做过 T1 的帐号记成免收 | `Authorization: Bearer <后台 token>` |
| `/api/handoff/config` | GET | 专案 B：交接开了没（`{enabled, targetName}`／`{enabled: false}`）；B 报告页据此画不画那张卡 | 无 |
| `/api/handoff/start` | POST | 专案 B：家长按「到森心康做深度评估」。回 `{url: "<A>/handoff#code=…", expiresInSec: 120}`（`no-store`）。没同意 400 `CONSENT_REQUIRED`、没手机号或没做 T1 409、没开 404 | `consent: true`；`Authorization: Bearer <token>` |
| `/internal/handoff/redeem` | POST | 专案 B，**只给 A 的伺服器**：兑换交接码（**不过期、可重复**，每次记一次使用），交出手机、来源公司、孩子、T1 成绩、对得上的那份 T1 报告。任何失败都是同一个 404 | `code`；`Authorization: Bearer <HANDOFF_SECRET>` |
| `/api/admin/handoff-invites/config` | GET | 专案 B 后台：邀请简讯开了没（`{enabled:false}` 或 `{enabled:true, ready, missing}`）；只有全域管理员 | `Authorization: Bearer <后台 token>` |
| `/api/admin/handoff-invites` | POST | 专案 B 后台：一次发 T2 邀请简讯给勾选的家长（一批 ≤50，只发当下视野）。伺服器再判一次谁能收（有手机、做过 T1、没到过 A、7 天内没收过），每位一组新交接码（`kind=sms`）；回 `{sent, skipped:[{userId, reason}], failed:[{userId, detail}]}`。交接没开 404、范本没设 503 `INVITE_CHANNEL_NOT_READY` | `userIds`；`Authorization: Bearer <后台 token>`（全域管理员） |
| `/api/handoff/redeem` | POST | 专案 A：家长的浏览器带交接码来 → 向 B 兑换 → 以（未归属，手机号）找或建帐号 → A 还没有 T1 才带入 → 回与 `/api/auth/sms/verify` 同形状的登入结果＋`handoff: {imported, sourceName}`。B 说无效 410、B 连不上 502、没开 503 | `code` |
| `/api/sso/start` | POST | 专案 A，`SSO_SECRET` 设了才注册：已登入的家长换一次性码，回 `{url: "<目标站>/sso#code=…"}`（2 分钟、一次、只存杂凑、`no-store`）。没有手机号 409 `PHONE_REQUIRED` | `target`（`adhd`／`psy`）；`Authorization: Bearer <token>` |
| `/internal/sso/redeem` | POST | 专案 A，**只给成人筛查的伺服器**：兑换一次，只回 `{phone, target}`；任何失败同一个 404 | `code`、`target`（选填）；`Authorization: Bearer <SSO_SECRET>` |
| `/api/sso/redeem`、`/api/sso/accept` | POST | 成人筛查，`SSO_SECRET` 设了才注册：向 A 兑换；这支手机有未归属帐号就登入，没有回 `{needsConsent, phoneMasked, pending}`，勾了条款打 `accept` 才建帐号。无效 410 `SSO_INVALID`、A 连不上 502 | `code`；`pending`, `consent: true` |
| `/api/fitness/status` | GET | 专案 A：没设回 `{enabled:false}`；开着回 `{enabled, active, endsOn, daysLeft, plans, payAvailable, alipay}`，没登入也看得到方案。B 是 404 | 无（登入时带 Bearer） |
| `/api/fitness/start` | POST | 同上：有有效会员才发一次性票据（2 分钟），回 `{url: "<H5>#ticket=…"}`；没会员 403 `FITNESS_PASS_REQUIRED`。付款走 `/api/payment/create` 的 `scope: 'fitness', months` | `Authorization: Bearer <token>` |
| `/partner/fitness/redeem`、`/partner/fitness/members/:memberId` | POST／GET | **给合作方的伺服器**：只回 `{memberId, active, endsOn}`；密钥不对 401，其他查不到同一个 404。B、成人筛查一律 404 | `ticket`；`Authorization: Bearer <FITNESS_PARTNER_SECRET>` |
| `/api/mall/products` | GET | 专案 A、`MALL_V2` 开着才注册：启用中的商品。**公开** | 无 |
| `/api/t2/activities/:id/products` | GET | 同上：这支活动要出现哪几件（指定活动 → 关键词 → 方面，最多 3 件），回 `{productIds}`。线上干预的收费站 | `Authorization: Bearer <token>` |
| `/api/admin/mall-products`（`/:id`、`/image`、`/starter`） | GET／POST／PATCH／DELETE | 后台「商城商品」（全域管理员，`MALL_V2` 开着才注册）：增改删、上传图（jpg／png ≤2 MB，存 `MEDIA_DIR/mall/`）、带入原来商城的 4 件（全部停用） | `Authorization: Bearer <后台 token>` |
| `/api/admin/parent-summary` | GET | 后台家长汇总（#69，规格 `docs/specs/client-changes-2026-10-17.md` §3.1，A、B 都有）：一个孩子一行（最近一次 T1，没做过的不列），回 `{dimensions, rows: [{childName, phone, ageLabel（筛查当时）, channel（筛查渠道，CONTEXT.md）, screenedAt, cells（九维 `{score, maxScore, status}`）, flaggedCount}]}`；整理在 `src/admin/parentSummary.ts`（只给伺服器）。**一次一页**（`SUMMARY_PAGE_SIZE` 100 行，另回 `total`／`page`／`pageSize`；伺服器照样整批排好再切，页码超过夹回最后一页）；资料层第一句不读 `report_history`，只有成绩里找不到月龄的家长才按 id 补读。**所有后台帐号**，范围走 `withScope`、不加 `requireGlobal` | `sort`, `booked`, `page`（query，前两个同家长列表）；`Authorization: Bearer <后台 token>` |
| `/api/admin/parent-summary/export` | POST | 同上导出成 `.xlsx`（`src/admin/summaryXlsx.ts`，exceljs，九维格保留底色，档名 `家长汇总-YYYYMMDD.xlsx`）。每次导出在 `admin_exports` 记一笔（谁、范围、笔数、筛选）；**记不下来就 500、不给档**。⚠️ `deploy/migrations/2026-10-18-admin-exports.sql`（A、B 两个库）**先于程式码部署** | `sort`, `booked`（body）；`Authorization: Bearer <后台 token>` |
| `/api/admin/training-status` | GET | 后台「训练情况」总览（使用者 2026-12-22，规格 `docs/specs/admin-training-status.md`；**只在专案 A、`TRAINING_PLAN` 开着时注册**，`/api/admin/me` 的 `shape` 同时带 `trainingStatus`）：开通过或打过卡的家长，回 `{today, freeAccess, counts, rows, total, page, pageSize}`；状态、门槛与排序在 `src/admin/trainingStatus.ts`。三种后台帐号都能看，范围走 `withScope`；**只读**（不开期、不配活动、不发附送）；五句聚合，不是一位一句。看过记 `admin_exports`（`training_status_view`，推荐人除外） | `filter`, `sort`, `q`, `page`（query，都选填）；`Authorization: Bearer <后台 token>` |
| `/api/admin/training-status/export` | POST | 同上照当下筛选导出 `.xlsx`（`src/admin/trainingXlsx.ts`），记 `admin_exports`（`training_status`），记不下就 500；推荐人 403 | `filter`, `sort`, `q`（body）；同上 |
| `/api/admin/parents/:id/training` | GET | 同上，一位家长的训练情况（家长详情那一区）：使用权、第几周、本周计划练过没、最近 12 周打卡格、心情、打卡纪录、提醒。看不到的家长 404 | `Authorization: Bearer <后台 token>` |
| `/api/admin/parents/:id/service` | PUT | 专案 A、`SERVICE_RELATIONS` 开着才注册（#119）：标注／改派一位家长的服务关系，`{to: {companyId, referrerId\|null} \| null}`（null＝拿掉，只有全域管理员）。看不到这位家长 404；权限照 `canReassign`（单位管理者只在本单位内、推荐人 403）；单位停用或推荐人不属于该单位 400；被别人改过 409 `STALE`；每次写一列改派纪录 | `to`；`Authorization: Bearer <后台 token>` |
| `/api/admin/parents/:id/service-changes` | GET | 同上（#119）：一位家长的改派纪录（新的在前），看得到这位家长才读得到 | `Authorization: Bearer <后台 token>` |
| `/api/admin/service-targets` | GET | 同上（#119）：改派能选的启用中的单位与推荐人（全域管理员全部、单位管理者只有本单位；推荐人 403） | `Authorization: Bearer <后台 token>` |
| `/api/admin/units/:id/codes` | GET／POST | 专案 A、`SERVICE_RELATIONS` 与兑换码开着才注册（#124）：全域管理员看、替一个合作单位产码（不指定推荐人，`redeem_batches.company_id`）。单位要存在且启用；POST 收 `months`、`quantity`（同推荐人的码）。单位管理者、推荐人 403 | `months`, `quantity`（POST）；`Authorization: Bearer <后台 token>`（全域管理员） |
| `/api/admin/unit/codes`、`/unit/codes.csv` | GET | 同上（#124）：单位管理者看与汇出本单位的码（单位取自工作阶段）；全域管理员、推荐人 403。`SERVICE_RELATIONS` 开着时单位管理者也能打 `/referrer/proxy*` 代填本单位的家长（`proxyAccess`：跨单位 409），第一次代填扣单位层的码 | `Authorization: Bearer <后台 token>` |
| `/api/admin/activities/:id/video` | PUT | 后台上传示范片（2026-10-08）：本体就是 mp4（`Content-Type: video/mp4`，≤300 MB），存成 `MEDIA_DIR/activities/<编号>.mp4`，`videoUrl` 写 `/media/activities/<编号>.mp4?v=<时间>`、`videoSeconds` 取 `?seconds=`（1–3600，后台浏览器读的）。回 `{activity}`。认不得的编号 404、不是 mp4 415、太大 413，都不写档；**只在专案 A**、只有全域管理员 | `seconds`（query，选填）；`Authorization: Bearer <后台 token>` |
| `/api/admin/activities/:id/poster` | PUT | 同上，封面 jpg（≤2 MB）→ `<编号>.jpg`、`posterUrl` | `Authorization: Bearer <后台 token>` |
| `/api/admin/activities/import` | POST | 活动批量汇入（v2.1 S25，格式见 v2.1 附录 C）：**逐列独立**，坏列整列不入库、其他列照写；只更新已有的活动（不新增）；`dryRun: true` 只验不写。回 `{imported, failed: [{row, id?, error}], warnings: [{row, field}]}`（列号从 1 起）。形状不对（非阵列、空的、超过 500 列、`dryRun` 非布林）整份 400；只有全域管理员（`requireGlobal`，不经 `withScope`） | `rows`, `dryRun`（选填）；`Authorization: Bearer <后台 token>` |

> T2 入口的 `/api/t2/plan`（#56）**只在专案 A 注册**（`tier2Only`，B 是 404），而且在 T2 付费闸门的
> 白名单上（`server.ts` 的 `T2_OPEN_PATHS`）：付费墙要在付费前显示题量。仍要登入。
> **诊断方向**（「医生是否已告知诊断方向」十选一、`PUT /api/t2/diagnosis`、`?diagnosis=`）2026-09-29 依使用者要求
> 前后端一起拿掉：入口不再问、题量与新生成的报告都不带它（`src/t2/diagnosisOptions.ts` 删了）。`t2_intake` 表与旧资料
> 留在资料库里不动、不再读写；规则引擎 `planT2` 的第三个参数（客户的诊断方向表）也还在，只是没有人传。
> 以前存下的报告快照若带着诊断方向，照存的样子读（报告里维度的先后）。护栏：`test/t2EntranceCopy.structure.test.ts`、`test/t2Plan.http.test.ts`。
>`/api/t2/*` 底下其余路径预设都在闸门后面（403 `LOCKED`）—— 交卷的两支（#57）、报告（findings）就在后面。
> **线上干预那几支例外**（2026-09-29，使用者：线上干预跟报告分开，从报告转过去「再收一个收费站，但目前先不要收任何钱」）：
> 周活动、片库、单支活动（Keep K09，`src/t2/libraryRoutes.ts`）、打卡与提醒走自己的一站 `denyIfTrainingLocked`
> —— 要登入、**不看 T2 买了没**、`TRAINING_PRICE_FEN` 现在只能 0（设别的程序起不来：线上干预的订单与权益还没做）。
> 哪几支算线上干预看第一段路径（`src/t2/trainingGate.ts` 的 `isTrainingPath`）；`test/t2TrainingGate.test.ts`
> 把 `/api/t2` 底下每一支路由点名归类，新加一支没归类就红 —— T2 的端点认错成线上干预，就是没付钱也拿得到深度评估。
> 画面上「线上干预」那一页也不再吃 T2 的锁（`TrainingPage` 没有 `locked`），挡得住的只有「还没有报告」。
>
> T2 的题量**暂行规则**（使用者 2026-09-29：「补测与加测先隐藏，之后给每维度每年龄一个表单」）：`GET /api/t2/plan`
> 回的是 `singleFormPlan(planT2(...))`（`src/t2/interimPlan.ts`）—— 每个被 T1 标记（红或黄）的维度只列那一支星号工具、
> 全部必做；选做、之后可能加测、补充问卷都不出。`planT2` 本身与它逐格对规格的测试一行没动；表来了照新表改路由表并把
> `SINGLE_FORM_PER_DIMENSION` 关掉。报告判定不受影响（黄灯那一份没做照旧是「没做」）。护栏：`test/t2InterimPlan.test.ts`（穷举月龄×诊断×T1）。
> ⚠️ `t2_intake` 表（2026-09-29 起不再读写）由 `deploy/migrations/2026-09-12-t2-intake.sql` 建立、`t2_tool_results` 表由
> `deploy/migrations/2026-09-12-t2-tool-results.sql` 建立，**都必须先于新版程式码部署**。

> 打卡与提醒（Keep 票 4，K06、K07、K10；票 7 加 `.ics` 连结）：七支都在 `src/t2/practiceRoutes.ts`，`server.ts` 只把 Router 挂在
> `tier2Only` 上、线上干预的收费站之后（2026-09-29 起不看 T2：现在免费；未登入 401、B 是 404）。
> 身分取自 token，body／query 里的 `userId` 不采信。心情与进步**现在只记录**，配对不看（规格 §9 第 6 题）；
> 统计（x/4、连续天数、完成率）在 `src/t2/practiceStats.ts`，时区与周界照 `weeks.ts`。
> ⚠️ `progress` 存的是脚本「怎么看出有进步」的**第几条**：后台改了那几条的顺序或删一条，旧打卡会对错条。
> ⚠️ `t2_checkins`、`t2_practice_prefs` 由 `deploy/migrations/2026-09-24-t2-checkins.sql` 建立，**必须先于新版程式码部署**。
> 护栏：`test/t2Practice.http.test.ts`、`test/t2PracticeProjectB.http.test.ts`、`test/t2PracticeStats.test.ts`、
> `test/t2Ics.test.ts`、`test/t2CheckinStore.test.ts`、`test/t2Checkins.structure.test.ts`。
>
> `.ics` 的短时效连结（Keep 票 7，`src/t2/icsLink.ts`）：AES-256-GCM 加密 `{使用者 id, 到期}`，钥匙由
> `SESSION_SECRET` 以 HMAC 导出（另一个用途字串，与通行证分开）——同时是签章（改一个位元就解不开）与不透明
> （网址里看不出是谁，同一位家长签两次也不一样）。只有时效（10 分钟），不是一次性。**只开 `.ics` 这一支**：
> 闸门（`server.ts` 的 `t2IcsRequestUserId`）只在路径恰为 `/practice-prefs.ics` 时从连结认人（连结上的帐号不在 401，
> 不退回 Bearer）；别的端点带 `?t=` 不算登入。`SESSION_SECRET` 换了旧连结全部作废。
> 护栏：`test/t2IcsLink.test.ts`、`test/t2IcsLink.http.test.ts`（Bearer 可、连结可、过期／窜改 401、别人的连结
> 拿不到自己的、连结上是谁就拿谁的、只开这一支）、`test/t2PracticeProjectB.http.test.ts`（B 是 404）。

> B→A 交接（ADR-0009，规格 `docs/specs/b-to-a-handoff.md`）：**资料库不合并**。B 的家长在即时报告上按那张卡，
> B 发一个交接码（**不过期、可重复用**，使用者 2026-09-28：「只要登入 B 的就不用限制时间」；B 帐号删掉就失效），
> 浏览器带着 `https://<A>/handoff#code=…`（码在网址片段，不进日志）到 A；
> A 的前端把网址换成 `/`、打 `POST /api/handoff/redeem`，A 的伺服器拿密钥向 B 的 `/internal/handoff/redeem`
> 兑换（同一台主机 127.0.0.1:5001），照一般登入处理后打开即时 T1 报告、捲到 T2 入口。A 已经有 T1 的家长不覆盖，
> 只记一笔 `imported=0`。发出端的路由挂在 `multiCompanyOnly`、接收端挂在 `tier2Only`（对方那几支都是 404）；
> 前端哪一半由 `PRODUCT.features.handoff`（B `send`、A `receive`）决定。**没设 `HANDOFF_SECRET` ＝ 关闭**，
> 设一半或设错程序起不来。B 的建置不写「森心康」（`test/brandIsolation.test.ts`）：卡上的名字由 config 回。
> 简讯邀请（2026-09-28 使用者：后台一次发送）：B 后台家长列表的勾选栏与「深度评估邀请」状态栏，只有全域管理员、只发当下视野；
> 规则在 `src/handoff/invite.ts`（伺服器与画面共用）；简讯连结 `https://<A>/handoff#invite=…`，A 先给同意画面、按下才兑换。
> 范本 `ALI_SMS_INVITE_TEMPLATE_CODE` 要另外送审。A 后台家长列表有「来源」栏（2026-09-29）：从筛查系统转入的写第一次转入的合作公司与时间，
> 读 `handoff_imports`（列表与详情各一个子查询，`adminScope` 护栏把它列为带公司条件的表）。还没做：B 登入页的简讯同意勾选（ADR 待定第 2 项）。
> 部署见 `deploy/README.md`「B→A 交接」。
> ⚠️ `handoff_codes`、`handoff_imports`、`handoff_invites` 由 `deploy/migrations/2026-09-28-handoffs.sql` 建立（A、B 两个库都要跑），**先于新版程式码部署**。
> 护栏：`test/handoffCore.test.ts`、`test/handoffStore.test.ts`、`test/handoffSchema.structure.test.ts`、
> `test/handoffSource.http.test.ts`、`test/handoffTarget.http.test.ts`、`test/handoffFrontend.structure.test.ts`、
> `test/handoffInvites.http.test.ts`（后台邀请）、`test/smsSender.test.ts`（邀请范本）。

> 成人 ADHD（`APP_MODE=adhd`／`VITE_APP_MODE=adhd`，2026-11-24，設計 `docs/specs/adhd-product-design.md`、ADR-0021；2026-11-24 起在 `adhd.sxkscreen.com`，2026-12-08 備案通過換到 `arscreen.cn`／`adhd.arscreen.cn`／`psy.arscreen.cn`，舊網址 301 轉過來，`deploy/README.md`）：
> 第三個產品，網域 arscreen.cn，資料庫 `sxk_adhd_db`、PM2 `sxk-adhd`、埠 5002。登入（手機驗證碼）、合作單位 `?c=`、後台帳號、合作公司照 B；
> 作答與報告**直接用客戶的 HTML**（`ADHD/`，建置寫到 `dist/assess/`，伺服器在 `/assess/` 回），只插一行 `src/adhd/bridge.js`。
> 這個程序只開白名單上的路徑（`src/adhd/routeGate.ts`）：簡訊登入、後台、`/api/company-brand`、`/api/db/status`、`/api/adhd/*`；其他一律 404。
> 新表 `adhd_assessments`（`deploy/migrations/2026-11-24-adhd-assessments.sql`），沒有 `company_id`，後台經 `users` 帶公司條件。
> 本機測試站：`deploy/demo/Dockerfile.adhd`（驗證碼 246810、`?c=demo-unit`）。
> `CSP_MODE` 開著時客戶頁面有自己的一份 CSP（內嵌 script 以雜湊放行，`test/cspPages.test.ts`）；客戶換版後雜湊在啟動時重算。⚠️ 跑 vitest 要加 `--dir test`：不然會把 `.claude/worktrees/` 裡別的 session 的測試一起收進來。
> 客戶頁面在站上要換的字都是 `src/adhd/page.ts` 的文字補丁（`ADHD_TEXT_PATCHES`、`PSYCH_TEXT_PATCHES`、`PSYCH_CHILD_TEXT_PATCHES`：每一句在原檔恰好一次，否則建置丟錯），原檔不動。
> 客戶 2026-12-21 第二輪：成人 ADHD 頁首與網頁標題寫全名「成人ADHD注意力与执行功能筛查」；情緒行為篩查（`psy.`，模組 `psych`／`psych_child`，同一支 `psychBridge.js`）
> 兒少那一版一律叫「儿少版」；**個案編號不給受評者看**（頁面自己的 CSS 認 `<html>` 上沒有 `sxk-staff`，只有後台只讀 `?admin-view=` 由 bridge 加上；編號照樣產生與存檔）；
> 分數條底色白；兒少報告每一列的標籤照成人版的關注程度（`PSYCH_CHILD_GRADE_PATCHES`，用詞、門檻、顏色拿成人原檔逐句比對，**只改顯示**——整體結論與 `psychChildResult` 不動）；
> 兒少的知情同意書與成人版同一份（bridge 的 `CONSENT_SECTIONS`，標題寫「儿少版」）。
> 護栏：`test/adhdPage.test.ts`、`test/psychPage.test.ts`、`test/psychChildPage.test.ts`、`test/adhdRoutes.http.test.ts`、`test/adhdAssessments.http.test.ts`、`test/adminScope.structure.test.ts`。

> 付款的来源设定（2026-12-22）：专案 A 的 `Referrer-Policy` 是 `strict-origin-when-cross-origin`（微信 H5 付款页要认来源网域，
> helmet 预设的 `no-referrer` 会让它拒绝），B 与成人筛查照旧 `no-referrer`。画外站网址的 `<img>`（合作单位 Logo 等）要自己写
> `referrerPolicy="no-referrer"`，不然防盗链图床会变破图。护栏 `test/referrerPolicy.http.test.ts`。

> 新版 T1 报告（`T1_REPORT_REAL`，使用者 2026-10-08：「每份报告都长一样」；**只在专案 A，B 一个字都不变**）。
> 旧版的几块是编的：四个仪表（模型照 45–98 填、模板用 88−红灯×8）、「居同龄前 X%」（T1 是客户自建、对照年龄题组的清单，**没有常模**）、
> 三条写死的预测曲线（62→95，每个孩子一样，附「最快8周可回归ASQ」）、每天一张固定的「前额叶神经调适游戏」与设备标签；
> 模型只拿到九个总分、被要求写脑神经术语，回来的东西**没有验证**。新版：
> - 伺服器（`server.ts` 的 `/api/report`）：`generateT1Report`（`src/t1report/report.ts`）—— 提示给每一题的原文与作答；
>   引擎与旧版同一串（Qwen → 豆包 → DashScope → Gemini）；验证器挡形状、被标记的维度不多不少、红灯维度要在总结里点名、
>   《用语对照表》禁字（题目原文一字不差地引用不算）；**数字与预测可以写**（使用者 2026-10-08 选 a：量表名、百分比、脑神经的说法都不再挡），
>   但同一段里有预测（阿拉伯数字＋周／个月、％、「预计／有望／回到…范围」，`src/t1report/rules.ts` 的 `PREDICTION_PATTERNS`，
>   「3 个月后再做一次筛查」这种约下次不算）就要接「一般经验，每个孩子进度不同」，提示叫模型照抄「（一般经验，每个孩子进度不同）」；
>   不过整份退模板。模板本身不写预测。`aiEngine` 三种：引擎代号／`template:<引擎>`／`template:all_engines_failed`。
>   模板照这个孩子的作答组：被标记的方面各一段（还不能的那一题当练习起点）、6 岁前与学龄的建议分开写。
> - 画面（`ReportBody.tsx`）：**看快照换版，不看开关**（同 T2 v3 报告），前端不必问伺服器、不必重建；`PRODUCT.features.tier2And3`
>   再挡一次。旧快照照旧画（那是家长当时看到的）。「这次作答的样子」＝做到几项／36、三种作答分布、「接下来可以多练的」；
>   没有逐题作答（R1b 之前的成绩）只写合计分数。「历次筛查对照」＝这位家长自己的报告快照（到这一份为止，最多 6 份）。
>   「后续发展预判」改叫「接下来怎么做」（栏位名沿用 `prognosisPrediction`，旧的读取端不必改）。后台详情、列印、扫码页读得到新版。
> - 「神经网络发展拓扑图」（脑区术语与「协同率 X%」）只在旧版；新版换成「九大能力关联图」（`src/components/AbilityLinksMap.tsx`，
>   资料与句子在 `src/t1report/abilityLinks.ts`，使用者 2026-10-08 定的 12 条关联与白话句）：九个能力照这次的判定上色，
>   两头都被标记的线画粗、上色，点开多一句「这两项常常一起进步」；没有脑区、百分比、题目原文。点与线都是可键盘操作的按钮。
> - 「相关产品」（使用者 2026-10-08）：新版、而且有商城（只有 A）时，报告**最底下**另一块，照被标记的方面挑 `PRODUCTS_DATA`
>   （需要较多支持的方面先、对得上多的先，最多 2 个；`src/t1report/relatedProducts.ts`）。**全绿或被标记的方面没有产品对得上就整块不出现**（暂采：
>   刚说各方面发展稳定就推销不对）。产品**不进提示、不进模型或模板写的字**；没有按钮（报告本体不做动作），小字指去「商城」。
> 护栏：`test/t1ReportAnswers.test.ts`、`test/t1ReportReal.test.ts`（模板穷举年龄段×作答都过验证器、验证器挡下的十几种坏输出、三种出口）、
> `test/t1ReportReal.http.test.ts`、`test/t1ReportRealProjectB.http.test.ts`（B 设了不生效）、`test/t1ReportRealSwitch.test.ts`（认不得的值起不来）、
> `test/t1ReportView.structure.test.ts`（只在 A 换版、B 走旧的几块、新版画面与模板没有百分位／ASQ／预测／脑神经术语、快照读回）；
> `test/t1AbilityLinks.test.ts`（12 条、每个能力 2–3 条、粗线规则、句子没有禁字／脑区／百分比／题目）、`test/t1ReportCompare.test.ts`（对照脚本）、`test/t1RelatedProducts.test.ts`（挑法、B 不出现、提示与模板没有产品名）；
> 用字扫描 `test/parentWording.structure.test.ts` 加了 `src/t1report/` 的几档、`ReportRealBlocks.tsx` 与 `AbilityLinksMap.tsx`。

> 四种咨询（#21）：`serviceType` 是 `online_consult`／`online_training`／
> `offline_training`／`offline_consult` 之一，定义在 `src/utils/serviceTypes.ts`。
> **不带这一栏 = 线上咨询说明**（既有行为，旧版前端不送它）；**带了但认不得就回 400**，
> 不悄悄落回预设 —— 那会让家长约的线下训练变成一笔线上咨询，而画面上看不出来。
> 线下的地点不进系统，由客服接手安排（见 CONTEXT.md「服務類型」）。
>
> **专案 A 的家长端四种并列、没做的先不给按**（使用者 2026-09-29；**专案 B 照旧**：「不要动到 B，B 又没有 T2」——
> 一颗「预约专家」、四种都能约、原本的字）：规则 `serviceAvailability`（`src/utils/serviceTypes.ts`），
> 画面一律走 `src/components/serviceChoices.tsx` 的 `serviceChoices`（T1 报告的预约卡与预约表第一步、T2 入口、T2 报告、
> 线上干预里的三处）。线上咨询说明 → 预约表；线上干预训练指导 → 导览列那一页「线上干预」（它就是那一页；人已在那一页上写
> 「就是这一页」）；线下两种灰掉「暂未开放」。A 的报告页原本那一颗「预约专家」
> 改成四颗并列。**伺服器照旧收四种**（只管画面）。护栏：`test/serviceChoices.test.ts`（含「家长端没有别处自己走访四种服务」）。

> 扫码带走的报告连结（#22）**永久有效且没有撤回手段** —— 二维码被拍到就等于那份
> 报告永久公开。此取舍由产品端在规格阶段选定，不是遗漏；剩下的防线是 token 猜不到
> （32 位元组乱数，见 `src/utils/reportLink.ts`）。二维码里那串网址的来源由
> `PUBLIC_BASE_URL` 决定，没设定就用请求本身的来源。

> 同步端点以**使用者 id** 识别家长，那个 id 装在 session token 里。请求 body 或 query
> 里的 `email` / `userId` 一律不被采信 —— 客户端送上来的识别键不是身分。资料层
> （`src/db/mysql.ts`）同样只认使用者 id，护栏见 `test/userIdKey.structure.test.ts`。

> **手机号是家长端唯一的登入入口**（#27）。电子邮件注册与登入、登录页的「一键
> 填充」展示帐号、以及密码验证的明文退路都已经移除；既有邮箱家长的资料列一列
> 都没删，但**不提供认领路径**（取舍见 `docs/adr/0002-...`）。护栏测试：
> `test/emailLoginRemoved.http.test.ts`。
>
> 纯验证码登入没有独立的「注册」动作：第一次验证成功即建立帐号，归属在那一刻
> 写入，此后不变。帐号是以**（归属，手机号）**这一组去找的，不是手机号本身 ——
> 同一支手机号在两家合作公司是**两位家长**（见 `docs/adr/0002-...`）。这条路径
> **没有记忆体模式**：资料库写不进去就明确失败，不发 token。因此**没有资料库的
> 部署（`/api/db/status` 回 `engine: memory`）家长根本登不进来**，只剩未登入的
> 装置模式 —— 那是 #25 就选定的取舍，不是这次的退步。
>
> 短信通道是可抽换的一层（`src/sms.ts`），预设阿里云。`ALI_SMS_*` 未设齐时
> `/api/auth/sms/request` 回 503「短信通道尚未开放」，**不会假装送出成功**。
> 相关测试：`test/smsLogin.http.test.ts`、`test/smsSender.test.ts`。
>
> ⚠️ 手机号栏位、验证码表与归属合并唯一索引由
> `deploy/migrations/2026-08-10-phone-login.sql` 建立，**必须先于新版程式码部署**。
>
> **邮箱验证码登入**（2026-12-17，ADR-0023，开关 `EMAIL_LOGIN` 预设关）：不是 #27 下线的邮箱＋密码那一条回来了——
> 新的码登入存在另一栏 `users.login_email`（旧的 `users.email` 照旧走不回去），身分同手机号（归属＋邮箱；
> `A_PHONE_IDENTITY` 开着只看邮箱）。防护照简讯那一套，核对成功后的那一半与简讯共用 `respondLoggedIn`（`server.ts`）。
> 登入后可以绑定另一种方式（不合并帐号、被用了 409、不做解绑与更换）。通道 `src/mail.ts`（阿里云邮件推送／SMTP／console）。
> 护栏：`test/emailLogin.http.test.ts`、`test/emailLoginPhoneIdentity.http.test.ts`、`test/emailLoginOff.http.test.ts`、
> `test/emailLoginAdhd.http.test.ts`、`test/emailLoginSwitch.test.ts`、`test/emailLoginSchema.structure.test.ts`、`test/mailSender.test.ts`。
> ⚠️ `deploy/migrations/2026-12-17-email-login.sql` **先于新版程式码部署**（A、B）。

## 环境变量

| 变量名 | 说明 | 必需 |
|--------|------|------|
| `DEPLOY_RUN_PORT` | 服务监听端口 | 是 (沙箱自动注入) |
| `GEMINI_API_KEY` | Google Gemini API 密钥 | 否 (未配置时使用本地模板) |
| `DASHSCOPE_API_KEY` | 阿里通义千问 API 密钥 | 否 (未配置时降级) |
| `CLOUDBASE_SECRET_ID` | 腾讯云 CloudBase Secret ID | 否 (未配置时使用本地存储) |
| `CLOUDBASE_SECRET_KEY` | 腾讯云 CloudBase Secret Key | 否 |
| `CLOUDBASE_ENV_ID` | 腾讯云 CloudBase 环境 ID | 否 |
| `ALI_SMS_ACCESS_KEY_ID` | 阿里云短信 AccessKey ID | **手机号登入必需** |
| `ALI_SMS_ACCESS_KEY_SECRET` | 阿里云短信 AccessKey Secret | **手机号登入必需** |
| `ALI_SMS_SIGN_NAME` | 已审核的短信签名 | **手机号登入必需** |
| `ALI_SMS_TEMPLATE_CODE` | 已审核的验证码范本（须含 `${code}` 变数） | **手机号登入必需** |
| `ALI_SMS_TEMPLATE_CODE_EN` | 英文版登入验证码范本（`T1_BILINGUAL`，2026-12-03）：家长画面是英文时 `/api/auth/sms/request` 带 `lang: 'en'`，用这个范本（须含 `${code}`，另外送审；签名与金钥共用）。**没设就退回中文范本** | 否 |
| `SMS_PROVIDER` | `aliyun`（预设）或 `console`（本机开发，只印不送） | 否 |
| `EMAIL_LOGIN` | 邮箱验证码登入与帐号绑定（使用者 2026-12-17，ADR-0023，A、B 适用；成人 ADHD 设了也不开）：`1` ＝ 登入页多「手机号／邮箱」分页、个人中心多「登录方式」（绑邮箱／手机号），注册 `/api/auth/email/*`、`/api/account/*`。不设或 `0` ＝ 那几支 404、画面一行不动。只收 `1`/`true`/`0`/`false`，认不得起不来。**要先跑 `2026-12-17-email-login.sql`** | 否 |
| `EMAIL_PROVIDER` | 邮件通道（`src/mail.ts`）：`aliyun`（预设，邮件推送 SingleSendMail）／`smtp`／`console`（只印不寄，本机）。认不得或缺设定＝通道关闭（503），不假装寄出 | 否 |
| `ALI_DM_ACCESS_KEY_ID`／`ALI_DM_ACCESS_KEY_SECRET` | 阿里云邮件推送的金钥；没设退回 `ALI_SMS_ACCESS_KEY_*` | 邮箱登入（aliyun）必需其一 |
| `ALI_DM_ACCOUNT_NAME`／`ALI_DM_FROM_ALIAS`／`ALI_DM_REGION` | 发信地址（要先验证寄信域名，SPF／DKIM）、寄件人名称（选填）、地域（预设 `cn-hangzhou`） | 发信地址在 aliyun 时必需 |
| `SMTP_HOST`／`SMTP_PORT`／`SMTP_SECURE`／`SMTP_USER`／`SMTP_PASS`／`SMTP_FROM` | `EMAIL_PROVIDER=smtp` 时用；`SMTP_SECURE` 只收 1/true/0/false（不设＝埠 465 才 TLS），`SMTP_PORT` 不设＝587（SECURE=1 时 465） | smtp 时必需（PORT／SECURE 除外） |
| `EMAIL_IP_DAILY_MAX`、`RATE_EMAIL_REQUEST_MAX`、`RATE_EMAIL_VERIFY_MAX` | 邮箱验证码：同一来源一天几封（预设 50，与简讯分开；0＝停寄）；两支端点 15 分钟一格的速率限制（预设同简讯） | 否 |
| `MEDIA_DIR` | 示范片与封面的目录（预设 `<cwd>/media`，正式站 A 即 `/var/www/sxk/media`），`server.ts` 挂在 `/media`，只在专案 A。**不要指到 `dist/` 里面**：每次部署会整个换掉 | 否 |
| `MEDIA_UPSTREAM` | 只给 Render 展示环境：`/media` 本机找不到的片与封面改由伺服器向这个主机拿（例 `https://sxkscreen.com`，`src/mediaProxy.ts`；只代理 `/activities/A001.mp4\|jpg`，Range 原样转）。浏览器不能直接嵌正式站的片 —— 正式站回 `Cross-Origin-Resource-Policy: same-origin`。只收 https 的「协定＋主机」，认不得的值让程序起不来；**正式站 A 不要设** | 否 |
| `DEMO_LOGIN_CODE` | 只给 Render 展示站 `sxk-demo`（`deploy/demo/`、`deploy/render-demo.md`）：6 位数字的固定验证码，索取验证码不送简讯、不套防刷（`src/demoLogin.ts`）。**只在 `MYSQL_HOST` 是 127.0.0.1／localhost 时收**，否则程序起不来 —— 正式站绝对不可以设 | 否 |
| `REVIEW_LOGIN_PHONE`／`REVIEW_LOGIN_CODE` | 審核專用的測試帳號（2026-12-21，微信支付 H5 審核要求「网站必须登录就提供测试号」，`src/reviewLogin.ts`，**只在专案 A**）：两个一起设；只有那一支手机号索取验证码时不送简讯、验证码就是这一组（6 位数字，重复数字与 123456 不收），其余照正式那一条。别的号码不受影响。设一半或格式不对起不来。那个帐号等于公开（写在申请表上），只放测试资料；**审核通过后把两行拿掉**。公开的「服务与价格」页在 `/services`（`src/servicesPage/`，不用登入；售后文字在 `copy.ts`） | 否 |
| `HANDOFF_SECRET` | B→A 交接（ADR-0009）：A、B 两边填**同一串**（`openssl rand -hex 32`，至少 32 字）。没设＝交接关闭 | 否 |
| `HANDOFF_TARGET_ORIGIN` | 只在专案 B：A 的对外网址（`https://sxkscreen.com`），交接连结指去那里。设了密钥就必填 | 否 |
| `HANDOFF_SOURCE_ORIGIN` | 只在专案 A：B 的内部网址（`http://127.0.0.1:5001`），A 从这里兑换、不经公网。设了密钥就必填 | 否 |
| `ALI_SMS_INVITE_TEMPLATE_CODE` | 只在专案 B：后台 T2 邀请简讯的范本代码（推广类，要另外在阿里云送审）；金钥与签名与登入共用。范本里网址写死、只有交接码是变数 `${code}`（例见 `docs/specs/b-to-a-handoff.md`）。没设时后台的发送按钮不能按 | 否 |
| `HANDOFF_CONSENT_VERSION` | 只在专案 B：按钮下那行同意文字的版本（预设 `handoff-consent-v1`），记在每一个交接码与转入纪录上；改了同意文字就换 | 否 |
| `TRAINING_PRICE_FEN` | 「线上干预」那一站的价钱（分）。**现在只能不设或 0**（免费、直接通过）；其他值程序起不来 —— 线上干预的订单与权益还没做（`src/t2/trainingGate.ts`） | 否 |
| `SMS_IP_DAILY_MAX` | 同一来源每日索取上限（预设 50）。按号码算的上限（10）挡不住换号码，这是按来源算的那一半；来源是收敛过的键（IPv6 截到 /64）。**设成 0 即停止发送**，遭滥用时最快的一道闸门 | 否 |
| `TRAINING_PUSH_V3` | 线上干预 v3 推送规则（客户 2026-10-06，规格 `docs/specs/t2-v3-training-push-2026-10-06.md`）：`1` ＝ 每周活动改由「一期 12 周 × 3 支」排（`src/t2/trainingPush.ts`、`trainingPeriodService.ts`，读写 `t2_training_periods`）；不设或 `0` ＝ 旧的每周 4 支。只收 `1`/`true`/`0`/`false`。**要先跑 `2026-10-07-t2-training-periods.sql`** | 否 |
| `TRAINING_PUSH_TAGS` | 推送看活动标签（客户 11/03 简报第 26 页，ADR-0015，`docs/adr/0015-training-push-reads-activity-tags.md`）：`1` ＝ 新开的一期只推**有示范片**的活动；贴过标签（`targets` 非空）的看标签归哪个维度（不看模组）、月龄看 `targetMonth`；还没贴的照旧看模组群＋手册适龄（`src/t2/trainingPush.ts` 的 `candidatesFor`）。已经开了的一期照它存的规则走完；`TRAINING_SAMPLE_ONLY` 对 v3 推送不再有作用。标签草稿 `deploy/activity-tags/2026-11-07-videos.json`（后台「批量汇入」）。**要同时开 `TRAINING_PUSH_V3`**，否则起不来。只收 `1`/`true`/`0`/`false` | 否 |
| `TRAINING_PUSH_CHILD_TAGS` | 推送看孩子的细项（使用者 2026-11-19，ADR-0018，`docs/adr/0018-training-push-prefers-child-finding-tags.md`）：`1` ＝ 新开的一期先从报告快照算出孩子的细项（完整版看作答，照 `src/t2/facetTagsV3.ts` 的面向对照；代填看治疗师勾的，`src/t2/childTagsV3.ts`），记在那一期（`plan.childTags`、规则版 `push-child-tags-2026-11-19`）；同一个方面里活动标签对中细项多的先推（对不中的照旧补满），每周活动的理由句写「这次看到：……」。已经开了的一期照它存的规则走完。**要同时开 `TRAINING_PUSH_TAGS`**，否则起不来。只收 `1`/`true`/`0`/`false`。不用迁移 | 否 |
| `TRAINING_PUSH_MANUAL_AGE` | 推送用手冊適齡區間對月齡窗（使用者 2026-11-21，ADR-0019，`docs/adr/0019-training-push-uses-handbook-age-range.md`）：`1` ＝ 新開的一期貼過標籤的片也看手冊寫的適齡區間（`ageMonths`，例如「3–8 岁」），不再只看 `targetMonth` 一個點；`targetMonth` 只在同一窗口內排先後（離窗口近的先）。記在那一期（`plan.manualAge`、規則版 `push-manual-age-2026-11-21`），已開的一期照它存的規則走完。模擬：放寬才排進來的格子 77% → 30%。**要同時開 `TRAINING_PUSH_TAGS`**，否則起不來。只收 `1`/`true`/`0`/`false`。不用迁移 | 否 |
| `T2_RECOMMEND_V3` | T2 v3 量表推薦與完整版題庫（客戶 2026-10-06，規格 `docs/specs/t2-v3-toolkit-full-edition.md`）：`1` ＝ `POST /api/t2/tool-results` 收 `toolkitVersion: 'kit-20260923'` 的交卷（`src/t2/kitv3/submit.ts`，存同一張 `t2_tool_results`）、`GET ?kit=v3` 讀完整版每支最新一筆；`GET /api/t2/plan` 改回量表推薦（`src/t2/recommend/parentPlan.ts`：家長端的字另寫、近 90 天做過的不再推、T3 不回；**每個被標記的維度只出一份**，社交溝通警訊／情緒那一題／抽動改成最上方提示＋預約、不推問卷，診斷不進推薦 —— ADR-0011，`ONE_TOOL_PER_DIMENSION`）；`POST /api/t2/findings` 存完整版快照 `T2FindingsV3`（`src/t2/findingsV3.ts`）＋報告文字（`src/t2/report/proseV3.ts`：模型走 T1 報告同一串 `generateReportJSON`，驗證不過或全掛就存模板）。**要同時開 `TRAINING_PUSH_V3`**，否則程序起不來；不設或 `0` ＝ 一行不動。只收 `1`/`true`/`0`/`false` | 否 |
| `T2_SCALE_DETAIL` | 量表详解（使用者 2026-10-15，規格 `docs/specs/t2-v3-scale-detail-report.md`）：`1` ＝ 生成完整版報告時每支量表多存一份详解（`T2FindingsV3.scaleDetails`：照量表自己的分法講各面向、題數、還不穩的題、下一步、客戶的面向說明與練法（`src/t2/kitv3/textAdapt.ts` 照用字表改寫）、上一次的題數），報告頁看快照有沒有這一欄決定畫不畫。算的那一支 `src/t2/scaleDetailEntries.ts` 只有伺服器載。**要同時開 `T2_RECOMMEND_V3`**，否則程序起不來；不設或 `0` ＝ 新報告沒有這一段、舊報告照存的樣子。只收 `1`/`true`/`0`/`false` | 否 |
| `T1_REPORT_REAL` | 新版 T1 报告（使用者 2026-10-08，**只在专案 A**）：`1` ＝ `POST /api/report` 改走 `src/t1report/`（给模型逐题作答、回来过验证器、不过退照作答组的模板；不再产四个仪表数字），报告快照带 `version: 't1-real-1'`，报告页看快照换版。不设或 `0` ＝ 一行不动。B 设了也不生效（启动印一行）。只收 `1`/`true`/`0`/`false`，认不得的值起不来 | 否 |
| `T1_REPORT_1022` | 新版 T1 报告客户 10/22 的新写法（#81，规格 `docs/specs/client-changes-2026-10-22-1-ui.md`「伺服器那一半的开关」，**只在专案 A**）：`1` ＝ 模板与给模型的提示改写首席专家结论（`summary` 恰好三句：整体、先关注哪几方面（红灯在前、点名）、下一步（有标记做「T2 深度评估」，全绿三个月后再筛），不写题数）与「接下来可以多练的」每段（以「这次看到的是：」开头接练法，没有「这一项 N 题里」统计句）；验证器另挡统计句（`src/t1report/rules.ts` 的 `TALLY_PATTERNS`）、段落开头、结论句数，不过退新写法的模板。快照形状与 `version` 不变。不设或 `0` ＝ 一字不差（`test/fixtures/t1ReportBaseline.json`）。**要同时开 `T1_REPORT_REAL`**，否则起不来；B 设了不生效（启动印一行）。只收 `1`/`true`/`0`/`false`，认不得的值起不来 | 否 |
| `T1_REPORT_SALVAGE` | 新版 T1 报告减少作废（使用者 2026-12-31，ADR-0026，`src/t1report/pipeline.ts`，A、B、中英文都适用）：`1` ＝ 验证没过时只把没过的那几段换成模板的同一段（每一段用同一支验证器单独验，规则不放宽），`aiEngine` 记 `repaired:<引擎>`、日志印 `[T1 report] repaired`；另外多挡两种自相矛盾（有方面被标记却写「各方面发展稳定」、没有红灯却提「优先安排专业咨询」）。不设或 `0` ＝ 任一项不过整份退模板。**要同时开 `T1_REPORT_REAL`**，否则起不来。只收 `1`/`true`/`0`/`false` | 否 |
| `T1_REPORT_SPLIT` | 新版 T1 报告拆成几段同时叫模型（同上）：`1` ＝ 结论与下一步、两个建议清单、各方面说明每 3 个，各叫一次再合起来（一份 2–5 次）；与上一个都开着时，第一段回来后其他段最多再等 20 秒，没回来的用模板补。**建议与 `T1_REPORT_SALVAGE` 一起开**：单独开时任一段不过，整份还是退模板。不设或 `0` ＝ 一次叫整份，提示一字不差。**要同时开 `T1_REPORT_REAL`**，否则起不来。只收 `1`/`true`/`0`/`false` | 否 |
| `REPORT_SCAN_SPA` | 扫码报告页改走 SPA（客户 10/17 第 1 项，#65，规格 `docs/specs/client-changes-2026-10-17.md` §2，A、B 都适用）：`1` ＝ `/r/:token` 交给 SPA、注册 `GET /api/r/:token`，扫码页画与 App 同一个 `ReportBody`（只读、没有插槽、历次对照不画）。不设或 `0` ＝ 一行不动（伺服器拼的 HTML，`/api/r/*` 是 404）。只收 `1`/`true`/`0`/`false`，认不得的值起不来 | 否 |
| `T2_RATER_V2` | T2 填表人 v2（客户 10/17 第 5 项，#70，规格 `docs/specs/client-changes-2026-10-17.md` §6，只有专案 A 有 T2）：`1` ＝ 作答画面拿掉「老师」、选「其他」出选填输入框（最多 10 字、去头尾空白，`src/t2/raterV2.ts`）；`POST /api/t2/tool-results` 两条路都不收新的 `teacher`、`raterNote` 超过 10 字或不是「其他」却带了 400 `RATER_NOTE_INVALID`，存 `t2_tool_results.rater_note`（有说明才写）与 `result.raterNote`；`GET /api/t2/plan` 带 `raterV2: true`（画面据此换选项）；新生成的报告快照带 `raterV2: true`，作答回顾每支那一行写「填表人：其他（阿姨）」（旧的老师照写「老师」）。不设或 `0` ＝ 一行不动。只收 `1`/`true`/`0`/`false`，认不得的值起不来。**要先跑 `2026-10-18-t2-rater-note.sql`** | 否 |
| `T1_NO_WEEKLY_PLAN` | T1 报告拿掉周计划图（客户 10/17 第 6 项，#71，规格 `docs/specs/client-changes-2026-10-17.md` §7、D19、D20，A、B 都适用）：`1` ＝ `ReportBody` 不画「多维感官康复与训练周计划图」（新旧快照都不画；AI 的 `rehabSuggestions`／`homeGuidance` 照存、快照形状不变），T2 付费区（B 是交接卡，同一个 `t2Slot`）移到二维码卡下面、专家预约上面，旧版「发育进度对比」最低那一段不再指向「7 日居家活动安排」。前端由 `GET /api/report-config` 读（`src/utils/reportLayout.ts`，一进站就问；问完才捲到 T2 卡、后台列印问完才印）。不设或 `0` ＝ 一行不动。只收 `1`/`true`/`0`/`false`，认不得的值起不来 | 否 |
| `T1_BILINGUAL` | T1 中英双语（使用者 2026-12-03，规格 `docs/specs/t1-bilingual.md`，A、B 都适用）：`1` ＝ 家长端头部多「中文｜EN」切换钮，T1 作答与报告可以是英文（题目取自客户英文版 App）；画面英文时 `POST /api/report` 带 `lang: 'en'`，伺服器走 `src/t1report/en.ts`，快照带 `lang: 'en'`；报告页版面字跟着快照的语言。存的资料一律照旧是中文。`GET /api/report-config` 带 `bilingual`。T2、线上干预、商城、条款本文不翻。不设或 `0` ＝ 一律中文、没有切换钮。**要同时开 `T1_REPORT_REAL`**，否则起不来。只收 `1`/`true`/`0`/`false` | 否 |
| `HOME_V2` | 新版首页（客户 10/17 第 4 项，issue #72，规格 `docs/specs/client-changes-2026-10-17.md` §5，**只在专案 A**）：`1` ＝ 家长端登入前后都先停首页（`src/home/`：banner 用示范片 A012、三张卡 → 线上干预／评估面板／线下服务点介绍页，人物与医院照先放占位），导览列最前面多「首页」；未登入点卡先登入、登入后带到那一页。前端读 `GET /api/home/config`（`{enabled}`，不需登入，掛在 `tier2Only`，B 是 404、前端也不问——`PRODUCT.features.home`）。不设或 `0` ＝ 画面一行不动。只收 `1`/`true`/`0`/`false`，认不得的值起不来 | 否 |
| `DEV_INDEX_BASIS` | 后台汇总与导出的「发育指数」怎么算（使用者 2026-10-18：「两个都做，用开关来调整」，规格 `docs/specs/client-changes-2026-10-17.md` D21、§3.2b，A、B 都适用）：不设／`peer` ＝ 同龄估算（#68，`src/developmentIndex/developmentIndex.ts`）；`attainment` ＝ 达成率（客户 SXK-ASQ3 HTML 的 85／70／55 参考带，55 以下以 40 切成 75／70 是暂采，`src/developmentIndex/attainment.ts`；不要逐题作答，旧成绩也有数字）。两种都只出 100／90／80／75／70，栏位不变。只收 `peer`/`attainment`，认不得的值起不来 | 否 |
| `VITE_UI_1022` | **建置期**（客戶 10/22 修改，#78，規格 `docs/specs/client-changes-2026-10-22-1-ui.md`，**只在專案 A**）：`1` ＝ 家長端改叫「家庭评估与训练平台」（網頁標題、頁首、歡迎語、頁尾版權；頁首不畫「森」字方塊；頁尾只留版權、兩個條款、備案號），靜態頁寫新的 title／description 與視覺隱藏的歡迎句（給微信分享卡）；家長端的字從 `src/wording1022.ts` 取。法律文字不改。B 的建置不讀（開不開逐位元相同）。不設或 `0` ＝ 一行不動。只收 `1`/`0`，認不得的值建置失敗 | 否 |
| `VITE_MALL_OPEN` | **建置期**（#85，只在專案 A、只在 `VITE_UI_1022` 開著時有作用）：1022 開著時商城預設藏（導覽列「商城」、個人中心「商城订单明细」、商城頁、報告底下的相关产品）；`1` 才出現。只收 `1`/`0`，認不得的值建置失敗 | 否 |
| `VITE_ADHD_AGE_HOME` | **建置期**（成人篩查，使用者 2026-12-13）：`1` ＝ `adhd.` 子網域先出「儿少／成人」選擇頁（`src/adhd/AdhdShell.tsx`）：儿少 → 兒少 ADHD（模組 `child`，`/child/`，一樣要登入、結果存帳號、後台看得到）、成人 → 成人 ADHD。不設＝直接進成人、兒少的卡哪裡都不出現（後台與 `/child/` 仍在）。只收 `1` | 否 |
| `VITE_SCREENING_AGE_HOSTS` | **建置期**（成人篩查，使用者 2026-12-25）：`1` ＝ 後台「合作公司」的進站連結改給儿少、成人各自的四條（`adhd-child.`／`adhd-adult.`／`psy-child.`／`psy-adult.`，`src/adhd/page.ts` 的 `AGE_SUBDOMAINS`）。四個網址進去直接是那一份、不出選擇頁，這一半不看開關（網址要先有解析與證書才到得了）；`adhd.`／`psy.` 照舊先選。**四個網址都打得開才開**（`deploy/README.md`）。只收 `1` | 否 |
| `VITE_ADMIN_UNITS_MERGED` | **建置期**（只在專案 A、只在伺服器開了合作單位 `A_COMPANIES` 時有作用，`src/admin/adminView.ts` 的 `unitsMergedView`）：`1` ＝ 後台拿掉「后台帐号」分頁，帳號併進「合作单位」：每個單位展開列出底下的帳號（单位管理者／推荐人，推薦人的單位看 `GET /referrers`）、機構可新增单位管理者、最下面「全域管理员」（新增、停用／启用）與「未挂单位的帐号」（只停用／启用）。只用現有端點，伺服器不改。B 的建置不讀。不設或 `0` ＝ 一行不動。只收 `1`/`0`，認不得的值建置失敗 | 否 |
| `VITE_ADMIN_V2` | **建置期**（新版後台，`docs/specs/admin-redesign-2026-12-25.md`，三個系統都適用）：`1` ＝ 後台換新外框（`src/admin/v2/`：幾個入口、不折疊；手機底部選單）、新的家長列表、家長詳情改成一頁按鈕點了彈出（網址 `?tab=parents&parent=12&part=t1`）、刪除收進「⋯」不用打字；其他分頁沿用舊頁、字級與灰字由 `adminV2.css` 一次放大。伺服器端點與範圍不變。不設或 `0` ＝ 舊畫面。只收 `1`/`0`，認不得的值建置失敗 | 否 |
| `HOME_MEDIA` | 首页素材（客户 10/22，#87／#88，规格 `docs/specs/client-changes-2026-10-22-2-media.md`，**只在专案 A**）：`1` ＝ 后台「首页素材」（全域管理员）上传开屏、首页轮播与首页两张卡的图（11/03 第 7 页，`card_t1`／`card_training`；2026-12-21 多 `card_plan`：线上家庭训练页入口那张活动计划大卡的图，后台另一块「线上家庭训练页 · 活动计划卡的图」，建议 16:9 横图；`home_media` 表，档案在 `MEDIA_DIR/home/`），家长端读公开端点 `GET /api/home/media`（Ledo 首页大图换成轮播）；`GET /api/home/config` 多带 `homeMedia`。不设或 `0` ＝ 后台那几支不注册、公开端点回空、首页照旧。B 设了不生效（启动印一行）。只收 `1`/`true`/`0`/`false`。**要先跑 `2026-10-23-home-media.sql`、`2026-11-07-home-media-cards.sql` 与 `2026-12-21-home-media-card-plan.sql`**（后两份往 `slot` 加值都是「从栏位现在的定义接着加」，不写死整串 ENUM：`migrate.mjs` 每次重跑全部迁移，写死的会把别的迁移加的值拿掉——以后往这一栏加值照这个写法），nginx 要放宽那两支的上传上限（`deploy/nginx.conf`） | 否 |
| `B_HOME_MEDIA` | 筛查系统的图片与广告（客户 12/21，ADR-0024，**只在专案 B**）：`1` ＝ 后台多「图片与广告」分页（全域管理员）：换评估面板「开始评估」那张卡的图（`card_t1`）、电脑版登录页左半边的图（`login`）、上传广告横幅（`ad`，可指定给哪家合作公司的家长看，没指定＝预设）；注册 `GET /api/home/media`、`GET /api/home/promos`，挂 `/media/home`；`/api/admin/me` 的 `shape` 带 `siteMedia`。广告出现在家长登入后的评估面板底下与家长自己的报告页（二维码卡下面），扫码页、后台、列印不出现。不设或 `0` ＝ 那几支 404、画面一行不动。`HOME_MEDIA` 在 B 照旧不生效；A、成人筛查设了这个不生效（启动印一行）。只收 `1`/`true`/`0`/`false`。**要先跑 `2026-12-21-home-media-login-ad.sql`**（A、B、成人筛查三个库；依赖 11/07 那份改成只补缺的值），B 的 nginx 要放宽上传上限（`deploy/nginx.conf`） |
| `T1_PAYWALL` | T1 筛查站收费的总开关（使用者 2026-12-30，`src/t1pay/`，**只在专案 B**）：`1` ＝ 后台多「评估收费」，在那里一家一家打开之后，那家的家长点「开始评估」先看到收费页（一个价钱＋兑换码），付一次永久。不设或 `0` ＝ 没有付款路由、`/api/report` 照旧。A、成人筛查设了不生效。只收 `1`/`true`/`0`/`false`。**要先跑 `2026-12-30-t1-paywall.sql`**；微信付款另要 `WECHATPAY_*`、`WECHAT_MP_APPSECRET`，没设好时只能用兑换码 | 否 |
| `WECHAT_OAUTH_REDIRECT_URI` | 只在专案 B：服务号授权借哪个网址回呼（`https://sxkscreen.com/wechat/t1-callback`，A 的 nginx 再转回 T1）。服务号的网页授权域名只有两格，已给 sxkscreen.com 与 www。不设＝回呼在自己的网域 | 否 |
| `T1_PAY_LINK` | T1 付款连结（使用者 2026-12-31，规格 `docs/specs/t1-paywall-2026-12-30.md` 第 11 节，**只在专案 B**）：`1` ＝ 微信外的收费页给二维码（电脑、平板）或「复制付款链接」（手机），在微信里打开直接付、不必再登入，可以由家人代付，付完原来那一页自动开始。不设或 `0` ＝ 那几支不注册、收费页照旧。**要同时开 `T1_PAYWALL`**，否则起不来；A 设了不生效。只收 `1`/`true`/`0`/`false`。不用迁移 | 否 |
| `RATE_T1_PAY_LINK_MAX` | 付款连结那四支同一来源 15 分钟的上限（预设 300） | 否 |
| `T1_PRICE_FEN` | T1 的价钱（分），预设 990；1–100000 的整数，认不得起不来 | 否 |
| `LEGAL_DOCS` | 后台可编辑的条款（客户 11/03 第 14 页，**只在专案 A**）：`1` ＝ 后台「条款」分页（全域管理员）编辑服务及免责条款、隐私保护条款（Markdown＋工具列＋即时预览，`legal_documents` 表），家长端条款弹窗读 `GET /api/legal`，没存过的那一份照旧画内建条款。不设或 `0` ＝ 后台两支不注册、家长端照旧。B 设了不生效。只收 `1`/`true`/`0`/`false`。**要先跑 `2026-11-07-legal-documents.sql`** | 否 |
| `T2_NEXT_STEPS` | 报告结尾「接下来怎么做」（12/24 会议，规格 `docs/specs/client-changes-2026-12-25-four-items.md` 第 2 节，**只在专案 A**）：`1` ＝ 生成完整版报告时算出推荐（专家咨询／居家训练／先做完／体适能／不标），存 `T2FindingsV3.nextSteps`；报告结尾三个大框，后台多一行；旧快照不画。**要同时开 `T2_RECOMMEND_V3`**，否则起不来；B 设了不生效。只收 `1`/`true`/`0`/`false`。不用迁移 | 否 |
| `SSO_SECRET` | 跨站免重新登入（同规格第 1 节）：A、成人筛查填**同一串**（至少 32 字，不能与 `HANDOFF_SECRET` 相同）。没设＝关。B 不读。**A 要先跑 `2026-12-25-sso-codes.sql`** | 否 |
| `SSO_SOURCE_ORIGIN` | 只在成人筛查：A 的内部网址（`http://127.0.0.1:5000`），设了密钥就必填 | 否 |
| `SSO_ADHD_ORIGIN`／`SSO_PSY_ORIGIN`、`RATE_SSO_MAX` | 前两个只在 A、本机测试用（**正式站不要设**）；后一个是 `/api/sso/*` 的限流 | 否 |
| `FITNESS_H5_URL`、`FITNESS_PARTNER_SECRET` | 线上体适能会员（同规格第 4 节，只在专案 A）：合作方网页的 https 网址（不能带 `#`）与给对方伺服器的密钥（至少 32 字，不能与其他密钥相同）。一起设才开，设一半起不来；都不设＝「即将开放」。**要先跑 `2026-12-25-fitness.sql`** | 否 |
| `FITNESS_PRICES_FEN`、`RATE_FITNESS_PARTNER_MAX` | 价钱（分）`1:9900,3:26900`，月数 1／3／6／9／12 任意几个，没设＝价格待定不能买；后一个是 `/partner` 的限流（预设 1200） | 否 |
| `MALL_V2` | 商城商品（同规格第 3 节，**只在专案 A**）：`1` ＝ 后台「商城商品」分页；商城页、居家训练「可能还需要的装备」、T1 报告「相关产品」都用这一份，至少一件启用才出现；原来付款是假的商城走不到（`VITE_MALL_OPEN` 保持关）。B 设了不生效。只收 `1`/`true`/`0`/`false`。**要先跑 `2026-12-25-mall-products.sql`**，nginx 要放宽图片上传上限 | 否 |
| `A_COMPANIES` | A 的合作公司（客户 10/22，#89／#90，规格 `docs/specs/client-changes-2026-10-22-2-media.md`，**只在专案 A**）：`1` ＝ B 的公司机制在 A 也注册 —— 登入验证带进站代号（`?c=`）时以（归属，手机号）找或建帐号、后台公司分页／视野切换／公司成员只看自家（`/api/admin/me` 带 `shape`）、`GET /api/company-brand`；家长端头部画公司 Logo、汇总的「筛查渠道」写公司名。不设或 `0` ＝ A 照旧没有合作公司（进站代号被忽略）。B→A 交接照旧建未归属帐号。B 设了不生效（启动印一行）。只收 `1`/`true`/`0`/`false` | 否 |
| `A_PHONE_IDENTITY` | 身分开关（ADR-0020 第 1 点，#115，止血，**只在专案 A**）：`1` ＝ 家长登入以**手机号**找帐号 —— 这支手机已经有帐号就登入那个，不管连结带的是哪个单位；没有才照连结（`?c=`）建，建立时写下的归属就是筛查渠道（`A_COMPANIES` 关着时一律未归属）。同一支手机已有好几个帐号（重复尚未合并）时登入有报告／订单的那一个，平手取 id 最小（`src/phoneIdentity.ts`，资料层 `listUsersByPhone`）。B→A 交接照同一条规则（已有帐号就转进那一个）。不设或 `0` ＝ 一行不动（ADR-0002：归属＋手机号）。B 设了不生效（启动印一行）。只收 `1`/`true`/`0`/`false`，认不得的值起不来。不用迁移 | 否 |
| `PROXY_SMS` | 代填之后寄给家长的登录短信（使用者 2026-11-24，`src/serviceRelations/proxySms.ts`，**只在专案 A**）：`1` ＝ 第一次代填成功后自动寄一封（再代填不寄；24 小时一封，可重发 `POST /api/admin/referrer/proxy/sms`），代填与查找的回应多带 `sms`，`GET /g/:code`（`t<推荐人>`／`u<单位>`，公开、不是登录凭据）转到 `?c=…&t=…`。短信失败不影响代填。**要同时开 `SERVICE_RELATIONS` 与 `TRAINING_PLAN`**，否则起不来；B 设了不生效。只收 `1`/`true`/`0`/`false`。**要先跑 `2026-11-26-proxy-sms.sql`** | 否 |
| `ALI_SMS_PROXY_TEMPLATE_CODE` | 上面那封的范本代码（另外送审，网址写死 `https://sxkscreen.com/g/${code}`，只有 `${code}` 是变数）。没设就不寄，代填页只给「复制连结」 | 否 |
| `SERVICE_RELATIONS` | 服务关系（ADR-0020，#118 起，**只在专案 A**）：`1` ＝ 家长「现在由哪个合作单位、哪位推荐人服务」另外记在 `service_relations`（一位家长最多一列，没有＝森心康直属），每次变动记一列 `service_relation_changes`（只增不改）；规则在 `src/serviceRelations/rules.ts`（`decideAttach`：直接挂上／问家长／不动；`canReassign`：全域管理员都可以、单位管理者只在本单位内、推荐人不行）。开着时：后台范围改看服务关系（`src/serviceRelations/scope.ts`：单位管理者看本单位全部、推荐人只看标注给自己的、全域管理员的直属视野＝没有服务关系）；家长从 `?c=<单位>&t=<推荐人>` 登入（前端送 `referrerCode`）、还没有服务关系就挂上（代号不属于该单位或停用＝只带单位；个人治疗师单位的单位连结指向那位推荐人），纪录原因＝连结。已经有服务关系而这次的连结（前端送 `visitLink`）或兑换码指向别人：简讯登入、`/api/training/redeem` 的回应多 `serviceSwitch`，家长端跳「你目前由 X 服务，要换成 Y 吗？」（#120，选「换」打 `/api/service-relation/switch`）。**要同时开 `A_PHONE_IDENTITY` 与 `A_COMPANIES`**，否则起不来；B 设了不生效（启动印一行）。只收 `1`/`true`/`0`/`false`。单位管理者也能代填、用单位层的兑换码（#124，`2026-11-24-unit-redeem-codes.sql`；开关关着时程式不读 `redeem_batches.company_id`）。**要先跑 `2026-11-23-service-relations.sql`** | 否 |
| `TRAINING_PLAN` | 训练计划与居家训练使用权（客户 10/22，#91 起，规格 `docs/specs/client-changes-2026-10-22-3-plan.md`，ADR-0013，**只在专案 A**）：`1` ＝ 线上干预那几支（`isTrainingPath`）只看「有没有一段还没到期的使用权」（`training_passes`，`src/t2/trainingPass.ts`：1／3／6／12 个月＝30／90／180／365 天（2026-11-10 前是 28／84／168），续买接在迄日后面），取代 ADR-0012 的两道闸门；有效使用权也等于 T2 已解锁；`/api/unlocks` 多回 `trainingPass: {active, endsOn, lastEndsOn}`；有 T2 报告、没拿过的家长第一次查附送一个月（只一次）。`PAYWALL_FREE` 开着时居家训练也免费（使用者 2026-10-27：demo 阶段不要求价钱与兑换码）：登入的家长一律当成有一段没有迄日的使用权，不写 `training_passes`、不发附送。**要同时开 `TRAINING_PUSH_V3`**，否则起不来；B 设了不生效。只收 `1`/`true`/`0`/`false`。**要先跑 `2026-10-23-training-passes.sql`** | 否 |
| `TRAINING_PLAN_PRICES_FEN` | 训练计划的价钱（#111，只在 `TRAINING_PLAN` 开着时有作用）：写成 `1:1990,3:2990,6:3990,12:9990`（分），1／3／6 都要、12 可省（省了那张卡「价格待定」）、正整数，认不得起不来（`src/t2/trainingPlanPrices.ts`）。没设＝价格待定、方案卡不能付款、只剩兑换码；设了且微信支付设齐（H5）才开单（`POST /api/payment/create` 带 `scope: 'plan', months`，金额只照这里），结算发一段 `payment` 使用权。**要先跑 `2026-10-24-payments-plan.sql`** | 否 |
| `REVENUE_SPLIT` | 清分（客户 11/03〈清分〉，ADR-0016，**只在专案 A**）：`1` ＝ 每笔订单开单那一刻把对方（合作公司／推荐人／公司旗下治疗师）与比例记进 `payments.split_snapshot`（记不下就 500、不开单）；后台「清分」分页（全域管理员）改比例（预设＋每家公司、每位推荐人，留空＝沿用上一层）、看一段日期每笔各方金额、导出 `.xlsx`（记 `admin_exports`）。只算不出钱（微信分账还没接）。不设或 `0` ＝ 那几支不注册、订单不记快照。B 设了不生效。只收 `1`/`true`/`0`/`false`。**要先跑 `2026-11-07-revenue-split.sql`** | 否 |
| `WECHAT_FEE_BP` | 清分估微信手续费用的费率（万分比，预设 60＝0.6%，暂采；以商户号签约的为准），开单时记在快照上。0–1000 的整数，认不得起不来 | 否 |
| `PROFIT_SHARING` | 微信分账（ADR-0017，`src/profitSharing/`，**只在专案 A**）：`1` ＝ 对方（合作公司／推荐人）在后台「清分 → 微信分账」登记了接收方、微信那边也添加成功的订单，开单时带 `settle_info.profit_sharing`（款项先冻结在商户号）并在 `profit_sharing_orders` 记一列（记不下就不开单）；付款满 `PROFIT_SHARING_DELAY_DAYS` 天（预设 7，0–25，退款期）由后台「执行分账」按钮或定时器（`PROFIT_SHARING_AUTO_MINUTES`，预设 0＝关，10–1440）向微信请求分账，一笔只分一次、剩下的同时解冻。金额照清分快照算，但不超过订单金额 × `PROFIT_SHARING_MAX_BP`（预设 3000＝30%，**要等于商户平台「分账管理比例」**），超过的与没有接收方的记「线下结」。不设或 `0` ＝ 那几支不注册、订单不带分账标记。**要同时开 `REVENUE_SPLIT`**，否则起不来；B 设了不生效。只收 `1`/`true`/`0`/`false`。**要先跑 `2026-11-17-profit-sharing.sql`，商户平台要先开通分账**。⚠️ 没有打过微信的伺服器（分账没有沙箱） | 否 |
| `T2_COUPON` | T1→T2 优惠券（客户 11/03 简报第 21、29 页，规格 `docs/specs/client-changes-2026-11-03.md`〈優惠券〉，**只在专案 A**）：`1` ＝ 后台多「优惠券」分页（全域管理员批量产码，预设半价、折法与金额可调、到期日、作废、看使用状况）；T2 卡与解锁页的价钱下面多「优惠码兑换」（`src/components/T2CouponField.tsx`，读 `GET /api/coupon`，404 就不画）；兑到之后 T2 订单照折后价收。每位家长一张、不绑渠道。免费期（`PAYWALL_FREE`）照样能兑、会记下用掉，但不开单就不影响金额。不设或 `0` ＝ 那几支不注册、价钱照旧。B 设了不生效（启动印一行）。只收 `1`/`true`/`0`/`false`。**要先跑 `2026-11-07-t2-coupons.sql`** | 否 |
| `WECHATPAY_*` | 微信支付（`src/wechatPay.ts` 的 `loadConfig`，名单见 `.env.example`）：APPID、MCHID、SERIAL_NO、PRIVATE_KEY(_PATH)、APIV3_KEY、NOTIFY_URL 必填。回调验签两种：`WECHATPAY_PUBLIC_KEY(_PATH)`＋`WECHATPAY_PUBLIC_KEY_ID` **都不设＝平台证书模式**（正式站，使用者 2026-11-10：商户号不切公钥；伺服器用 APIv3 密钥下载平台证书、12 小时更新、依 `Wechatpay-Serial` 找，`src/wechatPlatformCerts.ts`），两个都设＝公钥模式，设一半起不来付款（列在缺项里） | 否 |
| `WECHAT_MP_APPSECRET` | 在微信里付款（JSAPI，2026-11-08，**只在专案 A**）：服务号的 AppSecret（AppID 用 `WECHATPAY_APPID`）。与 `PUBLIC_BASE_URL`（https 的协定＋网域，要等于服务号的「网页授权域名」）一起设了才开：前端在微信里下单带 `channel: 'jsapi'`，没有 openid 先走一次服务号网页授权（`src/wechatOauth.ts`、`src/utils/wechatPayClient.ts`）；微信外照旧 H5。商户平台要加 JSAPI 支付授权目录 `https://sxkscreen.com/`。不设＝跟以前一样。**要先跑 `2026-11-08-wechat-openids.sql`** | 否 |
| `PAYWALL_FREE` | 免费期间（微信支付还没开通时，使用者 2026-10-06）：`1` ＝ 后端闸门不执行、付费墙**不出现**；`TRAINING_PLAN` 开着时居家训练也不要使用权（2026-10-27）（登入的家长 `/api/unlocks` 拿到 `t2: true`）。与 `PAYWALL_DEMO_OPEN` 的差别只在画面：那一个让付费墙照样出现、附「展示用」的略过键。只收 `1`/`true`/`0`/`false`，认不得的值起不来。**接上微信支付后拿掉** | 否 |
| `LISTEN_HOST` | 伺服器绑在哪个位址（2026-11-10 稽核）：不设＝`0.0.0.0`（照旧，Render 要这个）；正式站 A、B 都在 nginx 后面，设 `127.0.0.1` 外面就连不到 5000／5001。只收 `0.0.0.0`/`127.0.0.1`/`::`/`::1`，认不得起不来 | 否 |
| `CSP_MODE` | Content-Security-Policy（`src/security/csp.ts`）：不设／`off` ＝不送（照旧）；`report` ＝送 Report-Only，违规写进日志（`/api/csp-report`，`[CSP report]` 开头，同一种只记一次）；`enforce` ＝真的挡。**先 report、看过日志再 enforce**。成人筛查的客户单页（`/assess/`、`/psych/`）另送自己的一份：`script-src` 只放行档案里那几段内嵌 script 的 sha256（`clientPageCspDirectives`，2026-12-08），所以 ADHD 也能开 enforce。只收 `off`/`0`/`report`/`enforce` | 否 |
| `RATE_AUTH_MAX` 等 | 登入類端點的限流（2026-12-08 拆開，`server.ts`）：後台登入、索取驗證碼、核對驗證碼、B→A 交接**各算各的**（以前共用一格 30 次，同一條網路上的人互相鎖住）。`RATE_AUTH_MAX`（預設 30／15 分鐘）是每一組的預設；簡訊兩支沒設時是 120；要單獨調設 `RATE_ADMIN_LOGIN_MAX`／`RATE_SMS_REQUEST_MAX`／`RATE_SMS_VERIFY_MAX`。後台登入另外按**信箱**算失敗次數（`RATE_ADMIN_ACCOUNT_MAX`，預設 10／15 分鐘，換 IP 也一樣） | 否 |
| `ALIPAY` | 支付宝付款（使用者 2026-12-22，`src/alipay.ts`，调研 `docs/research/2026-12-22-alipay-international-payment.md`，**只在专案 A**）：`1` 而且下面的 `ALIPAY_*` 设齐 ＝ `/api/unlocks` 多带 `alipay: true`，解锁页与方案页多「付款方式」（微信里不列，只写一句换浏览器）；`POST /api/payment/create` 收 `channel: 'alipay'`，回 `payUrl`（GET 付款网址，15 分钟有效）；付完回 `/?pay_order=<订单号>`，前端 `PayReturnNotice` 问伺服器查单。开新单前先查、关同一样东西的旧单（`src/payments/openOrders.ts`），付了两次就告警。支付宝订单不带微信分账标记。不设 ＝ 画面与下单一行不动。⚠️ 没有对支付宝的伺服器跑过（还没有 APPID），上线前先沙箱、再真钱小额各走一次。只收 `1`/`true`/`0`/`false` | 否 |
| `ALIPAY_APP_ID`、`ALIPAY_SELLER_ID`、`ALIPAY_PRIVATE_KEY(_PATH)`、`ALIPAY_PUBLIC_KEY(_PATH)`、`ALIPAY_NOTIFY_URL` | 支付宝设定，五项都要。设齐就注册通知端点 `POST /api/pay/alipay/notify`、查单与对帐也问支付宝（不看 `ALIPAY`，关掉之后才到的付款还结得了）；缺了只是不开放、启动印缺哪几项。`PUBLIC_KEY` 要的是**支付宝公钥**，填成应用公钥会挡下。**要先跑 `2026-12-22-payments-channel.sql`** | 否 |
| `ALIPAY_GATEWAY`、`ALIPAY_FEE_BP` | 网关只收官方正式（预设）与沙箱两个；清分估支付宝手续费的费率（万分比，预设 60） | 否 |
| `PAY_RECONCILE_MINUTES` | 对帐补结（`src/payments/reconcile.ts`）：不设／`0` ＝关；5–1440 ＝每 N 分钟把开单 5 分钟以上、48 小时以内、还是 pending 的单问微信，付了的走同一个 `settlePayment`（核对金额、挡重复）。只在专案 A、微信支付与资料库都设好时跑 | 否 |
| `ALERT_WEBHOOK_URL` | 出事通知（`src/alerts.ts`）：企业微信群机器人的网址（`https://qyapi.weixin.qq.com/cgi-bin/webhook/send?key=…`，其他网址起不来）。程序要挂、付款金额对不上或结算失败、5 分钟内 5 次以上 5xx 时送；同一种事 10 分钟一次、一小时最多 20 则，不带手机号与孩子资料。不设＝不送 | 否 |

> 上面四项 `ALI_SMS_*` 少任何一项，家长就登不进来 —— 通道会明确回报「尚未开放」，
> 不会退回任何一种「看起来送出去了」的模式。

## 代码规范

- 使用 TypeScript 严格模式
- React 19，不需要 `import React from 'react'`
- Tailwind CSS 4 使用 `@theme` 指令定义设计令牌
- 品牌色系： moss/forest/clay/cream/stone 等自然色调
- 字体：全站只用思源黑体（Noto Sans SC，OFL；2026-09 评审会议为规避版权风险定案）。字档自己放在 `dist/fonts/noto-sans-sc-<版本>/`（`vite.config.ts` 的 `brandFont()`），不走 Google Fonts；伺服器吐的 HTML 与 canvas 用 `src/brandFont.ts` 的 `BRAND_FONT_STACK`，不点名其他字型（`test/brandFont.test.ts`）。升级字型套件要一起改 `BRAND_FONT_VERSION`

## 施工规则（2026-10-07 起，T2 v3）

1. **权威顺序**：客户最新文件 > `docs/specs/t2-v3-*` > v2.1 > v2 > 程式码现况。推翻旧决定的地方写进 `docs/adr/`。
2. **一个 commit 一个最小单元**：只做一件事、`pnpm lint` 与相关测试绿、单独 `git revert` 得回去；不夹带工作区里不相干的修改。
3. **新行为先关着**：改变家长看得到的行为一律包在开关后面（`TRAINING_PUSH_V3`、`T2_RECOMMEND_V3`），预设关；验收完才打开。回退＝关开关，不必 revert。
4. **迁移只加不删**：新表、新栏位只新增；旧栏位、旧表要删另开票、延后做。程式码退回时资料库不必跟着退。
5. **验收点**：每张票照规格的验收清单逐条打勾，`docs/specs/t2-v3-worklog.md` 记「工项 → commit → 验收」；没打完勾不开下一张。每个阶段前后打 tag（`v3-<阶段>-start`／`-done`）。
6. **不确定的不自己猜**：写进 `docs/specs/t2-v3-open-questions.md` 并在规格里标「暂采」，统一问使用者。
7. **不推送、不部署正式站**，除非使用者明讲。

## Agent skills

### Issue tracker

议题追踪在 GitHub Issues（`111707006/SXK`），使用 `gh` CLI 操作。见 `docs/agents/issue-tracker.md`。

### Triage labels

沿用五个标准分诊标签，标签字串与角色同名。见 `docs/agents/triage-labels.md`。

### Domain docs

单一 context：根目录 `CONTEXT.md` 为词汇表，架构决定记于 `docs/adr/`。见 `docs/agents/domain.md`。

/**
 * 產品設定 —— 專案 A 與專案 B 的所有分歧集中在這個檔案。
 *
 * 兩個產品共用同一份程式碼，靠建置時的 `VITE_APP_MODE` 切換：
 *
 *   VITE_APP_MODE=full   → 專案 A：篩查 → 報告 → 深度評估（付費）→ 商城
 *   VITE_APP_MODE=t1only → 專案 B：篩查 → 報告 → 聯繫專家 → 結束
 *   VITE_APP_MODE=adhd   → 成人 ADHD（arscreen.cn）：登入與後台照 B，作答與報告是客戶的單頁 HTML
 *                           （`src/adhd/`，設計 `docs/specs/adhd-product-design.md`）
 *
 * 【維護原則】新增分歧時請加在這裡，不要在元件裡散落 `if (mode === ...)`。
 * 分歧只有一個入口，才不會半年後沒人知道總共有幾處。
 *
 * 後端有對應的開關：`server.ts` 依 `process.env.APP_MODE` 決定是否註冊付費相關路由。
 */

import type { AdminCenterShape } from './admin/companyScope';
import { WORDING_1022 } from './wording1022';

export type ProductMode = 'full' | 't1only' | 'adhd';

/** 篩查報告中，一個維度被標記為需關注時，「下一步」該引導使用者去哪裡 */
export type NextStepAction = 'goto_tier2' | 'contact_expert';

export interface ProductProfile {
  mode: ProductMode;

  /**
   * 品牌字串。
   *
   * 專案 B 交付給合作公司使用，畫面上**不得出現「森心康」**——包含頁首、條款、
   * 頁尾、報告標題，以及後端送給 AI 的提示詞（那一段最容易漏：它不在畫面上，
   * 但會讓生成的報告內文自己寫出品牌名）。
   *
   * ⚠️ 這裡只處理**畫面上的稱呼**。備案主體、資料掌管方、責任承擔方**仍然是
   * 森心康**（見 `與客戶討論的問題.md` 第七項）——條款改用泛稱是產品決定，
   * 不代表法律關係改變。
   */
  brand: {
    /**
     * ⚠️ **系統名是同一個名字，三處必須說同一件事**：`documentTitle`、
     * `headerTitle`、`copyright`。
     *
     * 2026-09-10 之前這三處各自演化成了三個名字 —— 分頁寫「儿童发育评估系统」、
     * 頁首寫「儿童综合发展评估」（少了「系统」）、頁尾寫「儿童神经网络分层评估
     * 系统」。同一個畫面上三個名字，使用者當然會問哪一個才是真的。
     *
     * 現在統一成 **儿少综合发展评估系统**（A 前面加「森心康」）。
     * `test/productNaming.structure.test.ts` 擋住它再次分岔。
     *
     * 不在這個約定裡的兩個：`reportTitle`（那是**報告產生器**的名字，不是系統名）
     * 與 `systemName`（條款內文用的法律全名，動它等於改一份已核可的法律文件）。
     */

    /** 瀏覽器分頁標題。`index.html` 是兩個建置共用的靜態檔，改由執行期設定。 */
    documentTitle: string;
    /** 頁首與登入頁的大標題 */
    headerTitle: string;
    /** 後台（管理中心）頁首、登入框與分頁標題的名字（客戶 2026-12-21：三個系統各自寫明是誰的管理中心） */
    adminCenterName: string;
    /**
     * 系統名的英文（`T1_BILINGUAL` 開著、家長切到 EN 時）：頁首、分頁、頁尾版權都用這一個，
     * 與中文那三處同一個約定 —— 一個名字。B 照舊不帶品牌名。
     */
    headerTitleEn: string;
    /**
     * 歡迎頁裡被強調的品牌詞。`null` 代表不顯示那一段強調
     * ——不是顯示空字串，是整個 `<span>` 不渲染。
     */
    welcomeName: string | null;
    /** AI 報告產生器的標題 */
    reportTitle: string;
    /** 條款內文提到本系統時的全名 */
    systemName: string;
    /** 條款與頁尾裡的責任主體稱呼 */
    legalEntity: string;
    /**
     * 隱私條款第一條「總則」裡，接在「（以下简称"本系统"）」後面的那一段。
     *
     * 客戶 2026-09-04 修訂版的原文是「由森心康品牌运营（以下简称"运营方"），」——
     * 那句話帶著品牌名，B 不能照抄，所以整個子句由這裡決定。
     * B 改成不指名的講法而不是留空：後面整份條款都在說「运营方」，那個詞得先被定義。
     */
    operatorClause: string;
    /**
     * 服務條款第五條「知识产权」裡，解釋權歸屬的主體。
     *
     * 原文寫的是公司全名「森跃诺动健康科技有限公司」。這是**公司**，與 `legalEntity`
     * （畫面上的責任主體稱呼，A 是「森心康（SenXinKang）技术实验室」）不是同一個字串，
     * 所以另立一個欄位而不是共用 —— 硬套過去會讓頁尾的版權列也跟著改掉。
     */
    ipHolder: string;
    /**
     * 英文畫面（`T1_BILINGUAL`）的條款用的四個稱呼，對應上面同名的中文欄位（2026-12-05 使用者：條款要英文）。
     * B 一樣不得出現品牌名（`test/brandIsolation.test.ts` 也擋 `SenXinKang`）。
     */
    en: {
      systemName: string;
      legalEntity: string;
      /** 接在「("this System")」後面；含開頭的空白或逗號，B 與 A 句型不同。 */
      operatorClause: string;
      ipHolder: string;
    };
    /** 頁尾版權列 */
    copyright: string;
    /**
     * 那顆方塊裡放的東西，從哪裡來。
     *
     * - `builtin`：一律用下面的 `logoMark` 字標（專案 A —— 它一家合作公司都沒有）
     * - `company`：家長進站識別碼所屬公司自己設定的 LOGO 圖，取不到才退回字標
     *   （專案 B）
     *
     * 【為什麼要有這個開關，而不是「有設定就用」】
     * 專案 A 的資料庫裡 `companies` 是空的，去問一定拿不到東西 —— 那是一次
     * 每個家長進站都要付的、注定失敗的請求。而且 `/api/company-brand` 只在
     * B 註冊，A 打過去會拿到 404，主控台每次都紅一條，看起來像壞了。
     */
    logoSource: 'builtin' | 'company';
    /**
     * 頁首與登入頁那顆圓形標記裡的字。
     *
     * `logoSource: 'company'` 時它是**退路**：合作公司沒設定 LOGO、圖載不進來、
     * 或家長沒帶進站識別碼進來時，畫的就是這個字。
     *
     * 專案 A 是「森」——森心康的字標。B 不能用它：一個綠底圓形配「森」字
     * 就是這個品牌的標記，名字拿掉了標記還在，等於沒拿掉。
     */
    logoMark: string;
    /**
     * 專家簡歷中提及本品牌的那一個子句（含結尾逗號）。
     *
     * `null` 代表**整段子句不出現**——刻意不是「改寫成別的說法」：那是真實
     * 醫師的資歷，改寫等於捏造，省略只是不提。
     */
    bioClause: string | null;
    /**
     * 後端送給 AI 的提示詞裡用的稱呼（由 `server.ts` 依 `APP_MODE` 各自決定，
     * 這裡列出來只是為了讓兩邊的值看得到彼此，不被前端讀取）。
     */
    promptName: string;
  };

  /**
   * 建置模式標記 —— 說明當前是哪一個產品。
   *
   * ⚠️ **2026-09-10 起不再顯示在畫面上。** 它是開發與驗收要的訊號，對家長沒有
   * 意義，而 B 交付給合作公司，掛一個看不懂的內部標籤只會招來「T1 是什麼」。
   * 現在渲染成一個 `hidden` 的節點（見 `App.tsx` 的說明）—— 版面上沒有它，
   * 但「這份產物是 A 還是 B」仍然 grep 得到，那是每次部署最後一道檢查。
   *
   * `className` 因此暫時沒有呼叫端。留著不刪：要把徽章調回可見只是拿掉 `hidden`，
   * 而重新配一次色不是零成本的事。
   */
  buildBadge: {
    /** 徽章上的字，越短越好 */
    label: string;
    /** 滑鼠停留時的完整說明 */
    title: string;
    /** 徽章的 Tailwind 樣式（底色 / 文字色 / 框線） */
    className: string;
  };

  /** 篩查完成後的引導 */
  nextStep: {
    /**
     * 報告中每個維度旁的行動標籤，依嚴重度分成兩個。
     *
     * 拆成兩個是因為專案 B 的標籤依等級各說一句（紅＝優先安排專業諮詢、
     * 橘黃＝進一步了解），一個字串無法同時扮演兩級。專案 A 的標籤是「去哪裡」
     * 而不是「多嚴重」，兩級填同一個值即可 —— 不必為了對稱硬掰出兩種說法。
     *
     * High：關注分 ≥ 5 / 狀態 `delay`（紅）
     * Medium：關注分 3–4 / 狀態 `borderline`（橘黃）
     *
     * ⚠️ 用字受《家长报告用语对照表》約束（`src/utils/statusWording.ts` 開頭有
     * 說明）：「警告／风险／迟缓／落后／尽快／立即」這一類不得出現，
     * `test/parentWording.structure.test.ts` 會擋。2026-09-11 之前 B 這兩格寫的是
     * 「高度警告／中度警告」—— 家長看到紅字配「警告」，第一反應是「孩子有病」。
     */
    actionLabelHigh: string;
    actionLabelMedium: string;
    /** 有維度亮紅燈時，報告頂部的警示句 */
    alertText: string;
    /** 圖例：黃燈（需留意）的行動提示 */
    legendAttentionHint: string;
    /** 圖例：紅燈（需關注）的行動提示 */
    legendConcernHint: string;
    /** 篩查完成頁主要按鈕的文案 */
    finishButtonLabel: string;
    /** 篩查結論頁：有維度需留意時的引導句 */
    screeningResultWithFindings: string;
    /** 篩查結論頁：全部正常時的引導句 */
    screeningResultAllClear: string;
    /** 點擊維度卡片後的去向 */
    action: NextStepAction;
  };

  /** 評估面板（dashboard）上的文案 */
  dashboard: {
    /** 使用說明的第二步 */
    stepTwoHint: string;
    /** 第二步是否掛 VIP 徽章 */
    stepTwoIsPaid: boolean;
    /** T1 入口卡片的說明段落 */
    screeningIntro: string;
    /** 九維卡片區的說明（T1 完成後） */
    gridHintCompleted: string;
    /** 維度卡片上的子標籤；`null` 代表不顯示 */
    dimensionCardSubLabel: string | null;
    /**
     * 維度卡片底部的點擊提示（該維度尚無 T1 紀錄時顯示）。
     *
     * ⚠️ **不得寫成「聯繫專家」那一類的字**（issue #18 / p.9）。這張卡片點下去
     * 到的是報告，聯繫專家是報告裡的下一步 —— 把終點寫在起點上，家長點一次
     * 發現不是那件事，就不會再點第二次。文案要說**這一下會發生什麼**。
     */
    dimensionCardHint: string;
    /** 維度卡片右下角的行動提示（該維度亮黃燈或紅燈時顯示）。同上，說去向不說終點。 */
    dimensionCardCta: string;
  };

  /**
   * 專家預約送出後的「轉接真人」資訊。
   *
   * 兩個產品目前填的是同一組值，但仍放在這裡而非寫死在元件裡 ——
   * B 是交付給合作公司的，他們很可能要換成自己的客服帳號，屆時改這裡一處即可。
   */
  expertBooking: {
    /** 客服微信號；`null` 代表不顯示微信號那一行（企業微信客服即是如此，只掃碼） */
    wechatId: string | null;
    /** 客服二維碼圖片路徑（放在 `public/`）；`null` 代表只顯示微信號 */
    wechatQrSrc: string | null;
    // 兩個都是 null 時，整個轉接區塊不顯示。
    /**
     * 報告頁的專家名單從哪裡來。
     *
     * - `builtin`：寫死在 `AnalysisReport.tsx` 的三位森心康醫師（專案 A）
     * - `company`：家長所屬合作公司的專家，執行期向 `/api/specialists` 取得（專案 B）
     *
     * 兩者不能共存：若 B 在「該公司還沒設定專家」時退回內建名單，家長會看到
     * 三位森心康醫師的姓名與照片 —— 那既是別人的品牌，也是家長預約不到的人。
     */
    specialistSource: 'builtin' | 'company';
  };

  /**
   * 管理中心的形狀 —— 這個產品**有沒有**合作公司這回事（issue #19）。
   *
   * 專案 B 交付給多家合作公司，全域管理員切換視野、維護公司名冊、看跨公司彙總。
   * 專案 A 一家合作公司都沒有：它的家長全部未歸屬，也就是森心康直屬。於是
   * 「合作公司」「跨公司彙總」「本機構設定」三個分頁永遠是空的，而登入後還得
   * 先選一家不存在的公司才看得到人。
   *
   * ⚠️ 伺服器端有**對應的一份**，由 `APP_MODE` 決定（見 `server.ts`）——
   * 那邊決定路由掛不掛載，這邊決定畫面畫不畫。兩份必須說同一件事：畫面藏了
   * 分頁而路由還在，是功能還在只是找不到；反過來則是一顆按下去 404 的按鈕。
   *
   * 型別借用伺服器端的定義（`admin/companyScope.ts`），只是型別，編譯後不留
   * 任何東西 —— 但兩邊寫成同一個型別，欄位改名時兩邊會一起紅。
   */
  adminCenter: AdminCenterShape;

  features: {
    /** 深度評估（T2/T3） */
    tier2And3: boolean;
    /** 付費解鎖牆 */
    paywall: boolean;
    /** 穿戴裝置商城 */
    mall: boolean;
    /**
     * B→A 交接（ADR-0009）這個產品站在哪一邊：B 發出（報告頁那張卡）、A 接收（`/handoff` 落地）。
     * 開不開由伺服器的 `HANDOFF_SECRET` 決定，這裡只決定畫面上掛哪一半。
     */
    handoff: 'send' | 'receive';
    /**
     * 新版首頁（客戶 10/17 第 4 項，issue #72）：banner＋三張卡、導覽列最前面的「首页」。只有 A 有；
     * 開不開由伺服器的 `HOME_V2` 決定（`GET /api/home/config`），B 連問都不問。
     */
    home: boolean;
    /**
     * Ledo 版家長端（使用者 2026-10-21：A 換、B 先不動，以後可能也換）。**建置期**決定，不問伺服器 ——
     * 進站第一格就是對的樣子，不會先閃一下舊版。A 預設開、B 預設關；`VITE_UI_LEDO=1`／`0` 可以蓋過
     * （B 要換＝帶 `1` 重建 B）。只換畫法：資料、文字、判定與舊版同一份。後台不吃這個開關。
     */
    ledo: boolean;
    /**
     * 客戶 10/22 修改（規格 `docs/specs/client-changes-2026-10-22-1-ui.md`，issue #78）：**建置期**開關
     * `VITE_UI_1022`，只在專案 A、預設關、只有明講 `1` 才開。開著時品牌改「家庭评估与训练平台」、
     * 家長端的字從 `src/wording1022.ts` 取。B 的建置不讀它（永遠 false）。後台不吃這個開關。
     */
    ui1022: boolean;
    /**
     * 電腦版側欄工作台（使用者 2026-11-10 選原型 desktop-v2 的版型 A）：**建置期**開關 `VITE_DESKTOP_LAYOUT`，
     * 只在專案 A、預設關、只有明講 `1` 才開。開著時視窗 ≥ 1024px 改畫側欄外框（`src/desktop/`）；
     * 1024px 以下一行不動。只換版面，內容與手機同一份。B 的建置不讀它（永遠 false）。後台不吃這個開關。
     */
    desktopLayout: boolean;
    /**
     * 後台「后台帐号」分頁併進「合作单位」：**建置期**開關 `VITE_ADMIN_UNITS_MERGED`，只在專案 A、預設關、只有明講 `1` 才開。
     * 還要伺服器開了合作單位（`unitsEnabled(shape)`）才換畫面（`src/admin/adminView.ts` 的 `unitsMergedView`）。
     * B 的建置不讀它（永遠 false）。家長端不吃這個開關。
     */
    adminUnitsMerged: boolean;
    /**
     * 新版後台（docs/specs/admin-redesign-2026-12-25.md）：**建置期**開關 `VITE_ADMIN_V2`，預設關、只有明講 `1` 才開。
     * 三個系統都適用（外框同一套，入口照各自有的分頁）。家長端不吃這個開關。
     */
    adminV2: boolean;
  };
}

/** 1022 開著時專案 A 的品牌（A 的 profile 用）。 */
const UI_1022_A = import.meta.env.VITE_UI_1022 === '1';
/**
 * 專案 B 也吃 1022 的版面（使用者 2026-11-19：給合作公司的 T1 一起更新）。同一個建置期開關 `VITE_UI_1022`；
 * 名字**不換**，照舊「儿少综合发展评估系统」（同日使用者：名字改回去，其他維持）。A 的文案（T2、训练、價錢）由各處的 `tier2And3` 擋。
 */
const UI_1022_B = import.meta.env.VITE_UI_1022 === '1';

const PROFILES: Record<ProductMode, ProductProfile> = {
  full: {
    mode: 'full',
    brand: {
      // 系統名三處（documentTitle、headerTitle、copyright）在 1022 開著時一起換成平台名稱。
      documentTitle: UI_1022_A ? WORDING_1022.documentTitle : '森心康 - 儿少综合发展评估系统',
      headerTitle: UI_1022_A ? WORDING_1022.platformName : '森心康儿少综合发展评估系统',
      adminCenterName: UI_1022_A ? `${WORDING_1022.platformName}管理中心` : '森心康管理中心',
      headerTitleEn: UI_1022_A ? 'Family Assessment & Training Platform' : 'SenXinKang Child Development Assessment System',
      welcomeName: UI_1022_A ? WORDING_1022.platformName : '森心康',
      reportTitle: '森心康 AI 神经网络分层评估报告生成器',
      systemName: '森心康（SenXinKang）儿童数字测听与康复分层评估系统',
      legalEntity: '森心康（SenXinKang）技术实验室',
      // 兩句都照抄客戶 2026-09-04 修訂版的原文。
      operatorClause: '由森心康品牌运营（以下简称“运营方”），',
      ipHolder: '森跃诺动健康科技有限公司',
      // 英文條款：公司沒有給英文登記名，照中文全名寫（待客戶確認）。
      en: {
        systemName: 'SenXinKang Children\'s Digital Hearing Testing and Rehabilitation Tiered Assessment System',
        legalEntity: 'SenXinKang Technology Lab',
        operatorClause: ', operated by the SenXinKang brand (the "Operator"),',
        ipHolder: '森跃诺动健康科技有限公司',
      },
      copyright: UI_1022_A ? WORDING_1022.copyright : '© 2026 森心康儿少综合发展评估系统',
      // A 一家合作公司都沒有，沒有人可以問。
      logoSource: 'builtin',
      logoMark: '森',
      bioClause: '森心康儿童康复品牌康复质量管理部负责人，',
      promptName: '森心康',
    },
    buildBadge: {
      label: '完整版',
      title: UI_1022_A ? '当前为完整版（项目 A）：包含深度评估、付费解锁与居家训练。' : '当前为完整版（项目 A）：包含 T2/T3 深度评估、付费解锁与穿戴设备商城。',
      // 低調的品牌色 —— 專案 A 是常態，徽章只需可辨識，不必搶眼。
      className: 'bg-brand-sage/40 text-brand-forest border-brand-stone/50',
    },
    nextStep: {
      // 1022：「第二层评估」一律改叫「深度评估」（issue #80）。
      actionLabelHigh: UI_1022_A ? WORDING_1022.nextStep.actionLabel : '第二层评估',
      actionLabelMedium: UI_1022_A ? WORDING_1022.nextStep.actionLabel : '第二层评估',
      alertText: UI_1022_A ? WORDING_1022.nextStep.alertText : '建议近期进入第二层「量表评估中心」。',
      legendAttentionHint: UI_1022_A ? WORDING_1022.nextStep.legendAttentionHint : '进入第二层评估',
      legendConcernHint: UI_1022_A ? WORDING_1022.nextStep.legendConcernHint : '建议进入第二层评估',
      // 1022 開著時這一頁不畫（交卷直接生成報告，#79），仍換掉 T3 與腦神經的字，免得哪天又接回來。
      finishButtonLabel: UI_1022_A ? WORDING_1022.buttons.generateReport : '一键对接 AI 判读并启动 T2/T3 深度专项评估',
      screeningResultWithFindings: UI_1022_A ? WORDING_1022.nextStep.screeningResultWithFindings : '为了更清楚了解孩子在大脑突触环路与功能上的发展状况并建立成长引导方案，建议方便时进入相应维度的 T2 能力评估层 与 T3 专项深入评估。',
      screeningResultAllClear: UI_1022_A ? WORDING_1022.nextStep.screeningResultAllClear : '各维度发展稳定。如需作为成长记录归档并获得脑神经网络的高清动力学分析图谱，您亦可点击下方一键对接 AI 判读建档并视情探索 T2/T3 检测。',
      action: 'goto_tier2',
    },
    // 1022（issue #85）：拿掉「点击亮的黄色／红色维度卡片…」那一句與「T2 自评量表 + T3 专项上传」，按鈕叫「深度评估」。
    dashboard: {
      stepTwoHint: UI_1022_A ? '' : '点击高亮的黄色 / 红色维度卡片，进入 T2、T3 深度测评',
      stepTwoIsPaid: true,
      screeningIntro: UI_1022_A ? WORDING_1022.dashboard.screeningIntro : 'T1 评估 36 题依据 HELP、儿童发展学、神经科学、语言科学综合而来。完成基本评估后，系统方能根据得分高低，自动解锁并推荐您进行 T2 言语/感统专项问卷与 T3 互动实测。',
      gridHintCompleted: UI_1022_A ? WORDING_1022.dashboard.gridHintCompleted : '以下为 9 维 T1 评估结果。点击标有黄色/红色标记的维度卡片，直接推进 T2 问卷 与 T3 专项检测！',
      dimensionCardSubLabel: UI_1022_A ? null : 'T2 自评量表 + T3 专项上传',
      dimensionCardHint: UI_1022_A ? WORDING_1022.dashboard.dimensionCardHint : '点击进入本维度测定',
      // 2026-09-11 起不再寫「立即」—— 對照表把「立即／马上」列為要改的字（去除緊迫壓迫感）。
      dimensionCardCta: UI_1022_A ? WORDING_1022.buttons.deepAssess : '进入深测',
    },
    // 轉接真人走企業微信二維碼。不列微信號 —— 企業微信客服掃碼即進，
    // 手打帳號那條路在企業微信上並不通，寫出來只會讓家長白試一次。
    expertBooking: {
      wechatId: null,
      wechatQrSrc: '/kefu-qr.jpg',
      specialistSource: 'builtin',
    },
    // 森心康自己的產品，沒有合作公司 —— 家長全部未歸屬（即直屬）。
    adminCenter: { multiCompany: false },
    features: {
      tier2And3: true,
      paywall: true,
      // 1022（issue #85）：商城預設藏起來（導覽列、個人中心的訂單、商城頁、報告底下的相关产品），
      // 建置期 `VITE_MALL_OPEN=1` 才出現。1022 關著照舊開。
      mall: UI_1022_A ? import.meta.env.VITE_MALL_OPEN === '1' : true,
      handoff: 'receive',
      home: true,
      ledo: import.meta.env.VITE_UI_LEDO !== '0',
      ui1022: UI_1022_A,
      desktopLayout: import.meta.env.VITE_DESKTOP_LAYOUT === '1',
      adminUnitsMerged: import.meta.env.VITE_ADMIN_UNITS_MERGED === '1',
      adminV2: import.meta.env.VITE_ADMIN_V2 === '1',
    },
  },

  t1only: {
    mode: 't1only',
    // 中性命名，不提任何品牌 —— 交付給合作公司使用，畫面上不出現森心康。
    // 也刻意不寫成對方公司的名字：那樣每換一個合作對象就要改一次程式碼，
    // 而且備案與資料掌管方仍是森心康，掛對方的名字反而與事實不符。
    brand: {
      // 1022 開著也不換成 A 的平台名稱（2026-11-19 使用者：名字改回去）。
      documentTitle: '儿少综合发展评估系统',
      headerTitle: '儿少综合发展评估系统',
      adminCenterName: '儿少综合发展评估系统管理中心',
      headerTitleEn: 'Child Development Assessment System',
      welcomeName: null,
      reportTitle: 'AI 神经网络分层评估报告生成器',
      systemName: '本儿童数字测听与康复分层评估系统',
      legalEntity: '本系统运营方',
      // 原文的「由森心康品牌运营」與「森跃诺动健康科技有限公司」都不能出現在 B 的
      // 畫面上。改成不指名的講法 —— 條款後面整份都在說「运营方」，得先把它定義出來。
      operatorClause: '及其运营方（以下简称“运营方”）',
      ipHolder: '本系统运营方',
      en: {
        systemName: 'This Children\'s Digital Hearing Testing and Rehabilitation Tiered Assessment System',
        legalEntity: 'the operator of this System',
        operatorClause: ' and its operator (the "Operator")',
        ipHolder: 'the operator of this System',
      },
      copyright: '© 2026 儿少综合发展评估系统',
      // 各合作公司可在「本機構設定」掛自己的 LOGO；沒設定就用下面那個字標。
      logoSource: 'company',
      // 沒有合作公司 LOGO 時整顆方塊透明、不寫字（使用者 2026-12-04，同成人平台；原本是「评」）。
      logoMark: '',
      bioClause: null,
      promptName: '本系统',
    },
    buildBadge: {
      label: 'T1 版',
      title: '当前为 T1 版（项目 B）：仅提供 T1 筛查与 AI 发展报告，不含深度评估、付费解锁与商城。',
      // 高對比的琥珀色 —— 專案 B 交付給合作公司，誤認的代價最高，要一眼看到。
      className: 'bg-amber-400 text-brand-forest border-amber-500',
    },
    nextStep: {
      // 對照表「落地建議」逐字指定的三級標示：红→建议优先安排专业咨询、橙→建议进一步了解。
      // 與 `statusWording.ts` 的 `tag` 是同一組字，這裡寫成字面量是為了讓 B 的 profile
      // 一眼看得到家長實際讀到什麼。
      actionLabelHigh: '建议优先安排专业咨询',
      actionLabelMedium: '建议进一步了解',
      alertText: '建议近期联系专家进行一对一说明。',
      // 圖例就在九維卡片正下方，跟卡片右下角的行動標籤是同一組語彙 ——
      // 兩處必須說同一句話，否則同一頁兩套講法。
      legendAttentionHint: '建议进一步了解',
      legendConcernHint: '建议优先安排专业咨询',
      finishButtonLabel: '一键生成 AI 发展报告',
      screeningResultWithFindings: '为了更清楚了解孩子在这些维度上的发展状况，建议生成完整 AI 发展报告，并就标记的维度联系专家进行一对一说明。',
      screeningResultAllClear: '各维度发展稳定。如需作为成长记录归档并获得脑神经网络的高清动力学分析图谱，可点击下方生成完整 AI 发展报告。',
      action: 'contact_expert',
    },
    dashboard: {
      stepTwoHint: '查看 AI 发展报告，如有需要留意的维度，可联系专家一对一说明',
      stepTwoIsPaid: false,
      screeningIntro: '综合评估 36 题依据 HELP、儿童发展学、神经科学、语言科学综合而来，完成答题后生成 AI 发展报告，涵盖 9 个维度发展情况分析与建议。',
      gridHintCompleted: '以下为 9 维评估结果。点击上方「生成全维 AI 深度评估报告」查看完整解读与专家咨询方向。',
      dimensionCardSubLabel: null,
      // 「联系专家」在 issue #18 / p.9 被拿掉：這張卡片點下去到的是 AI 發展報告，
      // 專家諮詢是報告裡的下一步。改成說出這一下真正會發生的事。
      dimensionCardHint: '点击查看该维度说明',
      dimensionCardCta: '查看说明',
    },
    // 同專案 A：企業微信二維碼，不列微信號。
    // B 交付給合作公司後，可能要換成對方的客服二維碼。
    expertBooking: {
      wechatId: null,
      wechatQrSrc: '/kefu-qr.jpg',
      // 各公司自備專家，名單是資料不是常數。見 docs/adr/0001。
      specialistSource: 'company',
    },
    // 交付給多家合作公司，見 docs/adr/0001。
    adminCenter: { multiCompany: true },
    features: {
      tier2And3: false,
      paywall: false,
      mall: false,
      handoff: 'send',
      home: false,
      ledo: import.meta.env.VITE_UI_LEDO === '1',
      // 2026-11-19 起 B 也照建置期開關（原本寫死 false）：版面、預約改二維碼、電腦版外框。
      ui1022: UI_1022_B,
      desktopLayout: import.meta.env.VITE_DESKTOP_LAYOUT === '1',
      // B 不讀（合作公司照舊兩個分頁）。
      adminUnitsMerged: false,
      adminV2: import.meta.env.VITE_ADMIN_V2 === '1',
    },
  },

  /**
   * 成人 ADHD（2026-11-23，`docs/specs/adhd-product-design.md`）。家長端只有登入外殼（`src/adhd/AdhdShell.tsx`），
   * 作答與報告是客戶的 HTML（`/assess/`），所以 `nextStep`／`dashboard` 這兩組用不到，照 B 的填（型別要）。
   * 品牌：客戶頁面自己寫「禾新」，外殼暫採中性名稱（設計第 8 節 Q1），營運主體照 B 的不指名講法。
   */
  adhd: {
    mode: 'adhd',
    brand: {
      documentTitle: '成人 ADHD 筛查',
      headerTitle: '成人 ADHD 筛查',
      adminCenterName: 'ADHD与情绪筛查管理中心',
      // 成人平台沒有英文畫面（T1_BILINGUAL 只在兒童 T1）；型別要，照 B 的不指名講法填。
      headerTitleEn: 'Adult ADHD Screening',
      welcomeName: null,
      reportTitle: '成人 ADHD 筛查结果',
      systemName: '本成人 ADHD 筛查系统',
      legalEntity: '本系统运营方',
      operatorClause: '及其运营方（以下简称“运营方”）',
      ipHolder: '本系统运营方',
      en: {
        systemName: 'This Adult ADHD Screening System',
        legalEntity: 'the operator of this System',
        operatorClause: ' and its operator (the "Operator")',
        ipHolder: 'the operator of this System',
      },
      copyright: '© 2026 成人 ADHD 筛查',
      logoSource: 'company',
      // 成人平台：沒有合作單位 LOGO 時整顆方塊透明、不寫字（使用者 2026-12-03，`BrandMark` 的 `box`）。
      logoMark: '',
      bioClause: null,
      promptName: '本系统',
    },
    buildBadge: {
      label: 'ADHD 版',
      title: '当前为成人 ADHD 版：手机登录、作答与报告（客户页面）、后台受评者列表。',
      className: 'bg-sky-400 text-brand-forest border-sky-500',
    },
    nextStep: {
      actionLabelHigh: '建议优先安排专业咨询',
      actionLabelMedium: '建议进一步了解',
      alertText: '建议近期联系专家进行一对一说明。',
      legendAttentionHint: '建议进一步了解',
      legendConcernHint: '建议优先安排专业咨询',
      finishButtonLabel: '查看结果',
      screeningResultWithFindings: '',
      screeningResultAllClear: '',
      action: 'contact_expert',
    },
    dashboard: {
      stepTwoHint: '',
      stepTwoIsPaid: false,
      screeningIntro: '',
      gridHintCompleted: '',
      dimensionCardSubLabel: null,
      dimensionCardHint: '',
      dimensionCardCta: '',
    },
    expertBooking: {
      wechatId: null,
      // 「添加医助」二維碼（使用者 2026-12-13：同 T1 那一張）；後台「合作公司」分頁可以換。
      wechatQrSrc: '/kefu-qr.jpg',
      specialistSource: 'company',
    },
    // 合作單位 `?c=` 照 B（ADR-0001）；分頁只留受評者列表與合作單位那一套。
    adminCenter: { multiCompany: true, adhd: true },
    features: {
      tier2And3: false,
      paywall: false,
      mall: false,
      handoff: 'send',
      home: false,
      ledo: false,
      ui1022: false,
      desktopLayout: false,
      adminUnitsMerged: false,
      adminV2: import.meta.env.VITE_ADMIN_V2 === '1',
    },
  },
};

/**
 * 解析建置模式。**刻意 fail-closed**：認不得的值直接讓建置失敗，而不是退回 'full'。
 *
 * 退回 'full' 是危險的方向 —— `VITE_APP_MODE=t1_only` 這種打字錯誤會靜靜建出
 * 含付費牆與商城的完整版，然後交到合作公司手上，過程中沒有任何訊號。
 * 未設定變數則視為 'full'（本機開發與專案 A 的預設）。
 */
function resolveMode(raw: string | undefined): ProductMode {
  if (raw === undefined || raw === '') return 'full';
  if (raw === 'full' || raw === 't1only' || raw === 'adhd') return raw;
  throw new Error(
    `VITE_APP_MODE 的值無法辨識: ${JSON.stringify(raw)}。只接受 'full'（專案 A）、't1only'（專案 B）或 'adhd'（成人 ADHD）。`
  );
}

/** 仍然執行，仍然 fail-closed —— 打錯字的建置照樣起不來。 */
const MODE: ProductMode = resolveMode(import.meta.env.VITE_APP_MODE);

/**
 * 當前建置產物所屬的產品設定。
 *
 * 這裡刻意**不寫成 `PROFILES[MODE]`**：那是執行期的查表，Rollup 無法證明另一個
 * profile 用不到，於是兩份都會被打包進去 —— 專案 B 的產出物裡就會出現專案 A 的
 * 品牌字串（「森心康 - 儿童发育评估系统」等等）。B 是交付給合作公司的，
 * 檢視原始碼就看得到，這不可接受。
 *
 * 改成比對建置期常數之後，`import.meta.env.VITE_APP_MODE` 會在建置時被替換成
 * 字面值，Rollup 能判定其中一個分支是死碼並整個移除。
 * `test/brandIsolation.test.ts` 會擋住這一點被改回去。
 */
export const PRODUCT: ProductProfile =
  import.meta.env.VITE_APP_MODE === 't1only'
    ? PROFILES.t1only
    : import.meta.env.VITE_APP_MODE === 'adhd'
      ? PROFILES.adhd
      : PROFILES.full;

/**
 * 建置期常數與執行期解析出來的模式必須一致 —— 上面那行若被改錯
 * （例如比對成 `'t1_only'`），這裡會當場炸掉，而不是交出一份對錯參半的建置。
 *
 * ⚠️ **誠實的但書**：在正式建置中 Rollup 能把兩邊都摺疊成同一個字面值，
 * 於是整段判斷連同 `resolveMode()` 的錯誤訊息都會被移除（實測：產出物裡
 * 一個字都不剩）。所以**真正擋住打錯字的是 `vite.config.ts` 的
 * `assertValidAppMode()`**，它在建置開始前就跑，實測 `VITE_APP_MODE=t1_only`
 * 會讓建置 exit 1。這裡留著是為了本機開發與測試環境，不是最後一道防線。
 */
if (PRODUCT.mode !== MODE) {
  throw new Error(
    `產品設定與 VITE_APP_MODE 不一致：PRODUCT.mode=${PRODUCT.mode}，resolveMode()=${MODE}。`
  );
}

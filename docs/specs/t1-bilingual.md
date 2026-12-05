# T1 中英雙語（`T1_BILINGUAL`）

使用者 2026-12-03：T1 兒少綜合發展評估做成雙語，上面一個切換鈕，整體中文／英文。範圍「作答加報告全做」。
英文題目取自客戶給的英文版 Mac App（`SenXinKang Family.zip` 裡的 `t1.js`），180 題的題號與九個方面跟我們一一對得上。

## 開關

- 伺服器開關 `T1_BILINGUAL`（`1`/`true`/`0`/`false`，認不得起不來）。**要同時開 `T1_REPORT_REAL`**：英文報告只有新版的寫法。A、B 都適用。
- 前端從 `GET /api/report-config` 的 `bilingual` 讀（同 `T1_NO_WEEKLY_PLAN`，一進站就問）。**關著＝一律中文**，切換鈕不出現，就算這支手機上存過 `en`。回退＝關開關。

## 語言存在哪裡

- 家長選的語言存在這支手機（`localStorage` 的 `sxk.lang`），不進帳號、不進伺服器。`src/i18n/lang.ts`。
- 存下來的資料一律照舊是中文：成績的 `dimensionName`、作答值、後台、匯出、T2 推薦都不受影響。畫面依 `dimensionId`／題號換字（`src/i18n/t1En.ts`）。
- 報告是生成那一刻的語言：畫面是英文時 `POST /api/report` 帶 `lang: 'en'`，伺服器走 `src/t1report/en.ts`（英文提示、英文驗證器、不過退英文模板），快照帶 `lang: 'en'`。
- **報告頁的版面字跟著報告走，不跟切換鈕**（`reportLangOf`）：一份報告從頭到尾同一種語言；後台、列印、掃碼頁看到的跟家長當時一樣。畫面語言與報告不同時，報告頁上方一行說明（`#report-lang-notice`）。

## 翻了哪些

家長端正式站在用的那一條路（Ledo＋1022＋電腦版）：登入頁、孩子資料表、出生日期、首頁儀表板、T1 作答（題目、選項、年齡段、按鈕）、報告庫、報告頁（標題、免責句、結論、作答的樣子、雷達圖、九大能力關聯圖、歷次對照、接下来怎么做）、導覽列、頁尾、切換鈕本身。

服務條款與隱私條款本文（使用者 2026-12-05：條款要英文）：內建的兩份有英文譯本（`src/legal/EnglishTerms.tsx`，我們照中文逐段譯，
品牌名走 `PRODUCT.brand.en`），上面一行「譯本供參考，與中文不一致以中文為準」；落款的日期與責任主體也換英文。
後台存過的條款（`LEGAL_DOCS`，只在 A）沒有譯本，英文畫面照畫中文、上面一行「只有中文」。護欄 `test/legalTermsEn.test.ts`。

**沒翻**（暫採，切到 EN 仍是中文）：
- 只有 A 才有的頁面：T2、線上干預、商城、首頁、線下服務點、優惠券、付款。
- 非 Ledo 的舊版畫面（正式站不走）。
- 伺服器回的錯誤訊息（`data.error`）。
- 英文報告不出「相关产品」（商城只有中文）。

## 英文用字

照《家长报告用语对照表》同一套原則對著中文寫（`STATUS_WORDING_EN`、`EN_BANNED_PATTERNS`）：不出現 diagnosis、disorder、delay、autism、ADHD、abnormal、risk、percentile 之類；紅黃綠三級是 On track／A little support／More support。驗證器另擋中文字（孩子的名字除外）、預測要接「(general experience; every child progresses differently)」、結論三句、紅燈要點名。

## 待問（暫採）

1. 英文題目的譯者與審稿：取自客戶的 Mac App，不知道是誰譯的、有沒有人審過。報告與介面的英文是我們照中文寫的，**都要客戶找人看過**。
2. A、B 要不要都開：程式碼兩邊都能開，預設都關。
3. ~~條款要不要英文版~~ → 2026-12-05 使用者：要。英文是我們譯的，**要客戶（法務）看過**；「森跃诺动健康科技有限公司」沒有英文登記名，照中文寫；
   要不要讓英文版本身具法律效力（現在寫「以中文為準」）也待客戶定。
4. 要不要把 A 才有的頁面（T2、線上干預）也翻：工作量比 T1 大得多（題庫、活動手冊都是客戶的中文原文）。

## 護欄

`test/t1Bilingual.test.ts`（題目對得上、英文模板每個年齡段×作答都過驗證器、驗證器擋得住、快照 `lang` 收乾淨後還在、開關值）、`test/reportConfig.http.test.ts`、`test/t1ReportView.structure.test.ts`。

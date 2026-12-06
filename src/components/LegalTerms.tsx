/**
 * 服務及免責條款、隱私保護條款 —— **全站唯一的一份**。
 *
 * 【為什麼要有這個檔案】
 * 這兩份法律文字原本寫死在兩個地方：`App.tsx` 的兩個頁尾彈窗（完整版），以及
 * `AuthScreen.tsx` 登入頁勾選同意時的合併彈窗（精簡版，免責只有 4 節、隱私 6 節）。
 * 兩份各自演化，到 2026-09 已經對不起來。
 *
 * 那個結構讓「所有頁面的條款都換成最新版」這件事在物理上做不到 —— 改一處不會
 * 動到另一處，而且畫面上看不出哪一邊是舊的。使用者在登入頁勾的「已審閱並同意」
 * 同意的是哪一份，也就沒有答案。所以條款收斂成這一個檔案，兩處都渲染它。
 *
 * 【⚠️ 品牌名不准寫死在這裡】
 * 專案 B 交付給合作公司使用，畫面上**不得出現「森心康」**，條款也算在內
 * （見 `productConfig.ts` 的 `brand` 說明）。新版條款原文裡有兩個品牌名 ——
 * 「森心康」（隱私第一條的運營方）與「森跃诺动健康科技有限公司」（服務條款
 * 第五條的解釋權歸屬）—— 兩個都必須走 `PRODUCT.brand.*`，不可以直接打在
 * 這個檔案裡。`test/brandIsolation.test.ts` 擋住這件事。
 *
 * ⚠️ 條款改用泛稱只是**畫面上的稱呼**。備案主體、資料掌管方、責任承擔方仍然
 * 是森心康 —— 產品決定，不代表法律關係改變。
 *
 * 【內容來源】
 * 客戶 2026-09-04 修訂版兩份 .docx，逐句照抄。**不要順手改寫**：這是法律文件，
 * 語句是對方核可過的，通順與否不是這裡的判準。要改內容請回頭改那兩份文件。
 */

import { FileText, ShieldCheck } from 'lucide-react';
import { PRODUCT } from '../productConfig';
import LegalMarkdownView from '../legal/LegalMarkdownView';
import { useLegalDocs } from '../legal/legalClient';
import { adhdLegalMarkdown } from '../legal/adhdMarkdown';
import { latestLegalDate, type LegalDocKey } from '../legal/shape';
import { PrivacyTermsEn, ServiceTermsEn } from '../legal/EnglishTerms';
import { useLang, trFor } from '../i18n/lang';

/** 兩份條款共同的最後修訂日。改條款內容時記得一起改。 */
export const LEGAL_LAST_UPDATED = '2026年9月4日';
/** 同一天的英文寫法（英文畫面的落款）。 */
export const LEGAL_LAST_UPDATED_EN = 'September 4, 2026';

/** 段落標題。兩個呼叫端的層級不同（頁尾彈窗是 h3，登入頁彈窗在 h3 底下），統一用這個。 */
function Heading({ children }: { children: React.ReactNode }) {
  return <h4 className="font-black text-brand-forest text-sm mb-2 mt-4 first:mt-0">{children}</h4>;
}

function Bullets({ items }: { items: React.ReactNode[] }) {
  return (
    <ul className="list-disc pl-5 mt-1 space-y-1">
      {items.map((item, i) => (
        <li key={i}>{item}</li>
      ))}
    </ul>
  );
}

/**
 * 服務協議及免責條款。
 *
 * 只有內文，沒有標題列與外框 —— 兩個呼叫端的外框長得不一樣（頁尾彈窗有自己的
 * 標題列，登入頁彈窗把兩份併在一個捲動區裡），外框留給呼叫端。
 */
export function ServiceTerms() {
  return <EditableOr docKey="service" builtin={<BuiltinServiceTerms />} builtinEn={<ServiceTermsEn />} />;
}

/**
 * 後台編輯過的那一份（11/03 第 14 頁，`LEGAL_DOCS`，只在專案 A）有就畫它，沒存過畫內建的。
 * 讀到之前畫一行「载入中」—— 不先閃一份內建條款再換掉（家長可能正在讀）。B 不問，直接畫內建的。
 *
 * 英文畫面（2026-12-05）：沒存過就畫內建條款的英文譯本，上面一行說以中文為準；後台存過的那一份只有中文
 * （沒有人翻），照畫中文、上面一行說只有中文。
 */
function EditableOr({ docKey, builtin, builtinEn }: { docKey: LegalDocKey; builtin: React.ReactNode; builtinEn: React.ReactNode }) {
  const docs = useLegalDocs();
  const lang = useLang();
  if (!docs) return <p className="text-xs text-brand-charcoal/80">{trFor(lang)('条款载入中…', 'Loading…')}</p>;
  const doc = docs[docKey];
  if (lang === 'en') {
    return (
      <>
        <LegalLangNote translated={!doc} />
        {doc ? <LegalMarkdownView markdown={doc.markdown} /> : builtinEn}
      </>
    );
  }
  return doc ? <LegalMarkdownView markdown={doc.markdown} /> : <>{builtin}</>;
}

/** 英文畫面在條款上方那一行：譯本以中文為準／這一份只有中文。 */
function LegalLangNote({ translated }: { translated: boolean }) {
  return (
    <p lang="en" className="mb-3 rounded-xl bg-brand-sage/20 px-3 py-2 font-bold text-brand-forest">
      {translated
        ? 'This English translation is provided for reference. If it differs from the Chinese version, the Chinese version prevails.'
        : 'This document is available in Chinese only. The Chinese text below is the binding version.'}
    </p>
  );
}

function BuiltinServiceTerms() {
  // 成人 ADHD 站：沒有兒童、綜合發展的那一份（客戶 12/02 簡報第 9 頁，`src/legal/adhdMarkdown.ts`）。
  if (PRODUCT.mode === 'adhd') return <LegalMarkdownView markdown={adhdLegalMarkdown('service', PRODUCT.brand)} />;
  return (
    <div>
      <p>
        请您（监护人）在注册、使用本系统前仔细阅读并充分理解本协议全部条款，尤其注意
        <strong className="text-brand-forest">加粗</strong>
        标识的重要条款。您勾选同意或实际使用本系统，即视为已阅读并同意本协议全部内容。
      </p>

      <Heading>一、服务说明</Heading>
      <p>
        {PRODUCT.brand.systemName}（以下简称“本系统”）为监护人提供儿童发育评估、AI评估报告参考、康复建议参考及消费商城等服务。本系统基于“9维3层分层神经系统检测”理念，结合人工智能技术，为儿童综合发展状况提供数字化参考信息。
      </p>

      <Heading>二、免责声明（重要）</Heading>
      {/*
        紅框是原文「请务必仔细阅读以下内容」與開頭「尤其注意加粗标识的重要条款」
        的視覺對應。前兩條加粗 —— 那兩條是「這不是醫療」的核心宣告。
      */}
      <div className="bg-red-50 border border-red-200 rounded-xl p-3 space-y-2 mt-1">
        <p className="font-black text-red-700 text-xs">⚠️ 请务必仔细阅读以下内容：</p>
        <ul className="list-disc pl-5 space-y-1.5 text-red-800/90">
          <li>
            <strong>本系统所有评估内容、报告及建议仅供参考，不构成任何医疗诊断、治疗建议或医疗行为</strong>
          </li>
          <li>
            <strong>本系统非医疗器械，不具备医疗资质，不能替代专业医疗机构的诊断与治疗</strong>
          </li>
          <li>AI生成的评估报告基于算法模型运算，可能存在偏差，不应作为唯一决策依据</li>
          <li>儿童发育评估涉及专业医学判断，请务必以正规医院儿科、儿童保健科或发育行为科等医生的诊断为准</li>
          <li>如儿童存在发育迟缓、行为异常或其他健康问题，请及时就医，切勿依赖本系统结果延误治疗</li>
        </ul>
      </div>

      <Heading>三、服务限制</Heading>
      <Bullets
        items={[
          '本系统提供的评估工具为初步参考，不能替代标准化临床评估量表的专业施测与解读',
          'AI评估报告的准确性受输入数据质量、模型训练数据范围等因素影响',
          '商城所售产品工具，非医疗器械，不具有治疗功效',
          '本系统不对因使用评估结果而做出的任何决策承担责任',
        ]}
      />

      <Heading>四、用户责任</Heading>
      <Bullets
        items={[
          '用户（监护人）应确保提供的儿童档案信息真实、准确，因信息不实导致的后果由用户自行承担',
          '用户应理解并同意本系统的评估结果仅供参考，不得将其用于医疗诊断、法律证据或其他专业用途',
          '用户不得将本系统用于商业目的或未经授权的二次分发',
          '用户应妥善保管账号信息，对账号下的所有操作负责',
        ]}
      />

      <Heading>五、知识产权</Heading>
      <p>
        本系统的软件、界面设计、评估量表、报告模板、品牌标识等（不仅限于以上，具体解释权归属于{PRODUCT.brand.ipHolder}）均受知识产权法保护。
      </p>

      <Heading>六、第三方服务合规</Heading>
      <p>本系统在运营过程中可能接入第三方服务（如AI模型接口、云存储服务、支付通道等）。除平台自身合规要求外：</p>
      <Bullets
        items={[
          '运营方将与第三方服务商签订数据处理协议并约束其合规处理用户数据',
          '第三方服务商在提供上述服务时需符合《中华人民共和国个人信息保护法》及儿童个人信息保护的有关规定',
          '运营方不对第三方服务（如AI模型接口、云存储服务）的可用性做出保证，但将采取合理措施保障服务稳定性',
        ]}
      />

      <Heading>七、服务变更与中断</Heading>
      <Bullets
        items={[
          '本系统保留随时修改、暂停或终止部分或全部服务的权利，无需事先通知',
          '因系统维护、升级、网络故障或不可抗力导致的服务中断，本系统不承担赔偿责任',
          '本系统不对第三方服务（如AI模型接口、云存储服务）的可用性做出保证',
        ]}
      />

      <Heading>八、责任限制</Heading>
      <p>
        在适用法律允许的最大范围内，本系统运营方及其关联公司对因使用或无法使用本系统而造成的任何直接、间接、附带、特殊或后果性损害（包括但不限于数据丢失、利润损失、业务中断）不承担赔偿责任，即使已被告知此类损害的可能性。但本条限制不适用于因运营方故意或重大过失导致的情形。
      </p>

      <Heading>九、争议解决</Heading>
      <p>
        本条款的解释与适用受中华人民共和国法律管辖。因本系统服务产生的任何争议，双方应友好协商解决；协商不成的，任何一方可向本系统主机所在地有管辖权的人民法院提起诉讼。
      </p>

      <Heading>十、条款更新</Heading>
      <p>
        本条款可能因法律法规变化、业务发展或系统功能调整而更新。更新后的条款将通过系统公告或邮件通知用户。一般性条款更新，用户未在合理期限内提出异议并继续使用本系统的，视为同意更新内容。如用户不同意更新内容，请停止使用本系统。
      </p>
    </div>
  );
}

/** 隱私保護條款。同上，只有內文，外框留給呼叫端。 */
export function PrivacyTerms() {
  return <EditableOr docKey="privacy" builtin={<BuiltinPrivacyTerms />} builtinEn={<PrivacyTermsEn />} />;
}

/** 內建的兩份（後台沒存過時家長看到的；`test/legalDocs.test.ts` 對 `src/legal/defaultMarkdown.ts` 逐句比對）。 */
export const BUILTIN_LEGAL_TERMS = {
  service: () => <BuiltinServiceTerms />,
  privacy: () => <BuiltinPrivacyTerms />,
};

function BuiltinPrivacyTerms() {
  if (PRODUCT.mode === 'adhd') return <LegalMarkdownView markdown={adhdLegalMarkdown('privacy', PRODUCT.brand)} />;
  return (
    <div>
      <p>本条款是《儿少综合发展评估系统服务协议》的组成部分，与前述服务协议具有同等法律效力。</p>

      <Heading>一、总则</Heading>
      <p>
        {PRODUCT.brand.systemName}（以下简称“本系统”）{PRODUCT.brand.operatorClause}高度重视用户隐私与数据安全。本条款旨在明确本系统在收集、存储、使用、处理、共享及删除儿童发育评估数据方面的规范与承诺，保障用户（含监护人及受测儿童）的合法权益。
      </p>

      <Heading>二、数据收集范围</Heading>
      <p>本系统仅收集为完成发育评估与康复建议所必需的最少数据，包括但不限于：</p>
      <Bullets
        items={[
          '儿童基本档案信息（姓名、出生日期、性别）',
          '发育评估量表作答数据（9维度3层级评估结果）',
          'AI评估报告生成记录',
          '用户注册账号信息（邮箱、加密密码）',
        ]}
      />
      <p className="mt-2">本系统不会收集与评估无关的个人信息。</p>

      <Heading>三、数据存储与安全</Heading>
      <Bullets
        items={[
          '所有数据均存储于加密数据库中，传输过程采用 HTTPS/TLS 加密协议',
          '密码经加密存储，不可逆向还原',
          'AI模型调用过程中，儿童数据经脱敏处理后发送，不包含可识别个人身份的信息',
          '定期执行安全审计与漏洞扫描，确保系统符合行业安全标准',
        ]}
      />
      <p className="mt-2">儿童个人信息及全部关联数据存储于中华人民共和国境内服务器，不涉及数据出境。</p>

      <Heading>四、数据使用目的</Heading>
      <p>收集的数据仅用于以下目的：</p>
      <Bullets
        items={[
          '生成儿童发育评估报告与康复建议',
          '提供商城购买服务',
          '改善系统功能与用户体验（匿名化统计分析）',
        ]}
      />
      <p className="mt-2">不会将数据用于商业广告推送、第三方营销或任何未经监护人明确授权的目的。</p>

      <Heading>五、数据的处理与利用</Heading>
      <p>为持续提升评估准确性与服务质量，运营方在符合法律法规的前提下，对收集的数据进行如下处理与利用：</p>
      <ol className="list-decimal pl-5 mt-1 space-y-1.5">
        <li>
          <strong>算法训练与模型迭代</strong>：运营方有权对脱敏、去标识化处理后的评估数据进行统计分析、算法训练与模型迭代，用于优化评估准确性、完善康复建议及产品研发。
        </li>
        <li>
          <strong>科研合作</strong>：在符合法律法规及不低于匿名化要求的前提下，运营方可委托第三方科研机构、医疗机构开展儿童发育相关的不具名研究；用于研究的数据均剔除可直接识别个人身份的信息。
        </li>
        <li>
          <strong>儿童信息专用处理规则</strong>：对儿童个人信息的“去标识化/匿名化”处理，将严格按照《儿童个人信息网络保护规定》执行，并在处理后达到无法复原识别特定儿童个人的程度后方可用于上述目的。
        </li>
        <li>
          <strong>知情与选择</strong>：监护人有权了解上述数据处理情况；涉及儿童信息的重大商业化利用（超出本条约定范围）时，运营方将另行取得监护人单独、明示的书面同意。
        </li>
      </ol>

      <Heading>六、数据共享与披露</Heading>
      <p>除以下情形外，本系统不会向任何第三方共享或披露用户数据：</p>
      <Bullets
        items={[
          '经监护人明确书面同意（含第五条所述科研合作的单独同意）',
          '法律法规要求或司法机关依法调取',
          '为保护本系统、用户或公众的安全与权益所必需',
        ]}
      />
      <p className="mt-2">
        委托第三方处理数据时，运营方将与其签订个人信息数据处理协议，明确其合规处理义务、保密义务及安全责任。
      </p>

      <Heading>七、用户权利</Heading>
      <p>监护人享有以下权利：</p>
      <Bullets
        items={[
          <>
            <strong>查阅权</strong>：随时查看儿童的评估数据与报告
          </>,
          <>
            <strong>更正权</strong>：修改不准确的个人信息
          </>,
          <>
            <strong>删除权</strong>：申请删除儿童档案及全部关联数据
          </>,
          <>
            <strong>撤回同意权</strong>：随时撤回对处理儿童个人信息的同意，撤回不影响撤回前已进行的合法处理
          </>,
        ]}
      />
      <p className="mt-2">行使上述权利请联系本系统客服操作处理。</p>

      <Heading>八、儿童数据特别保护</Heading>
      <p>
        本系统严格遵守《中华人民共和国个人信息保护法》《儿童个人信息网络保护规定》《未成年人保护法》等法律法规，对儿童个人信息实行
        <strong className="text-brand-forest">专门保护</strong>：
      </p>
      <Bullets
        items={[
          '收集儿童数据前须取得监护人的明示同意，且单独取得监护人对儿童信息处理的书面同意',
          '设置专门的儿童数据访问控制策略，实施最小授权原则',
          '定期对处理儿童数据的员工进行儿童个人信息保护专项培训',
          '儿童信息与成人信息分域存储，实施更为严格的加密与访问管控',
        ]}
      />

      <Heading>九、儿童个人信息的保存期限</Heading>
      <p>
        儿童个人信息的保存期限不超过其生长发育评估记录的合理需要。评估服务终止、监护人注销账号或达到约定期限后，运营方将依法删除或匿名化处理相关儿童数据。监护人行使删除权的，运营方将在收到申请后于合理期限内完成删除并反馈。
      </p>

      <Heading>十、儿童数据安全事件处理</Heading>
      <p>
        若发生儿童个人信息泄露、篡改、丢失或未经授权访问的安全事件，运营方将立即启动应急处置，采取补救措施，并及时向主管监管部门报告，同时以有效方式通知监护人。
      </p>

      <Heading>十一、条款更新与同意机制</Heading>
      <p>
        本条款可能因法律法规变化或系统功能调整而更新。更新后的条款将通过系统公告或邮件通知监护人。涉及儿童个人信息处理范围、目的等重大变更的，运营方将另行取得监护人的明示同意；一般性条款更新，监护人未在合理期限内提出异议并继续使用本系统的，视为同意更新内容。
      </p>
    </div>
  );
}

/**
 * 兩份條款底下那一行落款。三個呼叫端都要一樣，所以也收在這裡。
 * `docs` 指這個落款底下是哪幾份（登入頁的合併彈窗是兩份）：後台存過的取最晚存檔那一天（11/03 第 14 頁：
 * 存檔時自動填），一份都沒存過用內建條款的日期。
 */
export function LegalFooterLine({ docs: keys = ['service', 'privacy'] }: { docs?: LegalDocKey[] } = {}) {
  const docs = useLegalDocs();
  const lang = useLang();
  const edited = docs ? latestLegalDate(keys.map(k => docs[k])) : null;
  if (lang === 'en') {
    // 英文：後台存過的日期是中文寫法（YYYY年M月D日），換成英文的月日年。
    const date = edited ? englishDate(edited) : LEGAL_LAST_UPDATED_EN;
    return (
      <div lang="en" className="pt-3 mt-4 border-t border-brand-stone/30 text-xs text-brand-charcoal/80 text-center">
        Last updated: {date}{PRODUCT.features.ui1022 ? null : <> · {PRODUCT.brand.en.legalEntity}</>}
      </div>
    );
  }
  return (
    <div className="pt-3 mt-4 border-t border-brand-stone/30 text-xs text-brand-charcoal/80 text-center">
      {/* 1022（簡報 11/03 第 14 頁）：落款只留更新日期，不寫「森心康（SenXinKang）技术实验室」。 */}
      最后更新日期：{edited ?? LEGAL_LAST_UPDATED}{PRODUCT.features.ui1022 ? null : <> · {PRODUCT.brand.legalEntity}</>}
    </div>
  );
}

const EN_MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];

/** 「2026年9月4日」→「September 4, 2026」；認不得照原樣。 */
export function englishDate(zh: string): string {
  const m = /^(\d{4})年(\d{1,2})月(\d{1,2})日$/.exec(zh);
  return m ? `${EN_MONTHS[Number(m[2]) - 1]} ${Number(m[3])}, ${m[1]}` : zh;
}

/**
 * 登入頁那個「服務及隱私條款」合併彈窗的內文 —— 兩份接在一起，各自帶一條分隔標題。
 *
 * 這裡刻意用**完整的**兩份，不是原本那個精簡版：使用者在這一頁勾的是「本人已審閱
 * 並同意」，給他看一份刪節版而讓他同意完整版，那個同意就站不住。
 */
export function CombinedLegalBody() {
  const tr = trFor(useLang());
  return (
    <>
      <section>
        <div className="flex items-center gap-2 mb-3 pb-2 border-b border-brand-stone/30">
          <FileText size={14} className="text-brand-moss" />
          <h3 className="font-black text-brand-forest text-sm">{tr('服务及免责条款', 'Terms of Service')}</h3>
        </div>
        <ServiceTerms />
      </section>

      <section>
        <div className="flex items-center gap-2 mb-3 pb-2 border-b border-brand-stone/30">
          <ShieldCheck size={14} className="text-brand-moss" />
          <h3 className="font-black text-brand-forest text-sm">{tr('隐私保护条款', 'Privacy Policy')}</h3>
        </div>
        <PrivacyTerms />
      </section>

      <LegalFooterLine />
    </>
  );
}

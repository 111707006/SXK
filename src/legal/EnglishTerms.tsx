/**
 * 服務及免責條款、隱私保護條款的英文譯本（使用者 2026-12-05：T1 英文版的條款要英文）。
 *
 * - 逐段對照 `src/components/LegalTerms.tsx` 的內建中文版（客戶 2026-09-04 修訂版）翻譯，段落、條列、加粗的位置都一樣；
 *   中文改了這裡要一起改（`test/legalTermsEn.test.ts` 對段落與條列的數目）。
 * - 法律效力以中文為準：英文畫面上方那一行說明照寫（`LegalTerms.tsx` 的 `LegalLangNote`）。
 * - 品牌名一律走 `PRODUCT.brand.en.*`，不寫死（B 不得出現品牌名，`test/brandIsolation.test.ts`）。
 * - 法規名稱寫英文通用譯名，括號附中文原名，方便對照。
 */

import { PRODUCT } from '../productConfig';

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

const PIPL = 'Personal Information Protection Law of the People\'s Republic of China (《中华人民共和国个人信息保护法》)';
const CHILD_RULES = 'Provisions on the Cyber Protection of Children\'s Personal Information (《儿童个人信息网络保护规定》)';
const MINORS_LAW = 'Law on the Protection of Minors (《未成年人保护法》)';

export function ServiceTermsEn() {
  const brand = PRODUCT.brand.en;
  return (
    <div lang="en">
      <p>
        Before registering for or using this System, please (as the guardian) read carefully and fully understand all terms of this Agreement,
        paying particular attention to the important terms marked in <strong className="text-brand-forest">bold</strong>.
        By ticking the box to agree, or by actually using this System, you are deemed to have read and agreed to the entire content of this Agreement.
      </p>

      <Heading>1. Service Description</Heading>
      <p>
        {brand.systemName} (the "System") provides guardians with services including child development assessment, AI assessment reports
        for reference, rehabilitation suggestions for reference, and an online store. Based on the concept of "9-dimension, 3-level tiered
        neurological assessment" and combined with artificial intelligence technology, the System provides digital reference information on a
        child's overall development.
      </p>

      <Heading>2. Disclaimer (Important)</Heading>
      <div className="bg-red-50 border border-red-200 rounded-xl p-3 space-y-2 mt-1">
        <p className="font-black text-red-700 text-xs">⚠️ Please read the following carefully:</p>
        <ul className="list-disc pl-5 space-y-1.5 text-red-800/90">
          <li>
            <strong>
              All assessment content, reports and suggestions provided by the System are for reference only and do not constitute any medical
              diagnosis, treatment advice or medical act
            </strong>
          </li>
          <li>
            <strong>
              The System is not a medical device, holds no medical qualification, and cannot replace diagnosis and treatment by a professional medical
              institution
            </strong>
          </li>
          <li>AI-generated assessment reports are produced by algorithmic models and may contain deviations; they should not be the sole basis for any decision</li>
          <li>
            Child development assessment involves professional medical judgment; please rely on the diagnosis of doctors in the pediatrics, child health
            care, or developmental and behavioral departments of a qualified hospital
          </li>
          <li>
            If a child shows developmental delay, behavioral abnormality or other health problems, please seek medical care promptly; do not rely on the
            System's results and delay treatment
          </li>
        </ul>
      </div>

      <Heading>3. Service Limitations</Heading>
      <Bullets
        items={[
          'The assessment tools provided by the System are a preliminary reference and cannot replace the professional administration and interpretation of standardized clinical assessment scales',
          'The accuracy of AI assessment reports is affected by factors such as the quality of the input data and the scope of the model\'s training data',
          'Products sold in the store are tools, not medical devices, and have no therapeutic effect',
          'The System accepts no responsibility for any decision made on the basis of the assessment results',
        ]}
      />

      <Heading>4. User Responsibilities</Heading>
      <Bullets
        items={[
          'The user (guardian) shall ensure that the child profile information provided is true and accurate; the user bears the consequences of any inaccurate information',
          'The user understands and agrees that the System\'s assessment results are for reference only and shall not be used for medical diagnosis, legal evidence or any other professional purpose',
          'The user shall not use the System for commercial purposes or for unauthorized redistribution',
          'The user shall keep their account information safe and is responsible for all operations under the account',
        ]}
      />

      <Heading>5. Intellectual Property</Heading>
      <p>
        The System's software, interface design, assessment scales, report templates, brand marks and the like (including but not limited to the
        above; the right of interpretation belongs to {brand.ipHolder}) are protected by intellectual property law.
      </p>

      <Heading>6. Compliance of Third-Party Services</Heading>
      <p>
        In its operation the System may use third-party services (such as AI model interfaces, cloud storage services and payment channels). In addition
        to the platform's own compliance requirements:
      </p>
      <Bullets
        items={[
          'The Operator will sign data processing agreements with third-party service providers and require them to process user data in compliance with the law',
          `When providing these services, third-party service providers must comply with the ${PIPL} and the relevant provisions on the protection of children's personal information`,
          'The Operator does not guarantee the availability of third-party services (such as AI model interfaces and cloud storage services), but will take reasonable measures to keep the service stable',
        ]}
      />

      <Heading>7. Service Changes and Interruptions</Heading>
      <Bullets
        items={[
          'The System reserves the right to modify, suspend or terminate part or all of the service at any time without prior notice',
          'The System accepts no liability for compensation for service interruptions caused by system maintenance, upgrades, network failures or force majeure',
          'The System does not guarantee the availability of third-party services (such as AI model interfaces and cloud storage services)',
        ]}
      />

      <Heading>8. Limitation of Liability</Heading>
      <p>
        To the maximum extent permitted by applicable law, the operator of the System and its affiliates accept no liability for any direct, indirect,
        incidental, special or consequential damages (including but not limited to data loss, loss of profits and business interruption) arising from
        the use of or inability to use the System, even if advised of the possibility of such damages. This limitation does not apply where the damage is
        caused by the Operator's intentional act or gross negligence.
      </p>

      <Heading>9. Dispute Resolution</Heading>
      <p>
        The interpretation and application of these terms are governed by the laws of the People's Republic of China. Any dispute arising from the
        System's services shall be settled by friendly negotiation between the parties; if negotiation fails, either party may bring a lawsuit before
        the competent people's court at the place where the System's host is located.
      </p>

      <Heading>10. Updates to These Terms</Heading>
      <p>
        These terms may be updated because of changes in laws and regulations, business development or adjustments to system functions. Updated terms
        will be notified to users through system announcements or email. For general updates, a user who raises no objection within a reasonable period
        and continues to use the System is deemed to agree to the updated content. If you do not agree to the updated content, please stop using the
        System.
      </p>
    </div>
  );
}

export function PrivacyTermsEn() {
  const brand = PRODUCT.brand.en;
  return (
    <div lang="en">
      <p>
        This policy forms part of the Service Agreement of the Child and Adolescent Comprehensive Development Assessment System and has the same legal
        effect as that Service Agreement.
      </p>

      <Heading>1. General Provisions</Heading>
      <p>
        {brand.systemName} (the "System"){brand.operatorClause} attaches great importance to user privacy and data security. This policy sets
        out the System's rules and commitments on collecting, storing, using, processing, sharing and deleting child development assessment data,
        to protect the lawful rights and interests of users (including guardians and the children assessed).
      </p>

      <Heading>2. Scope of Data Collected</Heading>
      <p>The System collects only the minimum data necessary to complete the development assessment and rehabilitation suggestions, including but not limited to:</p>
      <Bullets
        items={[
          'The child\'s basic profile (name, date of birth, gender)',
          'Answers to the development assessment scales (results of the 9-dimension, 3-level assessment)',
          'Records of AI assessment report generation',
          'User account registration information (email, encrypted password)',
        ]}
      />
      <p className="mt-2">The System does not collect personal information unrelated to the assessment.</p>

      <Heading>3. Data Storage and Security</Heading>
      <Bullets
        items={[
          'All data is stored in encrypted databases and transmitted using HTTPS/TLS encryption',
          'Passwords are stored encrypted and cannot be reversed',
          'When AI models are called, children\'s data is de-identified before it is sent and contains no information that can identify an individual',
          'Security audits and vulnerability scans are carried out regularly to keep the System in line with industry security standards',
        ]}
      />
      <p className="mt-2">
        Children's personal information and all associated data are stored on servers within the People's Republic of China; no data is
        transferred abroad.
      </p>

      <Heading>4. Purposes of Data Use</Heading>
      <p>The data collected is used only for the following purposes:</p>
      <Bullets
        items={[
          'Generating child development assessment reports and rehabilitation suggestions',
          'Providing store purchase services',
          'Improving system functions and user experience (anonymized statistical analysis)',
        ]}
      />
      <p className="mt-2">
        Data will not be used for commercial advertising, third-party marketing or any purpose not expressly authorized by the guardian.
      </p>

      <Heading>5. Processing and Use of Data</Heading>
      <p>
        To keep improving assessment accuracy and service quality, and in compliance with laws and regulations, the Operator processes and uses the
        collected data as follows:
      </p>
      <ol className="list-decimal pl-5 mt-1 space-y-1.5">
        <li>
          <strong>Algorithm training and model iteration</strong>: The Operator may carry out statistical analysis, algorithm training and model
          iteration on desensitized, de-identified assessment data, to improve assessment accuracy, refine rehabilitation suggestions and develop products.
        </li>
        <li>
          <strong>Research cooperation</strong>: In compliance with laws and regulations and to a standard no lower than anonymization, the Operator may
          commission third-party research or medical institutions to carry out anonymous research related to child development; all data used for
          research has information that can directly identify an individual removed.
        </li>
        <li>
          <strong>Special rules for processing children's information</strong>: De-identification/anonymization of children's personal
          information is carried out strictly in accordance with the {CHILD_RULES}, and the information may be used for the above purposes only after it
          can no longer be restored to identify a specific child.
        </li>
        <li>
          <strong>Notice and choice</strong>: Guardians have the right to know about the above data processing; for any major commercial use of
          children's information (beyond the scope agreed in this clause), the Operator will separately obtain the guardian's separate, express
          written consent.
        </li>
      </ol>

      <Heading>6. Data Sharing and Disclosure</Heading>
      <p>Except in the following cases, the System will not share or disclose user data with any third party:</p>
      <Bullets
        items={[
          'With the guardian\'s express written consent (including the separate consent for research cooperation described in clause 5)',
          'Where required by laws and regulations or lawfully requested by judicial authorities',
          'Where necessary to protect the safety, rights and interests of the System, users or the public',
        ]}
      />
      <p className="mt-2">
        When the Operator entrusts a third party with data processing, it will sign a personal information processing agreement with that party, setting
        out its compliance, confidentiality and security obligations.
      </p>

      <Heading>7. User Rights</Heading>
      <p>Guardians have the following rights:</p>
      <Bullets
        items={[
          <>
            <strong>Right of access</strong>: to view the child's assessment data and reports at any time
          </>,
          <>
            <strong>Right to rectification</strong>: to correct inaccurate personal information
          </>,
          <>
            <strong>Right to erasure</strong>: to request deletion of the child's profile and all associated data
          </>,
          <>
            <strong>Right to withdraw consent</strong>: to withdraw consent to the processing of the child's personal information at any time;
            withdrawal does not affect lawful processing carried out before it
          </>,
        ]}
      />
      <p className="mt-2">To exercise these rights, please contact the System's customer service.</p>

      <Heading>8. Special Protection of Children's Data</Heading>
      <p>
        The System strictly complies with laws and regulations including the {PIPL}, the {CHILD_RULES} and the {MINORS_LAW}, and gives children's
        personal information <strong className="text-brand-forest">special protection</strong>:
      </p>
      <Bullets
        items={[
          'Before collecting children\'s data, the guardian\'s express consent is obtained, together with the guardian\'s separate written consent to the processing of the child\'s information',
          'A dedicated access control policy for children\'s data is in place, applying the principle of least privilege',
          'Staff who process children\'s data receive regular dedicated training on the protection of children\'s personal information',
          'Children\'s information is stored separately from adults\' information, under stricter encryption and access control',
        ]}
      />

      <Heading>9. Retention Period of Children's Personal Information</Heading>
      <p>
        Children's personal information is kept no longer than reasonably needed for the records of their growth and development assessment. When
        the assessment service ends, the guardian closes the account, or the agreed period expires, the Operator will delete or anonymize the relevant
        children's data in accordance with the law. Where a guardian exercises the right to erasure, the Operator will complete the deletion and
        reply within a reasonable period after receiving the request.
      </p>

      <Heading>10. Handling of Children's Data Security Incidents</Heading>
      <p>
        In the event of a security incident involving leakage, tampering, loss of or unauthorized access to children's personal information, the
        Operator will immediately start emergency handling, take remedial measures, report promptly to the competent regulatory authority, and notify the
        guardian by effective means.
      </p>

      <Heading>11. Policy Updates and Consent</Heading>
      <p>
        This policy may be updated because of changes in laws and regulations or adjustments to system functions. Updated terms will be notified to
        guardians through system announcements or email. For major changes concerning the scope or purposes of processing children's personal
        information, the Operator will separately obtain the guardian's express consent; for general updates, a guardian who raises no objection
        within a reasonable period and continues to use the System is deemed to agree to the updated content.
      </p>
    </div>
  );
}

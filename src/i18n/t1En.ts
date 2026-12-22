/**
 * T1 題庫的英文（客戶 2026-12-03 要中英切換，規格 `docs/specs/t1-bilingual.md`）。
 *
 * 【出處】題目原文取自客戶微信傳來的「SenXinKang Family.zip」（Mac 離線版 App 1.4，`Web/t1.js` 的
 * `family-en-v3` 題目），180 題題號與 `src/t1Data.ts` 一一對上、每題的方面也一致（`test/t1En.test.ts` 盯著）。
 * 翻譯是誰做的、有沒有專業人員審過**不知道**（`docs/specs/t1-bilingual.md` 待確認第 1 項）。
 *
 * 【只換畫面】計分、紅旗題、存下來的成績（`dimensionName` 中文）都照 `t1Data.ts`；這裡只給畫面與英文報告用的字。
 * 年齡段名、方面名、三個選項是我們自己對著中文寫的（App 的方面名寫得比較口語，與中文對不齊）。
 */

import type { T1AgeBand, T1Question } from '../t1Data';

export const T1_QUESTION_TEXT_EN: Record<string, string> = {
  t1_a_01: "Can your child walk steadily on their own?",
  t1_a_02: "Can your child run without falling very often?",
  t1_a_03: "Can your child bend down to pick something up and stand back up without help?",
  t1_a_04: "Can your child walk upstairs holding the rail, or kick a ball forward?",
  t1_a_05: "Will your child eat foods that feel different in their mouth without much protest?",
  t1_a_06: "Can your child handle everyday sounds, like a vacuum or a hair dryer, without getting very scared?",
  t1_a_07: "Does your child enjoy hugs and gentle touch and usually feel comfortable being touched?",
  t1_a_08: "When rocked or lifted in play, is your child comfortable without getting very scared or constantly asking for more?",
  t1_a_09: "Does your child copy what adults do, like wiping a table or talking on the phone?",
  t1_a_10: "If your child sees you hide a toy, can they find it?",
  t1_a_11: "Does your child know what familiar things are for, like a cup for drinking or a comb for hair?",
  t1_a_12: "Can your child put blocks in a cup or match simple shapes?",
  t1_a_13: "When someone calls your child's name, do they turn or respond in another way?",
  t1_a_14: "Can your child stay focused on one toy for a few minutes?",
  t1_a_15: "When you point at something, does your child look at it?",
  t1_a_16: "Can your child wait a moment while you hand them food or a toy?",
  t1_a_17: "Does your child enjoy picture books and turn the pages on their own to see the pictures?",
  t1_a_18: "Does your child scribble with a crayon or pencil?",
  t1_a_19: "Can your child stack two to four blocks?",
  t1_a_20: "If you show your child a new way to play, do they try it?",
  t1_a_21: "Does your child use a name like \"Mama\" or \"Dada\" to call a parent?",
  t1_a_22: "Does your child say a few words besides the names they use for their parents?",
  t1_a_23: "Does your child understand a simple direction like \"Bring me your shoes\"?",
  t1_a_24: "Does your child point to things they want?",
  t1_a_25: "Does your child play back-and-forth games with you, like pat-a-cake?",
  t1_a_26: "Does your child wave goodbye?",
  t1_a_27: "Does your child show interest in other children by watching them or moving closer?",
  t1_a_28: "Does your child bring an adult a toy to show or share?",
  t1_a_29: "When your child is upset, can someone comfort them and help them turn to something else?",
  t1_a_30: "Can your child be apart from their main caregiver without getting very upset?",
  t1_a_31: "Does your child look happy to see someone they know?",
  t1_a_32: "Does your child usually eat and sleep at regular times?",
  t1_a_33: "Can your child drink from a cup without help?",
  t1_a_34: "Can your child scoop up food with a spoon and eat it, even if some spills?",
  t1_a_35: "When getting dressed or undressed, does your child help by holding out an arm or a leg?",
  t1_a_36: "Besides crying, does your child show what they need by pointing or taking someone by the hand?",
  t1_b_01: "Can your child run without falling very often?",
  t1_b_02: "When your child jumps up, do both feet leave the ground at the same time?",
  t1_b_03: "Can your child walk up and down stairs on their own while holding the rail?",
  t1_b_04: "Can your child stand on one foot for one to two seconds and also kick and throw a ball?",
  t1_b_05: "Can your child get a haircut, have their hair washed, and have their nails trimmed without a big struggle?",
  t1_b_06: "Can your child wear clothes without being very bothered by the tags or how the fabric feels?",
  t1_b_07: "Does your child feel comfortable moving on a slide or swing?",
  t1_b_08: "When your child gets hurt, do they notice the pain and react about as much as you would expect?",
  t1_b_09: "Does your child know some colors or tell different sizes apart?",
  t1_b_10: "Does your child play pretend, like feeding a doll or pretending to drive a car?",
  t1_b_11: "Can your child match simple shapes or finish a simple puzzle?",
  t1_b_12: "Can your child count one to three things, counting each one once?",
  t1_b_13: "Can your child stay seated for at least five minutes while listening to a story or playing a game at the table?",
  t1_b_14: "Can your child finish an activity without walking away over and over?",
  t1_b_15: "Can your child follow daily routines without lots of reminders?",
  t1_b_16: "Can your child slow down and stop moving for a little while during the day?",
  t1_b_17: "Does your child listen while you read a short picture book from start to finish?",
  t1_b_18: "Can your child copy a straight line or a circle?",
  t1_b_19: "Does your child remember the steps in daily routines, like washing hands first when they get home?",
  t1_b_20: "Can your child learn a new song or a new hand motion?",
  t1_b_21: "Does your child put two or three words together in a short phrase?",
  t1_b_22: "Can people outside your family understand at least half of what your child says?",
  t1_b_23: "Does your child understand a two-step direction like \"Pick up the cup and give it to Mom\"?",
  t1_b_24: "Can your child answer simple questions about what something is or whether they want it?",
  t1_b_25: "Does your child respond to their name and make eye contact on their own?",
  t1_b_26: "Does your child show interest in other children and play with them or next to them?",
  t1_b_27: "Can your child take turns and wait a little while?",
  t1_b_28: "Does your child notice when someone else is sad or hurt?",
  t1_b_29: "After a tantrum, does your child calm down without staying upset for a long time?",
  t1_b_30: "Does your child use words to say what they want or don't want?",
  t1_b_31: "When your child feels frustrated, do they turn to an adult for help?",
  t1_b_32: "Can your child usually switch activities, like putting toys away or getting ready to go out?",
  t1_b_33: "Can your child eat a whole meal with a spoon on their own, with little spilling?",
  t1_b_34: "Can your child take off simple clothes, shoes, and socks without help?",
  t1_b_35: "If your child is three or older, is daytime toilet training going well or already finished?",
  t1_b_36: "Is your child willing to wash their hands and brush their teeth when it's time?",
  t1_c_01: "Can your child balance on one foot for about five seconds and also hop on one foot?",
  t1_c_02: "Can your child catch a ball after it bounces?",
  t1_c_03: "Can your child run, jump, and climb easily without often falling or bumping into things?",
  t1_c_04: "Can your child ride a tricycle or a scooter?",
  t1_c_05: "Does your child usually stay calm in busy, noisy places?",
  t1_c_06: "Is your child comfortable getting their hands messy with paint, sand, or clay?",
  t1_c_07: "Can your child stay sitting upright without often slumping or leaning on something for support?",
  t1_c_08: "Can your child go about their day without constantly wanting to spin, crash into things, or be squeezed?",
  t1_c_09: "Can your child count up to ten objects, counting each one once?",
  t1_c_10: "Can your child sort things by color, shape, or size?",
  t1_c_11: "Does your child understand words like \"above,\" \"below,\" \"in front,\" \"behind,\" \"inside,\" and \"outside\"?",
  t1_c_12: "Can your child solve a small problem, like finding a way around something or asking for help?",
  t1_c_13: "Can your child stay focused long enough to finish an activity that takes 10 to 15 minutes?",
  t1_c_14: "Can your child stay seated during a group lesson?",
  t1_c_15: "Does your child usually keep track of their things?",
  t1_c_16: "Can your child wait their turn in line or during a game?",
  t1_c_17: "Can your child look at a circle, a cross, and a square and draw a copy of each?",
  t1_c_18: "In the language they're learning to read, does your child recognize their printed name or a few familiar words or characters?",
  t1_c_19: "Can your child cut along a line with scissors?",
  t1_c_20: "Does your child remember and follow everyday rules?",
  t1_c_21: "Can your child use full sentences to tell you clearly what happened?",
  t1_c_22: "Can people who don't know your child understand almost everything your child says?",
  t1_c_23: "Does your child understand directions with three steps?",
  t1_c_24: "Can your child describe a picture or tell a short story they've heard?",
  t1_c_25: "Does your child have regular playmates and work together with them during play?",
  t1_c_26: "Does your child understand how to take turns and share?",
  t1_c_27: "When your child plays pretend, do they act out a role, like being a doctor?",
  t1_c_28: "Can your child tell how someone feels by looking at their face?",
  t1_c_29: "Can your child lose a game without staying upset for a long time?",
  t1_c_30: "Does your child use words to tell someone they feel angry or sad?",
  t1_c_31: "Can your child go to school and sleep without fears or worries getting in the way?",
  t1_c_32: "When your child gets upset, can they settle down fairly quickly?",
  t1_c_33: "Can your child eat, dress, and undress without help, apart from buttons and shoelaces?",
  t1_c_34: "Can your child use the toilet without help?",
  t1_c_35: "Does your child help with small chores, like clearing dishes or bringing you something?",
  t1_c_36: "Does your child know basic safety rules, like how to cross a street or stay safe near hot water?",
  t1_d_01: "Can your child run, jump, throw, and catch about as well as other children their age?",
  t1_d_02: "Can your child learn to jump rope or ride a two-wheeled bike?",
  t1_d_03: "Can your child write without unusual effort and form letters or characters clearly?",
  t1_d_04: "Can your child move smoothly enough to keep up with others in gym class?",
  t1_d_05: "Can your child handle everyday sounds, light, and noisy places?",
  t1_d_06: "Can your child wear different fabrics and eat foods with different textures?",
  t1_d_07: "Can your child keep learning in class, even if they fidget or chew on things?",
  t1_d_08: "Can your child do up buttons and use zippers with ease?",
  t1_d_09: "Does your child understand the basic math taught in their grade?",
  t1_d_10: "Can your child use what they know about daily life to think things through and make choices?",
  t1_d_11: "Can your child remember and carry out the steps in a task that has several parts?",
  t1_d_12: "Does your child understand \"today\" and \"tomorrow\" and show they are starting to tell time on a clock?",
  t1_d_13: "Can your child listen to lessons without getting distracted easily?",
  t1_d_14: "Can your child sit down and work on homework without long delays?",
  t1_d_15: "Does your child usually remember what to bring and keep track of those things?",
  t1_d_16: "When it's time to be quiet, can your child keep fidgeting in check and wait to speak?",
  t1_d_17: "Can your child recognize written words or characters and write at about grade level in the language used at school?",
  t1_d_18: "Can your child copy written work without much effort and with few mistakes or missing parts?",
  t1_d_19: "Can your child finish most homework on their own?",
  t1_d_20: "Can your child learn new things without needing many more tries than their classmates?",
  t1_d_21: "Can your child tell you what happened in order, with a beginning, middle, and end?",
  t1_d_22: "Does your child understand longer directions and explanations in class?",
  t1_d_23: "Does your child use many different words and explain the reasons for their ideas?",
  t1_d_24: "Can your child read aloud smoothly and understand what they read at about their grade level?",
  t1_d_25: "Does your child have friendships that last over time?",
  t1_d_26: "Does your child follow the rules in group games?",
  t1_d_27: "Does your child understand jokes and see another person's point of view?",
  t1_d_28: "When there's a disagreement, does your child try to talk it through without hitting or walking away?",
  t1_d_29: "When something goes wrong, can your child manage their feelings?",
  t1_d_30: "Can your child go to school and sleep without worry or nervousness getting in the way?",
  t1_d_31: "Can your child show their feelings in a way that fits the situation and talk about them with others?",
  t1_d_32: "Can your child adjust to changes, like switching seats or changing plans?",
  t1_d_33: "Can your child take care of washing, grooming, and getting dressed without help?",
  t1_d_34: "Does your child keep their backpack and other things organized?",
  t1_d_35: "Does your child get up on time and get ready for school?",
  t1_d_36: "Does your child take responsibility for simple chores at home?",
  t1_e_01: "Is your child about as coordinated in sports as others their age?",
  t1_e_02: "Can your child write fast enough to take notes in class?",
  t1_e_03: "Can your child learn harder movements, like a new dance step or a new skill in a ball game?",
  t1_e_04: "Can your child sit upright for a long time without often slumping over the desk?",
  t1_e_05: "Can your child handle crowded, noisy places?",
  t1_e_06: "Can your child wear different clothes and eat a variety of foods without strong discomfort from textures, smells, or tastes?",
  t1_e_07: "When sleepy or cranky, can your child find a way to feel more alert or calm down?",
  t1_e_08: "After using their eyes or concentrating for a long time, can your child relax and recover on their own?",
  t1_e_09: "Can your child keep up with tasks like solving word problems or working out why something happened?",
  t1_e_10: "Can your child plan and organize a task that has several steps?",
  t1_e_11: "Does your child learn and remember new things about as easily as others their age?",
  t1_e_12: "Can your child use what they learn in new situations and understand why a rule is there?",
  t1_e_13: "Can your child stay focused during a long class or while studying alone for a long time?",
  t1_e_14: "Can your child start a task on their own without putting it off for a long time?",
  t1_e_15: "Can your child choose which schoolwork to do first and plan their daily routine?",
  t1_e_16: "Can your child pause and think before speaking or acting on an urge?",
  t1_e_17: "Do your child's grades usually match the effort they put into schoolwork?",
  t1_e_18: "Does your child read fast enough and understand enough to keep up with schoolwork?",
  t1_e_19: "Can your child put their ideas in order and explain them clearly on tests and assignments?",
  t1_e_20: "Can your child change how they study when needed?",
  t1_e_21: "Can your child explain their point of view clearly and give reasons for it?",
  t1_e_22: "Does your child understand figures of speech, jokes, and things people hint at?",
  t1_e_23: "Can your child write essays or other schoolwork at about their grade level?",
  t1_e_24: "Can your child stay on topic and take turns when talking with someone?",
  t1_e_25: "Does your child have a group of friends they feel they belong with?",
  t1_e_26: "Does your child understand personal boundaries and how to act in different social settings?",
  t1_e_27: "Does your child balance time with others online and in person?",
  t1_e_28: "Can your child talk with family members and teachers without it often turning into an argument?",
  t1_e_29: "When your child's mood changes, can they manage their feelings?",
  t1_e_30: "Can your child sleep and feel ready to go to school without stress or worry getting in the way?",
  t1_e_31: "Is your child willing to talk about their feelings?",
  t1_e_32: "Think about the past two weeks. Has your child been free of long spells of feeling very down or thinking badly of themselves?",
  t1_e_33: "Can your child keep themselves clean, look after their things, and manage homework on their own?",
  t1_e_34: "Is your child starting to manage their time and spending money?",
  t1_e_35: "Can your child make trips safely on their own when the trip is suitable for their age?",
  t1_e_36: "Does your child take regular responsibility for tasks at home or in class?",
};

/** 年齡段（對著 `t1Data.ts` 的 `name`）。 */
export const T1_BAND_NAME_EN: Record<string, string> = {
  A: 'Band A · 1–2 years (early toddlerhood)',
  B: 'Band B · 2–4 years (toddlerhood)',
  C: 'Band C · 4–6 years (preschool)',
  D: 'Band D · 6–10 years (school age)',
  E: 'Band E · 10–15 years (early adolescence)',
};

/** 九個方面（對著中文 `动作发展`…）。 */
export const DIMENSION_NAME_EN: Record<string, string> = {
  gross_motor: 'Motor development',
  sensory_processing: 'Sensory processing',
  emotion_behavior: 'Emotions and behavior',
  language: 'Language and communication',
  social_emotional: 'Social interaction',
  cognitive: 'Cognition',
  attention: 'Attention and planning',
  self_care: 'Self-care and adaptation',
  learning_ability: 'Learning skills',
};

/** 雷達圖軸上的短名（全名太長，會被報告外框削掉，見 `ReportBody` 的雷達圖說明）。 */
export const DIMENSION_SHORT_EN: Record<string, string> = {
  gross_motor: 'Motor',
  sensory_processing: 'Sensory',
  emotion_behavior: 'Emotions',
  language: 'Language',
  social_emotional: 'Social',
  cognitive: 'Cognition',
  attention: 'Attention',
  self_care: 'Self-care',
  learning_ability: 'Learning',
};

/** 三個選項（2／1／0），對著「可以做到／有时・部分／还不能」。題目是問句，所以第一個答 Yes。 */
export const OPTION_LABEL_EN: Record<number, string> = {
  2: 'Yes, can do it',
  1: 'Sometimes / partly',
  0: 'Not yet',
};

/** 方面名：英文有就用英文，沒有（不認得的 id）照中文。 */
export function dimensionNameIn(lang: 'zh' | 'en', dimensionId: string, zh: string): string {
  return lang === 'en' ? DIMENSION_NAME_EN[dimensionId] ?? zh : zh;
}

/** 一題換成畫面語言（計分欄位不動）。 */
export function localizeQuestion(q: T1Question, lang: 'zh' | 'en'): T1Question {
  if (lang !== 'en') return q;
  return {
    ...q,
    text: T1_QUESTION_TEXT_EN[q.id] ?? q.text,
    dimensionName: DIMENSION_NAME_EN[q.dimensionId] ?? q.dimensionName,
    options: q.options.map(o => ({ ...o, label: OPTION_LABEL_EN[o.score] ?? o.label })),
  };
}

/** 給家長看的年齡段：拿掉題庫內部的「E 段」代號，全形括號（「10–15 岁（青少年期）」）。資料與後台照存原名。 */
export function bandDisplayName(name: string): string {
  return name.replace(/^[A-E] 段\s*/, '').replace(/(\d)-(\d)/, '$1–$2').replace(/\s*\((.+)\)$/, '（$1）');
}

export function bandNameIn(lang: 'zh' | 'en', band: Pick<T1AgeBand, 'id' | 'name'>): string {
  return lang === 'en' ? T1_BAND_NAME_EN[band.id] ?? band.name : bandDisplayName(band.name);
}

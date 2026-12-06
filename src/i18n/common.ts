import type { AssessmentStatus } from '../types';
import { STATUS_WORDING, type StatusWording } from '../utils/statusWording';
import { formatAge } from '../utils/dateUtils';
import type { Lang } from './lang';

/**
 * 雙語（`T1_BILINGUAL`）共用的字：判定用語、年齡、性別。
 *
 * 英文判定用語照《家长报告用语对照表》同一套原則（發展框架、不貼標籤、紅黃綠三級留著）對著中文寫：
 * 不出現 delay／disorder／abnormal／risk／diagnosis 這類字（`test/t1Bilingual.test.ts` 掃）。
 */
export const STATUS_WORDING_EN: Record<AssessmentStatus, StatusWording> = {
  normal: {
    label: 'On track',
    tag: 'Developing steadily for now',
    describe: 'is developing steadily for now',
  },
  borderline: {
    label: 'A little support',
    tag: 'Worth looking into further',
    describe: 'is still developing',
  },
  delay: {
    label: 'More support',
    tag: 'Talk with a specialist first',
    describe: 'differs from the pace most children this age show',
  },
};

export function statusWordingIn(lang: Lang, status: AssessmentStatus): StatusWording {
  return lang === 'en' ? STATUS_WORDING_EN[status] : STATUS_WORDING[status];
}

/** 年齡：中文照 `formatAge`（「2岁3个月」），英文「2 yr 3 mo」。 */
export function formatAgeIn(lang: Lang, ageMonth: number): string {
  if (lang !== 'en') return formatAge(ageMonth);
  if (ageMonth < 0) return '0 mo';
  const years = Math.floor(ageMonth / 12);
  const months = ageMonth % 12;
  if (years === 0) return `${months} mo`;
  if (months === 0) return `${years} yr`;
  return `${years} yr ${months} mo`;
}

export function genderIn(lang: Lang, gender: string | undefined): string {
  if (lang === 'en') return gender === 'boy' ? 'Boy' : 'Girl';
  return gender === 'boy' ? '男' : '女';
}

/** 英文的「全綠」與「有標記」那一句（對著 `ALL_CLEAR_SUMMARY`／`flaggedSummary`）。 */
export const ALL_CLEAR_SUMMARY_EN = 'Every area is developing steadily for now. Keep up the everyday play and time together.';

export function flaggedSummaryEn(scores: ReadonlyArray<{ dimensionId: string; status: AssessmentStatus }>, nameOf: (id: string) => string): string | null {
  const red = scores.filter(s => s.status === 'delay').map(s => nameOf(s.dimensionId));
  const yellow = scores.filter(s => s.status === 'borderline').map(s => nameOf(s.dimensionId));
  if (!red.length && !yellow.length) return null;
  const parts: string[] = [];
  if (red.length) parts.push(`${listEn(red)}: ${STATUS_WORDING_EN.delay.tag.toLowerCase()}.`);
  if (yellow.length) parts.push(`${listEn(yellow)}: ${STATUS_WORDING_EN.borderline.tag.toLowerCase()}.`);
  return parts.join(' ');
}

/**
 * 「A, B, and C」（美式，連到最後一項前也加逗號）。方面的名字自己就帶 and（「Emotions and behavior」），
 * 不加逗號會讀成「Emotions and behavior and Self-care and adaptation」（使用者 2026-12-05 實際看報告時挑出來）。
 * 兩項時名字帶 and 就用「as well as」接，免得三個 and 連在一起。
 */
export function listEn(items: ReadonlyArray<string>): string {
  if (items.length <= 1) return items.join('');
  if (items.length === 2) {
    const joiner = items.some(x => / and /.test(x)) ? ' as well as ' : ' and ';
    return `${items[0]}${joiner}${items[1]}`;
  }
  return `${items.slice(0, -1).join(', ')}, and ${items[items.length - 1]}`;
}

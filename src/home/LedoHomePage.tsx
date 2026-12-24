import { useEffect, useRef, useState } from 'react';
import { ExternalLink } from 'lucide-react';
import type { DimensionScore } from '../types';
import { STATUS_WORDING } from '../utils/statusWording';
import { authFetch } from '../utils/api';
import { calendarDateOf, weekEndOf, weekStartOf } from '../t2/weeks';
import type { Checkin } from '../t2/practice';
import { Avatar, Chip, Greeting, LEDO_ART, ListRow, RoundArrow, SectionHead, Tile, greetingFor } from '../components/ledo/ui';
import { BANNER, HOSPITAL_PHOTO } from './HomePage';
import { HOME_CARDS, HOME_CARDS_1022, HOME_COPY, HOME_PSYCH_LINKS, type HomeTarget } from './homeNav';
import { PRODUCT } from '../productConfig';
import { useFitnessEntry, type FitnessEntry } from '../fitness/entry';
import { WORDING_1022 } from '../wording1022';
import HomeCarousel from './HomeCarousel';
import { homeCardImage, useHomeMedia } from './homeMediaClient';
import { useBannerVideoReady } from './bannerVideo';
import { useDesktopLayout } from '../desktop/useDesktopLayout';
import { openLinkWithSso } from '../sso/openSsoLink';

/**
 * Ledo 版首頁（設計稿第 2 頁）：打招呼、示範片大卡、孩子的概況、三個去處改成清單行。
 *
 * 概況照設計稿排（使用者 2026-10-21：「首頁中間改成原先設計稿樣式」）：左邊兩格（發展穩定、需要較多支持，
 * 少量支持寫在後一格的小字，同評估面板），右邊一格高的「本周练过」配插畫，按了去線上干預。
 *
 * 跟設計稿不一樣的地方：
 * - 「本周练过」寫的是**這一週有打卡的天數**，不是稿上的「活動 2/4」。x/4 要讀每週活動，而
 *   `GET /api/t2/weekly-plan` 讀一次就會替這一週配活動（v3 是開一期、12 週從這一週起算）——
 *   家長只是打開首頁，不該把計劃的起點定下來。打卡只讀不寫。讀不到（沒登入、讀失敗）就不寫數字。
 * - 本週日期條還沒放。
 * - 大卡上的字寫示範片本身，不寫「今天练」—— 首頁不知道今天排了哪一支。
 */

export interface LedoHomeProps {
  onOpen: (target: HomeTarget) => void;
  /** 有 T1 成績才給（看報告） */
  onOpenReport?: () => void;
  /** 登入且有孩子檔案才給 */
  childName?: string;
  /** 這一次的 T1 成績（沒做過＝空陣列） */
  scores?: DimensionScore[];
  /** 登入前、視窗夠寬（`useDesktopWide()`，App 給）：沒有側欄外框，但同樣排成電腦版的兩欄 */
  wide?: boolean;
  /** 已登入、而且伺服器開了跨站免登入：「心理情绪」的連結點下去先換一次性碼（App 給） */
  sso?: boolean;
}

/** 色塊小字放不下「需要少量支持」的全名（375px 會折行）：「需要」縮成「需」，報告與面板照用全名。 */
const SHORT = {
  borderline: STATUS_WORDING.borderline.label.replace(/^需要/, '需'),
};

const CARD_IMG: Record<string, string> = {
  training: '/home/home-training.jpg',
  t1: '/home/home-t1.jpg',
  offline: HOSPITAL_PHOTO.jpg,
};

/**
 * 1022 的卡用插畫（使用者 2026-10-27：「用比較符合我們風格的 AI 畫」），不用照片；一頁裡不重複。
 * 心理情绪那一張是對方網站選擇頁上的同一張（`public/age/`）。
 */
const CARD_ART_1022: Record<string, string> = {
  t1: LEDO_ART.report,
  t2: LEDO_ART.deepAssessment,
  training: LEDO_ART.training,
  psych: '/age/child.jpg',
  fitness: LEDO_ART.panel,
};

/** 1022 首頁每一格的外框（電腦版白底陰影、手機有底框）。 */
function homeCardClass(desk: boolean): string {
  return desk
    ? 'overflow-hidden rounded-[28px] bg-white shadow-[0_14px_34px_-26px_rgba(36,51,44,0.5)] transition hover:shadow-[0_18px_40px_-24px_rgba(36,51,44,0.55)]'
    : 'overflow-hidden rounded-3xl border-[1.5px] border-ledo-line bg-white shadow-sm transition active:scale-[0.99]';
}

/** 三格裡圖以外的那一塊。 */
const CARD_BODY = 'flex min-w-0 flex-1 flex-col justify-center gap-2 p-3.5 lg:justify-start lg:p-5';

/** 三格的圖：電腦版在上面、手機在左邊（跟著那一格的高）。 */
function CardArt({ desk, src, className = '' }: { desk: boolean; src: string; className?: string }) {
  return (
    <span className={`relative block shrink-0 overflow-hidden bg-ledo-accent-soft ${desk ? 'aspect-video w-full' : 'min-h-[104px] w-[104px]'}`}>
      <img src={src} alt="" loading="lazy" decoding="async" className={`absolute inset-0 h-full w-full object-cover ${className}`} />
    </span>
  );
}

/** 「体适能」：還沒開放時是一張淡色的說明卡（不是按不下去的按鈕）；開放了是按鈕（方案或進對方的網頁，`useFitnessEntry`）。 */
export function FitnessCard({ desk, entry }: { desk: boolean; entry: FitnessEntry }) {
  const { title, soon } = WORDING_1022.home.fitnessCard;
  const layout = `flex ${desk ? 'flex-col' : ''}`;
  if (entry.state === 'open') {
    return (
      <button type="button" id="home-card-fitness" onClick={entry.open} className={`${layout} w-full text-left cursor-pointer ${homeCardClass(desk)}`}>
        <CardArt desk={desk} src={CARD_ART_1022.fitness} />
        <span className={CARD_BODY}>
          <span className="text-base font-black text-ledo-ink">{title}</span>
        </span>
      </button>
    );
  }
  return (
    <div id="home-card-fitness" className={`${layout} overflow-hidden bg-ledo-field ${desk ? 'rounded-[28px]' : 'rounded-3xl border-[1.5px] border-ledo-line'}`}>
      <CardArt desk={desk} src={CARD_ART_1022.fitness} className="opacity-50" />
      <div className={CARD_BODY}>
        <h3 className="text-base font-black text-ledo-ink-2">{title}</h3>
        <span className="self-start"><Chip tone="white">{soon}</Chip></span>
      </div>
    </div>
  );
}

function doneDate(scores: DimensionScore[]): string | null {
  const t = scores.map(s => Date.parse(s.completedAt)).filter(n => !Number.isNaN(n));
  if (t.length === 0) return null;
  const d = new Date(Math.max(...t));
  return `${d.getMonth() + 1} 月 ${d.getDate()} 日`;
}

/** 這一週（Asia/Shanghai，週一起）有打卡的天數；讀不到是 null。`enabled` 為假時不讀。 */
function useWeekPracticeDays(enabled: boolean): number | null {
  const [days, setDays] = useState<number | null>(null);
  useEffect(() => {
    if (!enabled) return;
    let alive = true;
    const today = calendarDateOf(new Date());
    authFetch(`/api/t2/checkins?from=${weekStartOf(today)}&to=${weekEndOf(today)}`)
      .then(async resp => {
        if (!resp.ok) throw new Error(`HTTP ${resp.status}`);
        const body = (await resp.json()) as { checkins?: Checkin[] };
        if (!Array.isArray(body.checkins)) throw new Error('bad checkins body');
        if (alive) setDays(new Set(body.checkins.map(c => c.checkinDate)).size);
      })
      .catch(() => {
        if (alive) setDays(null);
      });
    return () => {
      alive = false;
    };
  }, [enabled]);
  return days;
}

export default function LedoHomePage({ onOpen, onOpenReport, childName, scores = [], wide = false, sso = false }: LedoHomeProps) {
  // 首頁素材（`HOME_MEDIA`，#87）：後台有啟用中的輪播就畫輪播，沒有（或還沒讀到、讀失敗）照舊是固定示範片。
  const media = useHomeMedia();
  const fitness = useFitnessEntry();
  const banners = media?.banners ?? [];

  const videoRef = useRef<HTMLVideoElement>(null);
  // 固定示範片先只畫封面：確定沒有輪播、頁面也載完了才下載（不然每次開首頁都白載一支馬上被輪播換掉的片）。
  const demoVideo = useBannerVideoReady(media !== null && banners.length === 0);
  useEffect(() => {
    const v = videoRef.current;
    if (!v || !demoVideo) return;
    // 同 HomePage：iOS 看的是 DOM 屬性，再設一次、再叫一次播放；播不了就停在封面。
    v.muted = true;
    v.defaultMuted = true;
    v.play()?.catch(() => {});
  }, [demoVideo]);

  const t1 = scores.filter(s => s.tierId === 'T1');
  const count = (st: DimensionScore['status']) => t1.filter(s => s.status === st).length;
  const date = doneDate(t1);
  // 1022 首頁不畫練習天數（簡報 11/03 第 13 頁），就不讀打卡。
  const practiceDays = useWeekPracticeDays(t1.length > 0 && !PRODUCT.features.ui1022);
  const cardSub1022 = (id: string): string => {
    if (id === 't1') return t1.length > 0 && date ? WORDING_1022.home.t1CardDone(date) : WORDING_1022.home.t1Card.subtitle;
    if (id === 'training') return WORDING_1022.home.trainingCard.subtitle;
    return '';
  };
  const sub: Record<string, string> = {
    training: '每周在家陪孩子做几个小活动',
    t1: date ? `${date}完成 · ${t1.length} 个方面` : '了解孩子的 9 个方面',
    offline: `${HOME_COPY.offline.hospital} · ${HOME_COPY.offline.status}`,
  };

  const inFrame = useDesktopLayout();
  const desk = (inFrame || wide) && PRODUCT.features.ui1022;

  const greeting = (
      <Greeting
        small={childName ? `${childName}的家长，${greetingFor(new Date())}` : `${greetingFor(new Date())}，欢迎使用`}
        title={PRODUCT.features.ui1022 ? WORDING_1022.home.heroTitle : '今天也陪孩子玩一下'}
      />
  );

  const hero = banners.length > 0 ? <HomeCarousel items={banners} fill={desk} /> : (
      <button
        type="button"
        onClick={() => onOpen('training')}
        className="relative block aspect-video w-full overflow-hidden rounded-[28px] bg-ledo-accent-soft cursor-pointer"
      >
        <video
          ref={videoRef}
          id="home-banner-video"
          className="absolute inset-0 h-full w-full object-cover"
          src={demoVideo ? BANNER.video : undefined}
          poster={BANNER.poster}
          muted
          autoPlay
          loop
          playsInline
          webkit-playsinline="true"
          x5-playsinline="true"
          preload="metadata"
          aria-hidden="true"
        />
        <span className="absolute inset-x-3 bottom-3 flex items-end justify-between gap-2">
          <Chip tone="white">示范片：小推车</Chip>
          <Chip on>{PRODUCT.features.ui1022 ? WORDING_1022.home.heroButton : '去线上干预'}</Chip>
        </span>
      </button>
  );

  /** 電腦版概況多一段：哪幾個方面落在哪一種判定（這一次 T1 成績的維度名，不另外算）。 */
  const namesOf = (st: DimensionScore['status']) => t1.filter(s => s.status === st).map(s => s.dimensionName);

  const overview = t1.length > 0 && (
            <section id="home-overview-block" className={desk ? 'flex flex-col gap-3 rounded-[28px] bg-white p-5 shadow-[0_14px_34px_-26px_rgba(36,51,44,0.5)]' : 'space-y-3 rounded-[28px] bg-ledo-field p-3'}>
              <SectionHead title={childName ? `${childName}的概况` : '孩子的概况'} />
              <div id="home-overview" className="grid grid-cols-2 gap-2">
                <Tile tone="ok" value={count('normal')} label={`个方面${STATUS_WORDING.normal.label}`} />
                <Tile
                  tone="more"
                  value={count('delay')}
                  label={`个方面${STATUS_WORDING.delay.label}`}
                  note={count('borderline') > 0 ? `另有 ${count('borderline')} 个方面${SHORT.borderline}` : undefined}
                />
              </div>
              {desk && (namesOf('delay').length > 0 || namesOf('borderline').length > 0) && (
                <dl id="home-overview-names" className="space-y-1.5 rounded-2xl bg-ledo-field px-3.5 py-3 text-xs leading-relaxed text-ledo-ink-2">
                  {(['delay', 'borderline'] as const).map(st => namesOf(st).length > 0 && (
                    <div key={st} className="flex gap-2">
                      <dt className={`shrink-0 font-bold ${st === 'delay' ? 'text-ledo-more-ink' : 'text-ledo-mild-ink'}`}>{STATUS_WORDING[st].label}</dt>
                      <dd>{namesOf(st).join('、')}</dd>
                    </div>
                  ))}
                </dl>
              )}
            </section>
  );

  const card = homeCardClass(desk);
  const [t1Card, trainingCard] = HOME_CARDS_1022;
  // 第一排：T1 大卡，左右跟上面的主畫面切齊；第二排三格（手機一格一行，電腦三欄等高）。
  const assessCards = (
          <div className={desk ? 'space-y-5' : 'space-y-3 border-t border-ledo-line pt-4'}>
            <button
              type="button"
              id={`home-card-${t1Card.id}`}
              onClick={() => onOpen(t1Card.target)}
              className={`w-full text-left cursor-pointer ${card} ${desk ? 'grid grid-cols-[minmax(0,36%)_1fr]' : 'block'}`}
            >
              <span className={`relative block overflow-hidden bg-ledo-accent-soft ${desk ? 'min-h-[230px]' : 'aspect-video w-full'}`}>
                <img src={homeCardImage(media, t1Card.id, CARD_ART_1022[t1Card.id])} alt="" decoding="async" className="absolute inset-0 h-full w-full object-cover" />
              </span>
              <span className={`flex items-center gap-4 ${desk ? 'p-8' : 'p-4'}`}>
                <span className="min-w-0 flex-1">
                  <b className={`block font-black leading-snug text-ledo-ink ${desk ? 'text-2xl' : 'text-lg'}`}>{t1Card.title}</b>
                  <span className={`mt-1 block leading-relaxed text-ledo-ink-2 ${desk ? 'text-base' : 'text-xs'}`}>{cardSub1022(t1Card.id)}</span>
                </span>
                <RoundArrow />
              </span>
            </button>

            <div id="home-more-cards" className={desk ? 'grid grid-cols-3 gap-5' : 'space-y-3'}>
              <div id="home-card-psych" className={`flex ${desk ? 'flex-col' : ''} ${card}`}>
                <CardArt desk={desk} src={CARD_ART_1022.psych} className={desk ? 'object-[50%_25%]' : 'object-[24%_50%]'} />
                <div className={CARD_BODY}>
                  <h3 className="text-base font-black text-ledo-ink">{WORDING_1022.home.psychCard.title}</h3>
                  {HOME_PSYCH_LINKS.map(link => (
                    <a
                      key={link.id}
                      id={`home-psych-${link.id}`}
                      href={link.url}
                      target="_blank"
                      rel="noopener noreferrer"
                      onClick={sso ? e => void openLinkWithSso(e, link) : undefined}
                      className="flex min-h-11 items-center justify-between gap-2 rounded-2xl bg-ledo-accent-soft px-3 py-2 text-sm font-bold text-ledo-accent-soft-ink transition hover:brightness-95"
                    >
                      {link.label}
                      <ExternalLink size={15} aria-hidden="true" className="shrink-0" />
                    </a>
                  ))}
                  <p className="text-xs leading-relaxed text-ledo-ink-2">{sso ? WORDING_1022.home.psychCard.noteSso : WORDING_1022.home.psychCard.note}</p>
                </div>
              </div>

              <button
                type="button"
                id={`home-card-${trainingCard.id}`}
                onClick={() => onOpen(trainingCard.target)}
                className={`flex w-full text-left cursor-pointer ${desk ? 'flex-col' : ''} ${card}`}
              >
                <CardArt desk={desk} src={homeCardImage(media, trainingCard.id, CARD_ART_1022[trainingCard.id])} />
                <span className={CARD_BODY}>
                  <b className="block text-base font-black text-ledo-ink">{trainingCard.title}</b>
                  <span className="block text-xs leading-relaxed text-ledo-ink-2">{cardSub1022(trainingCard.id)}</span>
                </span>
              </button>

              <FitnessCard desk={desk} entry={fitness} />
            </div>
          </div>
  );

  if (desk) {
    // 電腦版（側欄工作台，VITE_DESKTOP_LAYOUT）：同一組區塊排成兩欄 —— 左邊示範片，右邊概況（沒做過 T1 示範片佔滿一排）；T1 一張大卡佔滿一排，下面三格。
    return (
      <div id="home-page" className="mx-auto w-full max-w-6xl space-y-5 text-left animate-fade-in">
        <div className="px-1">{greeting}</div>
        <div className="grid grid-cols-12 gap-5">
          <div className={`${overview ? 'col-span-7' : 'col-span-12'} min-w-0 [&>*]:h-full [&>*]:aspect-auto [&>*]:min-h-[340px]`}>{hero}</div>
          {overview && <div className="col-span-5 flex min-w-0 flex-col gap-5">{overview}</div>}
        </div>
        {assessCards}
      </div>
    );
  }

  return (
    <div id="home-page" className="mx-auto w-full max-w-xl space-y-4 rounded-[32px] bg-white p-4 text-left shadow-[0_22px_50px_-28px_rgba(36,51,44,0.45)] sm:p-6 animate-fade-in">
      {greeting}

      {hero}

      {PRODUCT.features.ui1022 ? (
        // 1022 首頁：①評估結果（綠、紅；簡報 11/03 第 12–13 頁）②T1 大卡 ③心理情绪、線上家庭個性化訓練、体适能（客戶 2026-12-24）。
        // 原本中間的訓練寬卡（附價錢、选方案）與 T2 卡在客戶 2026-11-13 拿掉（見 homeNav 的 HOME_CARDS_1022）。
        // 拿掉「看报告」與「本周练过的天数」；兩塊各有自己的底色或分隔線。
        <>
          {overview}

          {assessCards}
        </>
      ) : (
      <>
      {t1.length > 0 && (
        <div id="home-overview-block" className="contents">
          <SectionHead title={childName ? `${childName}的概况` : '孩子的概况'} action={onOpenReport ? '看报告' : undefined} onAction={onOpenReport} />
          <div id="home-overview" className="grid grid-cols-2 gap-2">
            <div className="flex min-w-0 flex-col gap-2">
              <Tile tone="ok" value={count('normal')} label={`个方面${STATUS_WORDING.normal.label}`} className="flex-1" />
              <Tile
                tone="more"
                value={count('delay')}
                label={`个方面${STATUS_WORDING.delay.label}`}
                note={count('borderline') > 0 ? `另有 ${count('borderline')} 个方面${SHORT.borderline}` : undefined}
                className="flex-1"
              />
            </div>
            <button
              type="button"
              id="home-overview-training"
              onClick={() => onOpen('training')}
              className="flex min-w-0 flex-col gap-1 rounded-3xl bg-ledo-accent-soft p-3.5 text-left text-ledo-accent-soft-ink cursor-pointer"
            >
              {practiceDays !== null && (
                <span className="text-[28px] font-black leading-tight tabular-nums">
                  {practiceDays}
                  <span className="text-base font-bold"> / 7 天</span>
                </span>
              )}
              <span className="text-xs font-bold">{practiceDays !== null ? '本周练过的天数' : '本周的家庭活动'}</span>
              {/* 圖填滿左邊兩格撐出來的高度（同設計稿）；太矮時至少留 4:5 */}
              <span className="relative mt-1 min-h-[120px] flex-1 overflow-hidden rounded-2xl bg-white">
                <img src="/ledo/training.jpg" alt="" decoding="async" className="absolute inset-0 h-full w-full object-cover" />
              </span>
            </button>
          </div>
        </div>
      )}

      <div className="space-y-2.5">
        {HOME_CARDS.map(card => (
          <ListRow
            key={card.id}
            id={`home-card-${card.id}`}
            avatar={<Avatar img={CARD_IMG[card.id]} />}
            title={card.title}
            sub={sub[card.id]}
            onClick={() => onOpen(card.target)}
          />
        ))}
      </div>
      </>
      )}
    </div>
  );
}


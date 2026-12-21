/**
 * 入口那張計劃大卡的圖（「查看{孩子名}的活动计划」上面那一張）。
 *
 * 客戶 2026-12-21：「我想修改家庭训练计划的照片，但是这里没办法同时修改」—— 這一張原本寫死、後台換不了。
 * 現在是首頁素材裡自己的一格（`card_plan`，與首頁訓練卡的 `card_training` 分開上傳）：後台有啟用中的就畫那一張，照卡原本的 16:9 裁切置中。
 * 客戶同一天又說「我已从后台新增家庭训练首图，但是操作页面……没有同时更新到」：這一格沒設時跟著首頁訓練卡那一張（`card_training`）走，
 * 兩張都沒設才是內建插畫；要兩張不一樣再另外上傳這一格。
 * 都沒設、`HOME_MEDIA` 關著、還沒讀到、讀失敗、或那張圖載不下來，都是內建插畫 —— 框的大小不看圖，所以不會跳版。
 * 素材與首頁共用同一次讀取（`useHomeMedia`：整頁只問一次，從首頁走過來時第一次畫就有）。
 */
import { useState } from 'react';
import { LEDO_ART } from '../ledo/ui';
import { useHomeMedia } from '../../home/homeMediaClient';
import type { PublicHomeMedia } from '../../homeMedia/shape';

/** 畫哪一張：後台那張載失敗過（`failedUrl`）就回內建的，不留破圖。 */
export function planHeroArt(media: PublicHomeMedia | null, failedUrl: string | null = null): string {
  const art = media?.cards.plan?.url ?? media?.cards.training?.url ?? LEDO_ART.training;
  return art === failedUrl ? LEDO_ART.training : art;
}

/** 圖是裝飾（底下那一條已經寫了「查看…的活动计划」），`alt` 留空，讀屏不重複念。 */
export default function PlanHeroArt() {
  const media = useHomeMedia();
  const [failedUrl, setFailedUrl] = useState<string | null>(null);
  const art = planHeroArt(media, failedUrl);
  return (
    <span id="training-plan-art" className="relative block aspect-video w-full overflow-hidden bg-ledo-accent-soft">
      <img
        src={art}
        alt=""
        decoding="async"
        onError={art === LEDO_ART.training ? undefined : () => setFailedUrl(art)}
        className="absolute inset-0 h-full w-full object-cover"
      />
    </span>
  );
}

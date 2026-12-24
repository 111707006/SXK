import {
  HOME_CARD_SLOTS,
  HOME_MEDIA_TYPES,
  IMAGE_ONLY_SLOTS,
  MAX_HOME_IMAGE_BYTES,
  MAX_HOME_VIDEO_BYTES,
  type HomeMediaKind,
  type HomeMediaSlot,
} from '../homeMedia/shape';

/** 上傳前在瀏覽器先擋（伺服器照樣再擋）。回錯誤訊息，沒問題回 null。卡片、登录页、廣告只收圖片。 */
export function precheckHomeMediaFile(file: { type: string; size: number }, slot?: HomeMediaSlot): { kind: HomeMediaKind } | { error: string } {
  const imageOnly = slot !== undefined && IMAGE_ONLY_SLOTS.includes(slot);
  const kind: HomeMediaKind | null = HOME_MEDIA_TYPES.video.includes(file.type) ? 'video' : HOME_MEDIA_TYPES.image.includes(file.type) ? 'image' : null;
  if (imageOnly && kind !== 'image') return { error: slot !== undefined && HOME_CARD_SLOTS.includes(slot) ? '卡片的图只收 jpg、png 图片。' : '这个位置只收 jpg、png 图片。' };
  if (!kind) return { error: '只收 jpg、png 图片或 mp4 短片。' };
  const max = kind === 'video' ? MAX_HOME_VIDEO_BYTES : MAX_HOME_IMAGE_BYTES;
  if (file.size > max) return { error: `${kind === 'video' ? '短片' : '图片'}太大了（上限 ${max / 1024 / 1024} MB）。` };
  return { kind };
}

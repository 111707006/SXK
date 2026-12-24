/** 線上體適能會員在家長端的字（簡體，照用語對照表）。不寫合作方的產品名。 */
import { planYuan } from '../t2/trainingPlanCopy';

const day = (d: string) => `${Number(d.slice(0, 4))} 年 ${Number(d.slice(5, 7))} 月 ${Number(d.slice(8, 10))} 日`;

export const FITNESS_COPY = {
  title: '线上体适能训练',
  /** 誰提供、會交出什麼：付款之前就說清楚。 */
  about: '训练由合作方提供，会打开对方的网页。我们不会把手机号和孩子的资料交给对方。',
  loading: '正在打开…',
  plan: (months: number) => `${months} 个月`,
  yuan: planYuan,
  priceTbd: '价格待定',
  buy: '开通',
  buyMore: '续费',
  unavailable: '暂未开放',
  activated: (endsOn: string) => `已开通，有效期至 ${day(endsOn)}`,
  endingSoon: (endsOn: string) => `有效期至 ${day(endsOn)}。续费的时间接在后面，不会少。`,
  ended: (endsOn: string) => `已于 ${day(endsOn)} 到期，续费后可以继续使用。`,
  enter: '进入训练',
  close: '关闭',
  retry: '再试一次',
  loginFirst: '请先登录，再开通。',
  paying: '正在处理…',
  confirming: '正在确认付款结果…',
  confirmLater: '付款结果确认中，稍后再打开这里查看是否已开通，请不要重复付款。',
  payCancelled: '还没有付款。',
  payFailed: '付款没有完成，请再试一次。',
  loadFailed: '网络连接异常，请稍后再试。',
} as const;

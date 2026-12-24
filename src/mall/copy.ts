/** 商城商品在家長端的字（商城頁、商品詳情、訓練頁那一塊）。進用字掃描（`test/parentWording.structure.test.ts`）。 */
export const MALL_COPY = {
  title: '商城',
  intro: '居家练习会用到的装备和产品。平台上的练习用家里现有的东西就能做，不买也可以。',
  loading: '正在读取商品…',
  empty: '商品正在整理中，请稍后再来看看。',
  /** 商品詳情那一頁的標題。 */
  detailTitle: '商品详情',
  back: '返回商城',
  gone: '这件商品已经下架了。',
  buy: '去购买',
  /** 連到外面的網址時，按鈕底下那一行。 */
  buyOutside: '会打开另一个页面完成购买。',
  notForSale: '暂未开放购买',
  dimensions: '适合搭配练习的方面',
  details: '商品说明',
  specs: '规格',
  /** 訓練頁那一塊（「要准备」下面、打卡成功）。 */
  forActivity: '可能还需要的装备',
} as const;

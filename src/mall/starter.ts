/**
 * 「带入原来商城的 4 件商品」（後台清單空的時候那一顆）：從原來商城的示範清單（`PRODUCTS_DATA`）只取
 * 名稱、價格、圖片、一句簡介、對應方面，**全部先停用**，由人看過、改過再啟用。
 *
 * `details`／`specs`／`features` 一個字都不帶：那三欄的內容對不上商品（步行筋寫的是手套、燈寫的是腰帶），還有療效說法。
 * 簡介裡的療效說法照帶，後台會點名提醒要改（`claimWords`）。
 */
import { PRODUCTS_DATA } from '../data';
import type { ProductFields } from './adminInput';
import { dimensionCodesOfSite } from './shape';

export interface StarterProduct {
  /** `mall_products.starter_key`（唯一）：重按不會帶進第二份。 */
  key: string;
  product: Omit<ProductFields, 'sortOrder'>;
}

export function starterProducts(): StarterProduct[] {
  return PRODUCTS_DATA.map(p => ({
    key: p.id,
    product: {
      name: p.name,
      summary: p.desc,
      details: '',
      specs: [],
      imageUrl: p.image,
      priceFen: p.price * 100,
      originalPriceFen: null,
      link: null,
      activityIds: [],
      dimensions: dimensionCodesOfSite(p.dimensionsTargeted),
      keywords: [],
      active: false,
    },
  }));
}

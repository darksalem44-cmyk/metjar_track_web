import { countAllProducts } from '@/lib/data/products';
import { countAllStores, fetchStores } from '@/lib/data/stores';
import type { Profile } from '@/lib/types';

export interface StoreTotals {
  stores: number;
  products: number;
  /** متجر التاجر الأول؛ غير موجود لغير التاجر ولتاجر بلا متجر. */
  ownStoreId?: string;
}

/** إجمالي المتاجر والمنتجات: كلها للمدير والموظف، ومتاجر التاجر وحدها للتاجر. */
export async function loadStoreTotals({ id, role }: Pick<Profile, 'id' | 'role'>): Promise<StoreTotals> {
  if (role !== 'merchant') {
    const [stores, products] = await Promise.all([countAllStores(), countAllProducts()]);
    return { stores, products };
  }
  const [stores, own] = await Promise.all([
    countAllStores({ createdBy: id }),
    fetchStores({ page: 0, pageSize: 200, createdBy: id }),
  ]);
  const storeIds = own.items.map((store) => store.id);
  // تاجر بلا متجر: صفر، لا عدد منتجات الجميع
  const products = storeIds.length > 0 ? await countAllProducts({ storeIds }) : 0;
  return { stores, products, ownStoreId: storeIds[0] };
}

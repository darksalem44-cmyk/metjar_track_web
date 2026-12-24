import { beforeEach, expect, it, vi } from 'vitest';
import { loadStoreTotals } from '../storeTotals';

const stores = vi.hoisted(() => ({ countAllStores: vi.fn(), fetchStores: vi.fn() }));
const products = vi.hoisted(() => ({ countAllProducts: vi.fn() }));
vi.mock('@/lib/data/stores', () => stores);
vi.mock('@/lib/data/products', () => products);

beforeEach(() => vi.resetAllMocks());

it('المدير: كل المتاجر والمنتجات', async () => {
  stores.countAllStores.mockResolvedValue(12);
  products.countAllProducts.mockResolvedValue(340);
  expect(await loadStoreTotals({ id: 'm', role: 'manager' })).toEqual({ stores: 12, products: 340 });
  expect(products.countAllProducts).toHaveBeenCalledWith();
  expect(stores.fetchStores).not.toHaveBeenCalled();
});

it('التاجر: منتجات متاجره فقط', async () => {
  stores.countAllStores.mockResolvedValue(2);
  stores.fetchStores.mockResolvedValue({ items: [{ id: 's1' }, { id: 's2' }], hasMore: false });
  products.countAllProducts.mockResolvedValue(7);
  expect(await loadStoreTotals({ id: 'u', role: 'merchant' })).toEqual({ stores: 2, products: 7, ownStoreId: 's1' });
  expect(stores.countAllStores).toHaveBeenCalledWith({ createdBy: 'u' });
  expect(products.countAllProducts).toHaveBeenCalledWith({ storeIds: ['s1', 's2'] });
});

it('تاجر بلا متجر: صفر منتجات لا منتجات الجميع', async () => {
  stores.countAllStores.mockResolvedValue(0);
  stores.fetchStores.mockResolvedValue({ items: [], hasMore: false });
  expect(await loadStoreTotals({ id: 'u', role: 'merchant' })).toEqual({ stores: 0, products: 0, ownStoreId: undefined });
  expect(products.countAllProducts).not.toHaveBeenCalled();
});

it('فشل العد يصل إلى الشاشة ولا يظهر صفراً', async () => {
  stores.countAllStores.mockRejectedValue('تعذّر الاتصال بالخادم');
  products.countAllProducts.mockResolvedValue(1);
  await expect(loadStoreTotals({ id: 'm', role: 'manager' })).rejects.toBe('تعذّر الاتصال بالخادم');
});

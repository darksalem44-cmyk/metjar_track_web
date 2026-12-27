import { describe, expect, it } from 'vitest';
import { newProductDraft } from '@/lib/trendsy/draft';
import { parentView, pathToView, viewToPath, withSavedState, type View } from '../RouterContext';

const open = (path: string) => {
  const url = new URL(path, 'https://app.test');
  return pathToView(url.pathname, url.search);
};

describe('مسارات ترندسي', () => {
  it.each<[string, View]>([
    ['/products?status=ready', { name: 'products', scope: { type: 'all' }, status: 'ready' }],
    ['/products/store/s1?status=incomplete', { name: 'products', scope: { type: 'store', storeId: 's1' }, status: 'incomplete' }],
    ['/products/branch/s1/b1?status=price', { name: 'products', scope: { type: 'branch', storeId: 's1', branchId: 'b1' }, status: 'price' }],
    ['/products/store/s1', { name: 'products', scope: { type: 'store', storeId: 's1' } }],
    ['/products/new?store=s1', { name: 'product-form', storeId: 's1' }],
    ['/products/new?store=s1&branch=b1', { name: 'product-form', storeId: 's1', branchId: 'b1' }],
    ['/products/p1/edit?store=s1', { name: 'product-form', storeId: 's1', productId: 'p1' }],
    ['/activities', { name: 'activities' }],
    ['/activities?type=merchants', { name: 'activities', type: 'merchants' }],
    ['/activities?type=employees', { name: 'activities', type: 'employees' }],
    ['/stores/s1/categories', { name: 'category-map', storeId: 's1' }],
    ['/trendsy-export', { name: 'trendsy-export' }],
    ['/trendsy-export?store=s1', { name: 'trendsy-export', storeId: 's1' }],
  ])('%s يفتح شاشته ويعود إلى العنوان نفسه', (path, view) => {
    expect(open(path)).toEqual(view);
    expect(viewToPath(view)).toBe(path);
  });

  it('رابط «غير المسعّرة» القديم يفتح رمز price', () => {
    expect(open('/products/store/s1?price=0')).toEqual({ name: 'products', scope: { type: 'store', storeId: 's1' }, status: 'price' });
  });

  it('قيمة لا نعرفها في الرابط تُهمل', () => {
    expect(open('/products?status=xyz')).toEqual({ name: 'products', scope: { type: 'all' } });
    expect(open('/activities?type=xyz')).toEqual({ name: 'activities' });
    expect(open('/products/new')).toBeNull();
  });

  it('شاشة الرجوع عند فتح الرابط مباشرة', () => {
    expect(parentView({ name: 'category-map', storeId: 's1' })).toEqual({ name: 'store-details', storeId: 's1' });
    expect(parentView({ name: 'trendsy-export', storeId: 's1' })).toEqual({ name: 'store-details', storeId: 's1' });
    expect(parentView({ name: 'trendsy-export' })).toEqual({ name: 'store-product-stats' });
    expect(parentView({ name: 'store-form' })).toEqual({ name: 'stores-list' });
    expect(parentView({ name: 'store-form', storeId: 's1' })).toEqual({ name: 'store-details', storeId: 's1' });
    expect(parentView({ name: 'store-qr', storeId: 's1' })).toEqual({ name: 'store-details', storeId: 's1' });
    expect(parentView({ name: 'branch-form', storeId: 's1' })).toEqual({ name: 'branches', storeId: 's1' });
    expect(parentView({ name: 'branch-form', storeId: 's1', branchId: 'b1' })).toEqual({ name: 'branch-details', storeId: 's1', branchId: 'b1' });
    expect(parentView({ name: 'product-form', storeId: 's1', branchId: 'b1', productId: 'p1' })).toEqual({ name: 'product-details', productId: 'p1' });
    expect(parentView({ name: 'product-form', storeId: 's1' })).toEqual({ name: 'store-details', storeId: 's1' });
    expect(parentView({ name: 'product-form', storeId: 's1', branchId: 'b1' })).toEqual({ name: 'branch-details', storeId: 's1', branchId: 'b1' });
    expect(parentView({ name: 'user-report', actorId: 'u', role: 'manager' })).toEqual({ name: 'activities', type: 'employees' });
    expect(parentView({ name: 'user-report', actorId: 'u', role: 'merchant' })).toEqual({ name: 'activities', type: 'merchants' });
  });
});

it('حقول شاشة التصدير لا تظهر في العنوان', () => {
  const inputs = { usdRate: '13000', tryRate: '', stock: '3' };
  expect(viewToPath({ name: 'trendsy-export', storeId: 's1', inputs })).toBe('/trendsy-export?store=s1');
});

describe('مسودة الإضافة السريعة', () => {
  const draft = newProductDraft({ name: 'قميص' });
  const saved: View = { name: 'product-form', storeId: 's1', draft };

  it('لا تظهر في العنوان', () => {
    expect(viewToPath(saved)).toBe('/products/new?store=s1');
  });

  it('تُستعاد بعد تحديث الصفحة للنموذج نفسه فقط', () => {
    expect(withSavedState({ name: 'product-form', storeId: 's1' }, saved)).toEqual(saved);
    const other: View = { name: 'product-form', storeId: 's2' };
    expect(withSavedState(other, saved)).toBe(other);
    const list: View = { name: 'stores-list' };
    expect(withSavedState(list, saved)).toBe(list);
    expect(withSavedState(other, undefined)).toBe(other);
  });
});

it('فترة تقرير الحساب: خارج العنوان، وتُستعاد بعد تحديث الصفحة للحساب نفسه', () => {
  const report: View = { name: 'user-report', actorId: 'u1', role: 'employee' };
  const saved: View = { ...report, period: { key: 'all', customFrom: '', customTo: '' } };
  expect(viewToPath(saved)).toBe(viewToPath(report));
  expect(withSavedState(report, saved)).toEqual(saved);
  const other: View = { ...report, actorId: 'u2' };
  expect(withSavedState(other, saved)).toBe(other);
});

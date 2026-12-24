import { describe, expect, it } from 'vitest';
import type { View } from '@/components/RouterContext';
import { canAccessView } from '@/lib/permissions';
import type { Profile } from '@/lib/types';

const person = (role: Profile['role'], canEdit = false) => ({ id: 'u', role, canEdit, canDelete: false }) as Profile;

describe('canAccessView', () => {
  it.each<View>([
    { name: 'user-report', actorId: 'x', role: 'employee' },
    { name: 'activities' },
    { name: 'store-product-stats' },
    { name: 'trendsy-export' },
    { name: 'trendsy-export', storeId: 's1' },
  ])('$name للمدير وحده', (view) => {
    expect(canAccessView(person('manager'), view)).toBe(true);
    expect(canAccessView(person('employee', true), view)).toBe(false);
    expect(canAccessView(person('merchant', true), view)).toBe(false);
  });

  it('«ربط التصنيفات» لمن يملك صلاحية التعديل', () => {
    const view: View = { name: 'category-map', storeId: 's1' };
    expect(canAccessView(person('manager'), view)).toBe(true);
    expect(canAccessView(person('employee', true), view)).toBe(true);
    expect(canAccessView(person('merchant', true), view)).toBe(true);
    expect(canAccessView(person('employee'), view)).toBe(false);
    expect(canAccessView(person('merchant'), view)).toBe(false);
  });

  it('قوائم المتاجر والمنتجات للجميع', () => {
    expect(canAccessView(person('merchant'), { name: 'products', scope: { type: 'all' }, status: 'ready' })).toBe(true);
    expect(canAccessView(person('employee'), { name: 'stores-list' })).toBe(true);
  });
});

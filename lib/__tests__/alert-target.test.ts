import { describe, expect, it, vi } from 'vitest';
import { alertTarget } from '@/components/notifications/AlertRow';
import type { ActivityEntityType } from '@/lib/types';
import { alert } from './helpers/alerts';

vi.mock('@/lib/supabase', () => import('./helpers/supabase'));

describe('alertTarget', () => {
  it('متجر', () => {
    expect(alertTarget(alert({ entityType: 'store', entityId: 's1' }))).toEqual({ name: 'store-details', storeId: 's1' });
  });

  it('فرع مع storeId', () => {
    expect(alertTarget(alert({ entityType: 'branch', entityId: 'b1', storeId: 's1' }))).toEqual({
      name: 'branch-details',
      storeId: 's1',
      branchId: 'b1',
    });
  });

  it('منتج', () => {
    expect(alertTarget(alert({ entityType: 'product', entityId: 'p1' }))).toEqual({
      name: 'product-details',
      productId: 'p1',
    });
  });

  it.each([
    ['فرع بلا متجر', { entityType: 'branch', entityId: 'b1', storeId: undefined }],
    ['محذوف', { entityId: 's1', deleted: true }],
    ['بلا id', { entityId: undefined }],
    ['نوع مجهول', { entityType: 'unknown' as ActivityEntityType, entityId: 'x1' }],
  ] as const)('%s null', (_name, partial) => {
    expect(alertTarget(alert(partial))).toBeNull();
  });
});

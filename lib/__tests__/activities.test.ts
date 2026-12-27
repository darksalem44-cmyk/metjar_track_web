import { describe, expect, it, vi } from 'vitest';
import { eventBriefDetail, eventDetailFields, eventName, eventPhrase, normalizeRole } from '@/lib/data/activities';

vi.mock('@/lib/supabase', () => import('./helpers/supabase'));

describe('normalizeRole', () => {
  it.each([
    ['تاجر', 'merchant', 'merchant'],
    ['مدير', 'manager', 'manager'],
    ['موظف', 'employee', 'employee'],
    ['قيمة غريبة', 'hacker', 'employee'],
    ['null', null, 'employee'],
  ])('%s', (_name, value, expected) => {
    expect(normalizeRole(value)).toBe(expected);
  });
});

describe('eventName', () => {
  it('من details', () => {
    expect(eventName({ details: { name: 'متجر النور' } })).toBe('متجر النور');
  });

  it('مباشر يتقدّم على details', () => {
    expect(eventName({ entityName: 'سوق', details: { name: 'x' } })).toBe('سوق');
  });

  it('فارغ', () => {
    expect(eventName({})).toBe('');
  });
});

describe('eventPhrase', () => {
  it('تعديل', () => {
    expect(eventPhrase({ action: 'updated', entityType: 'store', details: { name: 'متجر النور' } })).toBe(
      'تعديل المتجر «متجر النور»',
    );
  });

  it('ربط التصنيفات: ما رُبط وبماذا، لا «تعديل» وعنوان المتجر', () => {
    const mapping = {
      name: 'متجر النور',
      address: 'دمشق',
      bulk_action: 'assign_trendsy_category',
      bulk_category: 'ألبسة',
      bulk_target: 'أزياء › نساء',
      bulk_count: 12,
    };
    const event = { action: 'updated', entityType: 'store', details: mapping } as const;
    expect(eventPhrase(event)).toBe('ربط تصنيفات المتجر «متجر النور»');
    expect(eventBriefDetail(mapping, 'store')).toBe('القسم «ألبسة» إلى «أزياء › نساء»، 12 منتجاً');
    expect(eventBriefDetail({ ...mapping, bulk_category: '', bulk_count: 1 }, 'store')).toBe(
      'منتجات بلا قسم إلى «أزياء › نساء»، منتج واحد',
    );
  });

  it('حذف بلا اسم', () => {
    expect(eventPhrase({ action: 'deleted', entityType: 'product', details: {} })).toBe('حذف المنتج');
  });
});

describe('تفاصيل الحدث', () => {
  it('eventBriefDetail سعر', () => {
    expect(eventBriefDetail({ price: 2500, currency: 'SYP' }, 'product')).toBe('السعر: 2,500 ل.س');
  });

  it('eventDetailFields: كل الحقول المعبّأة بترتيب العرض', () => {
    expect(eventDetailFields({ price: 2500, currency: 'SYP', name: 'كوكيز' }, 'product')).toEqual([
      { label: 'الاسم', value: 'كوكيز' },
      { label: 'السعر', value: '2,500 ل.س' },
      { label: 'العملة', value: 'ل.س' },
    ]);
  });

  it('eventDetailFields بلا شرطات: الحقول الفارغة لا تُعرض', () => {
    expect(eventDetailFields({ name: 'كوكيز', category: null, description: '  ', variants: [] }, 'product')).toEqual([
      { label: 'الاسم', value: 'كوكيز' },
    ]);
  });
});

import { describe, expect, it } from 'vitest';
import { branchDraft, branchInput } from '@/components/branches/branchDraft';
import { storeDraft, storeInput } from '@/components/stores/storeDraft';
import type { Branch, Store } from '@/lib/types';
import { draftImages, entityDraft, entityErrors, entityImages, entityWarnings } from '../entityDraft';

const shared = {
  id: 'x',
  category: 'ألبسة',
  phone: '+963944123456',
  address: 'دمشق، المزة',
  latitude: 33.5,
  longitude: 36.2,
  openAt: '09:30:00',
  closeAt: '21:00:00',
  notes: 'ملاحظة',
  coverImageUrls: ['stores/a.jpg', 'stores/b.jpg'],
  signageImageUrl: 'stores/s.jpg',
  shamcashWalletId: 'SH-1',
  shamcashQrImageUrl: 'stores/q1.jpg',
  paymeraQrImageUrl: 'stores/q2.jpg',
  createdBy: 'u',
  createdAt: '2026-12-01',
  updatedAt: '2026-12-01',
};
// قيمة مركّبة كتبتها نسخة أخرى: تبقى كما هي ما لم تُعدَّل
const customFields = { المالك: '0912345678', طوابق: 3, ملاحظة: null, أخرى: { a: 1 } } as unknown as Store['customFields'];

const store: Store = {
  ...shared,
  name: 'متجر النور',
  isBranch: false,
  commercialRegister: '12/34',
  customFields,
  nameEn: 'Al Noor',
  description: 'ألبسة نسائية',
  contactName: 'سامر',
  logoImageUrl: 'stores/logo.jpg',
  trendsyCategoryIds: ['root1', 'root2'],
  trendsyMarketId: 'market1',
  closedDays: ['fri'],
};
const branch: Branch = { ...shared, name: 'فرع المزة', storeId: 's1', branchCode: 'BR-1', isActive: false, customFields };

describe('فتح نموذج التعديل ثم الحفظ بلا تغيير', () => {
  it('المتجر: كل الحقول كما كانت', () => {
    expect(storeInput(storeDraft(store), store)).toEqual({
      name: 'متجر النور',
      category: 'ألبسة',
      commercialRegister: '12/34',
      phone: '+963944123456',
      address: 'دمشق، المزة',
      latitude: 33.5,
      longitude: 36.2,
      openAt: '09:30',
      closeAt: '21:00',
      notes: 'ملاحظة',
      coverImageUrls: ['stores/a.jpg', 'stores/b.jpg'],
      signageImageUrl: 'stores/s.jpg',
      shamcashWalletId: 'SH-1',
      shamcashQrImageUrl: 'stores/q1.jpg',
      paymeraWalletId: undefined,
      paymeraQrImageUrl: 'stores/q2.jpg',
      customFields: { المالك: '0912345678', طوابق: '3', ملاحظة: '', أخرى: { a: 1 } },
      nameEn: 'Al Noor',
      description: 'ألبسة نسائية',
      contactName: 'سامر',
      logoImageUrl: 'stores/logo.jpg',
      trendsyCategoryIds: ['root1', 'root2'],
      trendsyMarketId: 'market1',
      closedDays: ['fri'],
    });
  });

  it('الفرع: رمزه وحالته يبقيان، ولا صور تُحذف', () => {
    const input = branchInput(branchDraft(branch), 's1', branch);
    expect(input).toMatchObject({ storeId: 's1', branchCode: 'BR-1', isActive: false, openAt: '09:30', closeAt: '21:00' });
    expect(entityImages(input)).toEqual(entityImages(branch));
  });

  it('سجل بلا ساعات ولا موقع لا يأخذ قيماً لم يُدخلها أحد', () => {
    const bare = { ...store, openAt: '', closeAt: undefined, latitude: undefined, longitude: undefined };
    expect(storeInput(storeDraft(bare), bare)).toMatchObject({
      openAt: '', closeAt: undefined, latitude: undefined, longitude: undefined,
    });
  });
});

it('متجر جديد: كل شيء فارغ، بلا وقت افتتاح افتراضي', () => {
  expect(storeDraft()).toMatchObject({
    openAt: '', closeAt: '', position: undefined, trendsyMarketId: null, closedDays: [],
    shamcash: { enabled: false, id: '' }, paymera: { enabled: false, id: '' },
  });
});

it('تفريغ حقول ترندسي يصل إلى القاعدة null لا undefined', () => {
  const cleared = { ...storeDraft(store), nameEn: ' ', description: '', contactName: '', logoImageUrl: undefined, trendsyMarketId: null };
  expect(storeInput(cleared, store)).toMatchObject({
    nameEn: null, description: null, contactName: null, logoImageUrl: null, trendsyMarketId: null,
  });
});

describe('المحافظ', () => {
  const filled = { ...entityDraft(), name: 'متجر' };

  it('مفعّلة بلا رقم ولا صورة: خطأ باسمها', () => {
    const errors = entityErrors({ ...filled, shamcash: { enabled: true, id: '  ' }, paymera: { enabled: true, id: '', qr: 'q.jpg' } }, 'اسم المتجر', filled);
    expect(errors).toEqual({ shamcash: 'اكتب رقم محفظة شام كاش أو أضف صورة رمز QR' });
  });

  it('إطفاؤها يحذف المعرف والصورة عند الحفظ', () => {
    const draft = storeDraft(store);
    const input = storeInput({ ...draft, shamcash: { ...draft.shamcash, enabled: false } }, store);
    expect(input).toMatchObject({ shamcashWalletId: undefined, shamcashQrImageUrl: undefined, paymeraQrImageUrl: 'stores/q2.jpg' });
    expect(entityImages(input)).not.toContain('stores/q1.jpg');
    const kept = draftImages({ ...draft, logoImageUrl: 'stores/logo.jpg', shamcash: { ...draft.shamcash, enabled: false } });
    expect(kept).toEqual(expect.arrayContaining(['stores/q2.jpg', 'stores/logo.jpg']));
    expect(kept).not.toContain('stores/q1.jpg');
  });
});

describe('entityErrors', () => {
  const check = (patch: object) => entityErrors({ ...entityDraft(), name: 'متجر', ...patch }, 'اسم المتجر', entityDraft());

  it('الهاتف والعنوان اختياريان، والمكتوب منهما يُفحص', () => {
    expect(check({})).toBeNull();
    expect(check({ phone: '٠٩٤٤ ١٢٣ ٤٥٦', address: 'حلب' })).toBeNull();
    expect(check({ phone: '123', address: 'حل' })).toEqual({ phone: 'رقم الهاتف غير صحيح', address: 'العنوان قصير جداً' });
  });

  it('الهاتف من 7 إلى 15 رقماً، واسم الشخص المسؤول حتى 120 حرفاً', () => {
    expect(check({ phone: '+963 (944) 123-456', contactName: ` ${'م'.repeat(119)}🙂 ` })).toBeNull();
    expect(check({ phone: '1234567890123456', contactName: 'م'.repeat(121) })).toEqual({
      phone: 'رقم الهاتف غير صحيح', contactName: 'حتى 120 حرفاً',
    });
  });

  it('قيمة محفوظة لا تصلح: تنبيه لا يوقف الحفظ ما لم يغيّرها المستخدم', () => {
    const opened = storeDraft({ ...store, phone: '0944123456 / 0933123456', contactName: 'م'.repeat(130) });
    const renamed = { ...opened, name: 'النور الجديد' };
    expect(entityErrors(renamed, 'اسم المتجر', opened)).toBeNull();
    expect(entityWarnings(renamed, opened)).toEqual({ phone: 'رقم الهاتف غير صحيح', contactName: 'حتى 120 حرفاً' });

    const changed = { ...opened, phone: '12', contactName: 'م'.repeat(121) };
    expect(entityErrors(changed, 'اسم المتجر', opened)).toEqual({ phone: 'رقم الهاتف غير صحيح', contactName: 'حتى 120 حرفاً' });
    expect(entityWarnings(changed, opened)).toEqual({});
    expect(entityWarnings(storeDraft(store), storeDraft(store))).toEqual({});
  });

  it('الإغلاق بعد الافتتاح حتى آخر اليوم، والوقت الواحد يكفي', () => {
    const closeAt = 'اختر وقتاً بعد الافتتاح، حتى 11:59 م';
    for (const hours of [['11:00', '07:00'], ['11:00', '11:00'], ['10:00', '00:00']]) {
      expect(check({ openAt: hours[0], closeAt: hours[1] })).toEqual({ closeAt });
    }
    for (const hours of [['09:30', '10:00'], ['10:00', '23:59'], ['10:00', ''], ['', '07:00']]) {
      expect(check({ openAt: hours[0], closeAt: hours[1] })).toBeNull();
    }
  });

  it('ساعات محفوظة مقلوبة: تنبيه إلى أن يغيّرها المستخدم، وتغيير أحد الوقتين يفحصهما', () => {
    const opened = storeDraft({ ...store, openAt: '11:00:00', closeAt: '07:00:00' });
    const closeAt = 'اختر وقتاً بعد الافتتاح، حتى 11:59 م';
    const renamed = { ...opened, name: 'النور الجديد' };
    expect(entityErrors(renamed, 'اسم المتجر', opened)).toBeNull();
    expect(entityWarnings(renamed, opened)).toEqual({ closeAt });

    const moved = { ...opened, openAt: '10:00' };
    expect(entityErrors(moved, 'اسم المتجر', opened)).toEqual({ closeAt });
    expect(entityWarnings(moved, opened)).toEqual({});
    expect(entityErrors({ ...opened, closeAt: '19:00' }, 'اسم المتجر', opened)).toBeNull();
  });

  it('الاسم مطلوب', () => {
    expect(check({ name: ' ' })).toEqual({ name: 'اسم المتجر مطلوب' });
  });

  it('حقل مخصّص تضيع قيمته عند الحفظ يُنبَّه عليه في صفه، والصف الفارغ يُهمَل', () => {
    const row = (label: string, value: string) => ({ label, value });
    expect(check({ customFields: [row('هاتف', '111'), row(' هاتف ', '222'), row('', ''), row(' ', 'قيمة')] })).toEqual({
      customFields: [null, 'اسم الحقل مكرر', null, 'اكتب اسم الحقل'],
    });
    expect(check({ customFields: [row('هاتف', '111'), row('بلا قيمة', ''), row('', ' ')] })).toBeNull();
  });
});

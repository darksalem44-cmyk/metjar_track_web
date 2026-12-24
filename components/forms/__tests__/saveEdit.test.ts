import { beforeEach, describe, expect, it, vi } from 'vitest';
import { deleteImageObjects } from '@/lib/supabase';
import { mergeEdit, saveEdit } from '../saveEdit';

vi.mock('@/lib/supabase', () => ({
  deleteImageObjects: vi.fn(async () => {}),
  removedImages: (before: (string | undefined)[], now: (string | undefined)[]) => before.filter((p) => p && !now.includes(p)),
}));

interface Row {
  id: string;
  name?: string;
  notes?: string;
  isActive: boolean;
  latitude?: number;
  longitude?: number;
  coverImageUrls: string[];
  signageImageUrl?: string;
  customFields: Record<string, string>;
}
const opened: Row = {
  id: 'b1', name: 'المزه', notes: 'قديمة', isActive: true, latitude: 1, longitude: 2,
  coverImageUrls: ['a', 'b'], signageImageUrl: 's1', customFields: { المالك: 'سامر', طوابق: '2' },
};
const merge = (mine: Partial<Row>, theirs: Partial<Row>) => mergeEdit({ ...opened, ...mine }, opened, { ...opened, ...theirs });

describe('دمج التعديل مع ما حفظه زميل بعد فتح النموذج', () => {
  it('ما لم يلمسه المستخدم يبقى كما حفظه الزميل، وما غيّره الاثنان لمن حفظ أخيراً', () => {
    expect(merge({ name: 'المزة' }, { isActive: false, signageImageUrl: 's2', notes: undefined, name: 'مزة' })).toEqual({
      ...opened, name: 'المزة', isActive: false, signageImageUrl: 's2', notes: undefined,
    });
  });

  it('تفريغ حقل تغيير، ولو لم يلمسه الزميل', () => {
    expect(merge({ notes: undefined }, {})).not.toHaveProperty('notes');
  });

  it('الموقع نقطة واحدة: لا نصف من كل طرف', () => {
    expect(merge({ longitude: 9 }, { latitude: 7, longitude: 8 })).toMatchObject({ latitude: 1, longitude: 9 });
    expect(merge({}, { latitude: 7, longitude: 8 })).toMatchObject({ latitude: 7, longitude: 8 });
    expect(merge({ latitude: undefined, longitude: undefined }, { latitude: 7 })).toMatchObject({ latitude: undefined, longitude: undefined });
  });

  it('الصور والحقول المخصّصة تُدمج واحدة واحدة', () => {
    const merged = merge(
      { coverImageUrls: ['b', 'mine'], customFields: { المالك: 'سامر', هاتف: '1' } },
      { coverImageUrls: ['a', 'b', 'theirs'], customFields: { المالك: 'ليلى', طوابق: '2', مصعد: 'نعم' } },
    );
    expect(merged.coverImageUrls).toEqual(['b', 'mine', 'theirs']);
    expect(merged.customFields).toEqual({ المالك: 'ليلى', مصعد: 'نعم', هاتف: '1' });
    expect(merge({ coverImageUrls: ['a', 'b', 'c'] }, { coverImageUrls: ['b'] }).coverImageUrls).toEqual(['b', 'c']);
  });
});

describe('saveEdit', () => {
  const update = vi.fn(async () => {});
  const fetchById = vi.fn<(id: string) => Promise<Row | null>>();
  const save = (mine: Partial<Row>) =>
    saveEdit({ ...opened, ...mine }, opened, { inputOf: (row) => row, fetchById, update, goneText: 'الفرع محذوف' });

  beforeEach(() => vi.clearAllMocks());

  it('بلا تغيير لا يُرسل أي طلب', async () => {
    await save({});
    expect(fetchById).not.toHaveBeenCalled();
    expect(update).not.toHaveBeenCalled();
  });

  it('سجل حُذف بعد فتح النموذج: رسالته، ولا كتابة', async () => {
    fetchById.mockResolvedValue(null);
    await expect(save({ name: 'المزة' })).rejects.toBe('الفرع محذوف');
    expect(update).not.toHaveBeenCalled();
  });

  it('تُحذف الصور التي لم يعد السجل يستعملها، بعد نجاح الحفظ فقط', async () => {
    const current = { ...opened, coverImageUrls: ['a', 'b', 'theirs'] };
    fetchById.mockResolvedValue(current);
    update.mockRejectedValueOnce('تعذّر الاتصال بالخادم');
    await expect(save({ signageImageUrl: 's2', coverImageUrls: ['a'] })).rejects.toBe('تعذّر الاتصال بالخادم');
    expect(deleteImageObjects).not.toHaveBeenCalled();

    vi.mocked(deleteImageObjects).mockRejectedValueOnce(new Error('storage'));
    await save({ signageImageUrl: 's2', coverImageUrls: ['a'] });
    expect(update).toHaveBeenLastCalledWith('b1', { ...opened, signageImageUrl: 's2', coverImageUrls: ['a', 'theirs'] }, current);
    expect(deleteImageObjects).toHaveBeenCalledExactlyOnceWith(['b', 's1']);
  });
});

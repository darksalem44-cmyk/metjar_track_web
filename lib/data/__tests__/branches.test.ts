import { beforeEach, describe, expect, it, vi } from 'vitest';
import { branchDraft, branchInput } from '@/components/branches/branchDraft';
import { saveEdit } from '@/components/forms/saveEdit';
import { updateBranch } from '@/lib/data/branches';
import type { Branch } from '@/lib/types';
import { answer, argsOf, queries, resetSupabase } from '../../__tests__/helpers/supabase';

vi.mock('@/lib/supabase', async () => ({
  ...(await import('../../__tests__/helpers/supabase')),
  deleteImageObjects: async () => {},
  removedImages: () => [],
}));

/** فرع كتبته نسخ قديمة: رقم مخزّن رقماً، وهاتف بمسافات، وعنوان غير مشذّب، ونصف موقع. */
const saved: Branch = {
  id: 'b1', storeId: 's1', name: 'المزة', branchCode: 'BR-1', phone: '2211334 - 2233445', address: 'دمشق ', latitude: 33.5,
  openAt: '08:00:00', closeAt: '20:30:00', isActive: true, coverImageUrls: ['a.jpg'], createdBy: 'u', createdAt: '2026-12-01', updatedAt: '2026-12-01',
  customFields: { طوابق: 5, note: null } as unknown as Branch['customFields'],
};
/** ما يفعله نموذج الفرع: يفتح ثم يُعدَّل فيه ما في patch ثم يُحفظ. */
const edit = (patch: Partial<ReturnType<typeof branchDraft>>, stored = saved) =>
  saveEdit(branchInput({ ...branchDraft(saved), ...patch }, 's1', saved), saved, {
    inputOf: (branch) => branchInput(branchDraft(branch), 's1', branch),
    fetchById: async () => stored,
    update: updateBranch,
    goneText: 'محذوف',
  });
const sent = () => argsOf(queries[0], 'update')?.[0];

beforeEach(resetSupabase);

describe('تعديل الفرع', () => {
  it('تغيير الاسم يرسل الاسم وحده', async () => {
    answer('branches', { data: { id: 'b1' } });
    await edit({ name: 'المزة الجديد' });
    expect(sent()).toEqual({ name: 'المزة الجديد', updated_at: expect.any(String) });
  });

  it('ما عدّله زميل بعد فتح النموذج لا يُعاد إرساله', async () => {
    answer('branches', { data: { id: 'b1' } });
    await edit({ notes: 'خلف الجامع' }, { ...saved, name: 'اسم من زميل', isActive: false });
    expect(sent()).toEqual({ notes: 'خلف الجامع', updated_at: expect.any(String) });
  });

  it('الموقع يُرسل كاملاً، وإفراغ الحقل يصل null', async () => {
    answer('branches', { data: { id: 'b1' } });
    await edit({ position: { latitude: 33.5, longitude: 36.2 }, closeAt: '' });
    expect(sent()).toEqual({ latitude: 33.5, longitude: 36.2, close_at: null, updated_at: expect.any(String) });
  });

  it('بلا اختلاف عن المحفوظ لا يُرسل شيء', async () => {
    expect(await updateBranch('b1', branchInput(branchDraft(saved), 's1', saved), saved)).toBe(saved);
    expect(queries).toHaveLength(0);
  });
});

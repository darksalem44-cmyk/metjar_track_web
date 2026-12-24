import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';
import type { CategoryMapRow } from '@/lib/data/trendsy';
import type { ExportPlan } from '@/lib/trendsy/csv';
import { indexReference } from '@/lib/trendsy/reference';
import { AssignedDialog, assignStep, mappingSummary, MappingRow } from '../CategoryMappingPage';
import { ExportSummary, stockQuantity } from '../TrendsyExportPage';

vi.mock('@/lib/supabase', () => ({ supabase: {} }));
// لا DOM في الاختبارات: النافذة تُرسم مكانها بدل body
vi.mock('react-dom', async (original) => ({
  ...(await original<typeof import('react-dom')>()),
  createPortal: (node: React.ReactNode) => node,
}));
vi.stubGlobal('document', { body: {} });

const row = (over: Partial<CategoryMapRow>): CategoryMapRow => ({ category: 'أحذية', total: 10, assigned: 0, targets: [], ...over });
const text = (node: React.ReactNode) => renderToStaticMarkup(node).replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ');
const index = indexReference({
  categories: ['a', 'b', 'c', 'd'].map((id, sort) => ({
    id, slug: id, rootId: id, nameAr: id, pathAr: `الألبسة › ${id}`, depth: 1, sort, isLeaf: true, isActive: true, fields: [],
  })),
  attributes: [], units: [], markets: [],
});

describe('ربط التصنيفات', () => {
  it('الملخص: 100% فقط حين تكون كل المنتجات مربوطة', () => {
    expect(mappingSummary([row({ total: 300, assigned: 299 })])).toEqual({ total: 300, assigned: 299, percent: 99 });
    expect(mappingSummary([row({ assigned: 10 }), row({ category: '', total: 2, assigned: 2 })])).toEqual({ total: 12, assigned: 12, percent: 100 });
    expect(mappingSummary([])).toEqual({ total: 0, assigned: 0, percent: 0 });
  });

  it('السؤال يظهر فقط إن كانت في القسم منتجات بتصنيف آخر', () => {
    expect(assignStep(row({}), 'a')).toBe('assign');
    expect(assignStep(row({ assigned: 4, targets: ['a'] }), 'a')).toBe('assign');
    expect(assignStep(row({ assigned: 10, targets: ['a'] }), 'a')).toBe('none');
    expect(assignStep(row({ assigned: 4, targets: ['b'] }), 'a')).toBe('ask');
    expect(assignStep(row({ assigned: 10, targets: ['a', 'b'] }), 'a')).toBe('ask');
  });

  const mapped = (over: Partial<CategoryMapRow>, onChoose?: () => void, withIndex = true) =>
    text(<MappingRow row={row(over)} index={withIndex ? index : null} saving={false} disabled={false} onChoose={onChoose} />);

  it('الصف: القسم والعدد والتقدم والتصنيفات الحالية', () => {
    const html = mapped({ category: '', total: 1200, assigned: 7, targets: ['a', 'b', 'c', 'd'] }, () => {});
    expect(html).toContain('بلا قسم 1,200 منتج · ربط 7 من 1,200 ربط');
    expect(html).toContain('الألبسة › a الألبسة › b الألبسة › c و1 غيرها');
    expect(mapped({ assigned: 10, targets: ['gone'] }, () => {})).toContain('تغيير تصنيف لم يعد في ترندسي');
    expect(mapped({ assigned: 10, targets: ['a'] }, undefined, false)).toMatch(/من 10 تصنيف محفوظ/);
  });

  it('لا زر لمن لا يملك التعديل', () => {
    expect(renderToStaticMarkup(<MappingRow row={row({})} index={index} saving={false} disabled={false} />)).not.toContain('<button');
  });

  it('خيار «غير المربوطة فقط» يختفي إن لم يبقَ منها شيء', () => {
    const dialog = (assigned: number) =>
      text(<AssignedDialog row={row({ assigned, targets: ['b'] })} target="الألبسة › a" onAssign={() => {}} onClose={() => {}} />);
    expect(dialog(4)).toMatch(/ربط غير المربوطة فقط \(6\).*استبدال الكل \(10\)/);
    expect(dialog(10)).not.toContain('غير المربوطة');
    expect(dialog(10)).toContain('استبدال الكل (10)');
  });
});

describe('تصدير إلى ترندسي', () => {
  const plan = (over: Partial<ExportPlan>): ExportPlan => ({
    groups: [], exportable: 0, notReady: 0, multiOption: 0, missingRate: 0,
    skus: new Map(), repeatedSkus: 0, withUnit: 0, withExtraCategories: 0, alwaysAvailable: 0, ...over,
  });
  const summary = (over: Partial<ExportPlan>) => text(<ExportSummary plan={plan(over)} onShowNotReady={() => {}} />);

  it('ما لا يدخل الملف ولماذا', () => {
    const html = summary({ exportable: 1500, notReady: 3, multiOption: 4, missingRate: 2 });
    expect(html).toContain('1,500 قابلة للتصدير 3 غير جاهزة عرض المنتجات غير الجاهزة');
    expect(html).toContain('منتجات بأكثر من صنف: 4 — أدخلها من معالج المنتج في ترندسي لأن ملف الاستيراد يحمل صنفاً واحداً');
    expect(html).toContain('منتجات تنتظر سعر الصرف: 2');
    expect(html).toContain('الصور لا تدخل في الملف: أضفها في ترندسي بعد الاستيراد');
  });

  it('ما يُكمَل في ترندسي بعد الاستيراد، بعدده', () => {
    const html = summary({ exportable: 20, withUnit: 3, withExtraCategories: 11, alwaysAvailable: 4, repeatedSkus: 5 });
    expect(html).toContain('منتجات بوحدة بيع: 3 — اختر الوحدة في ترندسي بعد الاستيراد');
    expect(html).toContain('منتجات بتصنيفات إضافية: 11 — أضفها في ترندسي');
    expect(html).toContain('منتجات «متوفر دائماً»: 4 — كميتها في الملف 9999');
    expect(html).toContain('منتجات برمز مكرر على منتج آخر: 5 — أُضيفت لاحقة إلى الرمز');
  });

  it('بلا نواقص لا يظهر إلا العدد وسطر الصور', () => {
    expect(summary({ exportable: 5 }).trim()).toBe('5 قابلة للتصدير 0 غير جاهزة الصور لا تدخل في الملف: أضفها في ترندسي بعد الاستيراد');
  });

  it('الكمية الافتراضية عدد صحيح من 0 إلى مليون', () => {
    expect(stockQuantity('10')).toBe(10);
    expect(stockQuantity('٠')).toBe(0);
    expect(stockQuantity('1000000')).toBe(1_000_000);
    for (const bad of ['', '1000001', '2.5', '-1', 'س']) expect(stockQuantity(bad)).toBeNull();
  });
});

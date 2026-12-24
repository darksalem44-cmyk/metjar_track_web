import { unitLabels } from '@/lib/constants';
import { normalizeDigits } from '@/lib/format';
import type {
  TrendsyAttribute,
  TrendsyCategory,
  TrendsyCategoryField,
  TrendsyFieldLevel,
  TrendsyMarket,
  TrendsyReference,
  TrendsyUnit,
} from '@/lib/types';

/** ما يلزم لتحويل الرموز المخزّنة إلى نصوص عربية. */
export interface TrendsyLabels {
  attribute(code: string): TrendsyAttribute | undefined;
  /** رمز الوحدة للعرض: من ترندسي، ثم قائمة التطبيق القديمة، ثم الرمز كما هو. */
  unitSymbol(code: string): string;
}

export interface CategoryGroup {
  root: TrendsyCategory;
  leaves: TrendsyCategory[];
}

/** حقل تصنيف مع تعريف خاصيته، جاهز للعرض في النموذج. */
export interface FormField extends TrendsyCategoryField {
  attribute: TrendsyAttribute;
}

export interface TrendsyIndex extends TrendsyLabels {
  reference: TrendsyReference;
  /** أي تصنيف بمعرّفه، حتى المعطّل منها (منتجات قديمة قد تشير إليه). */
  category(id?: string | null): TrendsyCategory | undefined;
  market(id?: string | null): TrendsyMarket | undefined;
  /** التصنيفات الرئيسية النشطة. */
  roots: TrendsyCategory[];
  /** الأسواق النشطة مجمّعة حسب النوع (العناوين في marketKindLabels). */
  marketGroups: { kind: string; markets: TrendsyMarket[] }[];
  /** وحدات «وحدة البيع» النشطة. وحدة الصنف الحالية تبقى قابلة للاختيار ولو سُحبت أو لم تكن من وحدات ترندسي. */
  unitChoices(current?: string): TrendsyUnit[];
  /**
   * حقول التصنيف في مستوى واحد، الإلزامية أولاً. حقل لا تعريف لخاصيته أو نوعها أحدث من هذه النسخة
   * لا يمكن عرضه فيُترك، وقيمته المحفوظة تبقى.
   */
  formFields(category: TrendsyCategory | undefined, level: TrendsyFieldLevel): FormField[];
  /**
   * التصنيفات النهائية النشطة مجمّعة تحت جذورها، ضمن rootIds إن كانت محدّدة
   * (تصنيفات المتجر)، ومطابقة لنص البحث في الاسم العربي أو الإنجليزي أو المسار.
   */
  leafGroups(filter?: { rootIds?: string[]; search?: string; excludeIds?: string[] }): CategoryGroup[];
}

const FIELD_TYPES = new Set<string>(['select', 'multi_select', 'number', 'text', 'boolean'] satisfies TrendsyAttribute['type'][]);

/** يوحّد النص للبحث: بلا تشكيل، والألف والياء والتاء المربوطة بصورة واحدة. */
export function searchText(text: string): string {
  return normalizeDigits(text)
    .toLowerCase()
    .replace(/[\u064B-\u0652\u0640]/g, '')
    .replace(/[أإآٱ]/g, 'ا')
    .replace(/ى/g, 'ي')
    .replace(/ة/g, 'ه')
    .trim();
}

/** تطابق البحث: كل كلمة مكتوبة موجودة في أحد النصوص. */
export function matchesSearch(query: string, ...texts: (string | undefined)[]): boolean {
  const haystack = searchText(texts.filter(Boolean).join(' '));
  return searchText(query)
    .split(/\s+/)
    .every((word) => haystack.includes(word));
}

/** نصوص العرض من جداول الخصائص والوحدات وحدها (تكفي لعناوين الأصناف وملف التصدير). */
export function trendsyLabels(source: { attributes: TrendsyAttribute[]; units: TrendsyUnit[] }): TrendsyLabels {
  const attributes = new Map(source.attributes.map((a) => [a.code, a]));
  const symbols = new Map(source.units.map((u) => [u.code, u.symbol]));
  return {
    attribute: (code) => attributes.get(code),
    unitSymbol: (code) => symbols.get(code) ?? unitLabels[code] ?? code,
  };
}

/** قبل وصول المراجع: تظهر الرموز كما هي بدل النصوص العربية. */
export const emptyLabels: TrendsyLabels = trendsyLabels({ attributes: [], units: [] });

const indexes = new WeakMap<TrendsyReference, TrendsyIndex>();

export function indexReference(reference: TrendsyReference): TrendsyIndex {
  const existing = indexes.get(reference);
  if (existing) return existing;

  const byId = new Map(reference.categories.map((c) => [c.id, c]));
  const markets = new Map(reference.markets.map((m) => [m.id, m]));
  const active = reference.categories.filter((c) => c.isActive).sort((a, b) => a.sort - b.sort);
  const roots = active.filter((c) => c.depth === 0);
  const leaves = active.filter((c) => c.isLeaf);

  const labels = trendsyLabels(reference);
  const units = reference.units.filter((u) => u.isActive !== false).sort((a, b) => a.sort - b.sort);

  const activeMarkets = reference.markets.filter((m) => m.isActive).sort((a, b) => a.sort - b.sort);
  const marketGroups = [...new Set(activeMarkets.map((m) => m.kind))].map((kind) => ({
    kind,
    markets: activeMarkets.filter((m) => m.kind === kind),
  }));

  const index: TrendsyIndex = {
    ...labels,
    reference,
    category: (id) => (id ? byId.get(id) : undefined),
    market: (id) => (id ? markets.get(id) : undefined),
    roots,
    marketGroups,
    unitChoices(current) {
      if (!current || units.some((u) => u.code === current)) return units;
      const name = labels.unitSymbol(current);
      const withdrawn = reference.units.find((u) => u.code === current);
      return [...units, withdrawn ?? { code: current, dimension: '', symbol: name, nameAr: name, sort: units.length }];
    },
    formFields(category, level) {
      const fields = (category?.fields ?? [])
        .filter((f) => f.level === level)
        .flatMap((f) => {
          const attribute = labels.attribute(f.code);
          return attribute && FIELD_TYPES.has(attribute.type) ? [{ ...f, attribute }] : [];
        });
      return [...fields.filter((f) => f.required), ...fields.filter((f) => !f.required)];
    },
    leafGroups({ rootIds = [], search = '', excludeIds = [] } = {}) {
      return roots
        .filter((root) => rootIds.length === 0 || rootIds.includes(root.id))
        .map((root) => ({
          root,
          leaves: leaves.filter(
            (c) =>
              c.rootId === root.id &&
              !excludeIds.includes(c.id) &&
              (!search.trim() || matchesSearch(search, c.nameAr, c.nameEn, c.pathAr)),
          ),
        }))
        .filter((group) => group.leaves.length > 0);
    },
  };
  indexes.set(reference, index);
  return index;
}

// ─────────────── اسم المحفوظ ───────────────
// ما لا يُعرف اسمه يبقى ظاهراً كاختيار قائم بدل أن يبدو الحقل فارغاً

/** مسار التصنيف المحفوظ، حتى المعطّل. index: null قبل وصول المراجع. */
export function categoryName(index: TrendsyIndex | null, id: string): string {
  return index?.category(id)?.pathAr ?? (index ? 'تصنيف لم يعد في ترندسي' : 'تصنيف محفوظ');
}

/** اسم السوق المحفوظ، حتى المعطّل. */
export function marketName(index: TrendsyIndex | null, id: string): string {
  return index?.market(id)?.nameAr ?? (index ? 'سوق لم يعد في ترندسي' : 'سوق محفوظ');
}

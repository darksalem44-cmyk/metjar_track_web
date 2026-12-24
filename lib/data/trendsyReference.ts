import { supabase } from '@/lib/supabase';
import { persistentRead, persistentWrite } from '@/lib/cache';
import type { TrendsyReference } from '@/lib/types';
import type { Row } from './base';

/** المراجع: تصنيفات ترندسي وخصائصها ووحداتها وأسواقها، كما تصل من جداول trendsy_*. */

const REFERENCE_KEY = 'trendsy_reference';
/** تتزامن المراجع مع ترندسي مرة كل ليلة. */
const REFERENCE_FRESH_MS = 24 * 60 * 60 * 1000;
export const REFERENCE_ERROR = 'تعذّر تحميل تصنيفات ترندسي';

export interface TrendsyReferenceState {
  reference: TrendsyReference | null;
  /** يُعرض مع زر إعادة المحاولة؛ لا يظهر ما دامت نسخة محفوظة معروضة. */
  error: string | null;
}

let state: TrendsyReferenceState = { reference: null, error: null };
let loadedAt = 0;
let inFlight: Promise<TrendsyReference> | null = null;
const listeners = new Set<() => void>();

function setReferenceState(next: TrendsyReferenceState): void {
  state = next;
  for (const listener of listeners) listener();
}

export function subscribeTrendsyReference(listener: () => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

export function getTrendsyReferenceState(): TrendsyReferenceState {
  return state;
}

function mapReference(categories: Row[], attributes: Row[], units: Row[], markets: Row[]): TrendsyReference {
  return {
    categories: categories.map((r) => ({
      id: r.id,
      slug: r.slug,
      parentId: r.parent_id ?? undefined,
      rootId: r.root_id,
      nameAr: r.name_ar,
      nameEn: r.name_en ?? undefined,
      pathAr: r.path_ar,
      depth: r.depth,
      sort: r.sort,
      isLeaf: !!r.is_leaf,
      isActive: !!r.is_active,
      fields: r.fields ?? [],
    })),
    attributes: attributes.map((r) => ({
      code: r.code,
      labelAr: r.label_ar,
      type: r.type,
      unit: r.unit ?? undefined,
      options: ((r.options ?? []) as Row[]).map((o) => ({ code: o.code, label: o.label, color: o.color ?? undefined })),
    })),
    units: units.map((r) => ({
      code: r.code,
      dimension: r.dimension,
      symbol: r.symbol,
      nameAr: r.name_ar,
      sort: r.sort,
      isActive: !!r.is_active,
    })),
    markets: markets.map((r) => ({
      id: r.id,
      code: r.code,
      slug: r.slug,
      nameAr: r.name_ar,
      kind: r.kind,
      governorate: r.governorate ?? undefined,
      sort: r.sort,
      isActive: !!r.is_active,
    })),
  };
}

async function fetchReference(): Promise<TrendsyReference> {
  const results = await Promise.all([
    supabase
      .from('trendsy_categories')
      .select('id, slug, parent_id, root_id, name_ar, name_en, path_ar, depth, sort, is_leaf, is_active, fields')
      .order('sort'),
    supabase.from('trendsy_attributes').select('code, label_ar, type, unit, options').order('code'),
    supabase.from('trendsy_units').select('code, dimension, symbol, name_ar, sort, is_active').order('sort'),
    supabase.from('trendsy_markets').select('id, code, slug, name_ar, kind, governorate, sort, is_active').order('sort'),
  ]);
  // جدول فارغ بلا خطأ = جلسة منتهية (سياسة القراءة للمسجّلين فقط)؛ لا يُخزَّن فوق نسخة صالحة
  if (results.some((r) => r.error || !r.data?.length)) throw REFERENCE_ERROR;
  const [categories, attributes, units, markets] = results.map((r) => r.data as Row[]);
  return mapReference(categories, attributes, units, markets);
}

function refreshReference(): Promise<TrendsyReference> {
  if (state.error) setReferenceState({ reference: null, error: null });
  inFlight ??= fetchReference()
    .then((reference) => {
      loadedAt = Date.now();
      persistentWrite(REFERENCE_KEY, reference);
      setReferenceState({ reference, error: null });
      return reference;
    })
    .catch((error) => {
      if (!state.reference) setReferenceState({ reference: null, error: REFERENCE_ERROR });
      throw error;
    })
    .finally(() => {
      inFlight = null;
    });
  return inFlight;
}

/**
 * المراجع من الذاكرة ثم التخزين المحلي ثم الشبكة. نسخة أقدم من يوم تُعرض فوراً
 * وتُحدَّث في الخلفية. يرمي REFERENCE_ERROR فقط حين لا توجد أي نسخة.
 * fresh ينتظر أحدث نسخة من الخادم (قبل التصدير)، ويكتفي بالمحفوظة إن تعذّرت.
 */
export async function loadTrendsyReference({ fresh = false }: { fresh?: boolean } = {}): Promise<TrendsyReference> {
  if (!state.reference) {
    const stored = persistentRead<TrendsyReference>(REFERENCE_KEY);
    if (stored) {
      loadedAt = stored.at;
      setReferenceState({ reference: stored.data, error: null });
    }
  }
  const saved = state.reference;
  if (!saved) return refreshReference();
  if (fresh) return refreshReference().catch(() => saved);
  if (Date.now() - loadedAt > REFERENCE_FRESH_MS) refreshReference().catch(() => {});
  return saved;
}

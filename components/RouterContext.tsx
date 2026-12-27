'use client';

import React, { createContext, useContext, useState, useCallback, useMemo, useEffect, useRef } from 'react';
import { isReadinessFilter, type ReadinessFilter } from '@/lib/trendsy/missing';
import type { ProductDraft } from '@/lib/trendsy/draft';
import type { ActivityActorRole } from '@/lib/types';
import type { PeriodSelection } from './activities/period';
import { discardUnsavedChanges, hasUnsavedChanges } from './forms/unsavedChanges';
import { KEPT_KEY } from './keptState';
import { ConfirmDialog } from './ui/modals';

/** حقول «تصدير إلى ترندسي» كما كُتبت. */
export interface ExportInputs {
  usdRate: string;
  tryRate: string;
  stock: string;
}

export type View =
  | { name: 'home' }
  | { name: 'stores-list' }
  | { name: 'store-details'; storeId: string }
  | { name: 'store-form'; storeId?: string }
  | { name: 'store-qr'; storeId: string }
  /** «ربط التصنيفات» لمتجر واحد. */
  | { name: 'category-map'; storeId: string }
  | { name: 'branches'; storeId: string }
  | { name: 'branch-form'; storeId: string; branchId?: string }
  | { name: 'branch-details'; storeId: string; branchId: string }
  | {
      name: 'products';
      scope: { type: 'all' } | { type: 'store'; storeId: string } | { type: 'branch'; storeId: string; branchId: string };
      /** فلتر «الحالة»: جاهز لترندسي، أو ينقصه شيء، أو رمز ناقص واحد. */
      status?: ReadinessFilter;
    }
  | {
      name: 'product-form';
      storeId: string;
      productId?: string;
      /** فرع المنتج الجديد حين تُفتح الإضافة من شاشة فرع. */
      branchId?: string;
      /** ما كُتب في الإضافة السريعة. يبقى في سجل المتصفح ولا يظهر في العنوان. */
      draft?: ProductDraft;
    }
  | { name: 'product-details'; productId: string }
  | { name: 'employees' }
  | { name: 'merchants' }
  | { name: 'accounts' }
  /** بلا type: كل الحسابات. */
  | { name: 'activities'; type?: 'merchants' | 'employees' }
  | {
      name: 'user-report';
      actorId: string;
      role: ActivityActorRole;
      actorName?: string;
      actorEmail?: string;
      /** فترة القائمة التي فُتح منها. تبقى في سجل المتصفح ولا تظهر في العنوان. */
      period?: PeriodSelection;
    }
  | { name: 'alerts' }
  | { name: 'alerts-archive' }
  | { name: 'activity-trends' }
  | { name: 'backup' }
  | { name: 'store-product-stats' }
  /** «تصدير إلى ترندسي»؛ storeId يختار المتجر مسبقاً. */
  | {
      name: 'trendsy-export';
      storeId?: string;
      /** تبقى في سجل المتصفح فيجدها من يعود إلى الشاشة، ولا تظهر في العنوان. */
      inputs?: ExportInputs;
    }
  | { name: 'profile' };

export interface RouterContextValue {
  stack: View[];
  push: (view: View) => void;
  pop: () => void;
  replace: (view: View) => void;
  reset: (view: View) => void;
  canPop: boolean;
}

const RouterContext = createContext<RouterContextValue | null>(null);

export function useRouter(): RouterContextValue {
  const ctx = useContext(RouterContext);
  if (!ctx) throw new Error('useRouter must be used within RouterProvider');
  return ctx;
}

// ─────────────── تحويل بين View ومسار URL ───────────────

export function viewToPath(view: View): string {
  switch (view.name) {
    case 'home':
      return '/';
    case 'stores-list':
      return '/stores';
    case 'store-form':
      return view.storeId ? `/stores/${view.storeId}/edit` : '/stores/new';
    case 'store-details':
      return `/stores/${view.storeId}`;
    case 'store-qr':
      return `/stores/${view.storeId}/qr`;
    case 'category-map':
      return `/stores/${view.storeId}/categories`;
    case 'branches':
      return `/stores/${view.storeId}/branches`;
    case 'branch-form':
      return view.branchId
        ? `/stores/${view.storeId}/branches/${view.branchId}/edit`
        : `/stores/${view.storeId}/branches/new`;
    case 'branch-details':
      return `/stores/${view.storeId}/branches/${view.branchId}`;
    case 'products': {
      const suffix = view.status ? `?status=${view.status}` : '';
      if (view.scope.type === 'store') return `/products/store/${view.scope.storeId}${suffix}`;
      if (view.scope.type === 'branch') return `/products/branch/${view.scope.storeId}/${view.scope.branchId}${suffix}`;
      return `/products${suffix}`;
    }
    case 'product-form': {
      const query = `store=${view.storeId}${view.branchId ? `&branch=${view.branchId}` : ''}`;
      return view.productId ? `/products/${view.productId}/edit?${query}` : `/products/new?${query}`;
    }
    case 'product-details':
      return `/products/${view.productId}`;
    case 'employees':
      return '/employees';
    case 'merchants':
      return '/merchants';
    case 'accounts':
      return '/accounts';
    case 'activities':
      return view.type ? `/activities?type=${view.type}` : '/activities';
    case 'user-report': {
      const params = new URLSearchParams();
      params.set('role', view.role);
      if (view.actorName) params.set('name', view.actorName);
      if (view.actorEmail) params.set('email', view.actorEmail);
      return `/activities/${view.actorId}?${params.toString()}`;
    }
    case 'alerts':
      return '/alerts';
    case 'alerts-archive':
      return '/alerts/archive';
    case 'activity-trends':
      return '/activities/trends';
    case 'backup':
      return '/backup';
    case 'store-product-stats':
      return '/store-product-stats';
    case 'trendsy-export':
      return view.storeId ? `/trendsy-export?store=${view.storeId}` : '/trendsy-export';
    case 'profile':
      return '/profile';
    default:
      return '/';
  }
}

/** فلتر «الحالة» من الرابط، ومنه روابط «غير المسعّرة» القديمة (?price=0). */
function readStatus(q: URLSearchParams): { status?: ReadinessFilter } {
  const status = q.get('status');
  if (isReadinessFilter(status)) return { status };
  return q.get('price') === '0' ? { status: 'price' } : {};
}

export function pathToView(pathname: string, search: string): View | null {
  const q = new URLSearchParams(search);
  const s = pathname.split('/').filter(Boolean);
  const at = (i: number) => s[i];

  if (s.length === 0) return { name: 'home' };

  if (s[0] === 'stores') {
    if (s.length === 1) return { name: 'stores-list' };
    if (s.length === 2) return at(1) === 'new' ? { name: 'store-form' } : { name: 'store-details', storeId: at(1)! };
    if (s.length === 3 && at(2) === 'edit') return { name: 'store-form', storeId: at(1)! };
    if (s.length === 3 && at(2) === 'qr') return { name: 'store-qr', storeId: at(1)! };
    if (s.length === 3 && at(2) === 'categories') return { name: 'category-map', storeId: at(1)! };
    if (s.length === 3 && at(2) === 'branches') return { name: 'branches', storeId: at(1)! };
    if (s.length === 4 && at(3) === 'new') return { name: 'branch-form', storeId: at(1)! };
    if (s.length === 4) return { name: 'branch-details', storeId: at(1)!, branchId: at(3)! };
    if (s.length === 5 && at(4) === 'edit') return { name: 'branch-form', storeId: at(1)!, branchId: at(3)! };
    return null;
  }

  if (s[0] === 'products') {
    const status = readStatus(q);
    const storeId = q.get('store');
    const branchId = q.get('branch');
    const branch = branchId ? { branchId } : {};
    if (s.length === 1) return { name: 'products', scope: { type: 'all' }, ...status };
    if (s.length === 2 && at(1) === 'new') return storeId ? { name: 'product-form', storeId, ...branch } : null;
    if (s.length === 2) return { name: 'product-details', productId: at(1)! };
    if (s.length === 3 && at(1) === 'store') return { name: 'products', scope: { type: 'store', storeId: at(2)! }, ...status };
    if (s.length === 3 && at(2) === 'edit') {
      return storeId ? { name: 'product-form', storeId, productId: at(1)!, ...branch } : null;
    }
    if (s.length === 4 && at(1) === 'branch') return { name: 'products', scope: { type: 'branch', storeId: at(2)!, branchId: at(3)! }, ...status };
    return null;
  }

  if (s[0] === 'employees' && s.length === 1) return { name: 'employees' };
  if (s[0] === 'merchants' && s.length === 1) return { name: 'merchants' };
  if (s[0] === 'accounts' && s.length === 1) return { name: 'accounts' };
  if (s[0] === 'profile' && s.length === 1) return { name: 'profile' };
  if (s[0] === 'backup' && s.length === 1) return { name: 'backup' };
  if (s[0] === 'store-product-stats' && s.length === 1) return { name: 'store-product-stats' };
  if (s[0] === 'trendsy-export' && s.length === 1) {
    const storeId = q.get('store');
    return storeId ? { name: 'trendsy-export', storeId } : { name: 'trendsy-export' };
  }
  if (s[0] === 'alerts') {
    if (s.length === 1) return { name: 'alerts' };
    if (s.length === 2 && s[1] === 'archive') return { name: 'alerts-archive' };
    return null;
  }

  if (s[0] === 'activities') {
    if (s.length === 2 && s[1] === 'trends') return { name: 'activity-trends' };
    if (s.length === 1) {
      const type = q.get('type');
      return type === 'merchants' || type === 'employees' ? { name: 'activities', type } : { name: 'activities' };
    }
    if (s.length === 2) {
      return {
        name: 'user-report',
        actorId: at(1)!,
        role: (q.get('role') ?? 'merchant') as ActivityActorRole,
        actorName: q.get('name') ?? undefined,
        actorEmail: q.get('email') ?? undefined,
      };
    }
    return null;
  }

  return null;
}

// ─────────────── المزوّد مع مزامنة سجل المتصفح ───────────────

const HISTORY_KEY = 'mtStack';

export function parentView(view: View): View | null {
  switch (view.name) {
    case 'store-form':
      return view.storeId ? { name: 'store-details', storeId: view.storeId } : { name: 'stores-list' };
    case 'store-details':
    case 'branches':
      return { name: 'stores-list' };
    case 'store-qr':
    case 'category-map':
      return { name: 'store-details', storeId: view.storeId };
    case 'trendsy-export':
      return view.storeId ? { name: 'store-details', storeId: view.storeId } : { name: 'store-product-stats' };
    case 'branch-form':
      return view.branchId
        ? { name: 'branch-details', storeId: view.storeId, branchId: view.branchId }
        : { name: 'branches', storeId: view.storeId };
    case 'branch-details':
      return { name: 'branches', storeId: view.storeId };
    case 'products':
      if (view.scope.type === 'store') return { name: 'store-details', storeId: view.scope.storeId };
      if (view.scope.type === 'branch')
        return { name: 'branch-details', storeId: view.scope.storeId, branchId: view.scope.branchId };
      return null;
    case 'product-form':
      if (view.productId) return { name: 'product-details', productId: view.productId };
      return view.branchId
        ? { name: 'branch-details', storeId: view.storeId, branchId: view.branchId }
        : { name: 'store-details', storeId: view.storeId };
    case 'product-details':
      return { name: 'products', scope: { type: 'all' } };
    case 'user-report':
      return { name: 'activities', type: view.role === 'merchant' ? 'merchants' : 'employees' };
    case 'alerts':
    case 'alerts-archive':
      return { name: 'home' };
    case 'activity-trends':
      return { name: 'home' };
    default:
      return null;
  }
}

/** عند تحديث الصفحة: المسودة وفترة التقرير ليستا في العنوان، فتُستعادان من سجل المتصفح إن كانتا للشاشة نفسها. */
export function withSavedState(view: View, saved: View | undefined): View {
  if (!saved || viewToPath(saved) !== viewToPath(view)) return view;
  if (view.name === 'product-form' && saved.name === 'product-form' && saved.draft) return { ...view, draft: saved.draft };
  if (view.name === 'user-report' && saved.name === 'user-report' && saved.period) return { ...view, period: saved.period };
  return view;
}

export function RouterProvider({ initial, children }: { initial: View; children: React.ReactNode }) {
  const [stack, setStack] = useState<View[]>(() => {
    if (typeof window === 'undefined') return [initial];
    const v = pathToView(window.location.pathname, window.location.search);
    const saved = (window.history.state as Record<string, View[] | undefined> | null)?.[HISTORY_KEY];
    return [v ? withSavedState(v, saved?.at(-1)) : initial];
  });
  const stackRef = useRef(stack);
  /** انتقال من نموذج فيه ما لم يُحفظ، ينتظر جواب المستخدم. */
  const [held, setHeld] = useState<(() => void) | null>(null);

  const apply = useCallback((next: View[]) => {
    stackRef.current = next;
    setStack(next);
    setHeld(null);
  }, []);

  const leave = useCallback((move: () => void) => {
    if (hasUnsavedChanges()) setHeld(() => move);
    else move();
  }, []);

  const push = useCallback(
    (view: View) =>
      leave(() => {
        const next = [...stackRef.current, view];
        apply(next);
        window.history.pushState({ [HISTORY_KEY]: next }, '', viewToPath(view));
      }),
    [apply, leave],
  );

  const pop = useCallback(
    () =>
      leave(() => {
        // زر الرجوع في التطبيق = زر الرجوع في المتصفح (يعيد كامل المكدس السابق)
        const current = stackRef.current;
        if (current.length > 1) {
          window.history.back();
          return;
        }
        // مكدس من عنصر واحد (فتح مباشر أو تحديث صفحة): انزل إلى الشاشة الأب
        const parent = parentView(current[current.length - 1]);
        if (!parent) return;
        const next = [parent];
        apply(next);
        window.history.replaceState({ [HISTORY_KEY]: next }, '', viewToPath(parent));
      }),
    [apply, leave],
  );

  const replace = useCallback(
    (view: View) => {
      const next = [...stackRef.current.slice(0, -1), view];
      apply(next);
      // تغيير فلتر في العنوان لا يُنسي القائمة بحثها
      const kept = window.history.state?.[KEPT_KEY];
      window.history.replaceState({ [HISTORY_KEY]: next, ...(kept && { [KEPT_KEY]: kept }) }, '', viewToPath(view));
    },
    [apply],
  );

  const reset = useCallback(
    (view: View) =>
      leave(() => {
        // التنقل من الشريط الجانبي يبدأ مكدساً جديداً كإدخال تاريخ جديد
        const next = [view];
        apply(next);
        window.history.pushState({ [HISTORY_KEY]: next }, '', viewToPath(view));
      }),
    [apply, leave],
  );

  useEffect(() => {
    // وسّم الإدخال الحالي بحالة المكدس حتى يجد زر الرجوع/التقدم الحالة دائماً
    if (!pathToView(window.location.pathname, window.location.search)) {
      window.history.replaceState({ [HISTORY_KEY]: stackRef.current }, '', viewToPath({ name: 'home' }));
    } else if (!window.history.state?.[HISTORY_KEY]) {
      window.history.replaceState({ [HISTORY_KEY]: stackRef.current }, '');
    }

    const onPop = (e: PopStateEvent) => {
      if (hasUnsavedChanges()) {
        // المتصفح انتقل قبل أن يسأل: يعود النموذج إلى السجل، والرجوع بعد الموافقة يصل إلى حيث انتقل
        const current = stackRef.current;
        window.history.pushState({ [HISTORY_KEY]: current }, '', viewToPath(current[current.length - 1]));
        setHeld(() => () => window.history.back());
        return;
      }
      const st = (e.state as Record<string, View[] | undefined> | null)?.[HISTORY_KEY];
      if (Array.isArray(st) && st.length > 0) {
        apply(st);
      } else {
        const v = pathToView(window.location.pathname, window.location.search) ?? { name: 'home' };
        apply([v]);
      }
    };

    window.addEventListener('popstate', onPop);
    return () => window.removeEventListener('popstate', onPop);
  }, [apply]);

  const canPop = stack.length > 1;

  const value = useMemo(
    () => ({ stack, push, pop, replace, reset, canPop }),
    [stack, push, pop, replace, reset, canPop],
  );

  useEffect(() => {
    if (stack.length > 0) window.scrollTo({ top: 0 });
  }, [stack]);

  return (
    <RouterContext.Provider value={value}>
      {children}
      <ConfirmDialog
        open={!!held}
        title="تجاهل التغييرات؟"
        message="ما كتبته لم يُحفظ بعد، وسيضيع إن غادرت."
        confirmText="تجاهل"
        cancelText="متابعة التعديل"
        onClose={() => setHeld(null)}
        onConfirm={() => {
          discardUnsavedChanges();
          setHeld(null);
          held?.();
        }}
      />
    </RouterContext.Provider>
  );
}

import type { Profile } from '@/lib/types';
import type { View } from '@/components/RouterContext';

const MANAGER_ONLY_VIEWS: View['name'][] = [
  'merchants',
  'employees',
  'accounts',
  'activities',
  'activity-trends',
  'user-report',
  'alerts',
  'alerts-archive',
  'backup',
  'store-product-stats',
  'trendsy-export',
];

export function canAccessView(profile: Profile, view: View): boolean {
  if (view.name === 'category-map') return canEdit(profile);
  return profile.role === 'manager' || !MANAGER_ONLY_VIEWS.includes(view.name);
}

/** الإضافة متاحة دائماً: المدير والموظف يمكنهم إنشاء متاجر ومنتجات، والتاجر يمتلك متجره الخاص فقط. */
export function canCreate(profile: Profile): boolean {
  return profile.role !== 'merchant';
}

/** صلاحية التعديل: المدير يملكها دائماً، وغيره بحسب علم can_edit. */
export function canEdit(profile: Profile): boolean {
  return profile.role === 'manager' || profile.canEdit;
}

export function canDelete(profile: Profile): boolean {
  return profile.role === 'manager' || profile.canDelete;
}

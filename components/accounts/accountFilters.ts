import type { AccountFilter, ActorWithProfile, UserRole } from '@/lib/types';

/** نطاق القائمة. «الموظفون» يشمل المديرين كما في الموبايل: الحساب لا يختفي منها لحظة ترقيته. */
export type AccountScope = 'all' | 'merchants' | 'employees' | 'managers';

export const scopeRoles: Record<AccountScope, UserRole[]> = {
  all: ['employee', 'merchant', 'manager'],
  merchants: ['merchant'],
  employees: ['employee', 'manager'],
  managers: ['manager'],
};

export const scopeOptions: { value: AccountScope; label: string }[] = [
  { value: 'all', label: 'كل الحسابات' },
  { value: 'employees', label: 'الموظفون' },
  { value: 'merchants', label: 'التجار' },
];

export const statusOptions: { value: AccountFilter; label: string }[] = [
  { value: 'all', label: 'الكل' },
  { value: 'active', label: 'المفعّلون' },
  { value: 'disabled', label: 'المعطّلون' },
  { value: 'withPermissions', label: 'أصحاب الصلاحيات' },
];

export const accountRoleLabels: Record<UserRole, string> = {
  merchant: 'تاجر',
  employee: 'موظف',
  manager: 'مدير',
};

export function inScope(account: { role: UserRole }, scope: AccountScope): boolean {
  return scopeRoles[scope].includes(account.role);
}

function matchesStatus(account: ActorWithProfile, status: AccountFilter): boolean {
  switch (status) {
    case 'all':
      return true;
    case 'active':
      return account.isActive;
    case 'disabled':
      return !account.isActive;
    case 'withPermissions':
      return account.canEdit || account.canDelete;
  }
}

export interface AccountView {
  scope: AccountScope;
  status: AccountFilter;
  search: string;
}

/** فلترة قائمة محمّلة بالكامل، بنفس شروط الخادم في fetchAccounts. */
export function filterAccounts<T extends ActorWithProfile>(accounts: T[], { scope, status, search }: AccountView): T[] {
  const term = search.trim().toLowerCase();
  return accounts.filter(
    (a) =>
      inScope(a, scope) &&
      matchesStatus(a, status) &&
      (!term || a.fullName.toLowerCase().includes(term) || (a.email ?? '').toLowerCase().includes(term)),
  );
}

/** ترتيب صفحة الموظفين والتجار: المديرون، ثم المفعّلون، ثم الاسم. */
export function sortAccounts<T extends ActorWithProfile>(accounts: T[]): T[] {
  const rank = (a: T) => (a.role === 'manager' ? 0 : a.isActive ? 1 : 2);
  return [...accounts].sort((a, b) => rank(a) - rank(b) || a.fullName.localeCompare(b.fullName, 'ar'));
}

export interface AccountStats {
  total: number;
  active: number;
  /** بلا المديرين: صلاحياتهم كاملة من دورهم لا من المفتاحين. */
  withPermissions: number;
}

export function accountStats(accounts: ActorWithProfile[]): AccountStats {
  return {
    total: accounts.length,
    active: accounts.filter((a) => a.isActive).length,
    withPermissions: accounts.filter((a) => a.role !== 'manager' && (a.canEdit || a.canDelete)).length,
  };
}

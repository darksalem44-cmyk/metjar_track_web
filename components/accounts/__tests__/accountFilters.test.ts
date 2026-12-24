import { describe, expect, it } from 'vitest';
import type { ActorWithProfile, UserRole } from '@/lib/types';
import { accountStats, filterAccounts, inScope, sortAccounts, type AccountScope } from '../accountFilters';

const account = (id: string, role: UserRole, extra: Partial<ActorWithProfile> = {}): ActorWithProfile => ({
  id,
  role,
  fullName: id,
  email: `${id}@site.com`,
  canEdit: false,
  canDelete: false,
  isActive: true,
  ...extra,
});

const accounts = [
  account('sara', 'employee', { fullName: 'سارة', canEdit: true }),
  account('omar', 'employee', { fullName: 'عمر', isActive: false }),
  account('boss', 'manager', { fullName: 'المدير هاني', canEdit: true, canDelete: true }),
  account('shop', 'merchant', { fullName: 'متجر النور', canDelete: true }),
];
const all = { scope: 'all', status: 'all', search: '' } as const;
const ids = (list: ActorWithProfile[]) => list.map((a) => a.id);

describe('نطاق الحسابات', () => {
  it.each<[AccountScope, string[]]>([
    ['all', ['sara', 'omar', 'boss', 'shop']],
    ['employees', ['sara', 'omar', 'boss']],
    ['merchants', ['shop']],
    ['managers', ['boss']],
  ])('%s', (scope, expected) => {
    expect(ids(accounts.filter((a) => inScope(a, scope)))).toEqual(expected);
  });
});

describe('filterAccounts', () => {
  it('الحالة', () => {
    expect(ids(filterAccounts(accounts, { ...all, status: 'active' }))).toEqual(['sara', 'boss', 'shop']);
    expect(ids(filterAccounts(accounts, { ...all, status: 'disabled' }))).toEqual(['omar']);
  });

  it('أصحاب الصلاحيات: مفتاح واحد من المفتاحين يكفي', () => {
    expect(ids(filterAccounts(accounts, { ...all, status: 'withPermissions' }))).toEqual(['sara', 'boss', 'shop']);
  });

  it('البحث في الاسم والبريد بلا اعتبار للفراغات وحالة الأحرف', () => {
    expect(ids(filterAccounts(accounts, { ...all, search: ' النور ' }))).toEqual(['shop']);
    expect(ids(filterAccounts(accounts, { ...all, search: 'OMAR@' }))).toEqual(['omar']);
  });

  it('المرشحات تعمل معاً، وحساب بلا بريد لا يكسر البحث', () => {
    expect(ids(filterAccounts(accounts, { scope: 'employees', status: 'withPermissions', search: 'سارة' }))).toEqual(['sara']);
    expect(filterAccounts([account('x', 'employee', { email: undefined })], { ...all, search: '@' })).toEqual([]);
  });
});

it('sortAccounts: المديرون ثم المفعّلون ثم الاسم، بلا تغيير الأصل', () => {
  const list = [accounts[1], accounts[0], account('adam', 'employee', { fullName: 'آدم' }), accounts[2]];
  expect(ids(sortAccounts(list))).toEqual(['boss', 'adam', 'sara', 'omar']);
  expect(ids(list)).toEqual(['omar', 'sara', 'adam', 'boss']);
});

it('accountStats: المدير يُعدّ في الإجمالي والمفعّلين لا في أصحاب الصلاحيات', () => {
  expect(accountStats(accounts)).toEqual({ total: 4, active: 3, withPermissions: 2 });
});

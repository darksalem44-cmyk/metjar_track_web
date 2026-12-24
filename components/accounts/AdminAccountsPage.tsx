'use client';

import { useMemo, useState } from 'react';
import { fetchAllAccounts } from '@/lib/data/accounts';
import type { AccountFilter, ActorWithProfile } from '@/lib/types';
import { cacheKey, cachedLoad } from '@/lib/cache';
import { BadgeCheck, KeyRound, Pencil, ShieldCheck, UserRound } from 'lucide-react';
import { Button, CenteredSpinner, EmptyState, StatCard } from '@/components/ui/controls';
import { SearchField } from '@/components/ui/fields';
import EditAccountDialog from './EditAccountDialog';
import FilterPills from './FilterPills';
import PasswordResetDialog from './PasswordResetDialog';
import PromoteDialog from './PromoteDialog';
import { filterAccounts, inScope, scopeOptions, statusOptions, type AccountScope } from './accountFilters';
import { AccountIdentity, LoadError, NoMatches, RoleChip, StatusChip } from './AccountParts';
import { useLoad } from './useLoad';

const statusFilters = statusOptions.map((o) => (o.value === 'all' ? { ...o, label: 'كل الحالات' } : o));

type AccountAction = { type: 'edit' | 'password' | 'promote'; account: ActorWithProfile };

export default function AdminAccountsPage() {
  const [search, setSearch] = useState('');
  const [scope, setScope] = useState<AccountScope>('all');
  const [status, setStatus] = useState<AccountFilter>('all');
  const [action, setAction] = useState<AccountAction | null>(null);

  const { data, loading, error, reload } = useLoad<ActorWithProfile[]>(
    'accounts',
    (apply) => cachedLoad(cacheKey('accounts', 'everyone'), () => fetchAllAccounts(), apply),
    'تعذّر تحميل الحسابات',
  );
  const accounts = useMemo(() => data ?? [], [data]);
  const filtered = useMemo(
    () =>
      filterAccounts(accounts, { scope, status, search }).sort((a, b) => a.fullName.localeCompare(b.fullName, 'ar')),
    [accounts, scope, status, search],
  );
  const countIn = (s: AccountScope) => accounts.filter((a) => inScope(a, s)).length;

  const closeAction = () => setAction(null);
  const actionDone = () => {
    closeAction();
    reload();
  };
  const narrowed = search.trim() !== '' || scope !== 'all' || status !== 'all';
  const clearFilters = () => {
    setSearch('');
    setScope('all');
    setStatus('all');
  };

  return (
    <div className="mx-auto max-w-4xl">
      <div className="mb-5">
        <h1 className="text-[18px] font-bold text-[var(--text)]">إدارة الحسابات</h1>
        <p className="text-[12px] text-[var(--text-secondary)]">إدارة الموظفين والتجار وإعادة تعيين كلمات المرور</p>
      </div>

      <div className="grid grid-cols-3 gap-3 mb-5">
        <StatCard label="الإجمالي" value={data ? accounts.length : '…'} />
        <StatCard label="التجار" value={data ? countIn('merchants') : '…'} tint="primary" />
        <StatCard label="الموظفون" value={data ? countIn('employees') : '…'} tint="purple" />
      </div>

      <SearchField value={search} onChange={setSearch} placeholder="ابحث بالاسم أو البريد الإلكتروني" className="mb-4" />

      <div className="flex items-center gap-1.5 overflow-x-auto pb-1 mb-3">
        <FilterPills label="نوع الحساب" options={scopeOptions} value={scope} onChange={setScope} />
        <span className="w-px h-5 bg-[var(--border)] mx-1 shrink-0" />
        <FilterPills label="حالة الحساب" options={statusFilters} value={status} onChange={setStatus} />
      </div>

      {error ? (
        <LoadError message={error} onRetry={reload} />
      ) : loading && !data ? (
        <CenteredSpinner label="جارٍ تحميل الحسابات..." />
      ) : filtered.length === 0 ? (
        narrowed ? (
          <NoMatches onClear={clearFilters} />
        ) : (
          <EmptyState
            icon={<UserRound className="w-6 h-6" />}
            title="لا توجد حسابات بعد"
            subtitle="لم يتم إنشاء أي حسابات حتى الآن"
          />
        )
      ) : (
        <div className="space-y-2.5">
          {filtered.map((acc) => (
            <div key={acc.id} className="card p-4">
              <div className="flex flex-col sm:flex-row sm:items-center gap-3">
                <div className="flex items-center gap-3 min-w-0 flex-1">
                  <AccountIdentity account={acc}>
                    <RoleChip role={acc.role} />
                    <StatusChip active={acc.isActive} />
                  </AccountIdentity>
                </div>
                {acc.role === 'manager' ? (
                  // حساب المدير للعرض فقط
                  <BadgeCheck className="hidden sm:block w-4.5 h-4.5 shrink-0 text-[var(--warning)]" aria-hidden="true" />
                ) : (
                  <div className="flex flex-wrap items-center justify-end gap-1.5 sm:shrink-0">
                    <Button variant="outline" size="sm" onClick={() => setAction({ type: 'edit', account: acc })} icon={<Pencil className="w-3.5 h-3.5" />}>
                      تعديل
                    </Button>
                    <Button variant="outline" size="sm" onClick={() => setAction({ type: 'password', account: acc })} icon={<KeyRound className="w-3.5 h-3.5" />}>
                      كلمة المرور
                    </Button>
                    {acc.role === 'employee' && (
                      <Button variant="outline" size="sm" onClick={() => setAction({ type: 'promote', account: acc })} icon={<ShieldCheck className="w-3.5 h-3.5" />}>
                        ترقية إلى مدير
                      </Button>
                    )}
                  </div>
                )}
              </div>
            </div>
          ))}
        </div>
      )}

      <PasswordResetDialog target={action?.type === 'password' ? action.account : null} onClose={closeAction} />
      {action?.type === 'edit' && <EditAccountDialog account={action.account} onClose={closeAction} onSaved={actionDone} />}
      {action?.type === 'promote' && <PromoteDialog account={action.account} onClose={closeAction} onPromoted={actionDone} />}
    </div>
  );
}

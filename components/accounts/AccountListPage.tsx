'use client';

import { useMemo, useState } from 'react';
import { useKeptState } from '@/components/keptState';
import { useRouter } from '@/components/RouterContext';
import { countAccounts, fetchAccounts, fetchAllAccounts, updateAccountActive } from '@/lib/data/accounts';
import type { AccountFilter, ActorWithProfile } from '@/lib/types';
import { PAGE_SIZE } from '@/lib/data/base';
import { toastError, toastSuccess } from '@/lib/toast';
import { cn } from '@/lib/utils';
import { BadgeCheck, KeyRound, Pencil, Plus, ShieldCheck, Trash2, User as UserIcon } from 'lucide-react';
import { Button, CenteredSpinner, Chip, EmptyState, PaginationFooter, Spinner, StatCard, Toggle } from '@/components/ui/controls';
import { SearchField } from '@/components/ui/fields';
import { usePagedList } from '@/components/ui/usePagedList';
import ActiveConfirmDialog from './ActiveConfirmDialog';
import AddAccountDialog from './AddAccountDialog';
import FilterPills from './FilterPills';
import PasswordResetDialog from './PasswordResetDialog';
import PermissionsDialog from './PermissionsDialog';
import { accountStats, scopeRoles, sortAccounts, statusOptions, type AccountStats } from './accountFilters';
import { AccountIdentity, LoadError, NoMatches, RoleChip, StatusChip } from './AccountParts';
import { useDebounced } from './useDebounced';
import { useLoad } from './useLoad';

const PAGE_TEXT = {
  employee: { roles: scopeRoles.employees, title: 'الموظفون', them: 'الموظفين', one: 'موظف', none: 'لا يوجد موظفون بعد' },
  merchant: { roles: scopeRoles.merchants, title: 'التجار', them: 'التجار', one: 'تاجر', none: 'لا يوجد تجار بعد' },
} as const;

type AccountChanges = Partial<Pick<ActorWithProfile, 'isActive' | 'canEdit' | 'canDelete'>>;

export default function AccountListPage({ role }: { role: 'employee' | 'merchant' }) {
  const router = useRouter();
  const { roles, title, them, one, none } = PAGE_TEXT[role];
  const [search, setSearch] = useKeptState('search', '');
  const [filter, setFilter] = useKeptState<AccountFilter>('filter', 'all');
  const [addOpen, setAddOpen] = useState(false);
  const [activeTarget, setActiveTarget] = useState<ActorWithProfile | null>(null);
  const [passwordTarget, setPasswordTarget] = useState<ActorWithProfile | null>(null);
  const [permissionsTarget, setPermissionsTarget] = useState<ActorWithProfile | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);

  const criteria = { roles, search: useDebounced(search.trim()), filter };
  const list = usePagedList<ActorWithProfile>({
    domain: 'accounts',
    query: JSON.stringify(criteria),
    pageSize: PAGE_SIZE,
    fetchPage: (page) => fetchAccounts({ ...criteria, page, pageSize: PAGE_SIZE }),
    fetchCount: () => countAccounts(criteria),
    errorText: 'تعذّر تحميل الحسابات',
  });
  const stats = useLoad<AccountStats>(
    role,
    (apply) => fetchAllAccounts(roles).then((all) => apply(accountStats(all))),
    'تعذّر تحميل الأعداد',
  );

  // ما حُفظ للتو يظهر فوراً، ويسقط عند وصول القائمة المحدَّثة من الخادم
  const [saved, setSaved] = useState<{ items: ActorWithProfile[]; changes: Record<string, AccountChanges> } | null>(null);
  const changes = saved?.items === list.items ? saved.changes : null;
  const accounts = useMemo(
    () => sortAccounts(list.items.map((a) => (changes?.[a.id] ? { ...a, ...changes[a.id] } : a))),
    [list.items, changes],
  );

  const refresh = () => {
    list.reload();
    stats.reload();
  };

  const accountSaved = (id: string, change: AccountChanges) => {
    setSaved({ items: list.items, changes: { ...changes, [id]: { ...changes?.[id], ...change } } });
    refresh();
  };

  const toggleActive = async (account: ActorWithProfile) => {
    const isActive = !account.isActive;
    setBusyId(account.id);
    try {
      await updateAccountActive(account.id, isActive);
      toastSuccess(isActive ? 'تم تفعيل الحساب' : 'تم تعطيل الحساب');
      accountSaved(account.id, { isActive });
    } catch (e) {
      toastError(typeof e === 'string' ? e : 'تعذّر تحديث الحالة');
    } finally {
      setBusyId(null);
      setActiveTarget(null);
    }
  };

  const goToReport = (acc: ActorWithProfile) => {
    router.push({ name: 'user-report', actorId: acc.id, role: acc.role, actorName: acc.fullName, actorEmail: acc.email });
  };

  // مما طُلب من الخادم لا مما في الحقل: النتيجة المعروضة تخص البحث السابق إلى أن يُرسل الجديد
  const narrowed = criteria.search !== '' || filter !== 'all';
  const clearFilters = () => {
    setSearch('');
    setFilter('all');
  };
  const statValue = (value?: number) => value ?? (stats.error ? '—' : '…');

  return (
    <div className="mx-auto max-w-4xl">
      <div className="flex items-center justify-between gap-3 mb-5">
        <div>
          <h1 className="text-[18px] font-bold text-[var(--text)]">{title}</h1>
          <p className="text-[12px] text-[var(--text-secondary)]">إدارة حسابات {them} والصلاحيات</p>
        </div>
        <Button onClick={() => setAddOpen(true)} icon={<Plus className="w-4 h-4" />}>
          إضافة {one}
        </Button>
      </div>

      <div className="grid grid-cols-3 gap-3 mb-5">
        <StatCard label="الإجمالي" value={statValue(stats.data?.total)} />
        <StatCard label="مفعّل" value={statValue(stats.data?.active)} tint="success" />
        <StatCard label="له صلاحيات" value={statValue(stats.data?.withPermissions)} tint="purple" />
      </div>

      <SearchField value={search} onChange={setSearch} placeholder="ابحث بالاسم أو البريد الإلكتروني" className="mb-4" />

      <FilterPills
        label="حالة الحساب"
        options={statusOptions}
        value={filter}
        onChange={setFilter}
        className="overflow-x-auto pb-1 mb-4"
      />

      {list.error ? (
        <LoadError message={list.error} onRetry={list.reload} />
      ) : list.loading || (list.refreshing && accounts.length === 0) ? (
        <CenteredSpinner label={`جارٍ تحميل ${them}...`} />
      ) : accounts.length === 0 && list.page === 0 ? (
        narrowed ? (
          <NoMatches onClear={clearFilters} />
        ) : (
          <EmptyState icon={<UserIcon className="w-6 h-6" />} title={none} subtitle={`استخدم زر إضافة ${one} للبدء`} />
        )
      ) : (
        <>
          <div aria-busy={list.refreshing} className={cn('space-y-2.5 transition-opacity', list.refreshing && 'opacity-60')}>
            {accounts.map((acc) => (
              <div key={acc.id} className={cn('card anim-enter p-4', !acc.isActive && 'opacity-80')}>
                <div className="flex flex-col sm:flex-row sm:items-center gap-3">
                  <div className="flex items-center gap-3 min-w-0 flex-1">
                    <AccountIdentity account={acc}>
                      {acc.role === 'manager' && <RoleChip role="manager" />}
                      <StatusChip active={acc.isActive} />
                      {acc.role !== 'manager' && (
                        <>
                          {acc.canEdit && <Chip tone="primary" icon={<Pencil className="w-3 h-3" />} label="تعديل" />}
                          {acc.canDelete && <Chip tone="error" icon={<Trash2 className="w-3 h-3" />} label="حذف" />}
                        </>
                      )}
                    </AccountIdentity>
                  </div>
                  <div className="flex flex-wrap items-center justify-end gap-1 sm:shrink-0">
                    <Button variant="ghost" size="sm" onClick={() => goToReport(acc)}>
                      التقارير
                    </Button>
                    {acc.role === 'manager' ? (
                      // حساب المدير للعرض فقط: صلاحياته من دوره، ولا يُعطَّل من هنا
                      <BadgeCheck className="w-4.5 h-4.5 text-[var(--warning)]" aria-hidden="true" />
                    ) : (
                      <>
                        <Button variant="surface" size="sm" onClick={() => setPermissionsTarget(acc)} icon={<ShieldCheck className="w-3.5 h-3.5" />}>
                          الصلاحيات
                        </Button>
                        <Button variant="surface" size="sm" onClick={() => setPasswordTarget(acc)} icon={<KeyRound className="w-3.5 h-3.5" />}>
                          كلمة المرور
                        </Button>
                        {busyId === acc.id ? (
                          <span className="w-9 grid place-items-center">
                            <Spinner size={16} />
                          </span>
                        ) : (
                          <Toggle
                            label={`حساب ${acc.fullName} مفعّل`}
                            size="sm"
                            checked={acc.isActive}
                            onChange={() => setActiveTarget(acc)}
                          />
                        )}
                      </>
                    )}
                  </div>
                </div>
              </div>
            ))}
          </div>
          <PaginationFooter
            page={list.page}
            hasMore={list.hasMore}
            total={list.pageCount ?? undefined}
            loading={list.refreshing}
            onPage={list.goToPage}
            onPrev={() => list.goToPage(list.page - 1)}
            onNext={() => list.goToPage(list.page + 1)}
          />
        </>
      )}

      <AddAccountDialog open={addOpen} onClose={() => setAddOpen(false)} role={role} onCreated={refresh} />

      <PasswordResetDialog target={passwordTarget} onClose={() => setPasswordTarget(null)} />

      {activeTarget && (
        <ActiveConfirmDialog
          account={activeTarget}
          isActive={!activeTarget.isActive}
          loading={!!busyId}
          onClose={() => setActiveTarget(null)}
          onConfirm={() => void toggleActive(activeTarget)}
        />
      )}

      {permissionsTarget && (
        <PermissionsDialog
          account={permissionsTarget}
          onClose={() => setPermissionsTarget(null)}
          onSaved={(change) => {
            accountSaved(permissionsTarget.id, change);
            setPermissionsTarget(null);
          }}
        />
      )}
    </div>
  );
}

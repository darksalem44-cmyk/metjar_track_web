import { AlertCircle, FunnelX, SearchX, Store as StoreIcon } from 'lucide-react';
import { Avatar, Button, Chip, EmptyState } from '@/components/ui/controls';
import type { ActorWithProfile, UserRole } from '@/lib/types';
import { accountRoleLabels } from './accountFilters';

const roleTones = { merchant: 'primary', employee: 'purple', manager: 'warning' } as const;

export function RoleChip({ role }: { role: UserRole }) {
  return (
    <Chip
      tone={roleTones[role]}
      icon={role === 'merchant' ? <StoreIcon className="w-3 h-3" /> : undefined}
      label={accountRoleLabels[role]}
    />
  );
}

export function StatusChip({ active }: { active: boolean }) {
  return <Chip tone={active ? 'success' : 'neutral'} label={active ? 'مفعّل' : 'معطّل'} />;
}

/** الحرف الأول والاسم والبريد والشارات: رأس بطاقة الحساب ونوافذه. */
export function AccountIdentity({
  account,
  showEmail = true,
  children,
}: {
  account: ActorWithProfile;
  showEmail?: boolean;
  /** الشارات. */
  children?: React.ReactNode;
}) {
  return (
    <>
      <Avatar name={account.fullName} size={showEmail ? 42 : 40} />
      <div className="min-w-0 flex-1">
        <p className="text-[14px] font-bold text-[var(--text)] truncate">{account.fullName || 'بدون اسم'}</p>
        {showEmail && (
          <p className="text-[11px] text-[var(--text-secondary)] truncate text-right" dir="ltr">
            {account.email || '—'}
          </p>
        )}
        {children && <div className="flex items-center gap-1.5 mt-1.5 flex-wrap">{children}</div>}
      </div>
    </>
  );
}

/** صاحب النافذة فوق حقولها. */
export function AccountDialogHeader({ account }: { account: ActorWithProfile }) {
  return (
    <div className="flex items-center gap-3 pb-3 border-b border-[var(--border)]">
      <AccountIdentity account={account} showEmail={false}>
        <RoleChip role={account.role} />
        <StatusChip active={account.isActive} />
      </AccountIdentity>
    </div>
  );
}

/** لا حساب يطابق البحث والفلتر. */
export function NoMatches({ onClear }: { onClear: () => void }) {
  return (
    <EmptyState
      icon={<SearchX className="w-6 h-6" />}
      title="لا نتائج مطابقة"
      subtitle="جرّب تعديل كلمة البحث أو الفلتر"
      action={
        <Button variant="outline" size="sm" onClick={onClear} icon={<FunnelX className="w-3.5 h-3.5" />}>
          مسح البحث والفلتر
        </Button>
      }
    />
  );
}

export function LoadError({ message, onRetry }: { message: string; onRetry: () => void }) {
  return (
    <EmptyState
      icon={<AlertCircle className="w-6 h-6" />}
      title={message}
      action={
        <Button variant="outline" size="sm" onClick={onRetry}>
          إعادة المحاولة
        </Button>
      }
    />
  );
}

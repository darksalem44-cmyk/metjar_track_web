'use client';

import { useState, useSyncExternalStore } from 'react';
import { useProfile } from '@/components/ProfileContext';
import { useRouter } from '@/components/RouterContext';
import { managerItems } from '@/components/navItems';
import LogoutDialog from '@/components/auth/LogoutDialog';
import { updateProfileName } from '@/lib/data/profiles';
import { roleLabels } from '@/lib/constants';
import { formatNumber } from '@/lib/format';
import { ACCOUNT_NAME_MAX, nameValidator } from '@/lib/utils';
import { toastError, toastSuccess } from '@/lib/toast';
import { Avatar, Button, PageHeader, StatCard, Toggle } from '@/components/ui/controls';
import { Modal } from '@/components/ui/modals';
import { TextField } from '@/components/ui/fields';
import { useTheme } from '@/components/ThemeProvider';
import { useInstall, isStandalone } from '@/components/pwa/useInstall';
import NotificationPrefsCard from '@/components/notifications/NotificationPrefsCard';
import ChangePasswordCard from './ChangePasswordCard';
import { useStoreTotals } from './useStoreTotals';
import { LogOut, Pencil, ShieldCheck, FileText, Store, Package, User as UserIcon, Download, Smartphone } from 'lucide-react';

function subscribeDisplayMode(onChange: () => void): () => void {
  const mq = window.matchMedia('(display-mode: standalone)');
  mq.addEventListener('change', onChange);
  return () => mq.removeEventListener('change', onChange);
}

export default function ProfilePage() {
  const profile = useProfile();
  const router = useRouter();
  const theme = useTheme();
  const [editName, setEditName] = useState(false);
  const [name, setName] = useState(profile.fullName);
  // عرض فوري للاسم الجديد حتى قبل وصول تحديث البروفايل عبر السياق/الـ realtime
  const [displayName, setDisplayName] = useState(profile.fullName);
  const [nameError, setNameError] = useState<string | null>(null);
  const [savingName, setSavingName] = useState(false);
  const [confirmLogout, setConfirmLogout] = useState(false);
  const { canInstall, install } = useInstall();
  const standalone = useSyncExternalStore(subscribeDisplayMode, isStandalone, () => false);
  const totals = useStoreTotals(profile);
  const totalValue = (value?: number) => (value === undefined ? (totals.error ? '—' : '…') : formatNumber(value));

  // تزامن العرض مع البروفايل القادم من السياق (بعد الحفظ أو التعديل من صفحة الحسابات)
  const [syncedName, setSyncedName] = useState(profile.fullName);
  if (syncedName !== profile.fullName) {
    setSyncedName(profile.fullName);
    setDisplayName(profile.fullName);
  }

  const openNameEditor = () => {
    setName(profile.fullName);
    setNameError(null);
    setEditName(true);
  };

  const submitName = async () => {
    const error = nameValidator(name);
    if (error) {
      setNameError(error);
      return;
    }
    const trimmed = name.trim();
    if (trimmed === profile.fullName) {
      setEditName(false);
      return;
    }
    setSavingName(true);
    try {
      await updateProfileName(profile.id, trimmed);
      setDisplayName(trimmed);
      setEditName(false);
      toastSuccess('تم تحديث الاسم');
    } catch (e) {
      toastError(typeof e === 'string' ? e : 'تعذّر تحديث الاسم');
    } finally {
      setSavingName(false);
    }
  };

  return (
    <div className="mx-auto max-w-2xl">
      <PageHeader title="حسابي" />

      <div className="flex items-center gap-4 card p-5 mb-5">
        <Avatar name={displayName} size={64} />
        <div className="min-w-0 flex-1">
          <div className="flex items-center gap-2">
            <p className="text-[16px] font-bold text-[var(--text)] truncate">{displayName}</p>
            {profile.role === 'manager' && (
              <button
                type="button"
                onClick={openNameEditor}
                title="تعديل الاسم"
                className="grid place-items-center w-7 h-7 rounded-lg border border-[var(--border)] text-[var(--text-muted)] hover:text-[var(--text)] shrink-0"
              >
                <Pencil className="w-3.5 h-3.5" />
              </button>
            )}
          </div>
          <p className="text-[12px] text-[var(--text-secondary)] flex items-center gap-1">
            <UserIcon className="w-3.5 h-3.5" /> {roleLabels[profile.role]}
          </p>
        </div>
      </div>

      <h3 className="text-[13px] font-bold text-[var(--text)] mb-2">إحصائيات عامة</h3>
      <div className="grid grid-cols-2 gap-3 mb-6">
        <StatCard label="إجمالي المتاجر" value={totalValue(totals.data?.stores)} icon={<Store className="w-4 h-4" />} tint="accent" />
        <StatCard label="إجمالي المنتجات" value={totalValue(totals.data?.products)} icon={<Package className="w-4 h-4" />} tint="purple" />
      </div>

      <h3 className="text-[13px] font-bold text-[var(--text)] mb-2">المظهر</h3>
      <div className="flex items-center justify-between card px-4 py-3.5 mb-6">
        <div>
          <p className="text-[13px] font-semibold text-[var(--text)]">الوضع الليلي</p>
          <p className="text-[11px] text-[var(--text-secondary)]">تفعيل الألوان الداكنة</p>
        </div>
        <Toggle label="الوضع الليلي" checked={theme.theme === 'dark'} onChange={() => theme.toggle()} />
      </div>

      <h3 className="text-[13px] font-bold text-[var(--text)] mb-2">السياسات</h3>
      <div className="grid grid-cols-1 gap-2.5 mb-6">
        <a
          href="/terms"
          target="_blank"
          rel="noopener noreferrer"
          className="card p-3.5 flex items-center gap-3 hover:border-[var(--border-light)] transition-colors"
        >
          <span className="w-9 h-9 rounded-xl bg-[var(--primary-surface-light)] text-[var(--primary)] grid place-items-center"><FileText className="w-4 h-4" /></span>
          <span className="min-w-0 flex-1">
            <span className="block text-[13px] font-bold text-[var(--text)]">شروط الاستخدام</span>
            <span className="block text-[11px] text-[var(--text-secondary)]">الأحكام المنظّمة لاستخدام المنصة</span>
          </span>
          <span aria-hidden="true" className="text-[var(--text-muted)]">↗</span>
        </a>
        <a
          href="/privacy"
          target="_blank"
          rel="noopener noreferrer"
          className="card p-3.5 flex items-center gap-3 hover:border-[var(--border-light)] transition-colors"
        >
          <span className="w-9 h-9 rounded-xl bg-[var(--primary-surface-light)] text-[var(--primary)] grid place-items-center"><ShieldCheck className="w-4 h-4" /></span>
          <span className="min-w-0 flex-1">
            <span className="block text-[13px] font-bold text-[var(--text)]">سياسة الخصوصية</span>
            <span className="block text-[11px] text-[var(--text-secondary)]">كيف نتعامل مع بياناتك ونحميها</span>
          </span>
          <span aria-hidden="true" className="text-[var(--text-muted)]">↗</span>
        </a>
      </div>

      {!standalone && (
        <div className="flex items-center justify-between card px-4 py-3.5 mb-6">
          <div className="flex items-center gap-3">
            <span className="grid place-items-center w-9 h-9 rounded-xl bg-[var(--primary-surface-light)] text-[var(--primary)]">
              <Smartphone className="w-4 h-4" />
            </span>
            <div>
              <p className="text-[13px] font-semibold text-[var(--text)]">تثبيت التطبيق</p>
              <p className="text-[11px] text-[var(--text-secondary)]">أضف متجر تراك إلى شاشتك الرئيسية</p>
            </div>
          </div>
          {canInstall ? (
            <Button size="sm" onClick={() => install()} icon={<Download className="w-4 h-4" />}>
              تثبيت
            </Button>
          ) : (
            <p className="text-[11px] text-[var(--text-muted)] max-w-[180px] text-end">
              افتح قائمة المتصفح واختر «تثبيت التطبيق» أو «إضافة إلى الشاشة الرئيسية»
            </p>
          )}
        </div>
      )}

      {profile.role === 'manager' && (
        <>
          <h3 className="text-[13px] font-bold text-[var(--text)] mb-2">التنبيهات</h3>
          <div className="mb-6">
            <NotificationPrefsCard />
          </div>

          <h3 className="text-[13px] font-bold text-[var(--text)] mb-2">لوحة الإدارة</h3>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 mb-6">
            {managerItems.map((item) => (
              <button
                key={item.key}
                type="button"
                onClick={() => router.push(item.view)}
                className="card p-3.5 flex items-center gap-3 hover:border-[var(--border-light)] transition-colors"
              >
                <span className="w-9 h-9 rounded-xl bg-[var(--primary-surface-light)] text-[var(--primary)] grid place-items-center">{item.icon}</span>
                <span className="text-[13px] font-bold text-[var(--text)]">{item.label}</span>
              </button>
            ))}
          </div>
        </>
      )}

      <ChangePasswordCard />

      <Button variant="danger" className="w-full mb-6" onClick={() => setConfirmLogout(true)} icon={<LogOut className="w-4 h-4" />}>
        تسجيل الخروج
      </Button>

      <Modal open={editName} onClose={() => setEditName(false)} busy={savingName} title="تعديل الاسم">
        <div className="space-y-4">
          <TextField
            label="الاسم الكامل"
            maxLength={ACCOUNT_NAME_MAX}
            value={name}
            onChange={(e) => {
              setName(e.target.value);
              setNameError(null);
            }}
            error={nameError ?? undefined}
            autoFocus
          />
          <div className="flex items-center justify-end gap-2">
            <Button variant="ghost" onClick={() => setEditName(false)} disabled={savingName}>إلغاء</Button>
            <Button onClick={submitName} loading={savingName}>حفظ</Button>
          </div>
        </div>
      </Modal>

      <LogoutDialog open={confirmLogout} onClose={() => setConfirmLogout(false)} />
    </div>
  );
}

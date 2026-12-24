'use client';

import { LoadError } from '@/components/accounts/AccountParts';
import { useRouter } from '@/components/RouterContext';
import { CenteredSpinner, PageHeader } from '@/components/ui/controls';
import { useRecord } from './useRecord';

/**
 * يحمّل السجل قبل فتح نموذج تعديله. فشل التحميل يعرض إعادة المحاولة لا نموذجاً فارغاً:
 * حفظ نموذج فارغ يمحو البيانات المخزّنة.
 */
export function EditLoader<T extends object>({
  id,
  load,
  title,
  missingText,
  children,
}: {
  id: string;
  /** null = السجل غير موجود. */
  load: (id: string) => Promise<T | null>;
  title: string;
  missingText: string;
  children: (record: T) => React.ReactNode;
}) {
  const router = useRouter();
  const { data, loading, error, reload } = useRecord<T>(id, async (apply) => apply(await load(id)), {
    missingText,
    errorText: 'تعذّر تحميل البيانات',
  });
  if (error) {
    return (
      <div className="mx-auto max-w-3xl">
        <PageHeader title={title} onBack={() => router.pop()} />
        <LoadError message={error} onRetry={reload} />
      </div>
    );
  }
  if (loading || !data) return <CenteredSpinner label="جارٍ تحميل البيانات..." />;
  return children(data);
}

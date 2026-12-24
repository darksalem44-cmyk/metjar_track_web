'use client';

import { FileText, QrCode } from 'lucide-react';
import { LoadError } from '@/components/accounts/AccountParts';
import { useRecord } from '@/components/forms/useRecord';
import { useProfile } from '@/components/ProfileContext';
import { useRouter } from '@/components/RouterContext';
import { Button, CenteredSpinner, EmptyState, PageHeader } from '@/components/ui/controls';
import { QrDisplay, qrUrlFromCommercialRegister } from '@/components/ui/qr';
import { canEditStore, fetchStoreById } from '@/lib/data/stores';
import type { Store } from '@/lib/types';

export default function StoreQrPage({ storeId }: { storeId: string }) {
  const router = useRouter();
  const { data: store, error, reload } = useRecord<Store>(storeId, async (apply) => apply(await fetchStoreById(storeId)), {
    missingText: 'تعذّر العثور على المتجر',
    errorText: 'تعذّر تحميل المتجر',
  });

  return (
    <div className="mx-auto max-w-md">
      <PageHeader title="رمز QR" subtitle={store?.name} onBack={() => router.pop()} />
      {store ? (
        <StoreQr store={store} />
      ) : error ? (
        <LoadError message={error} onRetry={reload} />
      ) : (
        <CenteredSpinner label="جارٍ تجهيز رمز QR..." />
      )}
    </div>
  );
}

export function StoreQr({ store }: { store: Store }) {
  const router = useRouter();
  const editable = canEditStore(useProfile());
  const url = qrUrlFromCommercialRegister(store.commercialRegister);
  if (!url) {
    return (
      <div className="card">
        <EmptyState
          icon={<QrCode />}
          title="لا يوجد سجل تجاري"
          subtitle="أضف سجلاً تجارياً للمتجر لإنشاء رمز QR"
          action={
            editable && (
              <Button
                variant="secondary"
                size="sm"
                onClick={() => router.push({ name: 'store-form', storeId: store.id })}
                icon={<FileText className="h-4 w-4" />}
              >
                تعديل المتجر
              </Button>
            )
          }
        />
      </div>
    );
  }
  return (
    <div className="card p-6 text-center">
      <h2 className="break-words text-[15px] font-bold text-[var(--text)]">{store.name}</h2>
      <p className="mb-5 mt-1 text-[12px] text-[var(--text-secondary)]">السجل التجاري: <bdi dir="ltr">{store.commercialRegister}</bdi></p>
      <QrDisplay url={url} title={`رمز QR - ${store.name}`} fileName={`qr_${store.id}.png`} />
      <p className="mt-4 text-[12px] leading-relaxed text-[var(--text-secondary)]">
        شارك هذا الرمز مع عملائك للوصول المباشر إلى بيانات متجرك.
      </p>
    </div>
  );
}

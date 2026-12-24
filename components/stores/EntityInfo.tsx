'use client';

import { useState } from 'react';
import { CalendarClock, ChevronLeft, Clock, MapPin, MessageCircle, Package, Phone, Plus, Wallet } from 'lucide-react';
import type { EntityRow } from '@/components/forms/entityDraft';
import { useIsMounted } from '@/components/forms/useIsMounted';
import { ProductCard } from '@/components/products/ProductCard';
import { useRouter } from '@/components/RouterContext';
import { CopyButton } from '@/components/ui/accountUtils';
import { Button, Chip, EmptyState } from '@/components/ui/controls';
import { TextField } from '@/components/ui/fields';
import { ImageGallery, ImageRow, ResolvedImage } from '@/components/ui/images';
import { ConfirmDialog } from '@/components/ui/modals';
import { walletNames } from '@/lib/constants';
import { customFieldEntries } from '@/lib/custom-fields';
import { toastError, toastSuccess } from '@/lib/toast';
import type { Product } from '@/lib/types';
import { useTrendsyReference } from '@/lib/useTrendsyReference';
import { formatDateTime, relativeTime } from '@/lib/utils';
import { formatHours, whatsappUrl } from './entityText';

/** أجزاء صفحتي المتجر والفرع المشتركة. */

export function InfoTile({
  icon,
  label,
  value,
  actions,
}: {
  icon: React.ReactNode;
  label: string;
  value: React.ReactNode;
  /** أزرار بجانب القيمة (نسخ، واتساب). */
  actions?: React.ReactNode;
}) {
  return (
    <div className="card flex items-center gap-3 rounded-[12px] px-3.5 py-3">
      <span className="grid h-8 w-8 shrink-0 place-items-center rounded-lg bg-[var(--primary-surface-light)] text-[var(--primary)] [&>svg]:h-4 [&>svg]:w-4">
        {icon}
      </span>
      <div className="min-w-0 flex-1">
        <p className="text-[11px] text-[var(--text-secondary)]">{label}</p>
        <div className="break-words text-[13px] font-semibold text-[var(--text)]">{value}</div>
      </div>
      {actions && <div className="flex shrink-0 items-center">{actions}</div>}
    </div>
  );
}

/** الهاتف والعنوان وساعات العمل: ما هو موجود منها فقط. */
export function ContactTiles({ entity }: { entity: Pick<EntityRow, 'phone' | 'address' | 'openAt' | 'closeAt'> }) {
  const { phone, address } = entity;
  const hours = formatHours(entity.openAt, entity.closeAt);
  const whatsapp = whatsappUrl(phone);
  return (
    <>
      {phone && (
        <InfoTile
          icon={<Phone />}
          label="الهاتف"
          value={<span dir="ltr">{phone}</span>}
          actions={
            <>
              {whatsapp && (
                <a
                  href={whatsapp}
                  target="_blank"
                  rel="noopener noreferrer"
                  aria-label="تواصل عبر واتساب"
                  title="تواصل عبر واتساب"
                  className="grid h-8 w-8 place-items-center rounded-lg text-[var(--green)] hover:bg-[var(--green)]/10 active:scale-95"
                >
                  <MessageCircle className="h-4 w-4" aria-hidden="true" />
                </a>
              )}
              <CopyButton text={phone} iconOnly label="نسخ رقم الهاتف" />
            </>
          }
        />
      )}
      {address && <InfoTile icon={<MapPin />} label="العنوان" value={address} />}
      {hours && <InfoTile icon={<Clock />} label="ساعات العمل" value={hours} />}
    </>
  );
}

/** الصورة الكبيرة ثم الصور الإضافية، وكلها في عارض واحد. */
export function EntityPhotos({ name, signage, covers }: { name: string; signage?: string; covers: string[] }) {
  const [viewerIndex, setViewerIndex] = useState<number | null>(null);
  const images = signage ? [signage, ...covers] : covers;
  const main = (
    <ResolvedImage
      src={images[0]}
      alt={name}
      className="h-full w-full transition-transform duration-[var(--dur-3)] ease-[var(--ease-out)] group-hover:scale-[1.03]"
    />
  );
  return (
    <div className="mb-5 space-y-3">
      <div className="card h-56 overflow-hidden">
        {images.length > 0 ? (
          <button type="button" onClick={() => setViewerIndex(0)} aria-label="تكبير الصورة" className="group block h-full w-full cursor-zoom-in">
            {main}
          </button>
        ) : (
          main
        )}
      </div>
      {covers.length > 0 && (
        <div>
          <h3 className="mb-1 text-[13px] font-bold text-[var(--text)]">صور إضافية</h3>
          <ImageRow value={covers} onOpen={(i) => setViewerIndex(signage ? i + 1 : i)} />
        </div>
      )}
      <ImageGallery images={images} index={viewerIndex} onIndexChange={setViewerIndex} title={name} />
    </div>
  );
}

function WalletTile({ name, walletId, qr }: { name: string; walletId?: string; qr?: string }) {
  const [viewerIndex, setViewerIndex] = useState<number | null>(null);
  return (
    <div className="flex items-start justify-between gap-3 rounded-[14px] border border-[var(--border)] bg-[var(--input)] p-3">
      <div className="min-w-0">
        <p className="text-[13px] font-bold text-[var(--text)]">محفظة {name}</p>
        {walletId && (
          <div className="mt-0.5 flex items-center gap-1 text-[12px] text-[var(--text-secondary)]">
            <span dir="ltr" className="min-w-0 break-all">
              {walletId}
            </span>
            <CopyButton text={walletId} iconOnly label="نسخ رقم المحفظة" />
          </div>
        )}
      </div>
      {qr && (
        <>
          <button
            type="button"
            onClick={() => setViewerIndex(0)}
            aria-label={`تكبير رمز QR لمحفظة ${name}`}
            className="h-20 w-20 shrink-0 cursor-zoom-in overflow-hidden rounded-[10px] bg-white p-0.5 ring-1 ring-[var(--border)]"
          >
            <ResolvedImage src={qr} alt="" className="h-full w-full object-contain" />
          </button>
          <ImageGallery images={[qr]} index={viewerIndex} onIndexChange={setViewerIndex} title={`محفظة ${name}`} />
        </>
      )}
    </div>
  );
}

/** محفظة لها معرف أو صورة QR تظهر؛ وبلا أي منهما لا يظهر القسم. */
export function WalletsCard({
  entity,
}: {
  entity: Pick<EntityRow, 'shamcashWalletId' | 'shamcashQrImageUrl' | 'paymeraWalletId' | 'paymeraQrImageUrl'>;
}) {
  const wallets = [
    { name: walletNames.shamcash, walletId: entity.shamcashWalletId, qr: entity.shamcashQrImageUrl },
    { name: walletNames.paymera, walletId: entity.paymeraWalletId, qr: entity.paymeraQrImageUrl },
  ].filter((wallet) => wallet.walletId || wallet.qr);
  if (wallets.length === 0) return null;
  return (
    <section className="card mb-5 p-4">
      <h3 className="mb-3 flex items-center gap-2 text-[14px] font-bold text-[var(--text)]">
        <Wallet className="h-4 w-4 text-[var(--accent)]" aria-hidden="true" />
        المحافظ الإلكترونية
      </h3>
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
        {wallets.map((wallet) => (
          <WalletTile key={wallet.name} {...wallet} />
        ))}
      </div>
    </section>
  );
}

export function NotesAndFieldsCards({ entity }: { entity: Pick<EntityRow, 'notes' | 'customFields'> }) {
  const fields = customFieldEntries(entity.customFields);
  return (
    <>
      {fields.length > 0 && (
        <section className="card mb-5 p-4">
          <h3 className="mb-3 text-[13px] font-bold text-[var(--text)]">حقول مخصصة</h3>
          <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
            {fields.map(({ label, value }) => (
              <div key={label} className="rounded-[12px] border border-[var(--border)] bg-[var(--input)] px-3 py-2">
                <p className="text-[11px] text-[var(--text-secondary)]">{label}</p>
                <p className="break-words text-[13px] font-semibold text-[var(--text)]">{value || '—'}</p>
              </div>
            ))}
          </div>
        </section>
      )}
      {entity.notes && (
        <section className="card mb-5 p-4">
          <h3 className="mb-1.5 text-[13px] font-bold text-[var(--text)]">ملاحظات</h3>
          <p className="whitespace-pre-line break-words text-[13px] leading-relaxed text-[var(--text-secondary)]">{entity.notes}</p>
        </section>
      )}
    </>
  );
}

export const PRODUCTS_PREVIEW = 6;

/** أحدث المنتجات وعددها، مع الإضافة السريعة والانتقال إلى القائمة الكاملة. */
export function ProductsSection({
  title,
  products,
  count,
  onAdd,
  onShowAll,
  showLastAdded,
}: {
  title: string;
  /** الأحدث أولاً. */
  products: Product[];
  count: number;
  onAdd: () => void;
  onShowAll: () => void;
  showLastAdded?: boolean;
}) {
  const router = useRouter();
  const { labels } = useTrendsyReference();
  const [latest] = products;
  const added = latest && formatDateTime(latest.createdAt);
  const age = latest && relativeTime(latest.createdAt);
  return (
    <section className="card mb-5 overflow-hidden">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--border)] p-4">
        <h3 className="flex items-center gap-2 text-[14px] font-bold text-[var(--text)]">
          <Package className="h-4 w-4 text-[var(--accent)]" aria-hidden="true" />
          {title}
          <Chip tone="neutral" label={count} />
        </h3>
        <div className="flex items-center gap-2">
          <Button variant="secondary" size="sm" onClick={onAdd} icon={<Plus className="h-4 w-4" />}>
            إضافة منتج
          </Button>
          {count > 0 && (
            <Button variant="surface" size="sm" onClick={onShowAll}>
              عرض الكل
            </Button>
          )}
        </div>
      </div>
      {showLastAdded && latest && (
        <p className="flex flex-wrap items-center gap-x-2 border-b border-[var(--border)] bg-[var(--surface-variant)]/50 px-4 py-2.5 text-[12px] text-[var(--text-secondary)]">
          <CalendarClock className="h-3.5 w-3.5 shrink-0 text-[var(--text-muted)]" aria-hidden="true" />
          آخر منتج أُضيف:
          <span className="font-semibold text-[var(--text)] tnum">{added}</span>
          {/* منتج أقدم من أسبوع: مدته هي التاريخ نفسه */}
          {age !== added && <span className="text-[var(--text-muted)]">({age})</span>}
        </p>
      )}
      {products.length === 0 ? (
        <EmptyState icon={<Package />} title="لا توجد منتجات" subtitle="أضف أول منتج ليظهر هنا" />
      ) : (
        <div className="grid grid-cols-2 gap-3 p-4 lg:grid-cols-3">
          {products.slice(0, PRODUCTS_PREVIEW).map((product) => (
            <ProductCard
              key={product.id}
              product={product}
              labels={labels}
              onOpen={() => router.push({ name: 'product-details', productId: product.id })}
            />
          ))}
        </div>
      )}
    </section>
  );
}

/** صف رابط داخل بطاقة. */
export function LinkRow({ children, onClick }: { children: React.ReactNode; onClick: () => void }) {
  return (
    <button
      type="button"
      onClick={onClick}
      className="flex w-full items-center justify-between gap-2 rounded-[12px] border border-[var(--border)] bg-[var(--input)] px-3.5 py-2.5 text-start text-[13px] font-semibold text-[var(--text)] hover:border-[var(--border-light)]"
    >
      <span className="min-w-0">{children}</span>
      <ChevronLeft className="h-4 w-4 shrink-0 text-[var(--text-muted)]" aria-hidden="true" />
    </button>
  );
}

/**
 * حذف متجر أو فرع بعد كتابة اسمه. الحذف تعطيل في قاعدة البيانات، فالصور تبقى معه.
 * تُركَّب عند الفتح فقط.
 */
export function DeleteDialog({
  title,
  message,
  name,
  successText,
  errorText,
  remove,
  onClose,
  onDeleted,
}: {
  title: string;
  message: string;
  name: string;
  successText: string;
  errorText: string;
  remove: (confirmationName: string) => Promise<void>;
  onClose: () => void;
  onDeleted: () => void;
}) {
  const [typed, setTyped] = useState('');
  const [mismatch, setMismatch] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const isMounted = useIsMounted();

  const confirm = async () => {
    if (typed.trim() !== name.trim()) {
      setMismatch(true);
      return;
    }
    setDeleting(true);
    try {
      await remove(typed.trim());
      toastSuccess(successText);
      if (isMounted()) onDeleted();
    } catch (error) {
      toastError(typeof error === 'string' ? error : errorText);
      setDeleting(false);
    }
  };

  return (
    <ConfirmDialog
      open
      title={title}
      confirmText="حذف"
      loading={deleting}
      // إغلاقها أثناء الحذف يبدو إلغاءً له، وهو مستمر
      onClose={deleting ? () => {} : onClose}
      onConfirm={confirm}
    >
      <p className="mb-3 whitespace-pre-line text-[13px] leading-relaxed text-[var(--text-secondary)]">{message}</p>
      <TextField
        label={`أدخل «${name}» للتأكيد`}
        value={typed}
        onChange={(e) => {
          setTyped(e.target.value);
          setMismatch(false);
        }}
        error={mismatch ? 'الاسم غير مطابق' : null}
      />
    </ConfirmDialog>
  );
}

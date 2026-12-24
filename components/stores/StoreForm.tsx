'use client';

import { useEffect, useState } from 'react';
import { Lock, ShoppingBag, Store as StoreIcon } from 'lucide-react';
import { useProfile } from '@/components/ProfileContext';
import { useRouter } from '@/components/RouterContext';
import { EditLoader } from '@/components/forms/EditLoader';
import type { EntityErrors, EntityWarnings } from '@/components/forms/entityDraft';
import { LocationSection } from '@/components/forms/LocationSection';
import {
  FormActions,
  FormSection,
  HoursSection,
  ImagesSection,
  NotesAndCustomFields,
  PhoneAndAddress,
  WalletsSection,
} from '@/components/forms/SharedFormParts';
import { useEntityForm } from '@/components/forms/useEntityForm';
import { useErrorFocus } from '@/components/forms/useErrorFocus';
import { RootCategoriesField } from '@/components/trendsy/CategoryPicker';
import { FieldBlock } from '@/components/trendsy/FieldParts';
import { MarketField } from '@/components/trendsy/MarketField';
import { Button, EmptyState, PageHeader } from '@/components/ui/controls';
import { CategoryAutocomplete, TextArea, TextField } from '@/components/ui/fields';
import { SingleImagePicker } from '@/components/ui/images';
import { Modal } from '@/components/ui/modals';
import { weekDayLabels } from '@/lib/constants';
import { canEditStore, countAllStores, fetchStoreById } from '@/lib/data/stores';
import { normalizeDigits } from '@/lib/format';
import { toastSuccess } from '@/lib/toast';
import type { Store } from '@/lib/types';
import { cn } from '@/lib/utils';
import { weekDays } from './entityText';
import { ONE_STORE_ONLY, saveNewStore, saveStoreEdit } from './saveStore';
import { storeDraft, type StoreDraft } from './storeDraft';

const DESCRIPTION_MAX = 1000;
const NAME_EN_MAX = 200;

export default function StoreForm({ storeId }: { storeId?: string }) {
  const router = useRouter();
  const profile = useProfile();
  if (!storeId) return <StoreFormBody />;
  if (!canEditStore(profile)) {
    return (
      <div className="mx-auto max-w-3xl">
        <PageHeader title="تعديل المتجر" onBack={() => router.pop()} />
        <EmptyState icon={<Lock />} title="ليس لديك صلاحية لتعديل المتاجر" />
      </div>
    );
  }
  return (
    <EditLoader id={storeId} load={fetchStoreById} title="تعديل المتجر" missingText="تعذّر العثور على المتجر">
      {(store) => <StoreFormBody original={store} />}
    </EditLoader>
  );
}

function StoreFormBody({ original }: { original?: Store }) {
  const router = useRouter();
  const profile = useProfile();
  const form = useEntityForm(() => storeDraft(original), {
    adding: !original,
    nameLabel: 'اسم المتجر',
    errorText: 'تعذّر حفظ المتجر',
  });
  const { draft, update, errors, warnings, device } = form;
  const fieldsRef = useErrorFocus(form.rejectedSaves);
  const [created, setCreated] = useState<Store | null>(null);
  const upload = { folder: `stores/${profile.id}/`, onUploadingChange: form.onUploadingChange };
  const limitedToOne = !original && profile.role === 'merchant';
  const ownsStore = useOwnsStore(limitedToOne ? profile.id : undefined);

  const save = async (retry: boolean) => {
    if (original) {
      await saveStoreEdit(draft, original);
      toastSuccess('تم حفظ التعديلات بنجاح');
      if (form.isOpen()) router.pop();
      return;
    }
    const store = await saveNewStore(draft, { id: form.newId, profile, position: device.position, retry });
    // من غادر النموذج أثناء الحفظ لا يرى السؤال التالي، ويجب أن يعرف أن متجره حُفظ
    if (form.isOpen()) setCreated(store);
    else toastSuccess('تم إنشاء المتجر بنجاح');
  };

  /** صفحة المتجر تحلّ محل النموذج، وفوقها رمز QR لمن أجّل المنتجات (كما في الموبايل). */
  const leaveTo = (storeId: string, showQr: boolean) => {
    router.replace({ name: 'store-details', storeId });
    if (showQr) router.push({ name: 'store-qr', storeId });
  };

  return (
    <div className="mx-auto max-w-3xl">
      <PageHeader title={original ? 'تعديل المتجر' : 'إضافة متجر جديد'} subtitle={original?.name} onBack={form.leave} />

      {limitedToOne && ownsStore !== null && (
        <p className={cn('mb-4 text-[12px]', ownsStore ? 'text-[var(--error)]' : 'text-[var(--text-secondary)]')}>
          {ownsStore
            ? ONE_STORE_ONLY
            : 'بصفتك تاجراً يمكنك امتلاك متجر واحد فقط. بعد إنشائه يمكنك إضافة الفروع والمنتجات من صفحته.'}
        </p>
      )}

      {/* ما يُكتب أثناء الحفظ لن يُحفظ */}
      <fieldset ref={fieldsRef} disabled={form.saving} className="min-w-0 space-y-5">
        <FormSection title="البيانات الأساسية" icon={<StoreIcon />}>
          <TextField
            label="اسم المتجر"
            required
            value={draft.name}
            onChange={(e) => update({ name: e.target.value })}
            placeholder="مثال: سوبر ماركت النور"
            error={errors.name}
          />
          <CategoryAutocomplete
            label="الفئة"
            value={draft.category}
            onChange={(category) => update({ category })}
            placeholder="اختر أو اكتب الفئة"
          />
          <PhoneAndAddress draft={draft} update={update} errors={errors} warnings={warnings} />
          <TextField
            label="السجل التجاري"
            value={draft.commercialRegister}
            onChange={(e) => update({ commercialRegister: normalizeDigits(e.target.value) })}
            placeholder="رقم السجل التجاري"
            hint="بإدخالك رقم السجل التجاري تحصل على رمز QR للمتجر"
          />
        </FormSection>

        <TrendsySection draft={draft} update={update} errors={errors} warnings={warnings} upload={upload} />
        <HoursSection draft={draft} update={update} />
        <LocationSection
          value={draft.position}
          onChange={(position) => update({ position })}
          start={device.position}
          locating={device.locating}
          onLocate={device.locate}
        />
        <ImagesSection draft={draft} update={update} signageLabel="لافتة المتجر" {...upload} />
        <WalletsSection draft={draft} update={update} errors={errors} {...upload} />
        <NotesAndCustomFields draft={draft} update={update} errors={errors} />

        <FormActions
          label={original ? 'حفظ التعديلات' : 'إضافة المتجر'}
          saving={form.saving}
          uploading={form.uploading}
          locating={device.locating}
          onCancel={form.leave}
          onSave={() => form.submit(save)}
        />
      </fieldset>

      {created && <CreatedDialog store={created} onAnswer={(addProducts) => leaveTo(created.id, !addProducts)} />}
    </div>
  );
}

/** هل يملك التاجر متجراً؟ null ما دام العدد غير معروف أو لا يلزم (بلا userId). */
function useOwnsStore(userId?: string): boolean | null {
  const [owns, setOwns] = useState<boolean | null>(null);
  useEffect(() => {
    if (!userId) return;
    let active = true;
    countAllStores({ createdBy: userId })
      .then((count) => {
        if (active) setOwns(count > 0);
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, [userId]);
  return owns;
}

interface TrendsySectionProps {
  draft: StoreDraft;
  update: (patch: Partial<StoreDraft>) => void;
  errors: EntityErrors;
  warnings: EntityWarnings;
  upload: { folder: string; onUploadingChange: (uploading: boolean) => void };
}

function TrendsySection({ draft, update, errors, warnings, upload }: TrendsySectionProps) {
  const toggleDay = (day: (typeof weekDays)[number]) =>
    update({
      closedDays: draft.closedDays.includes(day)
        ? draft.closedDays.filter((d) => d !== day)
        : [...draft.closedDays, day],
    });
  return (
    <FormSection title="بيانات ترندسي" icon={<ShoppingBag />}>
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
        <TextField
          label="اسم الشخص المسؤول"
          value={draft.contactName}
          onChange={(e) => update({ contactName: e.target.value })}
          error={errors.contactName}
          hint={warnings.contactName}
        />
        <TextField
          label="اسم المتجر بالإنجليزي"
          value={draft.nameEn}
          onChange={(e) => update({ nameEn: e.target.value })}
          maxLength={NAME_EN_MAX}
          dir="ltr"
        />
      </div>
      <TextArea
        label="ماذا يبيع المتجر؟"
        value={draft.description}
        onChange={(e) => update({ description: e.target.value })}
        maxLength={DESCRIPTION_MAX}
        rows={3}
      />
      <SingleImagePicker
        {...upload}
        label="شعار المتجر"
        value={draft.logoImageUrl}
        onChange={(logoImageUrl) => update({ logoImageUrl })}
      />
      <RootCategoriesField value={draft.trendsyCategoryIds} onChange={(trendsyCategoryIds) => update({ trendsyCategoryIds })} />
      <MarketField value={draft.trendsyMarketId} onChange={(trendsyMarketId) => update({ trendsyMarketId })} />
      <FieldBlock label="أيام العطلة">
        <div className="flex flex-wrap gap-2">
          {weekDays.map((day) => {
            const closed = draft.closedDays.includes(day);
            return (
              <button
                key={day}
                type="button"
                aria-pressed={closed}
                onClick={() => toggleDay(day)}
                className={cn(
                  'rounded-full border px-3.5 py-1.5 text-[12px] font-semibold transition-colors',
                  closed
                    ? 'border-[var(--primary)]/45 bg-[var(--primary-surface)] text-[var(--primary-dark)] dark:text-[var(--accent-text)]'
                    : 'border-[var(--border-light)] text-[var(--text-secondary)] hover:bg-[var(--surface-variant)]',
                )}
              >
                {weekDayLabels[day]}
              </button>
            );
          })}
        </div>
      </FieldBlock>
    </FormSection>
  );
}

function CreatedDialog({ store, onAnswer }: { store: Store; onAnswer: (addProducts: boolean) => void }) {
  return (
    <Modal
      open
      onClose={() => onAnswer(false)}
      title="تم إنشاء المتجر بنجاح"
      footer={
        <>
          <Button variant="ghost" onClick={() => onAnswer(false)}>
            لاحقاً
          </Button>
          <Button onClick={() => onAnswer(true)}>نعم</Button>
        </>
      }
    >
      <p className="text-[13px] leading-relaxed text-[var(--text-secondary)]">
        {store.commercialRegister && 'تم إنشاء المتجر ورمز QR الخاص به. '}
        هل ترغب في إضافة منتجات الآن؟
      </p>
    </Modal>
  );
}

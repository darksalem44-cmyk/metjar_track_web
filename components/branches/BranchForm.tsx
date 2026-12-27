'use client';

import { useState } from 'react';
import { Lock, Split } from 'lucide-react';
import { useProfile } from '@/components/ProfileContext';
import { useRouter } from '@/components/RouterContext';
import { EditLoader } from '@/components/forms/EditLoader';
import { LocationSection } from '@/components/forms/LocationSection';
import { saveEdit } from '@/components/forms/saveEdit';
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
import { EmptyState, PageHeader, Toggle } from '@/components/ui/controls';
import { CategoryAutocomplete, TextField } from '@/components/ui/fields';
import { createBranch, fetchBranchById, generateBranchCode, updateBranch } from '@/lib/data/branches';
import { canEdit } from '@/lib/permissions';
import { toastSuccess } from '@/lib/toast';
import type { Branch } from '@/lib/types';
import { branchDraft, branchInput } from './branchDraft';

export default function BranchForm({ storeId, branchId }: { storeId: string; branchId?: string }) {
  const router = useRouter();
  const profile = useProfile();
  const title = branchId ? 'تعديل الفرع' : 'إضافة فرع جديد';
  if (!canEdit(profile)) {
    return (
      <div className="mx-auto max-w-3xl">
        <PageHeader title={title} onBack={() => router.pop()} />
        <EmptyState icon={<Lock />} title="ليس لديك صلاحية لتعديل الفروع" />
      </div>
    );
  }
  if (!branchId) return <BranchFormBody storeId={storeId} title={title} />;
  return (
    <EditLoader id={branchId} load={fetchBranchById} title={title} missingText="تعذّر العثور على الفرع">
      {(branch) => <BranchFormBody storeId={storeId} title={title} original={branch} />}
    </EditLoader>
  );
}

function BranchFormBody({ storeId, title, original }: { storeId: string; title: string; original?: Branch }) {
  const router = useRouter();
  const profile = useProfile();
  const form = useEntityForm(() => branchDraft(original), {
    adding: !original,
    nameLabel: 'اسم الفرع',
    errorText: 'تعذّر حفظ الفرع',
  });
  const { draft, update, errors, warnings, device } = form;
  const fieldsRef = useErrorFocus(form.rejectedSaves);
  /** رمز الفرع الجديد إن تُرك فارغاً، واحد لكل محاولات الحفظ. */
  const [newCode] = useState(generateBranchCode);
  const upload = { folder: `branches/${profile.id}/`, onUploadingChange: form.onUploadingChange };

  const save = async () => {
    const input = branchInput(draft, storeId, original);
    if (original) {
      await saveEdit(input, original, {
        inputOf: (branch) => branchInput(branchDraft(branch), storeId, branch),
        fetchById: fetchBranchById,
        update: updateBranch,
        goneText: 'الفرع محذوف أو لم يعد متاحاً لك',
      });
      toastSuccess('تم حفظ التعديلات بنجاح');
      return () => router.pop();
    }
    const created = await createBranch(
      {
        ...input,
        branchCode: input.branchCode ?? newCode,
        userLatitude: device.position?.latitude,
        userLongitude: device.position?.longitude,
      },
      profile.id,
      form.newId,
    );
    toastSuccess('تم إنشاء الفرع بنجاح');
    return () => router.replace({ name: 'branch-details', storeId, branchId: created.id });
  };

  return (
    <div className="mx-auto max-w-3xl">
      <PageHeader title={title} subtitle={original?.name} onBack={form.leave} />

      {/* ما يُكتب أثناء الحفظ لن يُحفظ */}
      <fieldset ref={fieldsRef} disabled={form.saving} className="min-w-0 space-y-5">
        <FormSection title="البيانات الأساسية" icon={<Split />}>
          <TextField
            label="اسم الفرع"
            required
            value={draft.name}
            onChange={(e) => update({ name: e.target.value })}
            placeholder="مثال: فرع المزة"
            error={errors.name}
          />
          <TextField
            label="رمز الفرع"
            value={draft.branchCode}
            onChange={(e) => update({ branchCode: e.target.value })}
            placeholder="BR-XXXXX"
            dir="ltr"
            hint={original ? undefined : 'يُولّد تلقائياً عند الإضافة إذا تُرك فارغاً'}
          />
          <CategoryAutocomplete
            label="الفئة"
            value={draft.category}
            onChange={(category) => update({ category })}
            placeholder="اختر أو اكتب الفئة"
          />
          <PhoneAndAddress draft={draft} update={update} errors={errors} warnings={warnings} />
          {original && (
            <label className="flex cursor-pointer items-center justify-between gap-3 rounded-[12px] border border-[var(--border)] bg-[var(--input)] px-3.5 py-3">
              <span>
                <span className="block text-[13px] font-semibold text-[var(--text)]">الفرع نشط</span>
                <span className="block text-[11px] text-[var(--text-secondary)]">تعطيل الفرع يخفيه عن العرض</span>
              </span>
              <Toggle checked={draft.isActive} onChange={(isActive) => update({ isActive })} />
            </label>
          )}
        </FormSection>

        <HoursSection draft={draft} update={update} errors={errors} warnings={warnings} />
        <LocationSection
          value={draft.position}
          onChange={(position) => update({ position })}
          start={device.position}
          locating={device.locating}
          onLocate={device.locate}
        />
        <ImagesSection draft={draft} update={update} signageLabel="لافتة الفرع" {...upload} />
        <WalletsSection draft={draft} update={update} errors={errors} {...upload} />
        <NotesAndCustomFields draft={draft} update={update} errors={errors} />

        <FormActions
          label={original ? 'حفظ التعديلات' : 'إضافة الفرع'}
          saving={form.saving}
          uploading={form.uploading}
          locating={device.locating}
          onCancel={form.leave}
          onSave={() => form.submit(save)}
        />
      </fieldset>
    </div>
  );
}

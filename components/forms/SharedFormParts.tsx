'use client';

import { Clock, Image as ImageIcon, NotebookPen, Plus, Trash2, Wallet, X } from 'lucide-react';
import { Button, Toggle } from '@/components/ui/controls';
import { TextArea, TextField } from '@/components/ui/fields';
import { ImagePicker, SingleImagePicker } from '@/components/ui/images';
import { walletNames } from '@/lib/constants';
import type { CustomFieldEntry } from '@/lib/custom-fields';
import { normalizeDigits, phoneInput } from '@/lib/format';
import type { EntityDraft, EntityErrors, EntityWarnings, WalletDraft, WalletKey } from './entityDraft';

/** صور المتجر أو الفرع غير اللافتة. */
const MAX_EXTRA_IMAGES = 5;

export function FormSection({ title, icon, children }: { title: string; icon: React.ReactNode; children: React.ReactNode }) {
  return (
    <section className="card space-y-4 p-4">
      <div className="flex items-center gap-2 text-[var(--primary)] [&>svg]:h-4 [&>svg]:w-4 [&>svg]:shrink-0">
        {icon}
        <h3 className="text-[14px] font-bold text-[var(--text)]">{title}</h3>
      </div>
      {children}
    </section>
  );
}

interface SectionProps {
  draft: EntityDraft;
  update: (patch: Partial<EntityDraft>) => void;
}

type CheckedProps = SectionProps & { errors: EntityErrors; warnings: EntityWarnings };

export function PhoneAndAddress({
  draft,
  update,
  errors,
  warnings,
}: CheckedProps) {
  return (
    <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
      <TextField
        label="رقم الهاتف"
        type="tel"
        value={draft.phone}
        onChange={(e) => update({ phone: phoneInput(e.target.value) })}
        placeholder="09xxxxxxxx"
        dir="ltr"
        error={errors.phone}
        hint={warnings.phone}
      />
      <TextField
        label="العنوان"
        value={draft.address}
        onChange={(e) => update({ address: e.target.value })}
        // ترندسي يطلب المدينة أو المنطقة لمتجر خارج الأسواق
        placeholder="المدينة، المنطقة، ثم الشارع والبناء"
        error={errors.address}
      />
    </div>
  );
}

function TimeField({
  label,
  value,
  onChange,
  ...messages
}: {
  label: string;
  value: string;
  onChange: (value: string) => void;
  error?: string;
  hint?: string;
}) {
  return (
    <div className="min-w-0">
      <TextField
        {...messages}
        label={label}
        type="time"
        value={value}
        onChange={(e) => onChange(e.target.value)}
        className="pe-9"
        trailing={
          value && (
            <button
              type="button"
              onClick={() => onChange('')}
              aria-label={`مسح ${label}`}
              className="absolute end-2 top-1/2 grid h-6 w-6 -translate-y-1/2 place-items-center rounded-full text-[var(--text-muted)] hover:bg-[var(--surface-variant)] hover:text-[var(--text)] active:scale-90"
            >
              <X className="h-4 w-4" aria-hidden="true" />
            </button>
          )
        }
      />
    </div>
  );
}

export function HoursSection({ draft, update, errors, warnings }: CheckedProps) {
  return (
    <FormSection title="ساعات العمل" icon={<Clock />}>
      <div className="grid grid-cols-[repeat(auto-fit,minmax(8.25rem,1fr))] gap-4">
        <TimeField label="وقت الافتتاح" value={draft.openAt} onChange={(openAt) => update({ openAt })} />
        <TimeField
          label="وقت الإغلاق"
          value={draft.closeAt}
          onChange={(closeAt) => update({ closeAt })}
          error={errors.closeAt}
          hint={warnings.closeAt}
        />
      </div>
    </FormSection>
  );
}

export type UploadProps = Required<Pick<React.ComponentProps<typeof ImagePicker>, 'folder' | 'onUploadingChange'>>;

export function ImagesSection({ draft, update, signageLabel, ...upload }: SectionProps & UploadProps & { signageLabel: string }) {
  return (
    <FormSection title="الصور" icon={<ImageIcon />}>
      <SingleImagePicker
        {...upload}
        label={signageLabel}
        value={draft.signageImageUrl}
        onChange={(signageImageUrl) => update({ signageImageUrl })}
        hint="صورة اللافتة الأمامية"
      />
      <ImagePicker
        {...upload}
        label="صور إضافية"
        value={draft.coverImageUrls}
        onChange={(coverImageUrls) => update({ coverImageUrls })}
        max={MAX_EXTRA_IMAGES}
      />
    </FormSection>
  );
}

function WalletFields({
  name,
  wallet,
  onChange,
  error,
  ...upload
}: UploadProps & { name: string; wallet: WalletDraft; onChange: (next: WalletDraft) => void; error?: string }) {
  return (
    <div className="space-y-4 rounded-[14px] border border-[var(--border)] bg-[var(--input)] p-3.5">
      <label className="flex cursor-pointer items-center justify-between gap-3 text-[13px] font-semibold text-[var(--text)]">
        يوجد حساب {name}
        <Toggle checked={wallet.enabled} onChange={(enabled) => onChange({ ...wallet, enabled })} />
      </label>
      {wallet.enabled && (
        <>
          <TextField
            label={`رقم محفظة ${name}`}
            value={wallet.id}
            onChange={(e) => onChange({ ...wallet, id: normalizeDigits(e.target.value) })}
            placeholder="رقم المحفظة / المعرف"
            dir="ltr"
            error={error}
          />
          <SingleImagePicker
            {...upload}
            kind="qr"
            label={`رمز QR لمحفظة ${name}`}
            value={wallet.qr}
            onChange={(qr) => onChange({ ...wallet, qr })}
          />
        </>
      )}
    </div>
  );
}

export function WalletsSection({ draft, update, errors, ...upload }: SectionProps & UploadProps & { errors: EntityErrors }) {
  return (
    <FormSection title="المحافظ الإلكترونية" icon={<Wallet />}>
      {(Object.keys(walletNames) as WalletKey[]).map((key) => (
        <WalletFields
          key={key}
          {...upload}
          name={walletNames[key]}
          wallet={draft[key]}
          onChange={(wallet) => update({ [key]: wallet })}
          error={errors[key]}
        />
      ))}
    </FormSection>
  );
}

function CustomFieldsEditor({
  fields,
  onChange,
  errors,
}: {
  fields: CustomFieldEntry[];
  onChange: (next: CustomFieldEntry[]) => void;
  errors: EntityErrors['customFields'];
}) {
  const change = (index: number, patch: Partial<CustomFieldEntry>) =>
    onChange(fields.map((field, i) => (i === index ? { ...field, ...patch } : field)));
  return (
    <div className="space-y-3">
      {fields.map((field, i) => (
        <div key={i} className="flex items-start gap-2">
          <div className="grid min-w-0 flex-1 grid-cols-2 gap-2">
            <TextField
              aria-label="اسم الحقل"
              placeholder="اسم الحقل"
              value={field.label}
              onChange={(e) => change(i, { label: e.target.value })}
              error={errors?.[i]}
            />
            <TextField
              aria-label="القيمة"
              placeholder="القيمة"
              value={field.value}
              onChange={(e) => change(i, { value: e.target.value })}
            />
          </div>
          <button
            type="button"
            onClick={() => onChange(fields.filter((_, x) => x !== i))}
            aria-label="حذف الحقل"
            className="action-btn mt-1 shrink-0 text-[var(--error)]"
          >
            <Trash2 className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>
      ))}
      <Button
        type="button"
        variant="outline"
        size="sm"
        onClick={() => onChange([...fields, { label: '', value: '' }])}
        icon={<Plus className="h-4 w-4" aria-hidden="true" />}
        className="w-full border-dashed hover:border-solid"
      >
        إضافة حقل جديد
      </Button>
    </div>
  );
}

/** الملاحظات ثم الحقول المخصصة: آخر النموذجين. */
export function NotesAndCustomFields({ draft, update, errors }: SectionProps & { errors: EntityErrors }) {
  return (
    <FormSection title="معلومات إضافية" icon={<NotebookPen />}>
      <TextArea label="ملاحظات" value={draft.notes} onChange={(e) => update({ notes: e.target.value })} rows={3} />
      <div className="space-y-2">
        <p className="ps-0.5 text-[12px] font-semibold text-[var(--text-secondary)]">حقول مخصصة</p>
        <CustomFieldsEditor
          fields={draft.customFields}
          onChange={(customFields) => update({ customFields })}
          errors={errors.customFields}
        />
      </div>
    </FormSection>
  );
}

export function FormActions({
  label,
  saving,
  uploading,
  locating,
  onCancel,
  onSave,
}: {
  label: string;
  saving: boolean;
  /** رفع صورة لم يكتمل: الحفظ الآن يضيّعها. */
  uploading: boolean;
  /** «موقعي الحالي» لم يجب بعد: كذلك. */
  locating: boolean;
  onCancel: () => void;
  onSave: () => void;
}) {
  return (
    <div className="flex items-center justify-end gap-2 pb-6">
      <Button variant="ghost" onClick={onCancel} disabled={saving}>
        إلغاء
      </Button>
      <Button onClick={onSave} loading={saving || uploading || locating}>
        {uploading ? 'جارٍ رفع الصور...' : locating ? 'جارٍ تحديد الموقع...' : label}
      </Button>
    </div>
  );
}

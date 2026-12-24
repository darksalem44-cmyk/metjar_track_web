'use client';

import { Store } from 'lucide-react';
import { useErrorFocus } from '@/components/forms/useErrorFocus';
import { useRouter } from '@/components/RouterContext';
import { Button, EmptyState } from '@/components/ui/controls';
import { Modal } from '@/components/ui/modals';
import {
  BestSellerField,
  CurrencyField,
  DescriptionField,
  FieldPair,
  ImagesField,
  NameField,
  PlaceField,
  PriceField,
  TrendsyCategoryField,
  UploadNote,
} from './ProductFields';
import { STORE_GONE, useProductDraft } from './useProductDraft';

/** إضافة منتج بصنف واحد من شاشة المتجر أو الفرع. إغلاق النافذة يبقي ما كُتب فيها. */
export default function QuickAddProduct({
  open,
  onClose,
  storeId,
  branchId,
  onAdded,
}: {
  open: boolean;
  onClose: () => void;
  storeId: string;
  branchId?: string;
  onAdded: () => void;
}) {
  const router = useRouter();
  const form = useProductDraft({ storeId, branchId, active: open });
  const fieldsRef = useErrorFocus<HTMLFieldSetElement>(form.rejectedSaves);
  const busy = form.saving || form.uploading;
  const [option] = form.draft.options;

  const submit = async () => {
    if (!(await form.save())) return;
    form.reset();
    onAdded();
  };

  const openFullForm = () => {
    form.handOver();
    router.push({ name: 'product-form', storeId, ...(branchId && { branchId }), draft: form.draft });
  };

  return (
    <Modal
      open={open}
      onClose={onClose}
      // إغلاقها أثناء رفع الصور يوقفه وتضيع بقيتها
      busy={busy}
      title="إضافة منتج"
      footer={
        <>
          <UploadNote form={form} />
          <Button variant="ghost" onClick={onClose} disabled={busy}>إلغاء</Button>
          <Button onClick={submit} loading={form.saving} disabled={form.uploading || form.storeGone}>حفظ المنتج</Button>
        </>
      }
    >
      {form.storeGone ? (
        <EmptyState icon={<Store />} title={STORE_GONE} />
      ) : (
        // ما يُكتب أثناء الحفظ لن يُحفظ
        <fieldset ref={fieldsRef} disabled={form.saving} className="min-w-0 space-y-4">
          <NameField form={form} />
          <ImagesField form={form} label="صور المنتج" />
          <FieldPair>
            <PriceField
              option={option}
              currency={form.draft.currency}
              errors={form.errors?.options[option.key]}
              onChange={(patch) => form.changeOption(option.key, patch)}
            />
            <CurrencyField form={form} />
          </FieldPair>
          <TrendsyCategoryField form={form} label="تصنيف ترندسي" />
          <DescriptionField form={form} rows={3} />
          <BestSellerField form={form} />
          <PlaceField form={form} />
          <Button
            variant="outline"
            className="w-full"
            disabled={form.uploading}
            onClick={openFullForm}
          >
            كل التفاصيل
          </Button>
        </fieldset>
      )}
    </Modal>
  );
}

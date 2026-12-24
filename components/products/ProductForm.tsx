'use client';

import { useState } from 'react';
import { ChevronDown, FolderTree, Image as ImageIcon, Languages, Layers, ListChecks, Lock, Package, Plus, Store } from 'lucide-react';
import { EditLoader } from '@/components/forms/EditLoader';
import { FormSection } from '@/components/forms/SharedFormParts';
import { useErrorFocus } from '@/components/forms/useErrorFocus';
import { useIsMounted } from '@/components/forms/useIsMounted';
import { useProfile } from '@/components/ProfileContext';
import { useRouter } from '@/components/RouterContext';
import { AttributeFields } from '@/components/trendsy/AttributeFields';
import { ExtraCategoriesField } from '@/components/trendsy/CategoryPicker';
import { Button, EmptyState, PageHeader } from '@/components/ui/controls';
import { TextArea, TextField } from '@/components/ui/fields';
import { fetchProductById } from '@/lib/data/products';
import { canEdit } from '@/lib/permissions';
import { DESCRIPTION_MAX, NAME_MAX, type ProductDraft } from '@/lib/trendsy/draft';
import { MAX_OPTIONS } from '@/lib/trendsy/options';
import type { Product } from '@/lib/types';
import { useTrendsyReference } from '@/lib/useTrendsyReference';
import { cn } from '@/lib/utils';
import OptionCard from './OptionCard';
import {
  BestSellerField,
  CurrencyField,
  DescriptionField,
  ImagesField,
  MerchantCategoryField,
  NameField,
  PlaceField,
  TrendsyCategoryField,
  UploadNote,
} from './ProductFields';
import { STORE_GONE, useProductDraft, type ProductFormState } from './useProductDraft';

interface NewProductProps {
  storeId: string;
  /** الفرع الذي بدأت الإضافة من شاشته. */
  branchId?: string;
  /** ما كُتب في الإضافة السريعة. */
  draft?: ProductDraft;
}

export default function ProductForm({ productId, ...props }: NewProductProps & { productId?: string }) {
  return productId ? <EditProduct productId={productId} /> : <ProductEditor {...props} />;
}

function EditProduct({ productId }: { productId: string }) {
  const router = useRouter();
  const profile = useProfile();
  if (!canEdit(profile)) {
    return (
      <div className="mx-auto max-w-2xl">
        <PageHeader title="تعديل المنتج" onBack={() => router.pop()} />
        <EmptyState icon={<Lock />} title="ليس لديك صلاحية لتعديل المنتجات" />
      </div>
    );
  }
  return (
    <EditLoader id={productId} load={fetchProductById} title="تعديل المنتج" missingText="تعذّر العثور على المنتج">
      {(product) => <ProductEditor storeId={product.storeId} product={product} />}
    </EditLoader>
  );
}

function ProductEditor({ storeId, branchId, draft, product }: NewProductProps & { product?: Product }) {
  const router = useRouter();
  const form = useProductDraft({ storeId, branchId, initial: draft, product });
  const fieldsRef = useErrorFocus<HTMLFieldSetElement>(form.rejectedSaves);
  const isOpen = useIsMounted();

  const submit = async () => {
    const savedId = await form.save();
    // من غادر النموذج بزر المتصفح أثناء الحفظ لا يُنقل من شاشته الجديدة
    if (!savedId || !isOpen()) return;
    if (product) router.pop();
    else router.replace({ name: 'product-details', productId: savedId });
  };

  const leave = () => {
    if (!form.saving) router.pop();
  };

  const header = <PageHeader title={product ? 'تعديل المنتج' : 'إضافة منتج'} onBack={leave} />;
  if (form.storeGone) {
    return (
      <div className="mx-auto max-w-2xl">
        {header}
        <EmptyState icon={<Store />} title={STORE_GONE} />
      </div>
    );
  }

  return (
    <div className="mx-auto max-w-2xl">
      {header}
      {/* ما يُكتب أثناء الحفظ لن يُحفظ */}
      <fieldset ref={fieldsRef} disabled={form.saving} className="min-w-0 space-y-5">
        <FormSection icon={<Package />} title="بيانات المنتج">
          <NameField form={form} />
          <DescriptionField form={form} />
          <MerchantCategoryField form={form} />
          <PlaceField form={form} />
          <BestSellerField form={form} />
        </FormSection>
        <FormSection icon={<ImageIcon />} title="صور المنتج">
          <ImagesField form={form} />
        </FormSection>
        <FormSection icon={<FolderTree />} title="تصنيف ترندسي">
          <TrendsyCategoryField form={form} />
          <ExtraCategoriesField
            value={form.draft.extraCategoryIds}
            onChange={(extraCategoryIds) => form.change({ extraCategoryIds })}
            mainId={form.draft.trendsyCategoryId}
            rootIds={form.context.data?.store?.trendsyCategoryIds}
          />
        </FormSection>
        <AttributesSection form={form} />
        <OptionsSection form={form} />
        <EnglishSection form={form} />

        <div className="flex items-center justify-end gap-2 pb-6">
          <UploadNote form={form} />
          <Button variant="ghost" onClick={leave} disabled={form.saving}>إلغاء</Button>
          <Button onClick={submit} loading={form.saving} disabled={form.uploading}>حفظ المنتج</Button>
        </div>
      </fieldset>
    </div>
  );
}

function AttributesSection({ form }: { form: ProductFormState }) {
  const { index } = useTrendsyReference();
  if (!index?.formFields(form.category, 'product').length) return null;
  return (
    <FormSection icon={<ListChecks />} title="تفاصيل المنتج">
      <AttributeFields
        category={form.category}
        level="product"
        values={form.draft.attributes}
        onChange={(attributes) => form.change({ attributes })}
      />
    </FormSection>
  );
}

function OptionsSection({ form }: { form: ProductFormState }) {
  const { options } = form.draft;
  return (
    <FormSection icon={<Layers />} title="الأصناف والأسعار">
      <CurrencyField form={form} />
      {options.map((option, i) => (
        <OptionCard
          key={option.key}
          option={option}
          position={i}
          many={options.length > 1}
          category={form.category}
          currency={form.draft.currency}
          errors={form.errors?.options[option.key]}
          rejectedSaves={form.rejectedSaves}
          onChange={form.changeOption}
          onRemove={form.removeOption}
        />
      ))}
      <Button
        variant="outline"
        className="w-full"
        onClick={form.addOption}
        disabled={options.length >= MAX_OPTIONS}
        icon={<Plus className="h-4 w-4" aria-hidden="true" />}
      >
        إضافة صنف
      </Button>
    </FormSection>
  );
}

function EnglishSection({ form }: { form: ProductFormState }) {
  const [open, setOpen] = useState(false);
  return (
    <section className="card p-4">
      <h3>
        <button
          type="button"
          onClick={() => setOpen(!open)}
          aria-expanded={open}
          className="flex w-full items-center gap-2 rounded-lg text-start text-[14px] font-bold text-[var(--text)] [&>svg]:h-4 [&>svg]:w-4 [&>svg]:shrink-0"
        >
          <Languages className="text-[var(--primary)]" />
          <span className="flex-1">النص الإنجليزي (اختياري)</span>
          <ChevronDown className={cn('text-[var(--text-muted)]', open && 'rotate-180')} aria-hidden="true" />
        </button>
      </h3>
      {open && (
        <div className="mt-4 space-y-4">
          <TextField
            label="اسم المنتج بالإنجليزي"
            value={form.draft.nameEn}
            onChange={(e) => form.change({ nameEn: e.target.value })}
            maxLength={NAME_MAX}
            dir="ltr"
          />
          <TextArea
            label="الوصف بالإنجليزي"
            value={form.draft.descriptionEn}
            onChange={(e) => form.change({ descriptionEn: e.target.value })}
            maxLength={DESCRIPTION_MAX}
            rows={4}
            dir="ltr"
            hint={form.draft.descriptionEn.trim() && !form.draft.nameEn.trim() ? 'لا يدخل ملف ترندسي بلا الاسم بالإنجليزي' : undefined}
          />
        </div>
      )}
    </section>
  );
}

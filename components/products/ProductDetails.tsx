'use client';

import { useState } from 'react';
import { FileText, FolderTree, Info, Languages, Layers, ListChecks, Pencil, Trash2 } from 'lucide-react';
import { useLoad } from '@/components/accounts/useLoad';
import { useIsMounted } from '@/components/forms/useIsMounted';
import { useProfile } from '@/components/ProfileContext';
import { useRouter } from '@/components/RouterContext';
import { MissingCard } from '@/components/trendsy/Readiness';
import { Button, CenteredSpinner, Chip, EmptyState, PageHeader } from '@/components/ui/controls';
import { ImageGallery, ImageRow, ResolvedImage } from '@/components/ui/images';
import { ConfirmDialog } from '@/components/ui/modals';
import { fetchBranchById } from '@/lib/data/branches';
import { deleteProduct, fetchProductById } from '@/lib/data/products';
import { fetchStoreById, getCreatorNames } from '@/lib/data/stores';
import { formatPrice, formatUnit } from '@/lib/format';
import { canDelete, canEdit } from '@/lib/permissions';
import { deleteImageObjects, filterStoredPaths } from '@/lib/supabase';
import { toastError, toastSuccess } from '@/lib/toast';
import { effectiveOptions, optionLabel, productPrice } from '@/lib/trendsy/options';
import { categoryName, type TrendsyLabels } from '@/lib/trendsy/reference';
import { valueRows } from '@/lib/trendsy/values';
import type { Product, ProductOption } from '@/lib/types';
import { useTrendsyReference } from '@/lib/useTrendsyReference';
import { cn, formatDateTime } from '@/lib/utils';

export interface ProductPage {
  product: Product;
  storeName: string;
  /** «المتجر الرئيسي» أو اسم الفرع. */
  place: string;
  creatorName: string;
}

async function loadProduct(id: string): Promise<ProductPage> {
  const product = await fetchProductById(id);
  if (!product) throw 'تعذّر العثور على المنتج';
  const [store, branch, names] = await Promise.all([
    fetchStoreById(product.storeId),
    product.branchId ? fetchBranchById(product.branchId) : null,
    getCreatorNames([product.createdBy]),
  ]);
  // منتجات المتجر المحذوف لا تظهر في القوائم، فلا تُفتح من رابط مباشر أيضاً (كما في الموبايل)
  if (!store) throw 'متجر هذا المنتج محذوف';
  return {
    product,
    storeName: store.name,
    place: !product.branchId ? 'المتجر الرئيسي' : branch ? `فرع: ${branch.name}` : 'فرع غير متاح',
    creatorName: names[product.createdBy] || 'مستخدم',
  };
}

export default function ProductDetails({ productId }: { productId: string }) {
  const router = useRouter();
  const profile = useProfile();
  const { data, error, reload } = useLoad<ProductPage>(
    productId,
    async (apply) => apply(await loadProduct(productId)),
    'تعذّر تحميل المنتج',
  );
  const [showDelete, setShowDelete] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const isMounted = useIsMounted();

  if (!data) {
    if (!error) return <CenteredSpinner label="جارٍ تحميل المنتج..." />;
    return (
      <div className="mx-auto max-w-2xl">
        <PageHeader title="عرض المنتج" onBack={() => router.pop()} />
        <EmptyState title={error} action={<Button variant="outline" onClick={reload}>إعادة المحاولة</Button>} />
      </div>
    );
  }

  const { product } = data;
  const edit = canEdit(profile)
    ? () => router.push({ name: 'product-form', storeId: product.storeId, productId: product.id })
    : undefined;

  const confirmDelete = async () => {
    setDeleting(true);
    try {
      await deleteProduct(product.id);
      deleteImageObjects(filterStoredPaths(product.imageUrls)).catch(() => {});
      toastSuccess('تم حذف المنتج بنجاح');
      // من غادر الصفحة بزر المتصفح أثناء الحذف لا يُنقل من شاشته الجديدة
      if (isMounted()) router.pop();
    } catch (e) {
      toastError(typeof e === 'string' ? e : 'تعذّر حذف المنتج');
      setDeleting(false);
    }
  };

  return (
    <div className="mx-auto max-w-2xl">
      <PageHeader
        title="عرض المنتج"
        onBack={() => router.pop()}
        trailing={
          <>
            {edit && (
              <Button variant="secondary" size="sm" onClick={edit} icon={<Pencil className="h-4 w-4" />}>
                تعديل
              </Button>
            )}
            {canDelete(profile) && (
              <Button variant="surface" size="sm" onClick={() => setShowDelete(true)} icon={<Trash2 className="h-4 w-4 text-[var(--error)]" />}>
                حذف
              </Button>
            )}
          </>
        }
      />
      <ProductView {...data} onEdit={edit} />
      <ConfirmDialog
        open={showDelete}
        title="حذف المنتج"
        confirmText="حذف"
        loading={deleting}
        // إغلاقها أثناء الحذف يبدو إلغاءً له، وهو مستمر
        onClose={deleting ? () => {} : () => setShowDelete(false)}
        onConfirm={confirmDelete}
      >
        <p className="text-[13px] text-[var(--text-secondary)]">
          هل أنت متأكد من حذف المنتج «{product.name}»؟ لا يمكن التراجع عن هذا الإجراء.
        </p>
      </ConfirmDialog>
    </div>
  );
}

export function ProductView({ product, storeName, place, creatorName, onEdit }: ProductPage & { onEdit?: () => void }) {
  const { labels } = useTrendsyReference();
  const [viewerIndex, setViewerIndex] = useState<number | null>(null);
  const attributes = valueRows(product.attributes, labels);

  return (
    <div className="space-y-5 pb-6">
      <MissingCard kind="product" missing={product.trendsyMissing} onEdit={onEdit} />
      <Summary product={product} onOpenImage={setViewerIndex} />
      {product.imageUrls.length > 1 && <ImageRow value={product.imageUrls} onOpen={setViewerIndex} />}
      <OptionsList product={product} labels={labels} />
      <TrendsyCategories product={product} />
      {attributes.length > 0 && (
        <Section icon={<ListChecks />} title="تفاصيل المنتج">
          <Rows rows={attributes} />
        </Section>
      )}
      {product.description && (
        <Section icon={<FileText />} title="الوصف">
          <p className={bodyText}>{product.description}</p>
        </Section>
      )}
      {(product.nameEn || product.descriptionEn) && (
        <Section icon={<Languages />} title="النص الإنجليزي">
          <div dir="ltr" className="text-start">
            {product.nameEn && <p className="text-[13px] font-semibold text-[var(--text)]">{product.nameEn}</p>}
            {product.descriptionEn && <p className={cn(bodyText, product.nameEn && 'mt-1.5')}>{product.descriptionEn}</p>}
          </div>
        </Section>
      )}
      <Section icon={<Info />} title="معلومات المنتج">
        <Rows
          rows={[
            { label: 'المتجر', text: storeName },
            { label: 'مكان المنتج', text: place },
            ...(product.category ? [{ label: 'قسم المنتج عند التاجر', text: product.category }] : []),
            { label: 'أُنشئ بواسطة', text: creatorName },
            { label: 'تاريخ الإضافة', text: formatDateTime(product.createdAt) },
            { label: 'آخر تحديث', text: formatDateTime(product.updatedAt) },
          ]}
        />
      </Section>
      <ImageGallery images={product.imageUrls} index={viewerIndex} onIndexChange={setViewerIndex} />
    </div>
  );
}

const bodyText = 'whitespace-pre-line break-words text-[13px] leading-relaxed text-[var(--text-secondary)]';

function Section({ icon, title, children }: { icon: React.ReactNode; title: string; children: React.ReactNode }) {
  return (
    <section className="card p-4">
      <h3 className="mb-2 flex items-center gap-2 text-[14px] font-bold text-[var(--text)] [&>svg]:h-4 [&>svg]:w-4 [&>svg]:text-[var(--primary)]">
        {icon}
        {title}
      </h3>
      {children}
    </section>
  );
}

function Rows({ rows }: { rows: { label: string; text: string }[] }) {
  return (
    <dl className="divide-y divide-[var(--border)]">
      {rows.map(({ label, text }) => (
        <div key={label} className="flex items-baseline justify-between gap-4 py-2 text-[13px]">
          <dt className="max-w-[45%] shrink-0 text-[var(--text-secondary)]">{label}</dt>
          <dd className="min-w-0 break-words text-end font-semibold text-[var(--text)]">
            <bdi>{text}</bdi>
          </dd>
        </div>
      ))}
    </dl>
  );
}

function Summary({ product, onOpenImage }: { product: Product; onOpenImage: (index: number) => void }) {
  const price = productPrice(product);
  const [cover] = product.imageUrls;
  const image = <ResolvedImage src={cover} alt={product.name} className="h-full w-full" />;
  return (
    <section className="card overflow-hidden">
      <div className="h-64 bg-[var(--surface-variant)]">
        {cover ? (
          <button type="button" onClick={() => onOpenImage(0)} aria-label="تكبير الصورة" className="block h-full w-full cursor-zoom-in">
            {image}
          </button>
        ) : (
          image
        )}
      </div>
      <div className="p-4">
        <h2 className="break-words text-[17px] font-bold text-[var(--text)]">{product.name}</h2>
        <p className="mt-1.5 flex flex-wrap items-baseline gap-x-2">
          <span className={cn('text-[20px] font-bold', price.priced ? 'text-[var(--primary)]' : 'text-[var(--warning)]')}>{price.text}</span>
          {price.compareAt && <s className="text-[13px] text-[var(--text-muted)]">{price.compareAt}</s>}
        </p>
        {product.isBestSeller && <Chip tone="orange" label="الأكثر مبيعاً" className="mt-2.5" />}
      </div>
    </section>
  );
}

interface OptionFact {
  label?: string;
  text: string;
}

/** ما يُعرف عن الصنف غير عنوانه (title) وسعره. */
function optionFacts(option: ProductOption, title: string, labels: TrendsyLabels): OptionFact[] {
  const unit = option.unit ? formatUnit(option.unitValue, option.unit, { [option.unit]: labels.unitSymbol(option.unit) }) : '';
  return [
    ...valueRows(option.values, labels),
    ...(!option.trackQuantity
      ? [{ text: 'متوفر دائماً' }]
      : option.stockQty !== null
        ? [{ label: 'الكمية', text: String(option.stockQty) }]
        : []),
    ...(option.sku ? [{ label: 'الرمز', text: option.sku }] : []),
    ...(unit && unit !== title ? [{ label: 'وحدة البيع', text: unit }] : []),
  ];
}

/** «الأصناف». صنف وحيد لا يُعرف عنه إلا سعره لا يضيف شيئاً إلى أعلى الصفحة. */
function OptionsList({ product, labels }: { product: Product; labels: TrendsyLabels }) {
  const options = effectiveOptions(product).map((option) => {
    const label = optionLabel(option, labels);
    return { option, label, facts: optionFacts(option, label, labels) };
  });
  const many = options.length > 1;
  if (!many && !options[0].label && options[0].facts.length === 0) return null;
  return (
    <Section icon={<Layers />} title={many ? `الأصناف (${options.length})` : 'الأصناف'}>
      <ul className="divide-y divide-[var(--border)]">
        {options.map(({ option, label, facts }, i) => (
          <li key={option.key} className="py-2.5">
            <div className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-0.5 text-[13px]">
              <bdi className="min-w-0 break-words font-semibold text-[var(--text)]">
                {label || (many ? `صنف ${i + 1}` : product.name)}
              </bdi>
              <span className="ms-auto flex flex-wrap items-baseline justify-end gap-x-2 font-bold">
                {option.compareAt !== null && (
                  <s className="text-[12px] font-normal text-[var(--text-muted)]">{formatPrice(option.compareAt, product.currency)}</s>
                )}
                {option.price ? (
                  <span className="text-[var(--primary)]">{formatPrice(option.price, product.currency)}</span>
                ) : (
                  <span className="text-[var(--warning)]">بلا سعر</span>
                )}
              </span>
            </div>
            {facts.length > 0 && (
              <p className="mt-1 flex flex-wrap gap-x-3 gap-y-0.5 text-[12px] text-[var(--text-secondary)]">
                {/* bdi للقيمة وحدها: رمز مثل 123-ABC بعد الملصق العربي تنقلب أجزاؤه */}
                {facts.map((fact) => (
                  <span key={`${fact.label}|${fact.text}`}>
                    {fact.label && `${fact.label}: `}
                    <bdi>{fact.text}</bdi>
                  </span>
                ))}
              </p>
            )}
          </li>
        ))}
      </ul>
    </Section>
  );
}

function TrendsyCategories({ product }: { product: Product }) {
  const { index } = useTrendsyReference();
  const { trendsyCategoryId, extraCategoryIds } = product;
  if (!trendsyCategoryId && extraCategoryIds.length === 0) return null;
  return (
    <Section icon={<FolderTree />} title="تصنيف ترندسي">
      {trendsyCategoryId && <p className="text-[13px] font-semibold text-[var(--text)]">{categoryName(index, trendsyCategoryId)}</p>}
      {extraCategoryIds.length > 0 && (
        <>
          <h4 className="mt-3 text-[12px] font-semibold text-[var(--text-secondary)]">تصنيفات إضافية</h4>
          <ul className="mt-1 space-y-1">
            {extraCategoryIds.map((id) => (
              <li key={id} className="text-[13px] text-[var(--text)]">
                {categoryName(index, id)}
              </li>
            ))}
          </ul>
        </>
      )}
    </Section>
  );
}

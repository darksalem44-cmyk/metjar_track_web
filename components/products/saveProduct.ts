import { saveEdit } from '@/components/forms/saveEdit';
import { fetchProductById, updateProduct, type ProductInput } from '@/lib/data/products';
import { draftToInput, productToDraft } from '@/lib/trendsy/draft';
import type { TrendsyIndex } from '@/lib/trendsy/reference';
import type { Product } from '@/lib/types';

/**
 * المنتج بحقول الدمج المشترك (saveEdit). ما لا معنى له إلا معاً حقل واحد، كما في الموبايل (row_merge.dart):
 * الأسعار بعملتها، والخصائص حقول تصنيفها.
 */
function toMerge({ imageUrls, options, currency, trendsyCategoryId, attributes, ...rest }: ProductInput) {
  return {
    ...rest,
    selling: { options, currency },
    filing: { trendsyCategoryId, attributes },
    coverImageUrls: imageUrls,
    customFields: {},
  };
}

function fromMerge({ selling, filing, coverImageUrls, ...rest }: ReturnType<typeof toMerge>): ProductInput {
  return { ...rest, ...selling, ...filing, imageUrls: coverImageUrls };
}

/** يحفظ تعديل المنتج فوق ما هو محفوظ الآن، لا فوق ما كان حين فُتح النموذج. */
export function saveProductEdit(input: ProductInput, original: Product, index: TrendsyIndex | null): Promise<void> {
  const mergeable = (product: Product) => ({ ...product, coverImageUrls: product.imageUrls });
  return saveEdit(toMerge(input), mergeable(original), {
    inputOf: (product) =>
      toMerge(
        draftToInput(productToDraft(product), {
          storeId: product.storeId,
          category: index?.category(product.trendsyCategoryId),
          previousCategoryId: product.trendsyCategoryId,
        }),
      ),
    fetchById: async (id) => {
      const current = await fetchProductById(id);
      return current && mergeable(current);
    },
    update: (id, merged, current) => updateProduct(id, fromMerge(merged), current),
    goneText: 'المنتج محذوف أو لم يعد متاحاً لك',
  });
}

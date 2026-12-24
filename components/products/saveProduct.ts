import { isMine, keepTheirs, part, saveEdit, type Versions } from '@/components/forms/saveEdit';
import { fetchProductById, updateProduct, type ProductInput } from '@/lib/data/products';
import { draftToInput, productToDraft } from '@/lib/trendsy/draft';
import type { TrendsyIndex } from '@/lib/trendsy/reference';
import { parseValues, serialiseValues } from '@/lib/trendsy/values';
import type { AttributeValue, Product, ProductOption } from '@/lib/types';

/** كما ستُخزَّن: مسافة زائدة ليست تغييراً. */
const storedValues = (values: AttributeValue[]) => parseValues(serialiseValues(values));

/** المنتج بحقول الدمج المشترك (saveEdit). ما لا معنى له إلا معاً حقل واحد: الأصناف بعملتها، والخصائص بتصنيفها. */
function toMerge({ imageUrls, options, currency, trendsyCategoryId, attributes = [], ...rest }: ProductInput) {
  return {
    ...rest,
    selling: { options: options.map((o) => ({ ...o, values: storedValues(o.values) })), currency },
    filing: { trendsyCategoryId, attributes: storedValues(attributes) },
    coverImageUrls: imageUrls,
    customFields: {},
  };
}
type Merged = ReturnType<typeof toMerge>;

function fromMerge({ selling, filing, coverImageUrls, ...rest }: Merged): ProductInput {
  return { ...rest, ...selling, ...filing, imageUrls: coverImageUrls };
}

/** قيمة قيمة برموزها: زميل ملأ خاصية أخرى لا تضيع خاصيته. */
function mergeValues(versions: Versions<AttributeValue[]>): AttributeValue[] {
  return Object.values(keepTheirs(part(versions, (values) => Object.fromEntries(values.map((v) => [v.code, v])))));
}

/** حقلاً حقلاً، وما لا معنى له إلا معاً حقل واحد. */
function mergeOption(versions: Versions<ProductOption>): ProductOption {
  const fields = part(versions, ({ price, compareAt, stockQty, trackQuantity, unit, unitValue, ...rest }) => ({
    ...rest,
    pricing: { price, compareAt },
    stock: { stockQty, trackQuantity },
    size: { unit, unitValue },
  }));
  const { pricing, stock, size, ...rest } = keepTheirs(fields);
  return { ...rest, ...pricing, ...stock, ...size, values: mergeValues(part(versions, (option) => option.values)) };
}

/** الأصناف بمفاتيحها: ما أضافه كل طرف يبقى، وما حذفه أيٌّ منهما يُحذف. */
function mergeOptions({ mine, base, theirs, sent }: Versions<ProductOption[]>): ProductOption[] {
  const find = (options: ProductOption[], { key }: ProductOption) => options.find((o) => o.key === key);
  const shared = theirs.flatMap((option) => {
    const own = find(mine, option);
    const before = find(base, option) ?? find(sent.flat(), option);
    if (!own) return before ? [] : [option];
    return [mergeOption({ mine: own, base: before ?? option, theirs: option, sent: sent.flatMap((s) => find(s, option) ?? []) })];
  });
  return [...shared, ...mine.filter((option) => !find(theirs, option) && !find(base, option))];
}

function mergeSelling(versions: Versions<Merged['selling']>, productId: string): Merged['selling'] {
  const { mine, base, theirs } = versions;
  // أصناف المنتج القديم مفاتيحها مولّدة من معرّفه وتتغيّر مع أول حفظ، فلا تدل على الصنف نفسه
  const keyed = !base.options.some((option) => option.key.startsWith(productId));
  if (keyed && mine.currency === base.currency && theirs.currency === base.currency) {
    const options = mergeOptions(part(versions, (selling) => selling.options));
    // حذف كل طرف ما أبقاه الآخر: منتج بلا أصناف
    if (options.length > 0) return { ...mine, options };
  }
  const withoutKeys = part(versions, ({ options, currency }) => ({ currency, options: options.map((option) => ({ ...option, key: '' })) }));
  return isMine(withoutKeys) ? mine : theirs;
}

function mergeFiling(versions: Versions<Merged['filing']>): Merged['filing'] {
  const { mine, theirs } = versions;
  if (mine.trendsyCategoryId !== theirs.trendsyCategoryId) return isMine(versions) ? mine : theirs;
  return { ...mine, attributes: mergeValues(part(versions, (filing) => filing.attributes)) };
}

/** يحفظ تعديل المنتج فوق ما هو محفوظ الآن، لا فوق ما كان حين فُتح النموذج. */
export function saveProductEdit(input: ProductInput, original: Product, index: TrendsyIndex | null): Promise<void> {
  return saveEdit(toMerge(input), original, {
    inputOf: (product) =>
      toMerge(
        draftToInput(productToDraft(product), {
          storeId: product.storeId,
          category: index?.category(product.trendsyCategoryId),
          previousCategoryId: product.trendsyCategoryId,
        }),
      ),
    merge: (versions) => ({
      selling: mergeSelling(part(versions, (product) => product.selling), original.id),
      filing: mergeFiling(part(versions, (product) => product.filing)),
    }),
    fetchById: fetchProductById,
    update: (id, merged, current) => updateProduct(id, fromMerge(merged), current),
    goneText: 'المنتج محذوف أو لم يعد متاحاً لك',
  });
}

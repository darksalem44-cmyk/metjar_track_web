import { entityDraft, entityInput, type EntityDraft } from '@/components/forms/entityDraft';
import type { StoreInput } from '@/lib/data/stores';
import type { Store, WeekDay } from '@/lib/types';

/** نموذج المتجر: المشترك مع الفرع، والسجل التجاري، و«بيانات ترندسي». */
export interface StoreDraft extends EntityDraft {
  commercialRegister: string;
  contactName: string;
  nameEn: string;
  description: string;
  logoImageUrl?: string;
  /** معرّفات الجذور. */
  trendsyCategoryIds: string[];
  /** null = خارج الأسواق. */
  trendsyMarketId: string | null;
  closedDays: WeekDay[];
}

export function storeDraft(store?: Store): StoreDraft {
  return {
    ...entityDraft(store),
    commercialRegister: store?.commercialRegister ?? '',
    contactName: store?.contactName ?? '',
    nameEn: store?.nameEn ?? '',
    description: store?.description ?? '',
    logoImageUrl: store?.logoImageUrl,
    trendsyCategoryIds: store?.trendsyCategoryIds ?? [],
    trendsyMarketId: store?.trendsyMarketId ?? null,
    closedDays: store?.closedDays ?? [],
  };
}

/** null في حقول ترندسي يُفرّغ القيمة المخزّنة (undefined يبقيها كما هي). */
export function storeInput(draft: StoreDraft, original?: Store): StoreInput {
  return {
    ...entityInput(draft, original),
    commercialRegister: draft.commercialRegister.trim() || undefined,
    contactName: draft.contactName.trim() || null,
    nameEn: draft.nameEn.trim() || null,
    description: draft.description.trim() || null,
    logoImageUrl: draft.logoImageUrl ?? null,
    trendsyCategoryIds: draft.trendsyCategoryIds,
    trendsyMarketId: draft.trendsyMarketId,
    closedDays: draft.closedDays,
  };
}

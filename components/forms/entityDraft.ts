import type { LatLngValue } from '@/components/ui/LocationMap';
import { walletNames } from '@/lib/constants';
import { buildCustomFields, customFieldEntries, type CustomFieldEntry } from '@/lib/custom-fields';
import { normalizePhone } from '@/lib/format';
import type { Branch, Store } from '@/lib/types';
import { addressValidator, nameValidator, phoneValidator } from '@/lib/utils';

/** ما يشترك فيه نموذجا المتجر والفرع: التحويل من الصف المحفوظ وإليه، والتحقق. */

export type WalletKey = keyof typeof walletNames;

export interface WalletDraft {
  /** «يوجد حساب»: الإطفاء يحذف المحفظة عند الحفظ، ولا يمحو ما كُتب قبل ذلك. */
  enabled: boolean;
  id: string;
  qr?: string;
}

export interface EntityDraft extends Record<WalletKey, WalletDraft> {
  name: string;
  category: string;
  phone: string;
  address: string;
  /** «08:00» أو فارغ. */
  openAt: string;
  closeAt: string;
  notes: string;
  position?: LatLngValue;
  coverImageUrls: string[];
  signageImageUrl?: string;
  customFields: CustomFieldEntry[];
}

/** حقول الصف المشتركة بين المتجر والفرع. */
export type EntityRow = Pick<
  Store & Branch,
  | 'name' | 'category' | 'phone' | 'address' | 'openAt' | 'closeAt' | 'notes' | 'latitude' | 'longitude'
  | 'coverImageUrls' | 'signageImageUrl' | 'shamcashWalletId' | 'shamcashQrImageUrl' | 'paymeraWalletId'
  | 'paymeraQrImageUrl' | 'customFields'
>;

export type EntityErrors = Partial<Record<'name' | 'phone' | 'address' | 'contactName' | 'closeAt' | WalletKey, string>> & {
  /** رسالة كل صف من الحقول المخصّصة، بترتيبها. */
  customFields?: (string | null)[];
};

/** تنبيهات لا توقف الحفظ. */
export type EntityWarnings = Pick<EntityErrors, 'phone' | 'contactName' | 'closeAt'>;

/** contactName في المتجر وحده. */
type CheckedDraft = EntityDraft & { contactName?: string };

/** أطول اسم لشخص مسؤول يقبله ترندسي. */
const CONTACT_NAME_MAX = 120;

const walletDraft = (id?: string, qr?: string): WalletDraft => ({ enabled: !!(id || qr), id: id ?? '', qr });

export function entityPosition(row: Pick<EntityRow, 'latitude' | 'longitude'>): LatLngValue | undefined {
  const { latitude, longitude } = row;
  return latitude === undefined || longitude === undefined ? undefined : { latitude, longitude };
}

/** قيم النموذج: فارغة للإضافة، ومن الصف المحفوظ للتعديل. */
export function entityDraft(row?: EntityRow): EntityDraft {
  return {
    name: row?.name ?? '',
    category: row?.category ?? '',
    phone: row?.phone ?? '',
    address: row?.address ?? '',
    // قاعدة البيانات تعيد «08:00:00»
    openAt: row?.openAt.slice(0, 5) ?? '',
    closeAt: row?.closeAt?.slice(0, 5) ?? '',
    notes: row?.notes ?? '',
    position: row && entityPosition(row),
    coverImageUrls: row?.coverImageUrls ?? [],
    signageImageUrl: row?.signageImageUrl,
    shamcash: walletDraft(row?.shamcashWalletId, row?.shamcashQrImageUrl),
    paymera: walletDraft(row?.paymeraWalletId, row?.paymeraQrImageUrl),
    customFields: customFieldEntries(row?.customFields ?? {}),
  };
}

function walletError(key: WalletKey, wallet: WalletDraft): string | null {
  if (!wallet.enabled || wallet.id.trim() || wallet.qr) return null;
  return `اكتب رقم محفظة ${walletNames[key]} أو أضف صورة رمز QR`;
}

/** الصف الفارغ كله يُهمَل عند الحفظ؛ وما عداه يحتاج اسماً لا يتكرر، وإلا ضاعت قيمته بصمت. */
function customFieldErrors(fields: CustomFieldEntry[]): (string | null)[] | null {
  const names = fields.map((field) => field.label.trim());
  const errors = names.map((name, i) => {
    if (!name) return fields[i].value.trim() ? 'اكتب اسم الحقل' : null;
    return names.indexOf(name) < i ? 'اسم الحقل مكرر' : null;
  });
  return errors.some(Boolean) ? errors : null;
}

function contactNameError(contactName = ''): string | null {
  // قاعدة البيانات تعدّ الرمز التعبيري محرفاً واحداً
  return [...contactName.trim()].length > CONTACT_NAME_MAX ? `حتى ${CONTACT_NAME_MAX} حرفاً` : null;
}

/** ترندسي لا يقبل إغلاقاً عند الافتتاح أو قبله، ولا بعد منتصف الليل. الوقتان «HH:MM». */
function closeAtError({ openAt, closeAt }: CheckedDraft): string | null {
  return openAt && closeAt && closeAt <= openAt ? 'اختر وقتاً بعد الافتتاح، حتى 11:59 م' : null;
}

/** هاتف أو اسم مسؤول أو ساعات محفوظة من قبل لا يقبلها ترندسي: ما دام المستخدم لم يغيّرها يُنبَّه عليها ولا توقف الحفظ. */
export function entityWarnings(draft: CheckedDraft, opened: CheckedDraft): EntityWarnings {
  return {
    phone: (draft.phone === opened.phone && phoneValidator(draft.phone)) || undefined,
    contactName: (draft.contactName === opened.contactName && contactNameError(draft.contactName)) || undefined,
    closeAt: (draft.openAt === opened.openAt && draft.closeAt === opened.closeAt && closeAtError(draft)) || undefined,
  };
}

/**
 * null = لا شيء يوقف الحفظ. الهاتف والعنوان اختياريان، والمكتوب منهما يجب أن يكون صالحاً.
 * opened: المسودة كما فُتح النموذج.
 */
export function entityErrors(draft: CheckedDraft, nameLabel: string, opened: CheckedDraft): EntityErrors | null {
  const warnings = entityWarnings(draft, opened);
  const checks = {
    name: nameValidator(draft.name, nameLabel),
    phone: warnings.phone ? null : phoneValidator(draft.phone),
    contactName: warnings.contactName ? null : contactNameError(draft.contactName),
    address: draft.address.trim() ? addressValidator(draft.address) : null,
    closeAt: warnings.closeAt ? null : closeAtError(draft),
    shamcash: walletError('shamcash', draft.shamcash),
    paymera: walletError('paymera', draft.paymera),
    customFields: customFieldErrors(draft.customFields),
  };
  const errors = Object.fromEntries(Object.entries(checks).filter(([, error]) => error)) as EntityErrors;
  return Object.keys(errors).length > 0 ? errors : null;
}

/** القيم الجاهزة للحفظ. original: حقول الصف المحفوظ المخصّصة، حتى لا تتغيّر قيمة مركّبة لم يلمسها أحد. */
export function entityInput(draft: EntityDraft, original?: Pick<EntityRow, 'customFields'>) {
  const text = (value: string) => value.trim() || undefined;
  const wallet = ({ enabled, id, qr }: WalletDraft) => (enabled ? { id: text(id), qr } : {});
  const shamcash = wallet(draft.shamcash);
  const paymera = wallet(draft.paymera);
  return {
    name: draft.name.trim(),
    category: text(draft.category),
    // كما سيُحفظ، فيُعرف إن وصل حفظ ضاع ردّه (saveEdit)
    phone: normalizePhone(draft.phone) || undefined,
    address: text(draft.address),
    latitude: draft.position?.latitude,
    longitude: draft.position?.longitude,
    openAt: draft.openAt,
    closeAt: draft.closeAt || undefined,
    notes: text(draft.notes),
    coverImageUrls: draft.coverImageUrls,
    signageImageUrl: draft.signageImageUrl,
    shamcashWalletId: shamcash.id,
    shamcashQrImageUrl: shamcash.qr,
    paymeraWalletId: paymera.id,
    paymeraQrImageUrl: paymera.qr,
    customFields: buildCustomFields(draft.customFields, original?.customFields),
  };
}

/** الصور التي تُحفظ مع المسودة. رمز محفظة أُوقفت ليس منها. */
export function draftImages(draft: EntityDraft & { logoImageUrl?: string }) {
  return entityImages({ ...entityInput(draft), logoImageUrl: draft.logoImageUrl });
}

/** كل صور الصف: للمقارنة بعد التعديل وحذف ما لم يعد مستعملاً من التخزين. */
export function entityImages(
  row: Pick<EntityRow, 'coverImageUrls' | 'signageImageUrl' | 'shamcashQrImageUrl' | 'paymeraQrImageUrl'> & {
    logoImageUrl?: string | null;
  },
): (string | null | undefined)[] {
  return [...row.coverImageUrls, row.signageImageUrl, row.shamcashQrImageUrl, row.paymeraQrImageUrl, row.logoImageUrl];
}

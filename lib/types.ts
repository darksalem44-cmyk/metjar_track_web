export type UserRole = 'employee' | 'merchant' | 'manager';
export type CurrencyCode = 'SYP' | 'USD' | 'TRY';
export type ActivityAction = 'created' | 'updated' | 'deleted';
export type ActivityEntityType = 'store' | 'branch' | 'product';
export type ActivityActorRole = 'all' | 'manager' | 'merchant' | 'employee';
export type PeriodKey = 'today' | 'yesterday' | 'last7' | 'last30' | 'custom';
export type AccountFilter = 'all' | 'active' | 'disabled' | 'withPermissions';

/** قيم حقول يحدّدها المستخدم في نموذج المتجر/الفرع؛ تُكتب أيضاً من تطبيق الموبايل. */
export type CustomFields = Record<string, string | number | boolean | null>;

/** لقطة تفاصيل الحدث التي يكتبها مشغّل قاعدة البيانات في activity_events.details. */
export type EventDetails = Record<string, unknown>;

export interface Profile {
  id: string;
  email?: string;
  fullName: string;
  role: UserRole;
  createdAt?: string;
  canEdit: boolean;
  canDelete: boolean;
  isActive: boolean;
}

export interface Store {
  id: string;
  name: string;
  category?: string;
  phone?: string;
  latitude?: number;
  longitude?: number;
  address?: string;
  openAt: string;
  closeAt?: string;
  notes?: string;
  isBranch: boolean;
  commercialRegister?: string;
  coverImageUrls: string[];
  signageImageUrl?: string;
  createdBy: string;
  createdAt: string;
  updatedAt: string;
  isMainBranch?: boolean;
  shamcashWalletId?: string;
  shamcashQrImageUrl?: string;
  paymeraWalletId?: string;
  paymeraQrImageUrl?: string;
  userLatitude?: number;
  userLongitude?: number;
  actualDistance?: number;
  customFields: CustomFields;
  deletedAt?: string;
  // ── بيانات ترندسي ──
  nameEn?: string;
  /** ماذا يبيع المتجر؟ */
  description?: string;
  /** اسم الشخص المسؤول. */
  contactName?: string;
  logoImageUrl?: string;
  /** التصنيفات الرئيسية في ترندسي (معرّفات الجذور، حتى 3). */
  trendsyCategoryIds: string[];
  /** السوق في ترندسي؛ غير موجود = خارج الأسواق. */
  trendsyMarketId?: string;
  closedDays: WeekDay[];
  /** ما ينقص المتجر لترندسي؛ لا يصل إلا مع القراءة (غير موجود بعد الحفظ مباشرة). */
  trendsyMissing?: string[];
}

export interface Branch {
  id: string;
  storeId: string;
  storeName?: string;
  name: string;
  branchCode?: string;
  category?: string;
  phone?: string;
  latitude?: number;
  longitude?: number;
  address?: string;
  notes?: string;
  coverImageUrls: string[];
  signageImageUrl?: string;
  openAt: string;
  closeAt?: string;
  isActive: boolean;
  shamcashWalletId?: string;
  shamcashQrImageUrl?: string;
  paymeraWalletId?: string;
  paymeraQrImageUrl?: string;
  /** المسافة بين موقع الموظف لحظة الإضافة وموقع الفرع، بالمتر. */
  actualDistance?: number;
  customFields: CustomFields;
  deletedAt?: string;
  createdBy: string;
  createdAt: string;
  updatedAt: string;
}

/** سعة إضافية بسعرها الخاص (العملة هي عملة المنتج نفسه). */
export interface PriceOption {
  unitValue: number;
  unit: string;
  price: number;
}

// ─────────────── كتالوج ترندسي ───────────────

/** أيام الأسبوع كما تُخزَّن في stores.closed_days. */
export type WeekDay = 'sat' | 'sun' | 'mon' | 'tue' | 'wed' | 'thu' | 'fri';

/**
 * قيمة خاصية: نوع واحد فقط من optionCodes / text / number / boolean.
 * extra يحمل أي مفتاح لا تعرفه هذه النسخة حتى لا يضيع عند الحفظ.
 */
export interface AttributeValue {
  code: string;
  optionCodes?: string[];
  text?: string;
  /** نص رقمي كما يستقبله ترندسي («500» أو «12.5»). */
  number?: string;
  boolean?: boolean;
  extra?: Record<string, unknown>;
}

/** صنف يُباع من المنتج: سعره وكميته وقيم خصائصه (عنصر من products.options). */
export interface ProductOption {
  key: string;
  name: string | null;
  values: AttributeValue[];
  /** بعملة المنتج؛ null = بلا سعر. */
  price: number | null;
  /** السعر قبل الخصم. */
  compareAt: number | null;
  stockQty: number | null;
  /** false = متوفر دائماً (الكمية غير متابَعة). */
  trackQuantity: boolean;
  sku: string | null;
  unit: string | null;
  unitValue: number | null;
  extra?: Record<string, unknown>;
}

export type TrendsyFieldLevel = 'product' | 'variant';
export type TrendsyAttributeType = 'select' | 'multi_select' | 'number' | 'text' | 'boolean';

export interface TrendsyCategoryField {
  code: string;
  level: TrendsyFieldLevel;
  required: boolean;
}

export interface TrendsyCategory {
  id: string;
  slug: string;
  parentId?: string;
  rootId: string;
  nameAr: string;
  nameEn?: string;
  /** «المنزل والمطبخ › ديكور المنزل» */
  pathAr: string;
  depth: number;
  sort: number;
  isLeaf: boolean;
  isActive: boolean;
  /** حقول التصنيف بترتيب العرض. */
  fields: TrendsyCategoryField[];
}

export interface TrendsyAttributeOption {
  code: string;
  label: string;
  /** «#RRGGBB» لخيارات اللون. */
  color?: string;
}

export interface TrendsyAttribute {
  code: string;
  labelAr: string;
  type: TrendsyAttributeType;
  /** رمز وحدة من trendsy_units. */
  unit?: string;
  options: TrendsyAttributeOption[];
}

export interface TrendsyUnit {
  code: string;
  dimension: string;
  symbol: string;
  nameAr: string;
  sort: number;
  /** false: سحبها ترندسي. غائبة في نسخة خُزّنت قبل هذا الحقل. */
  isActive?: boolean;
}

export interface TrendsyMarket {
  id: string;
  code: string;
  slug: string;
  nameAr: string;
  kind: string;
  governorate?: string;
  sort: number;
  isActive: boolean;
}

export interface TrendsyReference {
  categories: TrendsyCategory[];
  attributes: TrendsyAttribute[];
  units: TrendsyUnit[];
  markets: TrendsyMarket[];
}

export interface Product {
  id: string;
  storeId: string;
  branchId?: string;
  name: string;
  /** السعر القديم (0 = بلا سعر). للعرض استخدم productPrice في lib/trendsy/options. */
  price: number;
  currency: CurrencyCode;
  /** سعة/كمية العبوة (مثال 500)، تأتي دائماً مع unit. */
  unitValue?: number;
  /** رمز وحدة القياس (kg, ml, piece …) — انظر unitGroups في constants. */
  unit?: string;
  /** متغيرات المنتج (لون، مقاس، نكهة…)، مصفوفة فارغة إن لم توجد. */
  variants: string[];
  /** سعات إضافية غير السعة الأساسية (price/unitValue/unit)؛ فارغة للمنتج ذي السعة الواحدة. */
  priceOptions: PriceOption[];
  imageUrls: string[];
  description?: string;
  category?: string;
  isBestSeller: boolean;
  createdBy: string;
  createdAt: string;
  updatedAt: string;
  storeName?: string;
  branchName?: string;
  // ── بيانات ترندسي ──
  nameEn?: string;
  descriptionEn?: string;
  trendsyCategoryId?: string;
  extraCategoryIds: string[];
  /** قيم خصائص المنتج نفسه (خصائص الأصناف داخل options). */
  attributes: AttributeValue[];
  /** ما يُباع فعلاً؛ فارغة للمنتجات القديمة — اقرأها دائماً عبر effectiveOptions. */
  options: ProductOption[];
  /** ما ينقص المنتج لترندسي؛ لا يصل إلا مع القراءة (غير موجود بعد الحفظ مباشرة). */
  trendsyMissing?: string[];
}

export interface ActivityEvent {
  id: string;
  actorId?: string;
  actorRole?: ActivityActorRole;
  action: ActivityAction;
  entityType: ActivityEntityType;
  entityId?: string;
  entityName?: string;
  eventAt: string;
  details: EventDetails;
}

export interface ActorWithProfile {
  id: string;
  // دور الحساب الفعلي — لا يكون 'all' أبداً (الـ RPC يفلتر بهذا الدور)
  role: UserRole;
  email?: string;
  fullName: string;
  canEdit: boolean;
  canDelete: boolean;
  isActive: boolean;
  createdAt?: string;
}

export interface ActorSummary {
  actor_id: string;
  total: number;
  created: number;
  updated: number;
  deleted: number;
  stores: number;
  branches: number;
  products: number;
}

export interface DailyPoint {
  day: string;
  created: number;
  updated: number;
  deleted: number;
  total: number;
}
import type { CurrencyCode, PeriodKey, UserRole, WeekDay } from './types';

export const AppConstants = {
  supabaseUrl: 'https://edbzutvunzkfujsatuwb.supabase.co',
  supabaseAnonKey: 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6ImVkYnp1dHZ1bnprZnVqc2F0dXdiIiwicm9sZSI6ImFub24iLCJpYXQiOjE3ODgxNjQwMzgsImV4cCI6MjEwMzc0MDAzOH0.aYarD6soflFbVeaBeyYmXiW_53DUX_tRDDNHGYGnCcU',
  appName: 'متجر تراك',
  appNameEn: 'Metjar Track',
  passwordResetRedirect: '/reset-password',
  imageBucket: 'store-images',
  pageSize: 20,
  pageSizeAccounts: 20,
  defaultTimeZone: 'Asia/Damascus',
  // المفتاح العام لـ VAPID لتشغيل إشعارات PWA (يُولَّد بـ npx web-push generate-vapid-keys).
  // يمكن ضبطه من متغير البيئة NEXT_PUBLIC_VAPID_PUBLIC_KEY وله الأولوية.
  vapidPublicKey: '',
};

/** الفئات المقترحة في حقول الفئة. القائمة نفسها في الموبايل (store_categories.dart). */
export const storeCategories: string[] = [
  // المواد الغذائية والبقالة
  'سوبر ماركت',
  'هايبر ماركت',
  'ميني ماركت',
  'بقالة',
  'مواد غذائية',
  'ألبان وأجبان',
  'لحوم',
  'دواجن',
  'سمك',
  'خضار وفواكه',
  'مكسرات وتمر',
  'حلويات شرقية',
  'سكاكر وحلويات',
  'شوكولاتة',
  'مثلجات',
  'مشروبات',
  'عصائر',
  'قهوة',
  'شاي',
  'عسل ومربى',
  'معلبات',
  'زيوت وبهارات',
  'مجمدات',
  'أغذية صحية',
  'أغذية عضوية',
  'مأكولات بحرية',
  'معجنات مجمدة',
  'أجبان وحلويات',
  'مخزن حبوب',

  // المطاعم والمأكولات
  'مطعم',
  'مطعم شعبي',
  'مطعم مشويات',
  'مطعم عربي',
  'مطعم شرقي',
  'مطعم فاخر',
  'مطعم مأكولات شرقية',
  'مطعم مأكولات غربية',
  'مأكولات شعبية',
  'وجبات سريعة',
  'برغر',
  'شاورما',
  'فلافل',
  'بيتزا',
  'سمبوسة وسندويش',
  'مخبز وحلويات',
  'مخبز',
  'فرن',
  'كافتيريا',
  'كافيه',
  'مقهى',
  'بوفيه',
  'مطبخ',
  'تمور وقهوة',
  'معجنات',
  'حلويات غربية',
  'آيس كريم',
  'كسروات',

  // البيع بالتجزئة
  'ملابس وأحذية',
  'ملابس نسائية',
  'ملابس رجالية',
  'ملابس أطفال',
  'مفروشات',
  'أحذية',
  'حقائب',
  'إكسسوارات',
  'عطور ومستحضرات تجميل',
  'مستحضرات تجميل',
  'عطور',
  'أدوات التجميل',
  'صيدلية',
  'مستلزمات طبية',
  'مجوهرات',
  'ساعات',
  'نظارات',
  'هدايا وديكور',
  'ديكور',
  'متجر أطفال',
  'ألعاب أطفال',
  'طعام أطفال',
  'حفاضات',
  'ملابس داخلية',
  'نظارات شمسية',

  // الإلكترونيات والأجهزة
  'إلكترونيات',
  'أجهزة كهربائية منزلية',
  'موبايلات',
  'هواتف',
  'أجهزة ذكية',
  'أجهزة لوحية',
  'كمبيوترات',
  'إكسسوارات جوال',
  'أجهزة مكتبية',
  'كاميرات',
  'أجهزة صوتية',
  'شاشات',
  'برمجة وأنظمة',
  'قطع إلكترونية',

  // المنزل والحديقة والأدوات
  'أدوات منزلية',
  'أدوات كهربائية',
  'أثاث',
  'زجاجيات',
  'أدوات مطبخ',
  'صيانة منزلية',
  'أدوات سباكة',
  'أدوات كهرباء',
  'أصباغ ودهانات',
  'حدائق',
  'نباتات',
  'مستلزمات زراعية',
  'أثاث مكتبي',
  'أدوات نجارة',
  'معدات البناء',

  // الجمال والعناية
  'صالون نسائي',
  'صالون رجالي',
  'كوافير',
  'حمام',
  'مشتل',
  'زينة',

  // الخدمات
  'خدمات',
  'غسيل سيارات',
  'تصليح هواتف',
  'مكتب حجوزات',
  'نقل وتوصيل',
  'تعليم خصوصي',
  'محاماة',
  'مكاتب عامة',
  'مكتب عقاري',
  'تصوير فوتوغرافي',
  'تجارة جملة',
  'تجارة مفرق',
  'توزيع',
  'تصدير واستيراد',

  // السيارات والوقود
  'محطة وقود',
  'بيت سيارات',
  'صيانة سيارات',
  'إكسسوارات سيارات',
  'قطع غيار سيارات',
  'تأجير سيارات',

  // أخرى
  'قرطاسية ومكتبة',
  'قرطاسية',
  'مكتبة',
  'طباعة',
  'مستلزمات مدرسية',
  'مستلزمات مكتبية',
  'ألعاب وحرف',
  'مستلزمات الحيوانات',
  'متجر حيوانات',
  'مصرف',
  'صرافة',
  'بورصة',

  // التعليم والتدريب
  'مدرسة',
  'معهد',
  'روضة',
  'حضانة',
  'جامعة',
  'تدريب وتأهيل',
  'دورات',
  'تدريب لغات',

  // الصحة والرياضة
  'رياضة',
  'معدات رياضية',
  'نادٍ رياضي',
  'رياضة مغامرة',
  'لباس رياضي',
  'صحة وتجميل',
  'طب أسنان',
  'عيادة',
  'مختبر طبي',
  'مستشفى',
];

export const currencyOptions: { value: 'SYP' | 'USD' | 'TRY'; label: string }[] = [
  { value: 'SYP', label: 'ليرة سورية' },
  { value: 'USD', label: 'دولار أمريكي' },
  { value: 'TRY', label: 'ليرة تركية' },
];

export const periodOptions: { value: PeriodKey; label: string }[] = [
  { value: 'today', label: 'اليوم' },
  { value: 'yesterday', label: 'أمس' },
  { value: 'last7', label: 'آخر 7 أيام' },
  { value: 'last30', label: 'آخر 30 يوماً' },
  { value: 'custom', label: 'مخصص' },
];

export const roleLabels: Record<UserRole, string> = {
  merchant: 'تاجر',
  employee: 'موظف',
  manager: 'المدير',
};

/** وحدات قياس المنتج مجمّعة حسب النوع؛ الرمز يُخزَّن في products.unit. ما هو من وحدات ترندسي يأخذ اسمه فيه. */
const unitGroups: { label: string; units: { value: string; label: string }[] }[] = [
  {
    label: 'الوزن',
    units: [
      { value: 'mg', label: 'ملغ' },
      { value: 'g', label: 'غ' },
      { value: 'kg', label: 'كغ' },
      { value: 't', label: 'طن' },
      { value: 'oz', label: 'أونصة' },
      { value: 'lb', label: 'رطل' },
    ],
  },
  {
    label: 'الحجم',
    units: [
      { value: 'ml', label: 'مل' },
      { value: 'cl', label: 'سل' },
      { value: 'l', label: 'ل' },
      { value: 'gal', label: 'غالون' },
      { value: 'm3', label: 'م³' },
    ],
  },
  {
    label: 'الطول',
    units: [
      { value: 'mm', label: 'مم' },
      { value: 'cm', label: 'سم' },
      { value: 'm', label: 'م' },
      { value: 'in', label: 'إنش' },
    ],
  },
  {
    label: 'المساحة',
    units: [
      { value: 'cm2', label: 'سم²' },
      { value: 'm2', label: 'م²' },
      { value: 'gsm', label: 'غ/م²' },
    ],
  },
  {
    label: 'العدد والتعبئة',
    units: [
      { value: 'piece', label: 'قطعة' },
      { value: 'pair', label: 'زوج' },
      { value: 'dozen', label: 'دزينة' },
      { value: 'pack', label: 'علبة' },
      { value: 'box', label: 'صندوق' },
      { value: 'carton', label: 'كرتونة' },
      { value: 'bag', label: 'كيس' },
      { value: 'roll', label: 'طاقة' },
      { value: 'bolt', label: 'ثوب' },
      { value: 'set', label: 'طقم' },
    ],
  },
];

/** الاسم المختصر لكل رمز وحدة. */
export const unitLabels: Record<string, string> = Object.fromEntries(
  unitGroups.flatMap((g) => g.units.map((u) => [u.value, u.label])),
);

export const currencyLabels: Record<CurrencyCode, string> = {
  SYP: 'ل.س',
  USD: '$',
  TRY: 'ل.ت',
};

/** أسماء المحافظ الإلكترونية كما تُكتب في كل الشاشات. */
export const walletNames = { shamcash: 'شام كاش', paymera: 'Paymera' } as const;

/** أيام الأسبوع بترتيب العرض (السبت أولاً). */
export const weekDayLabels: Record<WeekDay, string> = {
  sat: 'السبت',
  sun: 'الأحد',
  mon: 'الاثنين',
  tue: 'الثلاثاء',
  wed: 'الأربعاء',
  thu: 'الخميس',
  fri: 'الجمعة',
};

/** عناوين مجموعات «السوق» بحسب trendsy_markets.kind. */
export const marketKindLabels: Record<string, string> = {
  souk: 'الأسواق',
  street: 'الشوارع',
  mall: 'المولات',
};

// رسائل الخطأ العربية الموحّدة
const errorMessages: Record<string, string> = {
  'Invalid login credentials': 'البريد الإلكتروني أو كلمة المرور غير صحيحة',
  'Email not confirmed': 'لم يتم تأكيد بريدك الإلكتروني بعد. تحقق من رسالة التأكيد',
  'User already registered': 'هذا البريد الإلكتروني مسجّل مسبقاً',
  'has already been registered': 'هذا البريد الإلكتروني مسجّل مسبقاً',
  'Password should be at least 6 characters': 'كلمة المرور يجب أن تكون 6 محارف على الأقل',
  'Signup requires email and password': 'يرجى تعبئة البريد الإلكتروني وكلمة المرور',
  'For security purposes': 'تم تجاوز عدد المحاولات المسموح. حاول بعد قليل',
  'The email confirmation link is invalid or has expired': 'رابط تأكيد البريد غير صالح أو منتهي',
  'User not found': 'المستخدم غير موجود',
  'Invalid password': 'كلمة المرور غير صحيحة',
  'Password should be at least 8 characters': 'كلمة المرور يجب أن تكون 8 محارف على الأقل',
  'New password should be different from the old password': 'كلمة المرور الجديدة يجب أن تختلف عن القديمة',
  'The phone number is invalid': 'رقم الهاتف غير صحيح',
  'Phone number already registered': 'رقم الهاتف مسجّل مسبقاً',
  'database does not allow nulls': 'تعذّر إتمام العملية',
  'Invalid recovery token': 'رابط الاستعادة غير صالح',
  'Failed to fetch': 'تعذّر الاتصال بالإنترنت. تحقق من اتصالك وحاول مرة أخرى',
  'Load failed': 'تعذّر الاتصال بالإنترنت. تحقق من اتصالك وحاول مرة أخرى', // Safari
  'NetworkError when attempting': 'تعذّر الاتصال بالإنترنت. تحقق من اتصالك وحاول مرة أخرى', // Firefox
  'Network error': 'تعذّر الاتصال بالإنترنت. تحقق من اتصالك وحاول مرة أخرى',
  'rate limit': 'تم تجاوز عدد المحاولات المسموح. حاول بعد قليل',
  'JWT expired': 'انتهت الجلسة، سجّل الدخول من جديد',
  '410 Gone': 'انتهت صلاحية الرابط',
  // دوال ومشغّلات قاعدة البيانات
  'Authentication is required': 'يجب تسجيل الدخول أولاً',
  'Active profile not found': 'الحساب غير موجود أو معطّل',
  'You are not allowed to delete': 'لا تملك صلاحية الحذف',
  'confirmation name does not match': 'الاسم المكتوب لا يطابق الاسم المطلوب',
  'Branch not found or already deleted': 'الفرع غير موجود أو محذوف',
  'Store not found or already deleted': 'المتجر غير موجود أو محذوف',
  'parent store is not active': 'المتجر الرئيسي معطّل',
  'selected parent store does not exist': 'المتجر الرئيسي غير موجود',
  'cannot be attached to a deleted store': 'لا يمكن إضافة فرع إلى متجر محذوف',
  'Only a main store can have branches': 'لا يمكن إضافة فروع إلا لمتجر رئيسي',
  'branch owner must match': 'صاحب الفرع يجب أن يكون صاحب المتجر',
  'can own only one active main store': 'تملك متجراً واحداً فقط. يمكنك إضافة الفروع والمنتجات من صفحة متجرك.',
  'already owns more than one active main store': 'هذا المستخدم يملك أكثر من متجر رئيسي نشط',
  'selected branch does not exist': 'الفرع المحدد غير موجود أو معطّل',
  'must match the branch parent store': 'الفرع المحدد لا يتبع هذا المتجر',
  // ربط تصنيفات ترندسي
  EDIT_NOT_ALLOWED: 'لا تملك صلاحية تعديل منتجات هذا المتجر',
  INVALID_CATEGORY: 'اختر تصنيفاً نهائياً من تصنيفات ترندسي',
  CATEGORY_OUTSIDE_STORE: 'التصنيف خارج التصنيفات الرئيسية للمتجر',
  STORE_NOT_FOUND: 'المتجر غير موجود',
  // رموز أخطاء edge function إعادة تعيين كلمة المرور
  UNAUTHORIZED: 'يجب تسجيل الدخول أولاً',
  FORBIDDEN: 'صلاحيات غير كافية — المدير فقط يستطيع تنفيذ هذا الإجراء',
  SELF_RESET_NOT_ALLOWED: 'لا يمكنك تغيير كلمة مرور حسابك',
  SELF_RESET: 'لا يمكنك تغيير كلمة مرور حسابك',
  INVALID_USER_ID: 'معرف المستخدم غير صالح',
  USER_NOT_FOUND: 'المستخدم غير موجود',
  INVALID_ROLE: 'الحساب ليس موظفاً أو تاجراً',
  ACCOUNT_DISABLED: 'هذا الحساب معطّل ولا يمكن تعديله',
  'Cannot reset an inactive account': 'هذا الحساب معطّل. فعّله أولاً من تعديل بيانات المستخدم ثم أعد تعيين كلمة مروره.',
  WEAK_PASSWORD: 'كلمة المرور لا تفي بسياسة المشروع',
  INVALID_PASSWORD: 'كلمة المرور لا تفي بسياسة المشروع',
  PASSWORD_UPDATE_FAILED: 'تعذّر تحديث كلمة المرور',
};

/** رموز PostgREST و SQLSTATE: تصل في error.code والرسالة معها إنجليزية. */
const errorCodeMessages: Record<string, string> = {
  '42501': 'ليس لديك صلاحية لتنفيذ هذا الإجراء',
  PGRST116: 'العنصر غير موجود، أو ليس لديك صلاحية عليه',
  PGRST301: 'انتهت الجلسة، سجّل الدخول من جديد',
  '23505': 'العنصر موجود مسبقاً',
  '23503': 'العنصر مرتبط ببيانات أخرى غير موجودة أو ما زالت تستخدمه',
  '23502': 'توجد بيانات مطلوبة ناقصة',
  '23514': 'إحدى القيم غير مقبولة، راجع البيانات المدخلة',
  '22P02': 'إحدى القيم غير مقبولة، راجع البيانات المدخلة',
  '57014': 'استغرقت العملية وقتاً طويلاً، أعد المحاولة',
};

const UNEXPECTED_ERROR = 'حدث خطأ غير متوقع';

/** رسالة عربية لأي خطأ. ما لا نعرفه يُسجَّل بنصه في الطرفية ولا يُعرض بالإنجليزية. */
export function translateError(error: unknown): string {
  if (!error) return UNEXPECTED_ERROR;
  const { message, code } = (typeof error === 'object' ? error : {}) as { message?: unknown; code?: unknown };
  const raw = typeof error === 'string' ? error : typeof message === 'string' ? message : '';

  // الرسالة المعروفة أدق من الرمز: دوال قاعدة البيانات تكتب سببها فيها
  const known = Object.keys(errorMessages).find((key) => raw.includes(key));
  if (known) return errorMessages[known];
  if (typeof code === 'string' && errorCodeMessages[code]) return errorCodeMessages[code];
  if (raw.includes('duplicate key')) return errorCodeMessages['23505'];
  if (/[\u0600-\u06FF]/.test(raw)) return raw;

  console.error('خطأ غير مترجم', error);
  return UNEXPECTED_ERROR;
}

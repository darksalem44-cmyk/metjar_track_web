import { FunctionsFetchError } from '@supabase/supabase-js';
import { supabase } from '@/lib/supabase';
import type { AccountFilter, ActorWithProfile, UserRole } from '@/lib/types';
import { translateError, AppConstants } from '@/lib/constants';
import { containsPattern, fetchAllRows, resolvePage, type Row, type PageParams, type PageResult } from './base';
import { cacheBump } from '@/lib/cache';

const ACCOUNT_SELECT = 'id, email, full_name, role, can_edit, can_delete, is_active, created_at';

export function mapAccount(row: Row): ActorWithProfile {
  return {
    id: row.id,
    role: (row.role ?? 'merchant') as ActorWithProfile['role'],
    email: row.email ?? undefined,
    fullName: row.full_name ?? '',
    canEdit: !!row.can_edit,
    canDelete: !!row.can_delete,
    isActive: row.is_active !== false,
    createdAt: row.created_at,
  };
}

/** قوائم الحسابات والنشاطات تحمل الاسم والحالة والصلاحيات: أي تغيير يُبطل نسخها المخزّنة. */
function accountsChanged(): void {
  cacheBump('accounts');
  cacheBump('activities');
}

export interface AccountCriteria {
  roles: UserRole[];
  search?: string;
  filter: AccountFilter;
}

/**
 * شرط or للبحث في الاسم والبريد. القيمة بين علامتي اقتباس حتى تبقى الفاصلة والقوسان
 * والنقطتان نصاً لا جزءاً من صيغة الفلتر، و% و_ تُبحث كما هي.
 */
export function accountSearchPredicate(term: string): string {
  const quoted = `"${containsPattern(term).replace(/[\\"]/g, '\\$&')}"`;
  return `full_name.ilike.${quoted},email.ilike.${quoted}`;
}

/** ما يحتاجه applyCriteria من باني الاستعلام؛ نوعه الكامل في supabase-js أعمق من أن يُمرَّر كقيد عام. */
interface CriteriaBuilder {
  in(column: string, values: string[]): CriteriaBuilder;
  eq(column: string, value: boolean): CriteriaBuilder;
  or(filters: string): CriteriaBuilder;
}

/** الشروط نفسها للقائمة وعدّها، فيصف العدد الصفوف المعروضة تماماً. */
function applyCriteria<Q>(query: Q, { roles, search, filter }: AccountCriteria): Q {
  let q = (query as CriteriaBuilder).in('role', roles);
  if (search?.trim()) q = q.or(accountSearchPredicate(search));
  if (filter === 'active') q = q.eq('is_active', true);
  else if (filter === 'disabled') q = q.eq('is_active', false);
  else if (filter === 'withPermissions') q = q.or('can_edit.eq.true,can_delete.eq.true');
  return q as Q;
}

export async function fetchAccounts(params: AccountCriteria & PageParams): Promise<PageResult<ActorWithProfile>> {
  const { page, pageSize } = params;
  const rangeStart = page * pageSize;
  const { data, error } = await applyCriteria(supabase.from('profiles').select(ACCOUNT_SELECT), params)
    .order('full_name', { ascending: true })
    .order('id')
    .range(rangeStart, rangeStart + pageSize);
  if (error) throw translateError(error);
  return resolvePage((data ?? []).map(mapAccount), page, pageSize);
}

export async function countAccounts(criteria: AccountCriteria): Promise<number> {
  const { count, error } = await applyCriteria(
    supabase.from('profiles').select('id', { count: 'exact', head: true }),
    criteria,
  );
  if (error) throw translateError(error);
  return count ?? 0;
}

/** كل الحسابات مرتّبة بالاسم، أو حسابات أدوار محددة. */
export async function fetchAllAccounts(roles?: UserRole[]): Promise<ActorWithProfile[]> {
  const rows = await fetchAllRows((from, to) => {
    const query = supabase.from('profiles').select(ACCOUNT_SELECT);
    return (roles ? query.in('role', roles) : query)
      .order('full_name', { ascending: true })
      .order('id')
      .range(from, to);
  });
  return rows.map(mapAccount);
}

interface NewAccount {
  email: string;
  password: string;
  fullName: string;
}

/** رد دالتي الإنشاء. سبب الرفض رمز في code أو error_code أو error، ونصه في message أو error. */
interface CreateAnswer {
  success?: unknown;
  code?: unknown;
  error_code?: unknown;
  error?: unknown;
  message?: unknown;
  merchant?: Row;
}

interface CreateTexts {
  /** الدالة غير موجودة على الخادم. */
  missing: string;
  /** فشل لا نعرف سببه. */
  failed: string;
  codes: Record<string, string>;
}

const sharedCodes = {
  UNAUTHORIZED: 'يجب تسجيل الدخول أولاً',
  INVALID_SESSION: 'يجب تسجيل الدخول أولاً',
  INVALID_EMAIL: 'يرجى إدخال بريد إلكتروني صحيح',
  WEAK_PASSWORD: 'كلمة المرور يجب أن تكون 8 محارف على الأقل',
  INVALID_PASSWORD: 'كلمة المرور يجب أن تكون 8 محارف على الأقل',
  EMAIL_ALREADY_EXISTS: 'هذا البريد الإلكتروني مسجّل مسبقاً',
  USER_ALREADY_EXISTS: 'هذا البريد الإلكتروني مسجّل مسبقاً',
};

/** الرموز ونصوصها كما في الموبايل: employee_service.dart وmerchant_remote_data_source_impl.dart. */
const createTexts: Record<'create-employee' | 'create-merchant', CreateTexts> = {
  'create-employee': {
    missing: 'لم يتم العثور على خدمة إنشاء الموظف. حاول مرة أخرى لاحقاً',
    failed: 'تعذّر إنشاء الموظف',
    codes: {
      ...sharedCodes,
      FORBIDDEN: 'صلاحية إنشاء الموظفين مخصصة للمدير فقط',
      MANAGER_REQUIRED: 'صلاحية إنشاء الموظفين مخصصة للمدير فقط',
      INVALID_FULL_NAME: 'يرجى إدخال اسم الموظف',
      ACCOUNT_DISABLED: 'لا يمكن إنشاء موظف لحساب معطّل',
      AUTH_USER_CREATE_FAILED: 'تعذّر إنشاء حساب الموظف',
      PROFILE_CREATE_FAILED: 'تعذّر إنشاء ملف الموظف',
    },
  },
  'create-merchant': {
    missing: 'لم يتم العثور على خدمة إنشاء التاجر. حاول مرة أخرى لاحقاً',
    failed: 'تعذّر إنشاء التاجر',
    codes: {
      ...sharedCodes,
      FORBIDDEN: 'صلاحية إنشاء التجار مخصصة للمدير فقط',
      MANAGER_REQUIRED: 'صلاحية إنشاء التجار مخصصة للمدير فقط',
      INVALID_FULL_NAME: 'يرجى إدخال اسم صحيح',
      AUTH_USER_CREATE_FAILED: 'تعذّر إنشاء حساب التاجر',
      PROFILE_CREATE_FAILED: 'تعذّر إنشاء ملف التاجر',
    },
  },
};

function refusalText({ code, error_code, error, message }: CreateAnswer, { codes, failed }: CreateTexts): string {
  const known = [code, error_code, error].find((c) => typeof c === 'string' && Object.hasOwn(codes, c));
  if (known) return codes[known as string];
  const text = [message, error].find((t) => typeof t === 'string' && t.trim());
  return text ? translateError(text) : failed;
}

/** ينشئ الحساب ويعيد رد الخادم، أو يرمي سبب الرفض. الرفض يصل بحالة خطأ أو في جسم رد ناجح الحالة. */
async function createAccount(
  name: 'create-employee' | 'create-merchant',
  { email, password, fullName }: NewAccount,
): Promise<CreateAnswer> {
  const texts = createTexts[name];
  const { data, error } = await supabase.functions.invoke(name, {
    body: { email: email.trim().toLowerCase(), password, full_name: fullName.trim() },
  });
  if (error instanceof FunctionsFetchError) throw translateError('Failed to fetch');
  if (error) {
    // المكتبة تضع رسالة عامة في الخطأ، ورد الدالة نفسه في context
    const response: unknown = error.context;
    if (!(response instanceof Response)) throw texts.failed;
    if (response.status === 404) throw texts.missing;
    const body: unknown = await response.json().catch(() => null);
    throw refusalText((body ?? {}) as CreateAnswer, texts);
  }
  const answer = (data ?? {}) as CreateAnswer;
  if (answer.success !== true && (answer.success === false || (answer.code ?? answer.error_code ?? answer.error) != null)) {
    throw refusalText(answer, texts);
  }
  return answer;
}

export async function createEmployeeAccount(opts: NewAccount): Promise<void> {
  await createAccount('create-employee', opts);
  accountsChanged();
}

export async function createMerchantAccount(opts: NewAccount): Promise<{ merchant: ActorWithProfile }> {
  const { merchant } = await createAccount('create-merchant', opts);
  if (!merchant) throw 'استجابة غير صالحة من الخادم';
  accountsChanged();
  return { merchant: mapAccount(merchant) };
}

/** يحدّث صف حساب واحد. RLS قد يمنع التحديث صامتاً (صفر صفوف)، ونجاح زائف يضلل المدير. */
async function updateAccount(id: string, changes: Row, refusedMessage: string): Promise<void> {
  const { data, error } = await supabase
    .from('profiles')
    .update({ ...changes, updated_at: new Date().toISOString() })
    .eq('id', id)
    .select('id');
  if (error) throw translateError(error);
  if (!data || data.length === 0) throw refusedMessage;
  accountsChanged();
}

export async function updateAccountActive(id: string, isActive: boolean): Promise<void> {
  await updateAccount(id, { is_active: isActive }, 'تعذّر تحديث حالة الحساب — تأكد من الصلاحيات');
}

/** الصلاحية غير المعطاة (undefined) تبقى كما هي في الخادم. */
export async function updateAccountPermissions(id: string, canEdit?: boolean, canDelete?: boolean): Promise<void> {
  await updateAccount(id, { can_edit: canEdit, can_delete: canDelete }, 'لا تملك صلاحية تعديل هذا الحساب');
}

/** ما غاب منهما لا يُكتب. */
export interface AccountDetailsInput {
  fullName?: string;
  isActive?: boolean;
}

/** يحدّث بيانات المستخدم من المدير: الاسم وحالة التفعيل (البريد لا يُعدَّل بعد الإنشاء). */
export async function updateAccountDetails(id: string, input: AccountDetailsInput): Promise<void> {
  await updateAccount(
    id,
    { full_name: input.fullName, is_active: input.isActive },
    'تعذّر تحديث بيانات المستخدم — تأكد من تسجيل الدخول بصلاحيات مدير',
  );
}

/**
 * يرقّي موظفاً فقط إلى مدير (الترقية من موظف إلى مدير مباشرة — التاجر يبقى تاجراً).
 * تُنفّذ عبر RPC في قاعدة البيانات (promote_employee_to_manager) حيث يُتحقق من الدور
 * ومن هوية المدير المنفّذ بأمان، فلا يمرر العميل الدور بنفسه أبداً.
 */
export async function promoteEmployeeToManager(employeeId: string): Promise<void> {
  const { data, error } = await supabase.rpc('promote_employee_to_manager', {
    p_employee_id: employeeId,
  });
  if (error) throw translateError(error);
  if (data === false) throw 'تعذّرت عملية الترقية — تأكد أن الحساب موظف نشط';
  accountsChanged();
}

export async function adminResetPassword(accountId: string, newPassword: string): Promise<void> {
  const {
    data: { session },
  } = await supabase.auth.getSession();
  if (!session?.access_token) throw 'يجب تسجيل الدخول أولاً';
  if (newPassword.length < 8 || newPassword.length > 128) {
    throw 'كلمة المرور يجب أن تكون بين 8 و128 محرفاً';
  }

  const res = await fetch(
    `${AppConstants.supabaseUrl}/functions/v1/admin-reset-user-password`,
    {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${session.access_token}`,
        'Content-Type': 'application/json',
      },
      // نفس عقد تطبيق الموبايل: كلمة المرور الجديدة يحددها المدير
      body: JSON.stringify({ user_id: accountId, new_password: newPassword }),
    },
  );
  const body = await res.json().catch(() => ({}));
  if (!res.ok || (body && typeof body === 'object' && body['success'] !== true)) {
    throw translateError(String(body?.error ?? body?.message ?? 'تعذّر إعادة تعيين كلمة المرور'));
  }
}

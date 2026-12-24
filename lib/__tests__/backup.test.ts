import { beforeEach, describe, expect, it, vi } from 'vitest';
import { BACKUP_FUNCTION, fetchJobStatus, readableBackupError, startBackupJob } from '@/lib/data/backup';
import { resetSupabase, setSession, supabase } from './helpers/supabase';

vi.mock('@/lib/supabase', () => import('./helpers/supabase'));

beforeEach(resetSupabase);

describe('readableBackupError', () => {
  const QUOTA =
    'Google Drive upload failed: {"error":{"code":403,"message":"Service Accounts do not have storage quota. ' +
    'Leverage shared drives","errors":[{"reason":"storageQuotaExceeded"}]}}';

  it.each([
    ['quota', QUOTA, 'حساب الخدمة بلا مساحة تخزين'],
    ['صلاحية', 'insufficientFilePermissions', 'لا يملك صلاحية الكتابة'],
    ['اعتماد', '{"error":"invalid_grant"}', 'بيانات اعتماد Google غير صالحة'],
    ['مجلد', 'File not found: 1abc', 'غير موجود أو غير مشترك'],
  ])('%s', (_name, raw, expected) => {
    expect(readableBackupError(raw)).toContain(expected);
  });

  it.each([
    ['drive آخر', 'Google Drive upload failed: Backend Error', 'فشل رفع النسخة الاحتياطية إلى Google Drive.'],
    ['نص عادي', 'انقطع الاتصال', 'انقطع الاتصال'],
    ['فارغ', '', 'تعذّر إنشاء النسخة الاحتياطية'],
  ])('%s', (_name, raw, expected) => {
    expect(readableBackupError(raw)).toBe(expected);
  });
});

describe('بلا جلسة: رفض قبل استدعاء الخادم', () => {
  beforeEach(() => setSession(null));

  it('startBackupJob', async () => {
    await expect(startBackupJob()).rejects.toBe('يجب تسجيل الدخول أولاً');
    expect(supabase.functions.invoke).not.toHaveBeenCalled();
  });

  it('fetchJobStatus', async () => {
    await expect(fetchJobStatus('test-job')).rejects.toBe('يجب تسجيل الدخول أولاً');
    expect(supabase.functions.invoke).not.toHaveBeenCalled();
  });
});

describe('مع جلسة', () => {
  beforeEach(() => setSession('token'));

  it('startBackupJob يعيد معرّف المهمة فوراً', async () => {
    supabase.functions.invoke.mockResolvedValue({ data: { job_id: 'job-1' }, error: null });
    expect(await startBackupJob()).toBe('job-1');
    expect(supabase.functions.invoke).toHaveBeenCalledExactlyOnceWith(BACKUP_FUNCTION, {
      body: { action: 'start', source: 'web' },
    });
  });

  it('startBackupJob بلا صلاحية يرفض برسالة عربية', async () => {
    supabase.functions.invoke.mockResolvedValue({ data: null, error: { context: { status: 403 } } });
    await expect(startBackupJob()).rejects.toBe(
      'ليس لديك صلاحية إنشاء نسخة احتياطية. هذه العملية متاحة للمديرين فقط',
    );
  });

  it('fetchJobStatus يقرأ المرحلة والتقدّم', async () => {
    const job = { status: 'completed_with_errors', processed_items: 9, total_items: '10', failed_items: 1 };
    supabase.functions.invoke.mockResolvedValue({ data: { job }, error: null });
    expect(await fetchJobStatus('job-1')).toEqual({
      id: 'job-1',
      phase: 'completed',
      processedItems: 9,
      totalItems: 10,
      failedItems: 1,
      error: undefined,
    });
  });
});

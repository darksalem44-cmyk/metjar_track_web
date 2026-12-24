import { vi } from 'vitest';

/**
 * بديل ‎@/lib/supabase‎ للاختبارات: لا شبكة، وكل استعلام يأخذ جواباً أعدّه الاختبار مسبقاً.
 * الاستعلام على جدول بلا جواب مُعدّ يفشل، فلا يمرّ طلب غير متوقع بصمت.
 *
 *   vi.mock('@/lib/supabase', () => import('./helpers/supabase'));
 */

interface Answer {
  data?: unknown;
  error?: unknown;
  count?: number | null;
}

export interface RecordedQuery {
  table: string;
  calls: { method: string; args: unknown[] }[];
}

const answers = new Map<string, Answer[]>();
export const queries: RecordedQuery[] = [];

/** يُعدّ أجوبة الجدول بترتيب وصول الاستعلامات إليه. */
export function answer(table: string, ...next: Answer[]): void {
  answers.set(table, [...(answers.get(table) ?? []), ...next]);
}

async function takeAnswer(table: string): Promise<Answer> {
  const next = answers.get(table)?.shift();
  if (!next) throw new Error(`لا جواب مُعدّ للجدول ${table}`);
  return { data: null, error: null, count: null, ...next };
}

/** وسائط أول استدعاء للدالة داخل الاستعلام، أو undefined إن لم تُستدعَ. */
export function argsOf(query: RecordedQuery, method: string): unknown[] | undefined {
  return query.calls.find((call) => call.method === method)?.args;
}

function from(table: string): object {
  const query: RecordedQuery = { table, calls: [] };
  queries.push(query);
  const builder: object = new Proxy({}, {
    get(_target, method) {
      if (method === 'then') {
        return (resolve: (value: Answer) => unknown, reject: (reason: unknown) => unknown) =>
          takeAnswer(table).then(resolve, reject);
      }
      return (...args: unknown[]) => {
        query.calls.push({ method: String(method), args });
        return builder;
      };
    },
  });
  return builder;
}

export const supabase = {
  from,
  rpc: vi.fn(),
  auth: { getSession: vi.fn() },
  functions: { invoke: vi.fn() },
  channel: vi.fn(),
  removeChannel: vi.fn(),
};

export function setSession(accessToken: string | null): void {
  supabase.auth.getSession.mockResolvedValue({
    data: { session: accessToken ? { access_token: accessToken } : null },
  });
}

export function resetSupabase(): void {
  answers.clear();
  queries.length = 0;
  supabase.rpc.mockReset();
  supabase.auth.getSession.mockReset();
  supabase.functions.invoke.mockReset();
  supabase.channel.mockReset();
  supabase.removeChannel.mockReset();
}

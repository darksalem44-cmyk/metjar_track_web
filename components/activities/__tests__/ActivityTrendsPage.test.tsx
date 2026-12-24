import { renderToStaticMarkup } from 'react-dom/server';
import { expect, it, vi } from 'vitest';
import type { Loaded } from '@/components/accounts/useLoad';
import { RouterProvider } from '@/components/RouterContext';
import type { AlertsFetchResult } from '@/lib/notifications';
import ActivityTrendsPage from '../ActivityTrendsPage';

let events: Loaded<AlertsFetchResult>;
vi.mock('@/lib/supabase', () => import('../../../lib/__tests__/helpers/supabase'));
vi.mock('../useTrendEvents', async (original) => ({
  ...(await original<typeof import('../useTrendEvents')>()),
  useTrendEvents: () => events,
}));

const render = (state: Partial<Loaded<AlertsFetchResult>>) => {
  events = { data: null, loading: false, error: null, reload: () => {}, ...state };
  return renderToStaticMarkup(
    <RouterProvider initial={{ name: 'home' }}>
      <ActivityTrendsPage />
    </RouterProvider>,
  );
};

it('الإجمالي بعد وصول البيانات فقط: التحميل والفشل ليسا «0 حدث»', () => {
  expect(render({ loading: true })).not.toContain('إجمالي');
  const failed = render({ error: 'تعذّر الاتصال بالخادم' });
  expect(failed).toContain('تعذّر الاتصال بالخادم');
  expect(failed).not.toContain('إجمالي');
  expect(render({ data: { alerts: [], truncated: false } })).toContain('إجمالي 0 حدث');
});

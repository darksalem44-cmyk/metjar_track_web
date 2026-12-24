import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';
import { RouterProvider } from '@/components/RouterContext';
import ActivitiesList from '../ActivitiesList';

vi.mock('@/lib/supabase', () => import('../../../lib/__tests__/helpers/supabase'));

const render = (type?: 'merchants' | 'employees') =>
  renderToStaticMarkup(
    <RouterProvider initial={{ name: 'home' }}>
      <ActivitiesList type={type} />
    </RouterProvider>,
  );
/** أسماء الأزرار المختارة في صفوف المرشحات. */
const pressed = (html: string) => [...html.matchAll(/aria-pressed="true"[^>]*>([^<]+)</g)].map((m) => m[1]);

describe('ActivitiesList', () => {
  it.each([
    ['merchants', 'نشاطات التجار', 'التجار'],
    ['employees', 'نشاطات الموظفين', 'الموظفون'],
    [undefined, 'النشاطات', 'كل الحسابات'],
  ] as const)('بطاقة %s تفتح القائمة على دورها', (type, title, scope) => {
    const html = render(type);
    expect(html).toContain(`>${title}</h1>`);
    expect(pressed(html)).toEqual(['آخر 7 أيام', scope, 'الكل']);
  });

  it('الفترات تشمل أمس ومخصص', () => {
    const labels = [...render().matchAll(/aria-label="الفترة"(.*?)<\/div>/g)][0][1];
    expect([...labels.matchAll(/>([^<]+)<\/button>/g)].map((m) => m[1])).toEqual([
      'اليوم', 'أمس', 'آخر 7 أيام', 'آخر 30 يوماً', 'مخصص', 'الكل',
    ]);
  });
});

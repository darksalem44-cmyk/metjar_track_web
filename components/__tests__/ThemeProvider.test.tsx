import { act } from 'react';
import { beforeEach, expect, it, vi } from 'vitest';
import { mount } from '@/components/products/__tests__/dom';
import { ThemeProvider, useTheme } from '../ThemeProvider';

let deviceIsDark = false;
let deviceChanged = () => {};
const saved = new Map<string, string>();
const markDark = vi.fn();

/** يضيف إلى الصفحة الوهمية ما يقرؤه المظهر، قبل أن يُرسم المزوّد. */
function Device({ children }: { children: React.ReactNode }) {
  Object.assign(window, {
    matchMedia: () => ({
      matches: deviceIsDark,
      addEventListener: (_: string, listener: () => void) => (deviceChanged = listener),
      removeEventListener() {},
    }),
  });
  Object.assign(document, { documentElement: { classList: { toggle: markDark } } });
  return children;
}

function Probe() {
  const { theme, toggle } = useTheme();
  return <button onClick={toggle}>{theme}</button>;
}

const show = () => mount(<Device><ThemeProvider><Probe /></ThemeProvider></Device>);

beforeEach(() => {
  deviceIsDark = false;
  saved.clear();
  vi.stubGlobal('localStorage', {
    getItem: (key: string) => saved.get(key) ?? null,
    setItem: (key: string, value: string) => saved.set(key, value),
  });
});

it('من لم يختر مظهراً يتبع جهازه، ولو تغيّر والصفحة مفتوحة، ولا يُحفظ له اختيار', async () => {
  const { page } = await show();
  expect(page.textContent).toBe('light');
  deviceIsDark = true;
  await act(async () => deviceChanged());
  expect(page.textContent).toBe('dark');
  expect(markDark).toHaveBeenLastCalledWith('dark', true);
  expect(saved.size).toBe(0);
});

it('ما يختاره المستخدم يُحفظ ويبقى مهما كان مظهر الجهاز', async () => {
  const { page } = await show();
  await page.button('light').fire('onClick');
  expect(saved.get('theme_mode')).toBe('dark');
  await act(async () => deviceChanged());
  expect(page.textContent).toBe('dark');
});

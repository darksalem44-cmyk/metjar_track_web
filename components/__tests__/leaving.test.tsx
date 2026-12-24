import { useState } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { mount } from '@/components/products/__tests__/dom';
import { useUnsavedChanges } from '../forms/unsavedChanges';
import { useKeptState } from '../keptState';
import { RouterProvider, useRouter, type View } from '../RouterContext';

let shown: Awaited<ReturnType<typeof mount>>;
afterEach(async () => {
  await shown.unmount();
  vi.unstubAllGlobals();
});

const editForm: View = { name: 'store-form', storeId: 's1' };

/** قائمة فيها بحث، ونموذج فيه حقل واحد. */
function List() {
  const [search, setSearch] = useKeptState('search', '');
  const router = useRouter();
  return (
    <>
      <button onClick={() => setSearch('نور')}>ابحث</button>
      <button onClick={() => router.push({ name: 'store-details', storeId: 's1' })}>افتح</button>
      <button onClick={() => router.replace({ name: 'stores-list' })}>فلتر</button>
      <p>بحث: {search}</p>
    </>
  );
}
function Form() {
  const router = useRouter();
  const [text, setText] = useState('');
  const saved = useUnsavedChanges(text !== '');
  return (
    <>
      <button onClick={() => setText('كتبت')}>اكتب</button>
      <button onClick={() => router.pop()}>رجوع</button>
      <button
        onClick={() => {
          saved();
          router.pop();
        }}
      >
        حفظ
      </button>
      <p>نص: {text}</p>
    </>
  );
}
function App() {
  const router = useRouter();
  const view = router.stack[router.stack.length - 1];
  return (
    <>
      <button onClick={() => router.push(editForm)}>تعديل</button>
      <button onClick={() => router.reset({ name: 'stores-list' })}>المتاجر</button>
      <h1>{view.name}</h1>
      {view.name === 'stores-list' && <List />}
      {view.name === 'store-form' && <Form />}
    </>
  );
}
const open = async (path = '/') => {
  shown = await mount(
    <RouterProvider initial={{ name: 'home' }}>
      <App />
    </RouterProvider>,
    path,
  );
};
const press = (name: string) => shown.page.button(name).fire('onClick');
const screen = () => shown.page.all((n) => n.nodeName === 'H1')[0].textContent;
const asking = () => shown.page.textContent.includes('تجاهل التغييرات؟');

describe('نموذج فيه ما لم يُحفظ', () => {
  it('كل طرق المغادرة تسأل، والموافقة تصل إلى حيث كان ذاهباً', async () => {
    await open();
    for (const [leave, target] of [
      [() => press('رجوع'), 'home'],
      [() => shown.back(), 'home'],
      [() => press('المتاجر'), 'stores-list'],
    ] as const) {
      await press('تعديل');
      await press('اكتب');
      expect(shown.asksBeforeUnload()).toBe(true);
      await leave();
      expect(asking()).toBe(true);
      expect(screen()).toBe('store-form');

      await press('متابعة التعديل');
      expect(asking()).toBe(false);
      expect(shown.page.textContent).toContain('نص: كتبت');

      await leave();
      await press('تجاهل');
      expect(asking()).toBe(false);
      expect(screen()).toBe(target);
      expect(shown.asksBeforeUnload()).toBe(false);
    }
  });

  it('بلا تغيير، وبعد الحفظ، يُغادَر بلا سؤال', async () => {
    await open();
    await press('تعديل');
    expect(shown.asksBeforeUnload()).toBe(false);
    await shown.back();
    expect(screen()).toBe('home');

    await press('تعديل');
    await press('اكتب');
    await press('حفظ');
    expect(asking()).toBe(false);
    expect(screen()).toBe('home');
  });
});

it('القائمة تعود كما تُركت، ومن فتحها من جديد يبدأ بلا بحث', async () => {
  await open();
  await press('المتاجر');
  await press('ابحث');
  await press('فلتر');
  await press('افتح');
  expect(screen()).toBe('store-details');
  await shown.back();
  expect(shown.page.textContent).toContain('بحث: نور');
  await press('افتح');
  await press('المتاجر');
  expect(shown.page.textContent).not.toContain('نور');
});

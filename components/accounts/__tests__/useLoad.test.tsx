import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { useLoad, type Loaded } from '../useLoad';

/** أقل ما يحتاجه React ليشغّل مؤثرات مكوّن لا يرسم شيئاً (لا jsdom في المشروع). */
function fakeContainer(): Element {
  const document = { nodeType: 9, addEventListener() {}, activeElement: null, defaultView: null };
  vi.stubGlobal('document', document);
  vi.stubGlobal('window', { document, HTMLIFrameElement: class {}, addEventListener() {}, removeEventListener() {} });
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
  return { nodeType: 1, nodeName: 'DIV', tagName: 'DIV', ownerDocument: document, addEventListener() {}, textContent: '' } as unknown as Element;
}

type Request = { apply: (data: string) => void; reject: (e: unknown) => void };
let requests: Request[];
let current: Loaded<string>;
let root: Root;

function Probe({ id, onRender }: { id: string; onRender: (state: Loaded<string>) => void }) {
  const state = useLoad<string>(
    id,
    (apply) => new Promise((_resolve, reject) => requests.push({ apply, reject })),
    'تعذّر التحميل',
  );
  onRender(state);
  return null;
}
const show = (id: string) =>
  act(async () =>
    root.render(
      <Probe
        id={id}
        onRender={(state) => {
          current = state;
        }}
      />,
    ),
  );

beforeEach(() => {
  requests = [];
  root = createRoot(fakeContainer());
});
afterEach(async () => {
  await act(async () => root.unmount());
  vi.unstubAllGlobals();
});

it('الرد المتأخر لمفتاح سابق لا يستبدل الأحدث، والنتيجة السابقة تبقى أثناء التحميل', async () => {
  await show('أ');
  expect(current).toMatchObject({ data: null, loading: true, error: null });
  await act(async () => requests[0].apply('نتيجة أ'));
  expect(current).toMatchObject({ data: 'نتيجة أ', loading: false });

  await show('ب');
  expect(current).toMatchObject({ data: 'نتيجة أ', loading: true });
  await show('ج');
  await act(async () => requests[2].apply('نتيجة ج'));
  await act(async () => requests[1].apply('نتيجة ب'));
  expect(current).toMatchObject({ data: 'نتيجة ج', loading: false });
});

it('الفشل يظهر للمفتاح الحالي وحده، وreload يعيد المحاولة', async () => {
  await show('أ');
  await act(async () => requests[0].reject('تعذّر الاتصال بالخادم'));
  expect(current).toMatchObject({ loading: false, error: 'تعذّر الاتصال بالخادم' });

  await act(async () => current.reload());
  expect(current).toMatchObject({ loading: true, error: null });
  expect(requests).toHaveLength(2);
  await act(async () => requests[1].apply('نتيجة'));
  expect(current).toMatchObject({ data: 'نتيجة', loading: false, error: null });
});

it('خطأ برمجي غير نصي يُعرض برسالة الشاشة', async () => {
  await show('أ');
  await act(async () => requests[0].reject(new TypeError('x')));
  expect(current.error).toBe('تعذّر التحميل');
});

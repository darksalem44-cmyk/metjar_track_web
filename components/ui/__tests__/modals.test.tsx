import { useState } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { afterEach, expect, it, vi } from 'vitest';
import { mount, type FakeNode } from '@/components/products/__tests__/dom';
import { Toggle } from '../controls';
import { ConfirmDialog, Modal } from '../modals';

let shown: Awaited<ReturnType<typeof mount>>;
afterEach(async () => {
  await shown?.unmount();
  vi.unstubAllGlobals();
});

/** نافذة كلمة المرور: نموذج، وفوقه تأكيد يُفتح منه. */
function Stacked() {
  const [open, setOpen] = useState(true);
  const [confirming, setConfirming] = useState(false);
  return (
    <>
      <Modal open={open} onClose={() => setOpen(false)} title="النموذج">
        <button onClick={() => setConfirming(true)}>حفظ</button>
      </Modal>
      <ConfirmDialog open={confirming} title="التأكيد" onClose={() => setConfirming(false)} onConfirm={() => {}} />
    </>
  );
}
const titles = (page: FakeNode) => page.all((n) => n.nodeName === 'H3').map((n) => n.textContent);

it('Escape يغلق النافذة العليا وحدها، والصفحة تبقى مقفلة حتى تُغلق الأخيرة', async () => {
  shown = await mount(<Stacked />);
  await shown.page.button('حفظ').fire('onClick');
  expect(titles(shown.page)).toEqual(['النموذج', 'التأكيد']);

  await shown.press('Escape');
  expect(titles(shown.page)).toEqual(['النموذج']);
  expect(shown.page.style.overflow).toBe('hidden');

  await shown.press('Escape');
  expect(titles(shown.page)).toEqual([]);
  expect(shown.page.style.overflow).toBe('');
});

it('المفتاح يحمل اسمه لقارئ الشاشة', () => {
  expect(renderToStaticMarkup(<Toggle label="صوت التنبيه" checked onChange={() => {}} />)).toContain('aria-label="صوت التنبيه"');
});

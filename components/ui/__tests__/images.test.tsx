import { act, useState } from 'react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { mount } from '@/components/products/__tests__/dom';
import { deleteImageObjects, uploadImage } from '@/lib/supabase';
import { toastError } from '@/lib/toast';
import { ImagePicker, ImageRow } from '../images';

vi.mock('@/lib/supabase', () => ({
  deleteImageObjects: vi.fn(async () => {}), isStoredPath: () => true, resolveImageUrl: async (path: string) => path, uploadImage: vi.fn(),
}));
vi.mock('@/lib/toast', () => ({ toastError: vi.fn() }));

let shown: Awaited<ReturnType<typeof mount>>;
beforeEach(() => vi.clearAllMocks());
afterEach(async () => {
  await shown.unmount();
  vi.unstubAllGlobals();
});

it('إغلاق النموذج أثناء الرفع: يقول كم صورة لم تُضف، والمكتملة بعده تُحذف', async () => {
  const uploads: ((path: string) => void)[] = [];
  vi.mocked(uploadImage).mockImplementation(() => new Promise((resolve) => uploads.push(resolve)));
  const added: string[][] = [];
  let close = () => {};
  function Form() {
    const [open, setOpen] = useState(true);
    close = () => setOpen(false);
    return open && <ImagePicker value={added.at(-1) ?? []} onChange={(next) => added.push(next)} folder="p/" />;
  }
  shown = await mount(<Form />);
  const [input] = shown.page.all((n) => n.props.type === 'file');
  await input.fire('onChange', { target: { files: [{}, {}, {}] } });
  await act(async () => uploads[0]('1.jpg'));
  expect(added).toEqual([['1.jpg']]);

  await act(async () => close());
  await act(async () => uploads[1]('2.jpg'));
  expect(uploads).toHaveLength(2);
  expect(deleteImageObjects).toHaveBeenCalledWith(['2.jpg']);
  expect(vi.mocked(toastError).mock.calls.map(([text]) => text)).toEqual(['تعذّرت إضافة صورتين: أُغلق النموذج قبل اكتمال الرفع']);
});

it('اختيار صور أكثر من الحد: يرفع ما يتسع له ويقول كم زاد', async () => {
  vi.mocked(uploadImage).mockResolvedValue('new.jpg');
  const onChange = vi.fn();
  shown = await mount(<ImagePicker value={['a.jpg']} onChange={onChange} folder="p/" max={2} />);
  const [input] = shown.page.all((n) => n.props.type === 'file');
  await input.fire('onChange', { target: { files: [{}, {}, {}] } });
  expect(onChange.mock.calls).toEqual([[['a.jpg', 'new.jpg']]]);
  expect(vi.mocked(toastError).mock.calls.map(([text]) => text)).toEqual(['لم تُقبل كل الصور: الحد الأقصى صورتين، وزاد عنه 2']);
});

it('كل صورة في الصف زر له اسم', async () => {
  const onOpen = vi.fn();
  shown = await mount(<ImageRow value={['a.jpg', 'b.jpg']} onOpen={onOpen} />);
  await shown.page.button('تكبير الصورة 2').fire('onClick');
  expect(onOpen).toHaveBeenCalledWith(1);
});

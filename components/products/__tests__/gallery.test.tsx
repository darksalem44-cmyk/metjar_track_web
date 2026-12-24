import { useState } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ImageGallery, panImage, swipeStep, WHOLE_IMAGE, zoomImage } from '@/components/ui/images';
import { mount, type FakeNode } from './dom';

vi.mock('@/lib/supabase', () => ({ resolveImageUrl: async (path: string) => path }));

const frame = { width: 300, height: 200 };

describe('حساب التكبير', () => {
  it('النقطة تحت الإصبع تبقى مكانها، والتكبير بين 1 و5', () => {
    expect(zoomImage(WHOLE_IMAGE, 2, { x: 50, y: -20 }, frame)).toEqual({ scale: 2, x: -50, y: 20 });
    expect(zoomImage(WHOLE_IMAGE, 100, { x: 0, y: 0 }, frame).scale).toBe(5);
    expect(zoomImage({ scale: 2, x: -50, y: 20 }, 0.1, { x: 90, y: 0 }, frame)).toEqual(WHOLE_IMAGE);
  });

  it('لا تخرج حافة الصورة من إطارها، وغير المكبّرة لا تتحرك', () => {
    expect(panImage({ scale: 2, x: 0, y: 0 }, 1000, -1000, frame)).toEqual({ scale: 2, x: 150, y: -100 });
    expect(panImage(WHOLE_IMAGE, 40, 40, frame)).toEqual(WHOLE_IMAGE);
  });

  it('السحب يميناً يأتي بالتالية (على اليسار)، والقصير والعمودي ليسا سحباً', () => {
    expect([swipeStep(80, 10), swipeStep(-80, 10), swipeStep(30, 0), swipeStep(80, 90)]).toEqual([1, -1, 0, 0]);
  });
});

describe('عارض الصور', () => {
  let page: FakeNode;
  let unmount: () => Promise<void>;
  let press: (key: string) => Promise<void>;
  function Viewer() {
    const [index, setIndex] = useState<number | null>(0);
    return <ImageGallery images={['a.jpg', 'b.jpg', 'c.jpg']} index={index} onIndexChange={setIndex} />;
  }
  beforeEach(async () => {
    ({ page, unmount, press } = await mount(<Viewer />));
  });
  afterEach(async () => {
    await unmount();
    vi.unstubAllGlobals();
  });

  const shown = () => page.all((n) => n.nodeName === 'IMG').map((n) => n.attributes.get('src'));
  const image = () => page.all((n) => !!n.props.onPointerDown)[0];
  const transform = () => (image().childNodes[0].props.style as { transform: string }).transform;
  const drag = async (fromX: number, toX: number, pointerType = 'touch', timeStamp = 0) => {
    const at = (clientX: number) => ({ pointerId: 1, button: 0, pointerType, clientX, clientY: 100, timeStamp });
    await image().fire('onPointerDown', at(fromX));
    await image().fire('onPointerMove', at(toX));
    await image().fire('onPointerUp', at(toX));
  };

  it('السحب والأسهم ينقلان بين الصور، والفأرة تسحب ولا تنقل', async () => {
    expect(shown()).toEqual(['a.jpg']);
    await drag(100, 200);
    expect(shown()).toEqual(['b.jpg']);
    await drag(200, 100);
    await drag(200, 100);
    expect(shown()).toEqual(['c.jpg']);
    await press('ArrowLeft');
    expect(shown()).toEqual(['a.jpg']);
    await drag(100, 200, 'mouse');
    expect(shown()).toEqual(['a.jpg']);
  });

  it('نقرتان تكبّران، والسحب عندها يحرّك الصورة، والانتقال يعيد الحجم', async () => {
    const whole = transform();
    await drag(150, 150, 'touch', 1000);
    await drag(150, 150, 'touch', 1200);
    expect(transform()).toBe('translate(0px, 0px) scale(2.5)');
    await drag(100, 200);
    expect(shown()).toEqual(['a.jpg']);
    expect(transform()).toBe('translate(100px, 0px) scale(2.5)');
    await press('ArrowLeft');
    expect(shown()).toEqual(['b.jpg']);
    expect(transform()).toBe(whole);
  });

  it('إصبعان يكبّران ولا ينقلان عند رفعهما', async () => {
    const at = (pointerId: number, clientX: number) => ({ pointerId, button: 0, pointerType: 'touch', clientX, clientY: 100, timeStamp: 0 });
    await image().fire('onPointerDown', at(1, 100));
    await image().fire('onPointerDown', at(2, 200));
    await image().fire('onPointerMove', at(1, 50));
    await image().fire('onPointerMove', at(2, 250));
    expect(transform()).toBe('translate(0px, 0px) scale(2)');
    await image().fire('onPointerUp', at(1, 50));
    await image().fire('onPointerUp', at(2, 250));
    expect(shown()).toEqual(['a.jpg']);
  });
});

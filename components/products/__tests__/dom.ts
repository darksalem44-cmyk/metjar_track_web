import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { vi } from 'vitest';

const ELEMENT = 1;
const TEXT = 3;

/** عقدة فيها ما يكفي React DOM ليرسم ويحدّث (لا jsdom في المشروع). */
export class FakeNode {
  childNodes: FakeNode[] = [];
  parentNode: FakeNode | null = null;
  attributes = new Map<string, string>();
  style: Record<string, unknown> = { setProperty() {} };
  tagName: string;
  /** يضبطها React خاصيةً على حقول الإدخال لا سمة. */
  value?: string;
  namespaceURI = 'http://www.w3.org/1999/xhtml';

  constructor(
    public nodeName: string,
    public ownerDocument: unknown,
    public nodeType = ELEMENT,
    public nodeValue = '',
  ) {
    this.tagName = nodeName;
  }

  get firstChild() {
    return this.childNodes[0] ?? null;
  }
  get textContent(): string {
    return this.nodeType === TEXT ? this.nodeValue : this.childNodes.map((n) => n.textContent).join('');
  }
  set textContent(text: string) {
    this.childNodes = text ? [new FakeNode('#text', this.ownerDocument, TEXT, text)] : [];
  }
  get options() {
    return this.all((n) => n.nodeName === 'OPTION');
  }

  insertBefore(node: FakeNode, next: FakeNode | null) {
    node.parentNode?.removeChild(node);
    node.parentNode = this;
    this.childNodes.splice(next ? this.childNodes.indexOf(next) : this.childNodes.length, 0, node);
  }
  appendChild(node: FakeNode) {
    this.insertBefore(node, null);
  }
  removeChild(node: FakeNode) {
    this.childNodes = this.childNodes.filter((n) => n !== node);
    node.parentNode = null;
  }
  setAttribute(name: string, value: string) {
    this.attributes.set(name, String(value));
  }
  removeAttribute(name: string) {
    this.attributes.delete(name);
  }
  addEventListener() {}
  removeEventListener() {}
  focus() {}
  scrollIntoView() {}
  querySelector() {
    return null;
  }
  setPointerCapture() {}
  getBoundingClientRect() {
    return { left: 0, top: 0, width: 300, height: 200 };
  }

  /** كل ما تحته من عناصر توافق الشرط. */
  all(match: (node: FakeNode) => boolean): FakeNode[] {
    return this.childNodes.flatMap((n) => [...(match(n) ? [n] : []), ...n.all(match)]);
  }
  /** الزر الذي نصه أو aria-label هو name. */
  button(name: string): FakeNode {
    const found = this.all((n) => n.nodeName === 'BUTTON' && [n.textContent, n.attributes.get('aria-label')].includes(name));
    if (found.length !== 1) throw new Error(`${found.length} أزرار باسم «${name}»`);
    return found[0];
  }
  /** حقول الإدخال التي عنوانها label. */
  fields(label: string): FakeNode[] {
    return this.all((n) => n.nodeName === 'LABEL' && n.textContent.replace('*', '') === label).map((l) => {
      const [field] = this.all((n) => n.attributes.get('id') === l.attributes.get('for'));
      return field;
    });
  }
  /** خصائص React للعقدة. */
  get props(): Record<string, unknown> {
    const key = Object.keys(this).find((k) => k.startsWith('__reactProps'));
    return (this as unknown as Record<string, Record<string, unknown>>)[key!] ?? {};
  }
  /** يستدعي معالج React على العقدة، كأن المستخدم نقر أو كتب. */
  async fire(handler: string, event: object = {}) {
    await act(async () => {
      (this.props[handler] as (e: object) => void)({ currentTarget: this, ...event });
    });
  }
  type(text: string) {
    return this.fire('onChange', { target: { value: text } });
  }
}

interface WindowListener {
  type: string;
  listener: (e: object) => void;
  capture: boolean;
}

/** سجل متصفح: الرجوع يطلق popstate بعد أن يصبح الإدخال السابق هو الحالي. */
function fakeHistory(onPop: (e: { state: unknown }) => void) {
  const entries: unknown[] = [null];
  let at = 0;
  return {
    get state() {
      return entries[at];
    },
    pushState(state: unknown) {
      entries.splice(at + 1, entries.length, state);
      at += 1;
    },
    replaceState(state: unknown) {
      entries[at] = state;
    },
    back() {
      if (at === 0) return;
      at -= 1;
      onPop({ state: entries[at] });
    },
  };
}

/** يرسم العنصر في صفحة وهمية (عنوانها path) ويعيد body، وفيه ما يُرسم عبر createPortal أيضاً. */
export async function mount(node: React.ReactNode, path = '/') {
  const document: Record<string, unknown> = {
    nodeType: 9,
    activeElement: null,
    defaultView: null,
    addEventListener() {},
    createElement: (name: string) => new FakeNode(name.toUpperCase(), document),
    createElementNS: (_ns: string, name: string) => new FakeNode(name, document),
    createTextNode: (text: string) => new FakeNode('#text', document, TEXT, text),
  };
  let listeners: WindowListener[] = [];
  const emit = (type: string, event: object) => {
    for (const l of listeners) if (l.type === type) l.listener(event);
  };
  const history = fakeHistory((event) => emit('popstate', event));
  vi.stubGlobal('document', document);
  vi.stubGlobal('window', {
    document,
    HTMLIFrameElement: class {},
    history,
    location: { pathname: path, search: '' },
    scrollTo() {},
    addEventListener: (type: string, listener: WindowListener['listener'], capture = false) => {
      listeners.push({ type, listener, capture });
    },
    removeEventListener: (type: string, listener: WindowListener['listener']) => {
      listeners = listeners.filter((l) => l.type !== type || l.listener !== listener);
    },
  });
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
  const page = new FakeNode('BODY', document);
  const container = new FakeNode('DIV', document);
  page.appendChild(container);
  document.body = page;
  const root = createRoot(container as unknown as Element);
  await act(async () => root.render(node));
  return {
    page,
    unmount: () => act(async () => root.unmount()),
    /** زر الرجوع في المتصفح. */
    back: () => act(async () => history.back()),
    /** هل يسأل المتصفح قبل إغلاق الصفحة؟ */
    asksBeforeUnload: () => {
      let asks = false;
      emit('beforeunload', { preventDefault: () => (asks = true) });
      return asks;
    },
    /** ضغطة مفتاح على window: مستمعو مرحلة الالتقاط أولاً، ومن يوقفها يمنع الباقين. */
    press: (key: string) =>
      act(async () => {
        let stopped = false;
        const event = { key, preventDefault() {}, stopImmediatePropagation: () => (stopped = true) };
        for (const l of [...listeners].sort((a, b) => Number(b.capture) - Number(a.capture))) {
          if (l.type === 'keydown' && !stopped) l.listener(event);
        }
      }),
  };
}

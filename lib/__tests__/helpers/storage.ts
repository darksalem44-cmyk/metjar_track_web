import { vi } from 'vitest';

/** localStorage في الذاكرة. المفاتيح خصائص ظاهرة كما في المتصفح، فيعمل Object.keys عليها. */
class MemoryStorage implements Storage {
  [name: string]: unknown;

  get length(): number {
    return Object.keys(this).length;
  }

  key(index: number): string | null {
    return Object.keys(this)[index] ?? null;
  }

  getItem(key: string): string | null {
    return Object.hasOwn(this, key) ? String(this[key]) : null;
  }

  setItem(key: string, value: string): void {
    this[key] = String(value);
  }

  removeItem(key: string): void {
    delete this[key];
  }

  clear(): void {
    for (const key of Object.keys(this)) delete this[key];
  }
}

/** يعرّف window.localStorage فارغاً ويعيده. يُلغى بـ vi.unstubAllGlobals. */
export function stubLocalStorage(): Storage {
  const localStorage = new MemoryStorage();
  vi.stubGlobal('window', { localStorage });
  return localStorage;
}

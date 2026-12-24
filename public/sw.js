// عامل خدمة متجر تراك — تخزين مؤقت للقشرة (app shell) حتى يعمل التطبيق بدون إنترنت
// ملاحظة: عند كل نشر، عُدّل رقم نسخة الـ CACHE ليُحذف الكاش القديم تلقائياً أثناء activate.
const CACHE = 'metjar-track-v6';
const PRECACHE = ['/'];
// صفحات مستقلة عن التطبيق: تخزينها مكان القشرة يجعل كل المسارات تعرضها بلا إنترنت
const SEPARATE_PAGES = ['/reset-password', '/terms', '/privacy'];

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches
      .open(CACHE)
      .then((cache) => cache.addAll(PRECACHE))
      .then(() => self.skipWaiting()),
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) => Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k))))
      .then(() => self.clients.claim()),
  );
});

// ─────────────── إشعارات النظام (Web Push) ───────────────
// تُرسلها دالة weekly-alerts-report المجدولة عند جاهزية التقرير الأسبوعي.

self.addEventListener('push', (event) => {
  let payload = {};
  try {
    payload = event.data ? event.data.json() : {};
  } catch {
    payload = { title: 'متجر تراك', body: event.data ? event.data.text() : '' };
  }

  event.waitUntil(
    self.registration.showNotification(payload.title || 'متجر تراك', {
      body: payload.body || '',
      icon: '/icons/Icon-192.png',
      badge: '/icons/Icon-192.png',
      dir: 'rtl',
      lang: 'ar',
      // renotify يسمح بتحديث نفس الوسم مع إعادة التنبيه
      renotify: true,
      silent: false,
      tag: payload.tag,
      requireInteraction: !!payload.requireInteraction,
      data: { url: payload.url || '/alerts' },
    }),
  );
});

// النقر على الإشعار: نركّز نافذة التطبيق المفتوحة، أو نفتحها على الوجهة المطلوبة.
// نتجنّب client.navigate هنا: إعادة تحميل الصفحة كاملة تفقد حالة الواجهة وتُبطئ الفتح،
// والوجهة دائماً داخل التطبيق (SPA) فيكفي focus + إرسال رسالة للعميل ليتنقّل.
self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  const target = new URL((event.notification.data && event.notification.data.url) || '/', self.location.origin).href;

  event.waitUntil(
    self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then((clientList) => {
      for (const client of clientList) {
        if (client.url.startsWith(self.location.origin)) {
          // نطلب من العميل التنقّل بلطف، ثم نركّزه — لا إعادة تحميل
          if (client.postMessage) {
            client.postMessage({ type: 'NOTIFICATION_CLICK', url: target });
          }
          return client.focus();
        }
      }
      return self.clients.openWindow(target);
    }),
  );
});

self.addEventListener('fetch', (event) => {
  const req = event.request;
  if (req.method !== 'GET') return;

  const url = new URL(req.url);
  // Supabase خارج الأصل — لا تلمسه إطلاقاً (بيانات حية)
  if (url.origin !== self.location.origin) return;
  // استبعاد HMR في بيئة التطوير
  if (url.pathname.startsWith('/_next/webpack-hmr')) return;

  // التنقلات (صفحة التطبيق): شبكة أولاً والقشرة احتياطاً —
  // بما أن التطبيق صفحة واحدة فإن '/' تخدم كل المسارات
  if (req.mode === 'navigate') {
    event.respondWith(
      fetch(req)
        .then((res) => {
          // لا تُخزَّن صفحات الخطأ/التحويلات مكان القشرة، وإلا ظل التطبيق يعرضها offline
          if (res && res.ok && res.type === 'basic' && !SEPARATE_PAGES.includes(url.pathname)) {
            const copy = res.clone();
            caches.open(CACHE).then((cache) => cache.put('/', copy)).catch(() => {});
          }
          return res;
        })
        .catch(() => caches.match('/').then((r) => r ?? caches.match(req))),
    );
    return;
  }

  // كود Next.js (العدّات المبنية): شبكة أولاً حتى يصل كل إصدار جديد فوراً
  // ولا تعلق النسخة القديمة في الكاش؛ نؤول للكاش فقط عند انقطاع الشبكة.
  if (url.pathname.startsWith('/_next/')) {
    event.respondWith(
      fetch(req)
        .then((res) => {
          if (res && res.status === 200 && res.type === 'basic') {
            const copy = res.clone();
            caches.open(CACHE).then((cache) => cache.put(req, copy)).catch(() => {});
          }
          return res;
        })
        .catch(() => caches.match(req)),
    );
    return;
  }

  // أيقونة الموقع، وسجل الوظائف، وأيقونات PWA: شبكة أولاً مع احتياط الكاش
  // حتى تتبدل الأيقونات فوراً عند كل نشر دون بقاء القديمة في الكاش.
  if (
    url.pathname === '/favicon.png' ||
    url.pathname === '/manifest.webmanifest' ||
    url.pathname.startsWith('/icons/')
  ) {
    event.respondWith(
      fetch(req)
        .then((res) => {
          if (res && res.status === 200 && res.type === 'basic') {
            const copy = res.clone();
            caches.open(CACHE).then((cache) => cache.put(req, copy)).catch(() => {});
          }
          return res;
        })
        .catch(() => caches.match(req)),
    );
    return;
  }

  // بقية الأصول (صور، أيقونات...): كاش أولاً ثم الشبكة مع تخزين الأصول الجديدة
  event.respondWith(
    caches.match(req).then((cached) => {
      if (cached) return cached;
      return fetch(req)
        .then((res) => {
          if (res && res.status === 200 && res.type === 'basic') {
            const copy = res.clone();
            caches.open(CACHE).then((cache) => cache.put(req, copy)).catch(() => {});
          }
          return res;
        })
        .catch(() => cached);
    }),
  );
});
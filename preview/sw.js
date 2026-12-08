/* مدرب الصعيد — service worker
   - index.html: stale-while-revalidate — بيفتح من الكاش فورًا وبيجيب الجديد في الخلفية
     (البانر «فيه تحديث جديد» هو اللي يبلّغ اللاعب، وزراره بينزّل النسخة الجديدة)
   - استثناءات بتتجاهل الكاش تمامًا: ?safe=1 (نسخة نضيفة) و ?u= (زرار التحديث)
   - version.json: ممنوع يتخزن أو يتعامل من الكاش، بيروح للشبكة كل مرة
   - لو الصفحة طلبت skipWaiting (زرار «اضغط تحديث») بننفّذه فورًا
   - جاهز لاستقبال push (محتاج سيرفر يبعت + مفاتيح VAPID) */
const CACHE = 'saidi-shell-v36';
const SHELL = ['./', './app-192.png', './app-512.png',
  './assets/react.production.min.js', './assets/react-dom.production.min.js',
  './assets/three.min.js', './assets/tailwind.js',
  './assets/firebase-app-compat.js', './assets/firebase-firestore-compat.js',
  './assets/firebase-auth-compat.js',
  './assets/news/result.webp', './assets/news/injury.webp',
  './assets/news/transfer.webp', './assets/news/coach.webp'];
const INDEX_KEY = './index.html';

self.addEventListener('install', (e) => {
  e.waitUntil(
    caches.open(CACHE)
      .then((c) => Promise.all(SHELL.map((u) => c.add(u).catch(() => null))))
      .then(() => self.skipWaiting())
  );
});

self.addEventListener('activate', (e) => {
  e.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

self.addEventListener('message', (e) => {
  const d = e.data || {};
  if (d.type === 'SAIDI_SKIP_WAITING' || d.type === 'SKIP_WAITING') {
    self.skipWaiting();
  }
});

self.addEventListener('fetch', (e) => {
  const req = e.request;
  if (req.method !== 'GET') return;
  let url;
  try { url = new URL(req.url); } catch (err) { return; }
  if (url.origin !== self.location.origin) return;
  // version.json: شبكة دايمًا، ولا يتلمس من الكاش
  if (/version\.json$/i.test(url.pathname)) return;

  if (req.mode === 'navigate') {
    // ?safe=1 أو ?u=... : كسر الكاش بالكامل — نسخة نضيفة من الشبكة
    const bypass = /[?&](safe=1|u=[^&]*|v=[^&]*)/.test(url.search);
    if (bypass) {
      e.respondWith(
        fetch(req, { cache: 'reload' }).then((res) => {
          if (res && res.ok) {
            const copy = res.clone();
            caches.open(CACHE).then((c) => c.put(INDEX_KEY, copy)).catch(() => {});
          }
          return res;
        }).catch(() => caches.match(INDEX_KEY).then((hit) => hit || caches.match('./')))
      );
      return;
    }
    const net = fetch(req, { cache: 'no-store' }).then((res) => {
      if (res && res.ok) {
        const copy = res.clone();
        caches.open(CACHE).then((c) => c.put(INDEX_KEY, copy)).catch(() => {});
      }
      return res;
    }).catch(() => null);
    e.respondWith(
      caches.match(INDEX_KEY).then((hit) => {
        if (hit) { e.waitUntil(net.then(() => {}).catch(() => {})); return hit; }
        return net.then((res) => res || caches.match('./')).then((r) => r || Response.error());
      })
    );
    return;
  }

  e.respondWith(
    caches.match(req).then((hit) => {
      if (hit) return hit;
      return fetch(req).then((res) => {
        if (res && res.ok && res.type === 'basic') {
          const copy = res.clone();
          caches.open(CACHE).then((c) => c.put(req, copy)).catch(() => {});
        }
        return res;
      });
    })
  );
});

self.addEventListener('push', (e) => {
  let d = {};
  try { d = e.data ? e.data.json() : {}; } catch (err) { d = { body: e.data ? e.data.text() : '' }; }
  e.waitUntil(
    self.registration.showNotification(d.title || 'مدرب الصعيد', {
      body: d.body || '',
      icon: './app-192.png',
      badge: './app-192.png',
      dir: 'rtl',
      lang: 'ar',
      tag: d.tag || undefined,
      data: { url: d.url || './' }
    })
  );
});

self.addEventListener('notificationclick', (e) => {
  e.notification.close();
  const target = (e.notification.data && e.notification.data.url) || './';
  e.waitUntil(
    self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then((list) => {
      for (const c of list) {
        if (c.url.indexOf(self.location.origin) === 0) return c.focus();
      }
      return self.clients.openWindow(target);
    })
  );
});

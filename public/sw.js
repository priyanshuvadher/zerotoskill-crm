/* Zero to Skill — service worker for push notifications */
self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', (e) => e.waitUntil(self.clients.claim()));

self.addEventListener('push', (event) => {
  let d = {};
  try { d = event.data ? event.data.json() : {}; } catch { d = { title: 'Zero to Skill', body: event.data && event.data.text() }; }
  const title = d.title || 'Zero to Skill';
  const opts = {
    body: d.body || '',
    icon: '/logo.png',
    badge: '/logo.png',
    tag: d.id || undefined,
    renotify: true,
    vibrate: [120, 60, 120],
    data: { page: d.page || 'dashboard', id: d.id },
  };
  event.waitUntil((async () => {
    await self.registration.showNotification(title, opts);
    if (self.navigator && 'setAppBadge' in self.navigator && d.badge) { try { await self.navigator.setAppBadge(d.badge); } catch {} }
    const wins = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
    wins.forEach(w => w.postMessage({ type: 'zts-push', payload: d }));
  })());
});

self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  const page = (event.notification.data && event.notification.data.page) || 'dashboard';
  const url = '/?page=' + encodeURIComponent(page);
  event.waitUntil((async () => {
    const wins = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
    for (const w of wins) {
      if (new URL(w.url).origin === self.location.origin) { w.postMessage({ type: 'zts-open', page }); return w.focus(); }
    }
    return self.clients.openWindow(url);
  })());
});

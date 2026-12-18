self.addEventListener('install', () => {
  self.skipWaiting();
});

self.addEventListener('activate', (event) => {
  event.waitUntil(self.clients.claim());
});

self.addEventListener('push', (event) => {
  let data = {};
  try {
    data = event.data ? event.data.json() : {};
  } catch (e) {
    data = { title: 'מאנג׳ר', body: event.data ? event.data.text() : '' };
  }
  const title = data.title || 'מאנג׳ר';
  event.waitUntil(
    self.registration.showNotification(title, {
      body: data.body || '',
      tag: data.tag || undefined,
      icon: '/assets/dashboard-icon-192.png',
      badge: '/assets/dashboard-icon-192.png',
      data: { url: data.url || '/dashboard.html' }
    })
  );
});

self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  const url = (event.notification.data && event.notification.data.url) || '/dashboard.html';
  event.waitUntil(
    self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then((list) => {
      const existing = list.find((c) => c.url.includes('/dashboard.html'));
      if (existing) return existing.focus();
      return self.clients.openWindow(url);
    })
  );
});

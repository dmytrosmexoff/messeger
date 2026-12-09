// Service worker: кэш оболочки приложения и показ push-уведомлений
const CACHE = 'messenger-v1';
const SHELL = [
  '/chat.html', '/login.html', '/register.html', '/admin.html', '/setup.html',
  '/styles/base.css', '/styles/forms.css', '/styles/chat.css', '/styles/calls.css', '/styles/admin.css',
  '/scripts/api.js', '/scripts/chat.js', '/scripts/calls.js', '/scripts/push.js',
  '/scripts/login.js', '/scripts/register.js', '/scripts/admin.js', '/scripts/setup.js',
  '/manifest.webmanifest', '/icons/icon-192.png', '/icons/icon-512.png', '/icons/icon.svg'
];

self.addEventListener('install', (event) => {
  event.waitUntil(caches.open(CACHE).then((cache) => cache.addAll(SHELL)).then(() => self.skipWaiting()));
});

self.addEventListener('activate', (event) => {
  event.waitUntil(self.clients.claim());
});

// Сначала сеть, при отсутствии связи — сохранённая копия. API и сокеты не кэшируем
self.addEventListener('fetch', (event) => {
  const url = new URL(event.request.url);
  if (event.request.method !== 'GET' || url.origin !== location.origin ||
      url.pathname.startsWith('/api/') || url.pathname.startsWith('/socket.io/')) {
    return;
  }
  event.respondWith(
    fetch(event.request).then((response) => {
      const copy = response.clone();
      caches.open(CACHE).then((cache) => cache.put(event.request, copy));
      return response;
    }).catch(() => caches.match(event.request))
  );
});

self.addEventListener('push', (event) => {
  const data = event.data ? event.data.json() : {};
  const isCall = data.type === 'call';
  event.waitUntil(self.registration.showNotification(data.title || 'Мессенджер', {
    body: data.body || '',
    icon: '/icons/icon-192.png',
    badge: '/icons/icon-192.png',
    tag: data.tag || 'messenger',
    data: { url: data.url || '/chat.html' },
    // Звонок не исчезает сам и вибрирует длиннее; сообщение — стандартный звук телефона
    requireInteraction: isCall,
    renotify: true,
    silent: false,
    vibrate: isCall ? [500, 250, 500, 250, 500] : [200, 100, 200]
  }));
});

self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  const url = event.notification.data.url;
  event.waitUntil(
    self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then((clients) => {
      const open = clients.find((client) => client.url.includes('/chat.html'));
      if (open) return open.focus();
      return self.clients.openWindow(url);
    })
  );
});

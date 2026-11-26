function notificationUrl(data) {
  const payload = data?.FCM_MSG;
  const metadata = payload?.data || data || {};
  const origin = self.location.origin;
  const id = metadata.notification_id;
  if (typeof id === 'string' && /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(id)) {
    return new URL(`/notifications/open/${id}`, origin);
  }
  try {
    const link = new URL(metadata.link || metadata.url || payload?.fcmOptions?.link || '/notifications', origin);
    if (link.origin === origin && !/^\/(?:api|_next)(?:\/|$)/.test(link.pathname)) return link;
  } catch {
    // Use the activity inbox when a legacy push has an invalid or external URL.
  }
  return new URL('/notifications', origin);
}

// Register before Firebase so only one listener handles a click.
self.addEventListener('notificationclick', (event) => {
  event.stopImmediatePropagation();
  event.notification.close();
  const target = notificationUrl(event.notification.data);
  event.waitUntil((async () => {
    const windows = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
    const matching = windows.find(client => client.url === target.href);
    if (matching) return matching.focus();
    const existing = windows.find(client => new URL(client.url).origin === target.origin);
    if (existing && 'navigate' in existing) {
      const navigated = await existing.navigate(target.href).catch(() => null);
      if (navigated) return navigated.focus();
    }
    return self.clients.openWindow(target.href);
  })());
});

importScripts('https://www.gstatic.com/firebasejs/9.23.0/firebase-app-compat.js');
importScripts('https://www.gstatic.com/firebasejs/9.23.0/firebase-messaging-compat.js');

firebase.initializeApp({
  apiKey: 'AIzaSyCZy-koCkvqIb4r7ZovJVuX2d00ZDbW-Lw',
  authDomain: 'feconecta-4ccac.firebaseapp.com',
  projectId: 'feconecta-4ccac',
  storageBucket: 'feconecta-4ccac.firebasestorage.app',
  messagingSenderId: '69292105594',
  appId: '1:69292105594:web:11e3aba05424e8ee0fc0c3',
});

firebase.messaging().onBackgroundMessage((payload) => {
  // Firebase already renders payloads that contain a notification.
  if (payload.notification) return;
  const data = payload.data || {};
  return self.registration.showNotification(data.title || 'FéConecta', {
    body: data.body,
    tag: data.notification_id,
    icon: '/icons/icon-192.png',
    data,
  });
});

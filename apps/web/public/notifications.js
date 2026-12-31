// Shows notifications about someone's favorites, and opens the page each one
// is about. It has no `fetch` handler on purpose: pages always come from the
// network, never from here. Registered by NotificationSettings.vue.

self.addEventListener("install", () => self.skipWaiting());
self.addEventListener("activate", (event) =>
  event.waitUntil(self.clients.claim()),
);

self.addEventListener("push", (event) => {
  let note = {};
  try {
    note = event.data?.json() ?? {};
  } catch {
    // Something still has to be shown, or the browser may take permission away.
  }
  event.waitUntil(
    self.registration.showNotification(note.title ?? "Open Minutes Project", {
      body: note.body ?? "Your favorites have news.",
      icon: "/icon-192.png",
      data: { path: note.path ?? "/favorites" },
    }),
  );
});

self.addEventListener("notificationclick", (event) => {
  event.notification.close();
  const url = new URL(
    event.notification.data?.path ?? "/",
    self.location.origin,
  );
  if (url.origin !== self.location.origin) return;
  event.waitUntil(self.clients.openWindow(url.href));
});

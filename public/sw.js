const CACHE_NAME = "rabita-sports-v7";
const ASSETS = ["/", "/index.html", "/logo.png", "/manifest.json"];

self.addEventListener("install", (e) => {
  e.waitUntil(caches.open(CACHE_NAME).then((cache) => cache.addAll(ASSETS)));
  self.skipWaiting();
});

self.addEventListener("activate", (e) => {
  e.waitUntil(
    caches.keys().then((keys) =>
      Promise.all(keys.filter((k) => k !== CACHE_NAME).map((k) => caches.delete(k)))
    )
  );
  self.clients.claim();
});

self.addEventListener("fetch", (e) => {
  if (e.request.method !== "GET") return;
  if (e.request.url.includes("/api/")) return;
  e.respondWith(fetch(e.request).catch(() => caches.match(e.request)));
});

// استقبال إشعار Push خارج التطبيق (حتى عند قفل الموبايل إذا كان OneSignal/WebPush مفعّل)
self.addEventListener("push", (event) => {
  let data = {};
  try {
    data = event.data ? event.data.json() : {};
  } catch {
    data = { title: "خدمة الرياضة بمصر", body: event.data?.text() || "" };
  }
  const title = data.title || "خدمة الرياضة بمصر";
  const options = {
    body: data.body || "",
    icon: "/logo.png",
    badge: "/logo.png",
    dir: "rtl",
    lang: "ar",
    vibrate: [200, 100, 200],
    tag: data.tag || "rabita-notif",
    renotify: true,
    data: { url: data.url || data.link || "/" },
  };
  event.waitUntil(self.registration.showNotification(title, options));
});

// عند الضغط على الإشعار من شاشة الموبايل -> يفتح الصفحة المطلوبة مباشرة
self.addEventListener("notificationclick", (event) => {
  event.notification.close();
  const targetUrl = event.notification.data?.url || "/";
  event.waitUntil(
    self.clients.matchAll({ type: "window", includeUncontrolled: true }).then((clientList) => {
      for (const client of clientList) {
        if ("focus" in client) {
          client.navigate(targetUrl).catch(() => {});
          return client.focus();
        }
      }
      if (self.clients.openWindow) {
        return self.clients.openWindow(targetUrl);
      }
    })
  );
});

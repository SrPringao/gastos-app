self.addEventListener("push", (event) => {
  let data = {};
  try {
    data = event.data ? event.data.json() : {};
  } catch {
    data = { body: event.data ? event.data.text() : "Nueva notificacion" };
  }

  const title = data.title || "Nueva notificacion";
  const options = {
    body: data.body || "",
    icon: "/icon.svg",
    badge: "/icon.svg",
    data: { url: data.url || "/", ...(data.data || {}) },
    tag: data.tag || "default",
    renotify: true,
  };

  event.waitUntil(self.registration.showNotification(title, options));
});

// Con la app ya abierta, navigate() puede fallar (en iPhone es comun): entonces
// se le pide a la pagina que cambie de seccion (components/pwa-service-worker.tsx).
async function openUrl(url) {
  const [client] = await clients.matchAll({ type: "window", includeUncontrolled: true });
  if (!client) return clients.openWindow(url);
  await client.focus().catch(() => {});
  try {
    if (await client.navigate(url)) return;
  } catch {
    // Sigue con el mensaje
  }
  client.postMessage({ type: "open-url", url });
}

self.addEventListener("notificationclick", (event) => {
  event.notification.close();
  const url = new URL(event.notification.data?.url || "/", self.location.origin).href;
  event.waitUntil(openUrl(url));
});

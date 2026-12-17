"use client";

import { useEffect } from "react";
import { useRouter } from "next/navigation";
import { registerPushServiceWorker } from "@/lib/push-notifications";

export function PwaServiceWorker() {
  const router = useRouter();

  useEffect(() => {
    registerPushServiceWorker().catch(() => {});
  }, []);

  // Al tocar un push con la app abierta, el service worker avisa a donde ir
  useEffect(() => {
    if (!("serviceWorker" in navigator)) return;
    function onMessage(event: MessageEvent) {
      if (event.data?.type !== "open-url" || typeof event.data.url !== "string") return;
      const url = new URL(event.data.url, window.location.origin);
      if (url.origin === window.location.origin) router.push(url.pathname + url.search);
    }
    navigator.serviceWorker.addEventListener("message", onMessage);
    return () => navigator.serviceWorker.removeEventListener("message", onMessage);
  }, [router]);

  return null;
}

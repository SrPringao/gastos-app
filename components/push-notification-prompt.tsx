"use client";

import { useEffect, useState } from "react";
import { BellIcon } from "lucide-react";
import { EbSheet } from "@/components/ui/eb/sheet";
import {
  isIosDevice,
  isStandalonePwa,
  subscribeCurrentDevice,
  syncExistingSubscription,
} from "@/lib/push-notifications";

const DISMISS_KEY = "gastos-push-prompt-dismissed";

function canAskPermission(): boolean {
  if (!("Notification" in window) || !("serviceWorker" in navigator)) {
    return false;
  }
  if (!window.isSecureContext) return false;
  if (isIosDevice() && !isStandalonePwa()) return false;
  if (Notification.permission === "denied") return false;
  if (localStorage.getItem(DISMISS_KEY) === "1") return false;
  return true;
}

export function PushNotificationPrompt() {
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    let timer: ReturnType<typeof setTimeout> | undefined;

    async function maybePrompt() {
      if (!canAskPermission()) return;

      try {
        await navigator.serviceWorker.ready;
        const registration = await navigator.serviceWorker.getRegistration("/");
        const existing = await registration?.pushManager.getSubscription();
        if (existing) {
          await syncExistingSubscription();
          return;
        }
        if (Notification.permission === "granted") {
          await subscribeCurrentDevice();
          return;
        }
        if (!cancelled) {
          timer = setTimeout(() => {
            if (!cancelled) setOpen(true);
          }, 600);
        }
      } catch {
        // El canal no debe romper la app si el SW o VAPID fallan
      }
    }

    maybePrompt();

    function onInstalled() {
      maybePrompt();
    }

    window.addEventListener("appinstalled", onInstalled);
    const media = window.matchMedia("(display-mode: standalone)");
    const onDisplayMode = () => {
      maybePrompt();
    };
    media.addEventListener("change", onDisplayMode);

    return () => {
      cancelled = true;
      if (timer) clearTimeout(timer);
      window.removeEventListener("appinstalled", onInstalled);
      media.removeEventListener("change", onDisplayMode);
    };
  }, []);

  function handleDismiss() {
    localStorage.setItem(DISMISS_KEY, "1");
    setOpen(false);
  }

  async function handleEnable() {
    setBusy(true);
    setError(null);
    try {
      const ok = await subscribeCurrentDevice();
      if (!ok) {
        if (Notification.permission === "denied") {
          setError(
            "El permiso quedo bloqueado. Activalo en Ajustes del sistema."
          );
        } else {
          setError("No se pudo activar. Abre la app desde el icono de inicio.");
        }
        return;
      }
      setOpen(false);
    } finally {
      setBusy(false);
    }
  }

  return (
    <EbSheet
      open={open}
      onClose={() => setOpen(false)}
      title="Activar notificaciones"
      action={{
        label: busy ? "Activando..." : "Activar",
        onClick: handleEnable,
        disabled: busy,
      }}
    >
      <div className="flex flex-col items-center gap-3 px-2 pt-2 text-center">
        <span
          aria-hidden="true"
          className="text-eb-link flex size-12 items-center justify-center rounded-full"
          style={{ background: "rgba(94,107,255,0.16)" }}
        >
          <BellIcon size={22} strokeWidth={2} />
        </span>
        <p className="text-eb-text-secondary text-[15px] leading-snug">
          La app ya está en tu teléfono. Activa los avisos para el resumen diario de gastos y otros
          recordatorios. En iPhone solo funciona desde el icono de inicio.
        </p>
      </div>
      {error && <p className="text-eb-red px-4 text-center text-[14px]">{error}</p>}
      <button
        type="button"
        onClick={handleDismiss}
        disabled={busy}
        className="text-eb-text-tertiary min-h-11 text-[15px] disabled:opacity-40"
      >
        Ahora no
      </button>
    </EbSheet>
  );
}

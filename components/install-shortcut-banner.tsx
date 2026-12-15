"use client";

import { useEffect, useState } from "react";
import {
  CheckIcon,
  CopyIcon,
  DownloadIcon,
  PencilLineIcon,
  ZapIcon,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { EbSheet } from "@/components/ui/eb/sheet";
import { FormSection, GroupBox, TextRow } from "@/components/ui/eb/form-kit";

type ShortcutKind = "automatico" | "manual";

const SHORTCUTS: Record<
  ShortcutKind,
  {
    url: string;
    defaultNameBase: string;
    icon: typeof ZapIcon;
    title: string;
    description: string;
    dialogDescription: string;
  }
> = {
  automatico: {
    url: "https://www.icloud.com/shortcuts/0e56642c06aa413bba99a12582a259c4",
    defaultNameBase: "Shortcut Apple Pay",
    icon: ZapIcon,
    title: "Instala el Atajo automatico (Apple Pay)",
    description: "Se activa solo al pagar con Apple Pay y registra el gasto",
    dialogDescription:
      "Te ayuda a identificarlo despues, por ejemplo con el nombre de tu telefono. Si lo dejas en blanco le ponemos un nombre por ti.",
  },
  manual: {
    url: "https://www.icloud.com/shortcuts/8b6261da109446ddad64839a703503ab",
    defaultNameBase: "Shortcut Gasto Manual",
    icon: PencilLineIcon,
    title: "Instala el Atajo manual (agregar gasto)",
    description:
      "Para cuando no se dispara la automatizacion, por ejemplo pagos en efectivo",
    dialogDescription:
      "Te ayuda a identificarlo despues, por ejemplo con el nombre de tu telefono. Si lo dejas en blanco le ponemos un nombre por ti.",
  },
};

function isMobileUserAgent(): boolean {
  if (typeof navigator === "undefined") return false;
  return /iPhone|iPad|iPod|Android/i.test(navigator.userAgent);
}

function ShortcutInstallCard({ kind }: { kind: ShortcutKind }) {
  const config = SHORTCUTS[kind];
  const Icon = config.icon;
  const [open, setOpen] = useState(false);
  const [name, setName] = useState("");
  const [creating, setCreating] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [token, setToken] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);

  function handleOpenBanner() {
    setOpen(true);
  }

  async function handleCreate() {
    setCreating(true);
    setError(null);
    try {
      const res = await fetch("/api/auth/token", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          expiresIn: "365d",
          name: name.trim() || undefined,
          autoNameBase: name.trim() ? undefined : config.defaultNameBase,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error || "Error al crear el token");
        return;
      }
      setToken(data.token);
    } catch {
      setError("Error al crear el token");
    } finally {
      setCreating(false);
    }
  }

  async function handleCopy() {
    if (!token) return;
    await navigator.clipboard.writeText(token);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  }

  function handleContinue() {
    setOpen(false);
    window.location.href = config.url;
  }

  function handleOpenChange(next: boolean) {
    setOpen(next);
    if (!next) {
      setName("");
      setToken(null);
      setError(null);
      setCopied(false);
    }
  }

  return (
    <>
      <Card className="mb-4 border-primary/30 bg-primary/5">
        <CardContent className="flex items-center gap-4">
          <div className="bg-primary/10 flex size-10 shrink-0 items-center justify-center rounded-full">
            <Icon className="text-primary size-5" />
          </div>
          <div className="min-w-0 flex-1">
            <p className="text-sm font-medium">{config.title}</p>
            <p className="text-muted-foreground text-xs">
              {config.description}
            </p>
          </div>
          <Button type="button" size="sm" onClick={handleOpenBanner}>
            <DownloadIcon className="size-4" />
            Instalar
          </Button>
        </CardContent>
      </Card>

      <EbSheet
        open={open}
        onClose={() => handleOpenChange(false)}
        title={token ? "Copia tu token" : "Nombra tu token"}
        dirty={!token && name.trim() !== ""}
        action={
          token
            ? { label: "Listo, continuar", onClick: handleContinue }
            : {
                label: creating ? "Generando..." : "Generar",
                onClick: handleCreate,
                disabled: creating,
              }
        }
      >
        {!token ? (
          <>
            <p className="text-eb-text-tertiary px-1 text-[13px]">{config.dialogDescription}</p>
            <FormSection variant="mobile">
              <GroupBox variant="mobile">
                <TextRow label="Nombre" value={name} placeholder="Ej. iPhone" onChange={setName} />
              </GroupBox>
            </FormSection>
            {error && <p className="text-eb-red px-4 text-[14px]">{error}</p>}
          </>
        ) : (
          <>
            <p className="text-eb-text-tertiary px-1 text-[13px]">
              Cópialo antes de integrar el atajo. Lo vas a pegar cuando Atajos te lo pida.
            </p>
            <div
              className="flex items-center gap-2 rounded-[14px] px-3 py-3"
              style={{ background: "var(--eb-group-solid)" }}
            >
              <code className="text-eb-text flex-1 overflow-x-auto text-[13px] break-all">{token}</code>
              <button
                type="button"
                onClick={handleCopy}
                aria-label="Copiar token"
                className="text-eb-link flex size-9 flex-none cursor-pointer items-center justify-center"
              >
                {copied ? <CheckIcon className="size-4" /> : <CopyIcon className="size-4" />}
              </button>
            </div>
          </>
        )}
      </EbSheet>
    </>
  );
}

export function InstallShortcutBanner() {
  const [isMobile, setIsMobile] = useState(false);

  useEffect(() => {
    setIsMobile(isMobileUserAgent());
  }, []);

  if (!isMobile) return null;

  return (
    <div className="mb-6">
      <ShortcutInstallCard kind="automatico" />
      <ShortcutInstallCard kind="manual" />
    </div>
  );
}

"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { CheckIcon, CopyIcon, PlugIcon } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { EbSheet } from "@/components/ui/eb/sheet";
import { FormSection, GroupBox, TextRow } from "@/components/ui/eb/form-kit";

function CopyField({ label, value }: { label: string; value: string }) {
  const [copied, setCopied] = useState(false);

  async function handleCopy() {
    await navigator.clipboard.writeText(value);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  }

  return (
    <div className="flex flex-col gap-1.5">
      <span className="text-eb-text-tertiary px-1 text-[13px]">{label}</span>
      <div
        className="flex items-center gap-2 rounded-[14px] px-3 py-2"
        style={{ background: "var(--eb-group-solid)" }}
      >
        <code className="text-eb-text flex-1 text-[13px] break-all">{value}</code>
        <button
          type="button"
          onClick={handleCopy}
          aria-label={`Copiar ${label}`}
          className="text-eb-link flex size-9 flex-none cursor-pointer items-center justify-center"
        >
          {copied ? <CheckIcon className="size-4" /> : <CopyIcon className="size-4" />}
        </button>
      </div>
    </div>
  );
}

/** Datos para conectar Claude u otro cliente MCP con un token de API */
export function McpConnectCard() {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [name, setName] = useState("");
  const [creating, setCreating] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [token, setToken] = useState<string | null>(null);
  const [url, setUrl] = useState("");

  function handleOpen() {
    setUrl(`${window.location.origin}/api/mcp`);
    setOpen(true);
  }

  function handleClose() {
    setOpen(false);
    setName("");
    setError(null);
    if (token) {
      setToken(null);
      router.refresh();
    }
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
          autoNameBase: name.trim() ? undefined : "MCP",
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

  return (
    <>
      <Card className="mb-6">
        <CardContent className="flex items-center gap-4">
          <div className="bg-primary/10 flex size-10 shrink-0 items-center justify-center rounded-full">
            <PlugIcon className="text-primary size-5" />
          </div>
          <div className="min-w-0 flex-1">
            <p className="text-sm font-medium">Conecta Claude y otros servicios (MCP)</p>
            <p className="text-muted-foreground text-xs">
              Consulta tu presupuesto y registra gastos desde un asistente o un widget
            </p>
          </div>
          <Button type="button" size="sm" onClick={handleOpen}>
            Conectar
          </Button>
        </CardContent>
      </Card>

      <EbSheet
        open={open}
        onClose={handleClose}
        title={token ? "Datos de conexión" : "Conectar por MCP"}
        dirty={!token && name.trim() !== ""}
        action={
          token
            ? { label: "Listo", onClick: handleClose }
            : { label: creating ? "Generando..." : "Generar", onClick: handleCreate, disabled: creating }
        }
      >
        {!token ? (
          <>
            <p className="text-eb-text-tertiary px-1 text-[13px]">
              Genera un token para cada servicio; así puedes revocar uno sin desconectar los demás. Quien lo tenga
              puede ver y modificar tus finanzas. Vence en 1 año.
            </p>
            <FormSection variant="mobile">
              <GroupBox variant="mobile">
                <TextRow label="Nombre" value={name} placeholder="Ej. Claude" onChange={setName} />
              </GroupBox>
            </FormSection>
            {error && <p className="text-eb-red px-4 text-[14px]">{error}</p>}
          </>
        ) : (
          <>
            <p className="text-eb-text-tertiary px-1 text-[13px]">
              Cópialos ahora: el token no se vuelve a mostrar. En Claude, agrega un conector personalizado con la URL y
              pon el encabezado en Request headers.
            </p>
            <CopyField label="URL" value={url} />
            <CopyField label="Nombre del encabezado" value="Authorization" />
            <CopyField label="Valor del encabezado" value={`Bearer ${token}`} />
          </>
        )}
      </EbSheet>
    </>
  );
}

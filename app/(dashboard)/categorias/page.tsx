"use client";

import { useState, useEffect } from "react";
import { useRouter } from "next/navigation";
import { CheckIcon, MergeIcon, PlusIcon, TrashIcon, TagIcon } from "lucide-react";
import { ActionSheet, EbSheet } from "@/components/ui/eb/sheet";
import { FormSection, GroupBox, TextRow } from "@/components/ui/eb/form-kit";
import { showToast } from "@/components/ui/eb/toast";
import { cn } from "@/lib/utils";
import { EbCard } from "@/components/ui/eb/card";

type Category = {
  id: number;
  name: string;
  color: string | null;
};

const COLORS = [
  "#ef4444", "#f97316", "#f59e0b", "#84cc16",
  "#22c55e", "#14b8a6", "#06b6d4", "#3b82f6",
  "#8b5cf6", "#ec4899", "#f43f5e", "#64748b",
];

function AddCategoryModal({ onSuccess }: { onSuccess: () => void }) {
  const [open, setOpen] = useState(false);
  const [name, setName] = useState("");
  const [color, setColor] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");

  function reset() {
    setName("");
    setColor(null);
    setError("");
  }

  async function handleSubmit() {
    if (!name.trim()) {
      setError("Ingresa un nombre.");
      return;
    }
    setError("");
    setSaving(true);
    try {
      const res = await fetch("/api/categories", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ name: name.trim(), color }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error || "Error al guardar");
        return;
      }
      showToast({ message: "Categoría agregada" });
      onSuccess();
      setOpen(false);
      reset();
    } finally {
      setSaving(false);
    }
  }

  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(true)}
        className="eb-btn-primary flex h-10 cursor-pointer items-center gap-2 rounded-[20px] px-[18px] text-[14px] active:opacity-80"
      >
        <PlusIcon size={16} strokeWidth={2.4} aria-hidden="true" />
        Agregar
      </button>
      <EbSheet
        open={open}
        onClose={() => {
          setOpen(false);
          reset();
        }}
        title="Nueva categoría"
        dirty={name.trim() !== "" || color !== null}
        action={{
          label: saving ? "Guardando..." : "Agregar",
          onClick: handleSubmit,
          disabled: saving || !name.trim(),
        }}
      >
        <FormSection variant="mobile">
          <GroupBox variant="mobile">
            <TextRow label="Nombre" value={name} placeholder="Ej: Restaurantes" onChange={setName} />
          </GroupBox>
        </FormSection>
        <FormSection variant="mobile" title="Color" footer="Opcional. Si no eliges uno, se usa el gris.">
          <div className="flex flex-wrap gap-2 px-1">
            {COLORS.map((swatch) => (
              <button
                key={swatch}
                type="button"
                aria-label={`Color ${swatch}`}
                aria-pressed={color === swatch}
                onClick={() => setColor(color === swatch ? null : swatch)}
                className={cn(
                  "size-8 cursor-pointer rounded-full active:scale-95",
                  color === swatch && "ring-2 ring-white ring-offset-2 ring-offset-transparent"
                )}
                style={{ backgroundColor: swatch }}
              />
            ))}
          </div>
        </FormSection>
        {error && <p className="text-eb-red px-4 text-center text-[14px]">{error}</p>}
      </EbSheet>
    </>
  );
}

/**
 * Fusionar: elige a que categoria pasan los gastos de `source`; se confirma
 * en un action sheet porque la categoria de origen se borra.
 */
function MergeCategorySheet({
  source,
  categories,
  onClose,
  onDone,
}: {
  source: Category | null;
  categories: Category[];
  onClose: () => void;
  onDone: () => void;
}) {
  const [target, setTarget] = useState<Category | null>(null);
  const [confirming, setConfirming] = useState(false);
  const [busy, setBusy] = useState(false);
  const others = categories.filter((c) => c.id !== source?.id);

  function close() {
    setTarget(null);
    setConfirming(false);
    onClose();
  }

  async function merge() {
    if (!source || !target) return;
    setBusy(true);
    try {
      const res = await fetch(`/api/categories/${source.id}/merge`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ targetId: target.id }),
      });
      const data = await res.json().catch(() => null);
      if (!res.ok) {
        showToast({ message: data?.error || "No se pudo fusionar" });
        return;
      }
      const moved = Number(data?.moved ?? 0);
      showToast({
        message: `${source.name} se fusionó con ${target.name}${moved ? ` · ${moved} ${moved === 1 ? "gasto movido" : "gastos movidos"}` : ""}`,
      });
      close();
      onDone();
    } finally {
      setBusy(false);
    }
  }

  return (
    <>
      <EbSheet
        open={!!source}
        onClose={close}
        title={source ? `Fusionar ${source.name}` : "Fusionar"}
        action={{ label: "Fusionar", onClick: () => setConfirming(true), disabled: !target || busy }}
      >
        <FormSection
          variant="mobile"
          title="Pasar sus gastos a"
          footer="Los gastos y lo aprendido de cada comercio pasan a la categoría que elijas, y esta se borra."
        >
          <GroupBox variant="mobile">
            {others.map((c) => (
              <button
                key={c.id}
                type="button"
                aria-pressed={target?.id === c.id}
                onClick={() => setTarget(c)}
                className="text-eb-text flex min-h-[52px] w-full items-center gap-3 px-4 text-left"
              >
                <span
                  aria-hidden="true"
                  className="eb-tile size-7 rounded-[8px]"
                  style={{
                    background: c.color
                      ? `linear-gradient(180deg, ${c.color}, color-mix(in srgb, ${c.color} 70%, black))`
                      : "linear-gradient(180deg, #6E6E75, #48484E)",
                  }}
                >
                  <TagIcon size={14} strokeWidth={2} />
                </span>
                <span className="flex-1 truncate text-[16px]">{c.name}</span>
                {target?.id === c.id && (
                  <CheckIcon size={18} strokeWidth={2.6} className="text-eb-link flex-none" aria-hidden="true" />
                )}
              </button>
            ))}
          </GroupBox>
        </FormSection>
      </EbSheet>
      <ActionSheet
        open={confirming}
        message={
          source && target
            ? `Todos los gastos de ${source.name} pasan a ${target.name} y ${source.name} se borra. No se puede deshacer.`
            : undefined
        }
        actions={[{ label: busy ? "Fusionando..." : `Fusionar con ${target?.name ?? ""}`, destructive: true, onSelect: merge }]}
        onCancel={() => setConfirming(false)}
      />
    </>
  );
}

export default function CategoriasPage() {
  const router = useRouter();
  const [categories, setCategories] = useState<Category[]>([]);
  const [loading, setLoading] = useState(true);
  const [deletingId, setDeletingId] = useState<number | null>(null);
  const [confirmId, setConfirmId] = useState<number | null>(null);
  const [mergeSource, setMergeSource] = useState<Category | null>(null);

  function load() {
    fetch("/api/categories")
      .then((r) => r.json())
      .then(setCategories)
      .finally(() => setLoading(false));
  }

  useEffect(() => { load(); }, []);

  async function handleDelete(id: number) {
    setDeletingId(id);
    try {
      await fetch(`/api/categories/${id}`, { method: "DELETE" });
      setCategories((prev) => prev.filter((c) => c.id !== id));
      router.refresh();
    } finally {
      setDeletingId(null);
      setConfirmId(null);
    }
  }

  return (
    <div className="mx-auto flex max-w-[1120px] flex-col gap-7 px-4 pt-6 pb-16 md:px-6 md:pt-10 lg:px-12">
      <header className="flex flex-wrap items-end justify-between gap-4">
        <div className="flex flex-col gap-1">
          <div className="text-eb-text-tertiary text-[13px] font-semibold tracking-[0.04em] uppercase">
            Organiza tus gastos
          </div>
          <h1 className="eb-title">Categorías</h1>
        </div>
        <AddCategoryModal onSuccess={() => { load(); router.refresh(); }} />
      </header>

      {loading ? (
        <p className="text-eb-text-tertiary py-12 text-center text-[14px]">Cargando categorías...</p>
      ) : categories.length === 0 ? (
        <EbCard className="text-eb-text-tertiary px-6 py-12 text-center text-[14px]">
          No tienes categorías. Agrega una con el botón de arriba.
        </EbCard>
      ) : (
        <EbCard className="grid overflow-hidden sm:grid-cols-2 lg:grid-cols-3">
          {categories.map((cat) => (
            <div
              key={cat.id}
              className="eb-row border-eb-separator flex min-h-[60px] items-center justify-between gap-3 border-b px-5 py-3"
            >
              <div className="flex items-center gap-3 min-w-0">
                {/* Tile estilo Ajustes de iOS con el color de la categoria */}
                <div
                  aria-hidden="true"
                  className="eb-tile size-9 rounded-[10px]"
                  style={{
                    background: cat.color
                      ? `linear-gradient(180deg, ${cat.color}, color-mix(in srgb, ${cat.color} 70%, black))`
                      : "linear-gradient(180deg, #6E6E75, #48484E)",
                  }}
                >
                  <TagIcon size={18} strokeWidth={2} />
                </div>
                <span className="truncate text-[15px] font-medium">{cat.name}</span>
              </div>

              <div className="flex shrink-0 items-center gap-2">
                {confirmId === cat.id ? (
                  <>
                    <button
                      onClick={() => setConfirmId(null)}
                      className="text-muted-foreground hover:text-foreground rounded-full px-3 py-1 text-xs transition-colors"
                    >
                      Cancelar
                    </button>
                    <button
                      onClick={() => handleDelete(cat.id)}
                      disabled={deletingId === cat.id}
                      className="rounded-full bg-destructive/10 px-3 py-1 text-xs font-medium text-destructive hover:bg-destructive/20 transition-colors"
                    >
                      {deletingId === cat.id ? "..." : "Confirmar"}
                    </button>
                  </>
                ) : (
                  <>
                    {categories.length > 1 && (
                      <button
                        type="button"
                        onClick={() => setMergeSource(cat)}
                        aria-label={`Fusionar ${cat.name} con otra categoría`}
                        title="Fusionar con otra categoría"
                        className="text-muted-foreground hover:text-foreground rounded-full p-1.5 transition-colors"
                      >
                        <MergeIcon className="size-4" />
                      </button>
                    )}
                    <button
                      onClick={() => setConfirmId(cat.id)}
                      aria-label={`Borrar ${cat.name}`}
                      className="text-muted-foreground hover:text-destructive rounded-full p-1.5 transition-colors"
                    >
                      <TrashIcon className="size-4" />
                    </button>
                  </>
                )}
              </div>
            </div>
          ))}
        </EbCard>
      )}

      <MergeCategorySheet
        source={mergeSource}
        categories={categories}
        onClose={() => setMergeSource(null)}
        onDone={() => {
          load();
          router.refresh();
        }}
      />
    </div>
  );
}

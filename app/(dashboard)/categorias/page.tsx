"use client";

import { useState, useEffect } from "react";
import { useRouter } from "next/navigation";
import { CheckIcon, MergeIcon, PencilIcon, PlusIcon, TrashIcon } from "lucide-react";
import { ActionSheet, EbSheet } from "@/components/ui/eb/sheet";
import { FormSection, GroupBox, TextRow } from "@/components/ui/eb/form-kit";
import { CategoryTile } from "@/components/ui/eb/category-tile";
import { showToast } from "@/components/ui/eb/toast";
import { EbCard } from "@/components/ui/eb/card";
import {
  CATEGORY_ICONS,
  TILE_COLORS,
  TILE_COLOR_OPTIONS,
  getCategoryStyle,
  iconKeyOf,
  resolveCategoryStyle,
  tileColorFrom,
  type TileColor,
} from "@/lib/category-style";
import { initialOf } from "@/lib/dashboard-metrics";
import { cn } from "@/lib/utils";

type Category = {
  id: number;
  name: string;
  color: string | null;
  icon: string | null;
};

const COLOR_NAMES: Record<TileColor, string> = {
  orange: "Naranja",
  yellow: "Amarillo",
  green: "Verde",
  teal: "Turquesa",
  blue: "Azul",
  indigo: "Índigo",
  purple: "Morado",
  pink: "Rosa",
  red: "Rojo",
  gray: "Gris",
};

const ICON_NAMES: Record<string, string> = {
  utensils: "Cubiertos", coffee: "Café", wine: "Copa", cart: "Carrito", store: "Tienda", bag: "Bolsa",
  shirt: "Ropa", gift: "Regalo", bus: "Autobús", car: "Auto", fuel: "Gasolina", plane: "Avión",
  home: "Casa", zap: "Luz", wifi: "Internet", phone: "Celular", repeat: "Suscripción", ticket: "Boleto",
  film: "Cine", music: "Música", game: "Videojuegos", health: "Salud", pill: "Medicina", gym: "Gimnasio",
  scissors: "Estética", paw: "Mascotas", school: "Escuela", brain: "Terapia", wrench: "Reparaciones",
  bank: "Banco", cash: "Efectivo", tag: "Etiqueta",
};

/** Tile de una categoria con su color e icono (los elegidos o los del catalogo) */
function Tile({ category, size = 36 }: { category: Pick<Category, "name" | "color" | "icon">; size?: 36 | 30 }) {
  const style = resolveCategoryStyle(category.name, category);
  return <CategoryTile color={style.color} icon={style.icon} label={initialOf(category.name)} size={size} />;
}

/**
 * Crear o editar una categoria: nombre, color e icono, con vista previa. Lo
 * que se guarda aqui se ve igual en gastos, graficas y selectores.
 */
function CategorySheet({
  category,
  open,
  onClose,
  onSaved,
}: {
  /** null = categoria nueva */
  category: Category | null;
  open: boolean;
  onClose: () => void;
  onSaved: () => void;
}) {
  // Precarga lo que se ve hoy: lo elegido o, si no hay, el estilo del catalogo
  const base = getCategoryStyle(category?.name);
  const [name, setName] = useState(category?.name ?? "");
  const [color, setColor] = useState<string>(tileColorFrom(category?.color) ?? base.color);
  const [icon, setIcon] = useState<string | null>(category?.icon ?? iconKeyOf(base.icon));
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");

  const editing = !!category;
  const initial = {
    name: category?.name ?? "",
    color: tileColorFrom(category?.color) ?? base.color,
    icon: category?.icon ?? iconKeyOf(base.icon),
  };
  const dirty = name.trim() !== initial.name || color !== initial.color || icon !== initial.icon;

  async function save() {
    if (!name.trim()) {
      setError("Ponle un nombre.");
      return;
    }
    setError("");
    setSaving(true);
    try {
      const res = await fetch(editing ? `/api/categories/${category.id}` : "/api/categories", {
        method: editing ? "PATCH" : "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ name: name.trim(), color, icon }),
      });
      const data = await res.json().catch(() => null);
      if (!res.ok) {
        setError(data?.error || "No se pudo guardar");
        return;
      }
      showToast({ message: editing ? "Categoría actualizada" : "Categoría agregada" });
      onSaved();
      onClose();
    } finally {
      setSaving(false);
    }
  }

  return (
    <EbSheet
      open={open}
      onClose={onClose}
      title={editing ? "Editar categoría" : "Nueva categoría"}
      dirty={dirty}
      action={{
        label: saving ? "Guardando..." : editing ? "Guardar" : "Agregar",
        onClick: save,
        disabled: saving || !name.trim() || (editing && !dirty),
      }}
    >
      <div className="flex flex-col items-center gap-2 pt-1">
        <Tile category={{ name: name || "?", color, icon }} />
        <span className="text-eb-text-tertiary text-[13px]">Así se verá en tus gastos</span>
      </div>

      <FormSection variant="mobile">
        <GroupBox variant="mobile">
          <TextRow label="Nombre" value={name} placeholder="Ej: Restaurantes" onChange={setName} />
        </GroupBox>
      </FormSection>

      <FormSection variant="mobile" title="Color" footer="Elige uno sugerido o el arcoíris para cualquier color.">
        <div role="radiogroup" aria-label="Color" className="flex flex-wrap gap-2.5 px-1">
          {[
            ...TILE_COLOR_OPTIONS.map((option) => ({
              value: option as string,
              label: COLOR_NAMES[option],
              background: `linear-gradient(180deg, ${TILE_COLORS[option].from}, ${TILE_COLORS[option].to})`,
              glyph: TILE_COLORS[option].glyph,
            })),
            // Un color libre ya elegido se muestra como swatch propio
            ...(color in TILE_COLORS
              ? []
              : [{ value: color, label: "Color personalizado", background: color, glyph: "#fff" }]),
          ].map((swatch) => {
            const selected = color.toLowerCase() === swatch.value.toLowerCase();
            return (
              <button
                key={swatch.value}
                type="button"
                role="radio"
                aria-checked={selected}
                aria-label={swatch.label}
                onClick={() => setColor(swatch.value)}
                className="flex size-9 cursor-pointer items-center justify-center rounded-full active:scale-95"
                style={{
                  background: swatch.background,
                  boxShadow: selected ? "0 0 0 2px var(--eb-sheet-bg), 0 0 0 4px var(--eb-text)" : undefined,
                }}
              >
                {selected && <CheckIcon size={16} strokeWidth={3} color={swatch.glyph} aria-hidden="true" />}
              </button>
            );
          })}
          {/* Cualquier color: abre el selector nativo del sistema (igual que en las tarjetas) */}
          <label
            className="relative size-9 cursor-pointer rounded-full focus-within:ring-2 focus-within:ring-[var(--eb-accent)]"
            title="Elegir cualquier color"
            style={{
              background: "conic-gradient(from 90deg, #FF453A, #FF9F0A, #FFD60A, #30D158, #5AC8FA, #5E6BFF, #BF5AF2, #FF453A)",
              boxShadow: "inset 0 0 0 1px rgba(255,255,255,0.25)",
            }}
          >
            <input
              type="color"
              aria-label="Elegir cualquier color"
              value={/^#[0-9a-f]{6}$/i.test(color) ? color : TILE_COLORS[color as TileColor]?.to ?? "#5e6bff"}
              onChange={(e) => setColor(e.target.value)}
              className="absolute inset-0 h-full w-full cursor-pointer opacity-0"
            />
          </label>
        </div>
      </FormSection>

      <FormSection variant="mobile" title="Ícono" footer="Sin ícono, se muestra la inicial del comercio.">
        <div role="radiogroup" aria-label="Ícono" className="grid grid-cols-6 gap-2 px-1 sm:grid-cols-8">
          {[null, ...Object.keys(CATEGORY_ICONS)].map((key) => {
            const selected = icon === key;
            return (
              <button
                key={key ?? "none"}
                type="button"
                role="radio"
                aria-checked={selected}
                aria-label={key ? (ICON_NAMES[key] ?? key) : "Sin ícono"}
                onClick={() => setIcon(key)}
                className="flex aspect-square cursor-pointer items-center justify-center rounded-[12px] active:scale-95"
                style={{
                  background: selected ? "var(--eb-glass-strong)" : undefined,
                  boxShadow: selected ? "inset 0 0 0 2px var(--eb-link)" : undefined,
                }}
              >
                <CategoryTile
                  color={color}
                  icon={key ? CATEGORY_ICONS[key] : null}
                  label={key ? undefined : "Aa"}
                  size={30}
                />
              </button>
            );
          })}
        </div>
      </FormSection>

      {error && <p className="text-eb-red px-4 text-center text-[14px]">{error}</p>}
    </EbSheet>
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
                <Tile category={c} size={30} />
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
  // `n` cambia en cada apertura para que el formulario empiece con los datos guardados
  const [editor, setEditor] = useState<{ category: Category | null; open: boolean; n: number }>({
    category: null,
    open: false,
    n: 0,
  });

  function load() {
    fetch("/api/categories")
      .then((r) => r.json())
      .then(setCategories)
      .finally(() => setLoading(false));
  }

  useEffect(() => { load(); }, []);

  function openEditor(category: Category | null) {
    setEditor((e) => ({ category, open: true, n: e.n + 1 }));
  }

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

  const refresh = () => {
    load();
    router.refresh();
  };

  return (
    <div className="mx-auto flex max-w-[1120px] flex-col gap-7 px-4 pt-6 pb-16 md:px-6 md:pt-10 lg:px-12">
      <header className="flex flex-wrap items-end justify-between gap-4">
        <div className="flex flex-col gap-1">
          <div className="text-eb-text-tertiary text-[13px] font-semibold tracking-[0.04em] uppercase">
            Organiza tus gastos
          </div>
          <h1 className="eb-title">Categorías</h1>
        </div>
        <button
          type="button"
          onClick={() => openEditor(null)}
          className="eb-btn-primary flex h-10 cursor-pointer items-center gap-2 rounded-[20px] px-[18px] text-[14px] active:opacity-80"
        >
          <PlusIcon size={16} strokeWidth={2.4} aria-hidden="true" />
          Agregar
        </button>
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
              className="eb-row border-eb-separator flex min-h-[60px] items-center justify-between gap-2 border-b py-2 pr-3 pl-5"
            >
              <button
                type="button"
                onClick={() => openEditor(cat)}
                aria-label={`Editar ${cat.name}`}
                className="flex min-w-0 flex-1 cursor-pointer items-center gap-3 py-1 text-left active:opacity-70"
              >
                <Tile category={cat} />
                <span className="truncate text-[15px] font-medium">{cat.name}</span>
              </button>

              <div className="flex shrink-0 items-center gap-1">
                {confirmId === cat.id ? (
                  <>
                    <button
                      onClick={() => setConfirmId(null)}
                      className="text-eb-text-secondary min-h-9 rounded-full px-3 text-[13px]"
                    >
                      Cancelar
                    </button>
                    <button
                      onClick={() => handleDelete(cat.id)}
                      disabled={deletingId === cat.id}
                      className="text-eb-red min-h-9 rounded-full px-3 text-[13px] font-semibold"
                      style={{ background: "rgba(255,105,97,0.14)" }}
                    >
                      {deletingId === cat.id ? "..." : "Borrar"}
                    </button>
                  </>
                ) : (
                  <>
                    <button
                      type="button"
                      onClick={() => openEditor(cat)}
                      aria-label={`Editar ${cat.name}`}
                      title="Editar"
                      className="text-eb-text-tertiary hover:text-eb-text flex size-9 items-center justify-center rounded-full transition-colors"
                    >
                      <PencilIcon className="size-4" />
                    </button>
                    {categories.length > 1 && (
                      <button
                        type="button"
                        onClick={() => setMergeSource(cat)}
                        aria-label={`Fusionar ${cat.name} con otra categoría`}
                        title="Fusionar con otra categoría"
                        className="text-eb-text-tertiary hover:text-eb-text flex size-9 items-center justify-center rounded-full transition-colors"
                      >
                        <MergeIcon className="size-4" />
                      </button>
                    )}
                    <button
                      onClick={() => setConfirmId(cat.id)}
                      aria-label={`Borrar ${cat.name}`}
                      title="Borrar"
                      className={cn(
                        "text-eb-text-tertiary hover:text-eb-red flex size-9 items-center justify-center rounded-full transition-colors"
                      )}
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

      <CategorySheet
        key={editor.n}
        category={editor.category}
        open={editor.open}
        onClose={() => setEditor((e) => ({ ...e, open: false }))}
        onSaved={refresh}
      />

      <MergeCategorySheet
        source={mergeSource}
        categories={categories}
        onClose={() => setMergeSource(null)}
        onDone={refresh}
      />
    </div>
  );
}

"use client";

import { useState } from "react";
import { CheckIcon } from "lucide-react";
import { EbSheet } from "@/components/ui/eb/sheet";
import { GroupBox } from "@/components/ui/eb/form-kit";
import { FlowChip, FlowHeader, FlowTile } from "@/components/expense-flow/parts";

const VISIBLE_CATEGORIES = 8;

/** Categoria opcional: chips con las primeras y una hoja con todas */
export function CategoryPicker({
  categories,
  extra = [],
  footer,
  value,
  onChange,
}: {
  categories: { id: number; name: string }[];
  /** Opciones que el usuario aun no tiene; van despues de las suyas */
  extra?: { id: number; name: string }[];
  footer?: string;
  value: number | null;
  onChange: (id: number | null) => void;
}) {
  const [showAll, setShowAll] = useState(false);
  const [query, setQuery] = useState("");

  if (categories.length + extra.length === 0) return null;

  const sorted = [...[...categories].sort((a, b) => a.name.localeCompare(b.name, "es-MX")), ...extra];
  let visible = sorted.slice(0, VISIBLE_CATEGORIES);
  const selected = sorted.find((category) => category.id === value);
  if (selected && !visible.includes(selected)) {
    visible = [selected, ...visible.slice(0, VISIBLE_CATEGORIES - 1)];
  }
  const search = query.trim().toLocaleLowerCase("es-MX");
  const filtered = search
    ? sorted.filter((category) => category.name.toLocaleLowerCase("es-MX").includes(search))
    : sorted;

  function close() {
    setShowAll(false);
    setQuery("");
  }

  return (
    <>
      <section className="flex flex-col gap-2">
        <FlowHeader trailing="Opcional">Categoría</FlowHeader>
        <div className="-mx-4 flex gap-2 overflow-x-auto px-4 pb-0.5 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
          {visible.map((category) => (
            <FlowChip
              key={category.id}
              pressable
              label={category.name}
              categoryName={category.name}
              selected={category.id === value}
              onClick={() => onChange(category.id === value ? null : category.id)}
            />
          ))}
          <button
            type="button"
            onClick={() => setShowAll(true)}
            className="text-eb-link h-9 flex-none cursor-pointer rounded-[18px] px-3.5 text-[14px] active:opacity-70"
            style={{ boxShadow: "inset 0 0 0 1px rgba(255,255,255,0.14)" }}
          >
            Más
          </button>
        </div>
        {footer && <p className="text-eb-text-tertiary px-4 text-[13px]">{footer}</p>}
      </section>

      <EbSheet open={showAll} onClose={close} title="Categorías" nested>
        <input
          data-autofocus=""
          type="search"
          aria-label="Buscar categoría"
          placeholder="Buscar"
          value={query}
          onChange={(event) => setQuery(event.target.value)}
          className="text-eb-text placeholder:text-eb-text-tertiary h-9 rounded-[10px] border-0 px-3 text-[16px] outline-none"
          style={{ background: "var(--eb-ios-fill)" }}
        />
        <GroupBox variant="mobile">
          {!search && (
            <button
              type="button"
              aria-pressed={value === null}
              onClick={() => {
                onChange(null);
                close();
              }}
              className="text-eb-text flex min-h-[52px] w-full items-center gap-3 px-4 text-left"
            >
              <span className="min-w-0 flex-1 truncate text-[16px]">Sin categoría</span>
              {value === null && (
                <CheckIcon size={18} strokeWidth={2.6} className="text-eb-link flex-none" aria-hidden="true" />
              )}
            </button>
          )}
          {filtered.length === 0 ? (
            <p className="text-eb-text-tertiary px-4 py-3.5 text-[15px]">Ninguna categoría con ese nombre.</p>
          ) : (
            filtered.map((category) => (
              <button
                key={category.id}
                type="button"
                aria-pressed={category.id === value}
                onClick={() => {
                  onChange(category.id);
                  close();
                }}
                className="text-eb-text flex min-h-[52px] w-full items-center gap-3 px-4 text-left"
              >
                <FlowTile categoryName={category.name} label={category.name} />
                <span className="min-w-0 flex-1 truncate text-[16px]">{category.name}</span>
                {category.id === value && (
                  <CheckIcon size={18} strokeWidth={2.6} className="text-eb-link flex-none" aria-hidden="true" />
                )}
              </button>
            ))
          )}
        </GroupBox>
      </EbSheet>
    </>
  );
}

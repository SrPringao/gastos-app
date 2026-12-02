"use client";

import { useState } from "react";
import { ActionSheet, EbSheet } from "@/components/ui/eb/sheet";
import {
  AmountHero,
  FormSection,
  GroupBox,
  TextRow,
  centsToAmountInput,
  parseAmount,
} from "@/components/ui/eb/form-kit";
import { showToast } from "@/components/ui/eb/toast";
import type { NetWorthProjection } from "@/lib/db/schema";

type Draft = { label: string; amount: string };

function draftFrom(projection?: NetWorthProjection): Draft {
  return {
    label: projection?.label ?? "",
    amount: projection ? centsToAmountInput(projection.amount) : "",
  };
}

/**
 * Agregar o editar un gasto previsto. Montalo con `key` distinto por
 * apertura para reiniciar el formulario.
 */
export function ProjectionDialog({
  projection,
  open,
  onOpenChange,
  onSaved,
}: {
  projection?: NetWorthProjection;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onSaved: () => void;
}) {
  const isEditing = !!projection;
  const [initial] = useState(() => draftFrom(projection));
  const [draft, setDraft] = useState(initial);
  const [saving, setSaving] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const cents = parseAmount(draft.amount);
  const valid = draft.label.trim() !== "" && cents !== null && cents > 0;
  const dirty = draft.label !== initial.label || draft.amount !== initial.amount;

  function update(patch: Partial<Draft>) {
    setDraft((current) => ({ ...current, ...patch }));
  }

  async function request(url: string, init: RequestInit, message: string) {
    setSaving(true);
    setError(null);
    try {
      const res = await fetch(url, init);
      if (!res.ok) {
        const data = await res.json().catch(() => null);
        setError(data?.error || "Error al guardar");
        return;
      }
      showToast({ message });
      onOpenChange(false);
      onSaved();
    } finally {
      setSaving(false);
    }
  }

  function save() {
    if (!valid || cents === null) return;
    const body = JSON.stringify({ label: draft.label.trim(), amount: cents });
    request(
      isEditing ? `/api/net-worth/projections/${projection.id}` : "/api/net-worth/projections",
      {
        method: isEditing ? "PATCH" : "POST",
        headers: { "Content-Type": "application/json" },
        body,
      },
      isEditing ? "Previsto actualizado" : "Previsto agregado"
    );
  }

  function remove() {
    if (!projection) return;
    setConfirmDelete(false);
    request(`/api/net-worth/projections/${projection.id}`, { method: "DELETE" }, "Previsto eliminado");
  }

  return (
    <>
      <EbSheet
        open={open}
        onClose={() => onOpenChange(false)}
        title={isEditing ? "Editar previsto" : "Agregar previsto"}
        ariaLabel={isEditing ? `Editar ${projection.label}` : "Agregar previsto"}
        dirty={dirty}
        action={{
          label: saving ? "Guardando..." : isEditing ? "Guardar" : "Agregar",
          onClick: save,
          disabled: !valid || saving,
        }}
      >
        <AmountHero
          label="Monto"
          value={draft.amount}
          onChange={(amount) => update({ amount })}
          tint="red"
          autoFocus={!isEditing}
          footer="Resta a tu neto en la vista Con previstos"
        />

        <FormSection variant="mobile">
          <GroupBox variant="mobile">
            <TextRow
              label="Concepto"
              value={draft.label}
              placeholder="Ej: Renta, Super"
              onChange={(label) => update({ label })}
            />
          </GroupBox>
        </FormSection>

        {error && <p className="text-eb-red px-4 text-center text-[14px]">{error}</p>}

        {isEditing && (
          <FormSection variant="mobile">
            <GroupBox variant="mobile">
              <button
                type="button"
                onClick={() => setConfirmDelete(true)}
                disabled={saving}
                className="text-eb-red min-h-12 w-full px-4 text-center text-[16px] disabled:opacity-40"
              >
                Eliminar previsto
              </button>
            </GroupBox>
          </FormSection>
        )}
      </EbSheet>

      <ActionSheet
        open={confirmDelete}
        message={projection ? `¿Eliminar "${projection.label}"? Esta acción no se puede deshacer.` : undefined}
        actions={[{ label: "Eliminar", destructive: true, onSelect: remove }]}
        onCancel={() => setConfirmDelete(false)}
      />
    </>
  );
}

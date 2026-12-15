"use client";

import { cloneElement, isValidElement, useState } from "react";
import { Trash2 } from "lucide-react";
import { ActionSheet } from "@/components/ui/eb/sheet";
import { showToast } from "@/components/ui/eb/toast";

type DeleteExpenseButtonProps = {
  expenseId: number;
  description?: string | null;
  onSuccess?: () => void;
  /** Boton propio que abre la confirmacion (por defecto, el bote de basura) */
  trigger?: React.ReactNode;
};

export function DeleteExpenseButton({
  expenseId,
  description,
  onSuccess,
  trigger,
}: DeleteExpenseButtonProps) {
  const [open, setOpen] = useState(false);
  const [deleting, setDeleting] = useState(false);

  function openSheet() {
    if (!deleting) setOpen(true);
  }

  async function handleConfirmDelete() {
    if (deleting) return;
    setDeleting(true);
    try {
      const res = await fetch(`/api/expenses/${expenseId}`, { method: "DELETE" });
      if (!res.ok) {
        const data = await res.json().catch(() => null);
        showToast({ message: data?.error || "Error al eliminar" });
        return;
      }
      setOpen(false);
      showToast({ message: "Gasto eliminado" });
      onSuccess?.();
    } catch {
      showToast({ message: "Error al eliminar el gasto" });
    } finally {
      setDeleting(false);
    }
  }

  const opener =
    trigger && isValidElement<{ onClick?: (event: React.MouseEvent) => void }>(trigger) ? (
      cloneElement(trigger, {
        onClick: (event: React.MouseEvent) => {
          trigger.props.onClick?.(event);
          if (!event.defaultPrevented) openSheet();
        },
      })
    ) : (
      <button
        type="button"
        onClick={openSheet}
        aria-label="Eliminar gasto"
        className="text-eb-text-muted flex size-[30px] cursor-pointer items-center justify-center rounded-[9px] active:opacity-70"
      >
        <Trash2 className="size-4" />
      </button>
    );

  return (
    <>
      {opener}
      <ActionSheet
        open={open}
        message={
          description
            ? `¿Eliminar "${description}"? Esta acción no se puede deshacer.`
            : "¿Eliminar este gasto? Esta acción no se puede deshacer."
        }
        actions={[{ label: deleting ? "Eliminando..." : "Eliminar", destructive: true, onSelect: handleConfirmDelete }]}
        onCancel={() => {
          if (!deleting) setOpen(false);
        }}
      />
    </>
  );
}

"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { AccountThumb } from "@/components/ui/eb/account-card";
import { FormSection, GroupBox } from "@/components/ui/eb/form-kit";
import { EbSheet } from "@/components/ui/eb/sheet";
import { showToast } from "@/components/ui/eb/toast";
import { updateMethod } from "@/components/payment-methods/api";

export type CardWithEndings = { id: number; name: string; color: string | null; cardEndings: string[] };

function CardRow({ card, onSaved }: { card: CardWithEndings; onSaved: () => void }) {
  const [digits, setDigits] = useState("");
  const [saving, setSaving] = useState(false);

  // Se guarda solo al cuarto digito
  async function type(value: string) {
    const clean = value.replace(/\D/g, "").slice(0, 4);
    setDigits(clean);
    if (clean.length < 4) return;
    if (!card.cardEndings.includes(clean)) {
      setSaving(true);
      const res = await updateMethod(card.id, { cardEndings: [...card.cardEndings, clean] });
      setSaving(false);
      if (!res.ok) {
        showToast({ message: res.error });
        return;
      }
      onSaved();
    }
    setDigits("");
  }

  return (
    <label className="flex min-h-[60px] items-center gap-3 px-4">
      <AccountThumb color={card.color} chip={card.id % 2 === 0 ? "silver" : "gold"} size="sm" />
      <span className="flex min-w-0 flex-1 flex-col">
        <span className="truncate text-[16px]">{card.name}</span>
        {card.cardEndings.length > 0 && (
          <span className="text-eb-green truncate text-[13px] tabular-nums">
            Guardada: {card.cardEndings.join(", ")}
          </span>
        )}
      </span>
      <input
        aria-label={`Últimos 4 dígitos de ${card.name}`}
        inputMode="numeric"
        autoComplete="off"
        disabled={saving}
        value={digits}
        placeholder={card.cardEndings.length > 0 ? "Otra" : "0000"}
        onChange={(e) => type(e.target.value)}
        className="eb-well text-eb-text placeholder:text-eb-text-tertiary h-11 w-[76px] flex-none border-0 text-center text-[16px] tabular-nums outline-none focus:ring-2 focus:ring-[var(--eb-accent)] disabled:opacity-50"
      />
    </label>
  );
}

/** Todas las tarjetas en una sola hoja, para no entrar a Cuentas una por una */
export function CardEndingsSheet({
  open,
  onClose,
  cards,
}: {
  open: boolean;
  onClose: () => void;
  cards: CardWithEndings[];
}) {
  const router = useRouter();
  return (
    <EbSheet
      open={open}
      onClose={onClose}
      title="Tus tarjetas"
      leftAction={{ label: "Cerrar", onClick: onClose }}
    >
      <p className="text-eb-text-tertiary px-1 text-[14px]">
        Escribe los últimos 4 dígitos y se guardan solos. Así sabemos con cuál pagaste.
      </p>
      <FormSection
        variant="mobile"
        footer="La tarjeta física y la digital suelen tener números distintos: puedes agregar las dos. Nunca te pediremos el número completo."
      >
        <GroupBox variant="mobile">
          {cards.map((card) => (
            <CardRow key={card.id} card={card} onSaved={() => router.refresh()} />
          ))}
        </GroupBox>
      </FormSection>
    </EbSheet>
  );
}

import Link from "next/link";
import { ChevronRightIcon, InboxIcon } from "lucide-react";

/** Aviso en Inicio cuando la revision nocturna encontro cargos */
export function PendingReviewBanner({ count }: { count: number }) {
  if (count === 0) return null;
  return (
    <Link
      href="/por-revisar"
      className="eb-card eb-card--sm text-eb-text flex min-h-[60px] items-center gap-3 rounded-[22px] px-4 py-3"
    >
      <span
        aria-hidden="true"
        className="flex size-9 flex-none items-center justify-center rounded-[10px] text-white"
        style={{ background: "linear-gradient(180deg, var(--eb-accent-light), var(--eb-accent))" }}
      >
        <InboxIcon size={18} strokeWidth={2} />
      </span>
      <span className="flex min-w-0 flex-1 flex-col">
        <span className="text-[16px] font-medium">
          {count === 1 ? "1 gasto por revisar" : `${count} gastos por revisar`}
        </span>
        <span className="text-eb-text-tertiary truncate text-[13px]">
          Cargos de tu banco que no estaban en la app
        </span>
      </span>
      <ChevronRightIcon size={14} strokeWidth={2.6} className="text-eb-chevron flex-none" aria-hidden="true" />
    </Link>
  );
}

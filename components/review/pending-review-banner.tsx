import Link from "next/link";
import { ChevronRightIcon, InboxIcon, SparklesIcon } from "lucide-react";

/**
 * Aviso en Inicio cuando la revision nocturna encontro cargos. En rojo: pide
 * una accion. Si solo hay sugerencias de comercios, va en neutro.
 */
export function PendingReviewBanner({ count, suggestions = 0 }: { count: number; suggestions?: number }) {
  if (count === 0 && suggestions === 0) return null;
  if (count === 0) {
    return (
      <Link
        href="/por-revisar"
        className="text-eb-text flex min-h-[68px] items-center gap-3 rounded-[22px] px-4 py-3 active:opacity-80"
        style={{ background: "var(--eb-group-solid)", boxShadow: "var(--eb-surface-shadow-sm)" }}
      >
        <span
          aria-hidden="true"
          className="flex size-10 flex-none items-center justify-center rounded-[11px] text-white"
          style={{ background: "linear-gradient(180deg, var(--eb-accent-light), var(--eb-accent))" }}
        >
          <SparklesIcon size={20} strokeWidth={2} />
        </span>
        <span className="flex min-w-0 flex-1 flex-col">
          <span className="text-[16px] font-semibold">
            {suggestions === 1 ? "1 sugerencia para tus gastos" : `${suggestions} sugerencias para tus gastos`}
          </span>
          <span className="text-eb-text-secondary truncate text-[13px]">Categorías y suscripciones por confirmar</span>
        </span>
        <ChevronRightIcon size={16} strokeWidth={2.6} className="text-eb-chevron flex-none" aria-hidden="true" />
      </Link>
    );
  }
  return (
    <Link
      href="/por-revisar"
      className="text-eb-text flex min-h-[68px] items-center gap-3 rounded-[22px] px-4 py-3 active:opacity-80"
      style={{
        background:
          "linear-gradient(100deg, rgba(255,69,58,0.26), rgba(255,69,58,0.1)), var(--eb-group-solid)",
        boxShadow: "inset 0 0 0 1px rgba(255,69,58,0.45), 0 10px 24px -14px rgba(255,69,58,0.6)",
      }}
    >
      <span
        aria-hidden="true"
        className="flex size-10 flex-none items-center justify-center rounded-[11px] text-white"
        style={{ background: "linear-gradient(180deg, #FF6961, #E0352B)" }}
      >
        <InboxIcon size={20} strokeWidth={2} />
      </span>
      <span className="flex min-w-0 flex-1 flex-col">
        <span className="text-[16px] font-semibold">
          {count === 1 ? "1 gasto por revisar" : `${count} gastos por revisar`}
        </span>
        <span className="text-eb-text-secondary truncate text-[13px]">
          {count === 1 ? "Apruébalo o recházalo" : "Apruébalos o recházalos"}
          {suggestions > 0 && ` · ${suggestions === 1 ? "1 sugerencia" : `${suggestions} sugerencias`}`}
        </span>
      </span>
      <ChevronRightIcon size={16} strokeWidth={2.6} className="text-eb-red flex-none" aria-hidden="true" />
    </Link>
  );
}

"use client";

import { useState } from "react";
import { executeManualAction } from "@/app/(dashboard)/admin/actions";
import { tasks, type ManualAction, type TaskName } from "@/lib/admin-tasks";
import { EbCard } from "@/components/ui/eb/card";
import { FormSection, GroupBox, UpDownIcon } from "@/components/ui/eb/form-kit";
import { ActionSheet, EbSheet } from "@/components/ui/eb/sheet";
import { showToast } from "@/components/ui/eb/toast";
import { cn } from "@/lib/utils";

type Recipient = { id: string; label: string };
type Result = { from: "task" | "announcement"; text: string; error?: boolean };

const TITLE_MAX = 70;
const BODY_MAX = 240;
const FIELD = "focus-within:bg-eb-fill-subtle flex flex-col gap-0.5 px-4 py-2.5 transition-colors";
const FIELD_LABEL = "text-eb-text-tertiary flex justify-between gap-3 text-[12px]";
const INPUT = "text-eb-text w-full min-w-0 border-0 bg-transparent p-0 text-[16px] outline-none";

/** Resultado de la ultima ejecucion: se queda visible porque una tarea puede tardar minutos */
function ResultLine({ result }: { result: Result }) {
  return (
    <p className={cn("text-[13px] leading-[1.4]", result.error ? "text-eb-red" : "text-eb-text-tertiary")}>
      {result.text}
    </p>
  );
}

export function AdminTasks({ recipients, currentId }: { recipients: Recipient[]; currentId: string }) {
  const [target, setTarget] = useState(currentId);
  const [title, setTitle] = useState("");
  const [body, setBody] = useState("");
  // La tarea elegida se conserva al cerrar para que el texto no cambie durante la salida
  const [task, setTask] = useState<TaskName>("bank-review-day");
  const [confirming, setConfirming] = useState(false);
  const [reviewing, setReviewing] = useState(false);
  const [running, setRunning] = useState<ManualAction["task"] | null>(null);
  const [result, setResult] = useState<Result | null>(null);

  const others = recipients.filter((person) => person.id !== currentId);
  const selected = target === "others" ? others : recipients.filter((person) => person.id === target);
  const self = recipients.some((person) => person.id === currentId);
  const busy = running !== null;
  const ready = !busy && selected.length > 0 && !!title.trim() && !!body.trim();

  async function run(action: ManualAction) {
    if (busy) return;
    setConfirming(false);
    setReviewing(false);
    setRunning(action.task);
    setResult(null);
    const from = action.task === "announcement" ? "announcement" : "task";
    const name = action.task === "announcement" ? "Aviso" : tasks[action.task][0];
    const fail = (text: string) => {
      setResult({ from, text: `${name}: ${text}`, error: true });
      showToast({ message: text });
    };
    try {
      const response = await executeManualAction(action);
      if ("error" in response) {
        fail(response.error ?? "La ejecución no terminó.");
        return;
      }
      const failed = "failed" in response ? response.failed : 0;
      const stats = [
        "users" in response && `Usuarios evaluados: ${response.users}`,
        "proposals" in response && `Propuestas nuevas: ${response.proposals}`,
        "merchants" in response && `Comercios: ${response.merchants}`,
        "deferred" in response && Number(response.deferred) > 0 && `Pendientes para la siguiente corrida: ${response.deferred}`,
        "subscriptions" in response && `Suscripciones sugeridas: ${response.subscriptions}`,
        "notified" in response && `Usuarios notificados: ${response.notified}`,
        "skipped" in response && `Omitidos: ${response.skipped}`,
        "failed" in response && `Fallos: ${response.failed}`,
      ];
      setResult({ from, text: [name, ...stats.filter(Boolean)].join(" · "), error: !!failed });
      showToast({ message: failed ? `${name}: terminó con fallos` : `${name}: ejecución terminada` });
      // El siguiente aviso vuelve a empezar como prueba
      if (action.task === "announcement") setTarget(currentId);
    } catch {
      fail("Se perdió la conexión. Comprueba el resultado antes de repetir la acción.");
    } finally {
      setRunning(null);
    }
  }

  return (
    <div className="grid items-start gap-5 lg:grid-cols-2">
      <EbCard className="overflow-hidden">
        <header className="flex flex-col gap-1 px-5 pt-5 pb-3">
          <h2 className="eb-card-title">Ejecutar ahora</h2>
          <p className="text-eb-text-tertiary text-[14px]">
            Cada tarea se aplica a todas las cuentas que cumplan sus condiciones.
          </p>
        </header>
        <ul>
          {(Object.keys(tasks) as TaskName[]).map((key) => (
            <li
              key={key}
              className="border-eb-separator flex items-center justify-between gap-3 border-t py-2.5 pr-2 pl-5"
            >
              <div className="flex min-w-0 flex-col gap-0.5">
                <span className="text-[15px] font-medium">{tasks[key][0]}</span>
                <span className="text-eb-text-tertiary text-[13px] leading-[1.35]">{tasks[key][1]}</span>
              </div>
              <button
                type="button"
                disabled={busy}
                aria-label={`Ejecutar ${tasks[key][0]}`}
                onClick={() => {
                  setTask(key);
                  setConfirming(true);
                }}
                className="eb-link min-h-11 flex-none rounded-[10px] px-3 text-[15px] font-semibold disabled:opacity-40"
              >
                {running === key ? "Ejecutando…" : "Ejecutar"}
              </button>
            </li>
          ))}
        </ul>
        {result?.from === "task" && (
          <div className="border-eb-separator border-t px-5 py-3.5">
            <ResultLine result={result} />
          </div>
        )}
      </EbCard>

      <EbCard className="p-5">
        <form
          className="flex flex-col gap-4"
          onSubmit={(event) => {
            event.preventDefault();
            if (ready) setReviewing(true);
          }}
        >
          <header className="flex flex-col gap-1">
            <h2 className="eb-card-title">Enviar aviso</h2>
            <p className="text-eb-text-tertiary text-[14px]">
              Solo aparecen cuentas suscritas que aceptan avisos de administración.
            </p>
          </header>
          <GroupBox variant="desktop">
            <label className={FIELD}>
              <span className={FIELD_LABEL}>Destinatario</span>
              <span className="flex items-center gap-2">
                <select
                  className={cn(INPUT, "cursor-pointer appearance-none truncate")}
                  value={target}
                  onChange={(event) => setTarget(event.target.value)}
                >
                  <option value={currentId}>{self ? "Solo yo (prueba)" : "Mi cuenta no recibe avisos"}</option>
                  <option value="others" disabled={!others.length}>
                    Todos excepto yo ({others.length})
                  </option>
                  {others.map((person) => (
                    <option key={person.id} value={person.id}>
                      {person.label}
                    </option>
                  ))}
                </select>
                <UpDownIcon />
              </span>
            </label>
            <label className={FIELD}>
              <span className={FIELD_LABEL}>
                Título
                <span aria-hidden="true">{title.length}/{TITLE_MAX}</span>
              </span>
              <input
                className={INPUT}
                required
                maxLength={TITLE_MAX}
                value={title}
                onChange={(event) => setTitle(event.target.value)}
              />
            </label>
            <label className={FIELD}>
              <span className={FIELD_LABEL}>
                Mensaje
                <span aria-hidden="true">{body.length}/{BODY_MAX}</span>
              </span>
              <textarea
                className={cn(INPUT, "resize-none leading-[1.4]")}
                required
                rows={4}
                maxLength={BODY_MAX}
                value={body}
                onChange={(event) => setBody(event.target.value)}
              />
            </label>
          </GroupBox>
          <button
            type="submit"
            disabled={!ready}
            className="eb-btn-primary h-[50px] rounded-[25px] px-5 text-[16px] disabled:opacity-60 disabled:saturate-50"
          >
            {running === "announcement" ? "Enviando…" : "Revisar aviso"}
          </button>
          {result?.from === "announcement" && <ResultLine result={result} />}
        </form>
      </EbCard>

      <ActionSheet
        open={confirming}
        message={[
          `${tasks[task][0]}: se ejecutará para todas las cuentas aplicables, respetando sus preferencias.`,
          !task.startsWith("merchant-review") && "Los avisos enviados ahora pueden sustituir los del horario habitual.",
          (task.startsWith("bank-review") || task === "merchant-review") && "Puede generar consumo de IA.",
          task === "merchant-review-reset" &&
            "No usa IA ahora; la siguiente revisión de comercios volverá a analizarlos todos (unos centavos por usuario).",
        ]
          .filter(Boolean)
          .join(" ")}
        actions={[{ label: "Ejecutar ahora", onSelect: () => run({ task }) }]}
        onCancel={() => setConfirming(false)}
      />

      <EbSheet
        open={reviewing}
        onClose={() => setReviewing(false)}
        title="Revisar aviso"
        action={{
          label: "Enviar",
          disabled: !ready,
          onClick: () =>
            run({
              task: "announcement",
              title: title.trim(),
              body: body.trim(),
              recipients: selected.map((person) => person.id),
            }),
        }}
      >
        <FormSection title="Para" variant="mobile">
          <GroupBox variant="mobile">
            <p className="px-4 py-3.5 text-[16px] wrap-anywhere">
              {target === "others"
                ? `Todos excepto tú · ${selected.length} ${selected.length === 1 ? "cuenta" : "cuentas"}`
                : target === currentId
                  ? "Solo tú (prueba)"
                  : selected[0]?.label}
            </p>
          </GroupBox>
        </FormSection>
        <FormSection
          title="Aviso"
          variant="mobile"
          footer="El mismo aviso se envía una sola vez al día por cuenta."
        >
          <GroupBox variant="mobile">
            <div className="flex flex-col gap-1 px-4 py-3.5 wrap-anywhere">
              <p className="text-[16px] font-semibold">{title.trim()}</p>
              <p className="text-eb-text-secondary text-[15px] leading-[1.4] whitespace-pre-wrap">{body.trim()}</p>
            </div>
          </GroupBox>
        </FormSection>
      </EbSheet>
    </div>
  );
}

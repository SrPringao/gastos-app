"use client";

import { useState } from "react";
import { BellIcon, ChevronDownIcon, PlayIcon } from "lucide-react";
import { executeManualAction } from "@/app/(dashboard)/admin/actions";
import { tasks, type ManualAction, type TaskName } from "@/lib/admin-tasks";
import { EbCard } from "@/components/ui/eb/card";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogTitle } from "@/components/ui/dialog";

type Recipient = { id: string; label: string };
const field = "mt-1 block w-full rounded-xl border bg-background px-3 py-2.5 text-base font-normal";

export function AdminTasks({ recipients, currentId }: { recipients: Recipient[]; currentId: string }) {
  const [target, setTarget] = useState(currentId);
  const [title, setTitle] = useState("");
  const [body, setBody] = useState("");
  const [pending, setPending] = useState<ManualAction | null>(null);
  const [busy, setBusy] = useState(false);
  const [status, setStatus] = useState("");
  const others = recipients.filter(person => person.id !== currentId);
  const selected = target === "others" ? others : recipients.filter(person => person.id === target);
  const self = recipients.some(person => person.id === currentId);

  async function confirm(action: ManualAction) {
    if (busy) return;
    setBusy(true);
    setPending(null);
    const name = action.task === "announcement" ? "Aviso" : tasks[action.task][0];
    setStatus(`Ejecutando: ${name}…`);
    try {
      const result = await executeManualAction(action);
      if ("error" in result) {
        setStatus(result.error);
        return;
      }
      const stats = [
        "users" in result && `Usuarios evaluados: ${result.users}`,
        "proposals" in result && `Propuestas nuevas: ${result.proposals}`,
        "notified" in result && `Usuarios notificados: ${result.notified}`,
        "skipped" in result && `Omitidos: ${result.skipped}`,
        "failed" in result && `Fallos: ${result.failed}`,
      ];
      setStatus([name, ...stats.filter(Boolean)].join(" · "));
      if (action.task === "announcement" && target !== currentId) setTarget(currentId);
    } catch {
      setStatus("Se perdió la conexión. Comprueba el resultado antes de repetir la acción.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <EbCard className="overflow-hidden">
      <details className="group">
        <summary className="flex cursor-pointer list-none items-center gap-3 p-5 sm:px-7">
          <BellIcon className="text-primary size-5" />
          <span className="flex-1 font-semibold">Tareas y notificaciones</span>
          <ChevronDownIcon className="size-5 group-open:rotate-180" />
        </summary>
        <div className="grid gap-7 border-t p-5 sm:p-7 lg:grid-cols-2">
          <section>
            <h2 className="font-semibold">Ejecutar ahora</h2>
            <p className="text-muted-foreground mt-1 text-sm">Se aplican a todas las cuentas que cumplan las condiciones de cada tarea.</p>
            <div className="mt-3 divide-y">
              {(Object.keys(tasks) as TaskName[]).map(task => (
                <div key={task} className="flex items-center justify-between gap-3 py-3">
                  <span className="text-sm font-medium">{tasks[task][0]}</span>
                  <Button size="sm" variant="outline" disabled={busy} aria-label={`Ejecutar ${tasks[task][0]}`}
                    onClick={() => setPending({ task })}><PlayIcon /> Ejecutar</Button>
                </div>
              ))}
            </div>
          </section>
          <form className="min-w-0 space-y-4" onSubmit={event => {
            event.preventDefault();
            setPending({ task: "announcement", title: title.trim(), body: body.trim(), recipients: selected.map(p => p.id) });
          }}>
            <div>
              <h2 className="font-semibold">Enviar aviso personalizado</h2>
              <p className="text-muted-foreground mt-1 text-sm">Solo aparecen cuentas suscritas que aceptan avisos de administración.</p>
            </div>
            <label className="block text-sm font-medium">Destinatario
              <select className={field} value={target} onChange={event => setTarget(event.target.value)}>
                <option value={currentId}>{self ? "Solo yo (prueba)" : "Mi cuenta no recibe avisos"}</option>
                <option value="others" disabled={!others.length}>Todos excepto yo ({others.length})</option>
                {others.map(person => <option key={person.id} value={person.id}>{person.label}</option>)}
              </select>
            </label>
            <label className="block text-sm font-medium">Título
              <input className={field} required maxLength={70} value={title} onChange={event => setTitle(event.target.value)} />
            </label>
            <label className="block text-sm font-medium">Mensaje
              <textarea className={field} required rows={3} maxLength={240} value={body} onChange={event => setBody(event.target.value)} />
            </label>
            <Button disabled={busy || !selected.length || !title.trim() || !body.trim()}>Revisar aviso</Button>
          </form>
        </div>
      </details>
      {status && <p role="status" className="bg-primary/5 border-t px-5 py-4 text-sm">{status}</p>}
      <Dialog open={!!pending} onOpenChange={open => { if (!open) setPending(null); }}>
        {pending && <DialogContent className="max-h-[90dvh] overflow-y-auto">
          <DialogTitle>{pending.task === "announcement" ? "Confirmar aviso" : tasks[pending.task][0]}</DialogTitle>
          {pending.task === "announcement" ? <>
            <DialogDescription>
              {target === "others" ? `Todos excepto tú · ${pending.recipients.length} cuentas` : selected[0]?.label}.
              El mismo aviso se envía una vez al día por cuenta.
            </DialogDescription>
            <div className="bg-muted rounded-xl p-4 wrap-anywhere">
              <strong>{pending.title}</strong>
              <p className="mt-1 whitespace-pre-wrap text-sm">{pending.body}</p>
            </div>
          </> : <DialogDescription>
            {tasks[pending.task][1]} Se ejecutará para todas las cuentas aplicables.
            Se respetan las preferencias. Los avisos enviados ahora pueden sustituir los del horario habitual.
            {pending.task.startsWith("bank-review") && " Puede generar consumo de IA."}
          </DialogDescription>}
          <DialogFooter>
            <Button variant="outline" onClick={() => setPending(null)}>Cancelar</Button>
            <Button disabled={busy} onClick={() => confirm(pending)}>
              {pending.task === "announcement" ? "Enviar aviso" : "Ejecutar ahora"}
            </Button>
          </DialogFooter>
        </DialogContent>}
      </Dialog>
    </EbCard>
  );
}

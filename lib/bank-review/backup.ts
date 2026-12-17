import { addDays } from "@/lib/utils/dates";

/**
 * Lee la nota de respaldo del Atajo. Cada aviso es:
 *   | App | [Título] | [Cuerpo] 15 nov 2026, 12:21 pm
 * El cuerpo puede traer saltos de linea; un aviso sin fecha se ignora.
 */

export type BackupEntry = { app: string; title: string; body: string; receivedAt: Date };

const MONTHS = ["ene", "feb", "mar", "abr", "may", "jun", "jul", "ago", "sep", "oct", "nov", "dic"];
// Nada cruza al siguiente aviso (una linea que empieza con "|")
const ANY = String.raw`(?:(?!\n\s*\|)[\s\S])*?`;
const ENTRY = new RegExp(
  String.raw`^[ \t]*\|([^|\n]*)\|\s*\[(${ANY})\]\s*\|\s*\[(${ANY})\][ \t]*` +
    String.raw`(\d{1,2}) (?:de )?([a-z]{3,10})\.? (?:de )?(\d{4}),? (\d{1,2}):(\d{2})(?::\d{2})?(?: ?([ap])\.? ?m\.?)?`,
  "gim"
);

export function parseBackup(text: string): BackupEntry[] {
  const clean = text.replace(/\r\n?/g, "\n").replace(/[   ]/g, " ");
  const entries: BackupEntry[] = [];
  for (const m of clean.matchAll(ENTRY)) {
    const month = MONTHS.indexOf(m[5].slice(0, 3).toLowerCase()) + 1;
    let hour = Number(m[7]);
    if (m[9]) hour = (hour % 12) + (m[9].toLowerCase() === "p" ? 12 : 0);
    const pad = (n: number | string) => String(n).padStart(2, "0");
    const day = `${m[6]}-${pad(month)}-${pad(m[4])}`;
    // Mexico es UTC-6 todo el año
    const receivedAt = new Date(`${day}T${pad(hour)}:${m[8]}:00-06:00`);
    if (month === 0 || Number.isNaN(receivedAt.getTime()) || addDays(day, 0) !== day) continue;
    entries.push({ app: m[1].trim(), title: m[2].trim(), body: m[3].trim(), receivedAt });
  }
  return entries;
}

/** Diferencia aceptada entre la hora de la nota y la del servidor */
const SAME_NOTICE_MS = 30 * 60 * 1000;

const key = (n: { app: string; title: string; body: string }) =>
  [n.app, n.title, n.body].map((v) => v.replace(/\s+/g, " ").trim()).join("\u0000");

/**
 * Avisos de la nota que no estan guardados. Empareja uno a uno: si hubo tres
 * avisos iguales y se guardaron dos, falta uno.
 */
export function missingEntries<T extends BackupEntry>(entries: T[], saved: BackupEntry[]): T[] {
  const free = saved.map((s) => ({ key: key(s), at: s.receivedAt.getTime() }));
  return entries.filter((e) => {
    const k = key(e);
    let best = -1;
    let bestGap = SAME_NOTICE_MS + 1;
    free.forEach((s, i) => {
      const gap = Math.abs(s.at - e.receivedAt.getTime());
      if (s.key === k && gap < bestGap) {
        best = i;
        bestGap = gap;
      }
    });
    if (best === -1) return true;
    free.splice(best, 1);
    return false;
  });
}

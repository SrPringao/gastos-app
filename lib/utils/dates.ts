export const APP_TIMEZONE = "America/Mexico_City";

/**
 * Fecha de calendario YYYY-MM-DD en la zona de la app.
 * toISOString() usa UTC y en Mexico (UTC-6/-5) despues de las 6-7 pm
 * ya es el dia siguiente.
 */
export function todayDateString(timeZone = APP_TIMEZONE): string {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(new Date());
}

/** Fecha (YYYY-MM-DD) y hora (HH:MM) de un instante en la zona de la app */
export function localDateTime(date: Date, timeZone = APP_TIMEZONE): { date: string; time: string } {
  return {
    date: new Intl.DateTimeFormat("en-CA", {
      timeZone,
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
    }).format(date),
    time: new Intl.DateTimeFormat("en-GB", { timeZone, hour: "2-digit", minute: "2-digit" }).format(date),
  };
}

/** Suma dias a una fecha YYYY-MM-DD */
export function addDays(ymd: string, days: number): string {
  return formatYmdUtc(Date.parse(`${ymd}T12:00:00Z`) + days * 24 * 60 * 60 * 1000);
}

function formatYmdUtc(ms: number): string {
  const d = new Date(ms);
  const y = d.getUTCFullYear();
  const m = String(d.getUTCMonth() + 1).padStart(2, "0");
  const day = String(d.getUTCDate()).padStart(2, "0");
  return `${y}-${m}-${day}`;
}

/**
 * Lunes de la semana calendario actual (lun-dom) en la zona de la app.
 * Si hoy es domingo, el lunes es el de esa misma semana, no el siguiente.
 */
export function mondayOfCurrentWeekDateString(timeZone = APP_TIMEZONE): string {
  const today = todayDateString(timeZone);
  const [year, month, day] = today.split("-").map(Number);
  const noonUtc = Date.UTC(year, month - 1, day, 12);
  const weekday = new Date(noonUtc).getUTCDay();
  const daysFromMonday = weekday === 0 ? 6 : weekday - 1;
  return formatYmdUtc(noonUtc - daysFromMonday * 24 * 60 * 60 * 1000);
}

/**
 * Parsea fechas de la DB sin conversion de zona horaria.
 * Los Date con UTC midnight (ej. "2026-03-01T00:00:00.000Z") se muestran
 * un dia antes en zonas negativas; usamos partes UTC para el calendario.
 */
function parseDbDate(date: Date | string): Date {
  if (date instanceof Date) {
    const y = date.getUTCFullYear();
    const m = date.getUTCMonth();
    const d = date.getUTCDate();
    return new Date(y, m, d);
  }
  const str = String(date).trim();
  const datePart = str.split("T")[0]?.split(" ")[0] ?? str.slice(0, 10);
  const [year, month, day] = datePart.split("-").map(Number);
  if (isNaN(year) || isNaN(month) || isNaN(day)) {
    return new Date(date);
  }
  return new Date(year, month - 1, day);
}

/**
 * Formato para mostrar: "1 mar 2026"
 */
export function formatDate(date: Date | string): string {
  const d = parseDbDate(date);
  return d.toLocaleDateString("es-MX", {
    day: "numeric",
    month: "short",
    year: "numeric",
  });
}

/**
 * Convierte fecha de DB a YYYY-MM-DD para input type="date"
 */
export function dbDateToInputValue(date: Date | string): string {
  const d = parseDbDate(date);
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return `${y}-${m}-${day}`;
}

export function formatCurrency(cents: number): string {
  return new Intl.NumberFormat("es-MX", {
    style: "currency",
    currency: "MXN",
    minimumFractionDigits: 2,
  }).format(cents / 100);
}

function ymdAtNoonUtc(ymd: string): Date {
  const [y, m, d] = ymd.split("-").map(Number);
  return new Date(Date.UTC(y, m - 1, d, 12));
}

/** "viernes 2 de octubre" (sin coma), para encabezados en mayusculas por CSS */
export function formatLongDay(ymd: string): string {
  return ymdAtNoonUtc(ymd)
    .toLocaleDateString("es-MX", {
      weekday: "long",
      day: "numeric",
      month: "long",
      timeZone: "UTC",
    })
    .replace(",", "");
}

/** "viernes 2 oct" (fecha corta del header movil) */
export function formatShortWeekday(ymd: string): string {
  const weekday = ymdAtNoonUtc(ymd).toLocaleDateString("es-MX", {
    weekday: "long",
    timeZone: "UTC",
  });
  return `${weekday} ${formatDayMonth(ymd)}`;
}

/** "1 oct" */
export function formatDayMonth(ymd: string): string {
  return ymdAtNoonUtc(ymd)
    .toLocaleDateString("es-MX", { day: "numeric", month: "short", timeZone: "UTC" })
    .replace(".", "");
}

/** "Octubre" */
export function monthName(monthKey: string): string {
  const [y, m] = monthKey.split("-").map(Number);
  return capitalizeEs(
    new Date(Date.UTC(y, m - 1, 15)).toLocaleDateString("es-MX", { month: "long", timeZone: "UTC" })
  );
}

function capitalizeEs(value: string): string {
  return value.charAt(0).toLocaleUpperCase("es-MX") + value.slice(1);
}

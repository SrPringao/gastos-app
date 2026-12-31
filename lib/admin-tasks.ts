export const tasks = {
  "bank-review-day": ["Revisión diurna con IA", "Procesa movimientos pendientes. Solo avisa a quien activó los avisos diurnos."],
  "bank-review": ["Cierre nocturno con IA", "Procesa movimientos y avisa de propuestas pendientes. Antes de las 10 h corresponde al día anterior."],
  "card-payments": ["Pagos de tarjetas", "Agrupa vencimientos de hoy, mañana y dentro de tres días."],
  "daily-summary": ["Resumen diario", "Envía el total registrado hasta este momento a quienes tengan gastos hoy."],
  "review-reminder-morning": ["Recordatorio de la mañana", "Recuerda los gastos pendientes de aprobación."],
  "review-reminder-evening": ["Recordatorio de la tarde", "Envía el segundo recordatorio de gastos por aprobar."],
  "merchant-review-reset": ["Volver a analizar comercios", "Marca todos los comercios como no revisados. La IA los analiza de nuevo en las siguientes revisiones de comercios y sugiere categorías nuevas también para los que ya tenían una. Respeta lo que cada usuario ya decidió. Úsala una sola vez."],
  "merchant-review": ["Revisión de comercios con IA", "Limpia nombres, asigna categorías que ya existen y detecta suscripciones de comercios nuevos. No envía avisos."],
} as const;

export type TaskName = keyof typeof tasks;
export type ManualAction =
  | { task: TaskName }
  | { task: "announcement"; title: string; body: string; recipients: string[] };

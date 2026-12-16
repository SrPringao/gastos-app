/**
 * Filtro de entrada: lo que no puede ser una compra no se guarda ni se manda
 * a la IA (codigos de autorizacion, chats, promociones sin monto, vacios).
 */

const AMOUNT =
  /[$€£]\s?\d|\b(?:mxn|mxp|usd|eur|gbp)\s?\$?\s?\d|\d\s?(?:mxn|usd|eur|gbp|pesos|d[oó]lares|euros)\b|\d[.,]\d{2}(?!\d)/i;

const SECRET_NOUN = /\b(?:c[oó]digo|token|clave|contraseña|nip|otp|code|passcode)\b/i;
const SECRET_HINT =
  /no (?:lo |la )?compart|no (?:se )?(?:lo|la) (?:des|compartas)|para (?:autorizar|confirmar|verificar|acceder|ingresar)|do not share|don't share/i;

export type NotificationInput = { app: string; title: string; body: string };

export function rejectReason(n: NotificationInput): "empty" | "secret" | "no_amount" | null {
  const text = `${n.title}\n${n.body}`.trim();
  if (!text) return "empty";
  if (SECRET_NOUN.test(text) && SECRET_HINT.test(text)) return "secret";
  if (!AMOUNT.test(text)) return "no_amount";
  return null;
}

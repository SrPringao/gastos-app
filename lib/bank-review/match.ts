import { normalizeCardName } from "@/lib/utils/card-name";

/** Reglas puras (sin DB ni IA): que tarjeta es y si el cargo ya se conoce */

export type AccountMatch = "exact" | "likely" | "unknown";

export type ReviewAccount = {
  id: number;
  name: string;
  type: "credit" | "debit" | "cash";
  bankName: string | null;
  cardEndings: string[];
};

export type Candidate = {
  notificationId: number;
  channel: "bank" | "wallet";
  /** Centavos MXN; null si llego en otra moneda */
  amount: number | null;
  foreignAmount: string | null;
  merchant: string | null;
  date: string;
  time: string | null;
  receivedAt: Date;
  app: string;
  title: string;
  body: string;
  bank: string | null;
  cardEnding: string | null;
  cardKind: "credit" | "debit" | null;
  /** Sugerencias de la IA */
  suggestedAccountId: number | null;
  category: string | null;
};

// ---------------------------------------------------------------------------
// Tarjeta
// ---------------------------------------------------------------------------

/** Palabras que no identifican a un banco */
const GENERIC = new Set([
  "credito", "debito", "tarjeta", "cuenta", "banco", "bank", "card", "visa", "mastercard",
  "mexico", "digital", "fisica", "nomina", "ahorro", "app", "de", "la", "el", "mi", "wallet", "cartera",
]);

function tokens(value: string): string[] {
  return value
    .normalize("NFD")
    .replace(/\p{Diacritic}/gu, "")
    .toLowerCase()
    .split(/[^a-z0-9]+/)
    .filter((t) => t.length >= 2 && !GENERIC.has(t));
}

/** "Nu" con "Nubank", "Open Cinépolis" con "Openbank", "BBVA Azul" con "BBVA México" */
export function sameBank(source: string, label: string): boolean {
  const a = tokens(source);
  const b = tokens(label);
  return a.some((x) => b.some((y) => x === y || x.startsWith(y) || y.startsWith(x)));
}

/** Clave de lo aprendido: como se identifica esta tarjeta cuando no llegan los 4 digitos */
export function hintKey(bank: string | null, kind: string | null): string {
  return `${tokens(bank ?? "").join(" ")}|${kind ?? ""}`;
}

export type AccountResolution = {
  accountId: number | null;
  match: AccountMatch;
  /** Cuentas del mismo banco: el cargo podria estar registrado en cualquiera */
  bankAccountIds: number[];
};

export function resolveAccount(
  c: Pick<Candidate, "channel" | "app" | "title" | "bank" | "cardEnding" | "cardKind" | "suggestedAccountId">,
  accounts: ReviewAccount[],
  /** Nombre de Wallet normalizado -> cuenta */
  walletNames: Map<string, number>,
  /** hintKey -> ultima cuenta que el usuario aprobo */
  learned: Map<string, number>
): AccountResolution {
  const cards = accounts.filter((a) => a.type !== "cash");
  const source = c.bank ?? (c.channel === "wallet" ? c.title : c.app);
  const ofBank = cards.filter((a) => sameBank(source, a.bankName || a.name));
  const bankAccountIds = ofBank.map((a) => a.id);
  const done = (accountId: number | null, match: AccountMatch) => ({ accountId, match, bankAccountIds });

  if (c.cardEnding) {
    const owners = cards.filter((a) => a.cardEndings.includes(c.cardEnding!));
    const narrowed = owners.length > 1 ? owners.filter((a) => bankAccountIds.includes(a.id)) : owners;
    if (narrowed.length === 1) return done(narrowed[0].id, "exact");
  }

  if (c.channel === "wallet") {
    const mapped = walletNames.get(normalizeCardName(c.title));
    if (mapped !== undefined && cards.some((a) => a.id === mapped)) return done(mapped, "exact");
  }

  const ofKind = c.cardKind ? ofBank.filter((a) => a.type === c.cardKind) : ofBank;
  let options = ofKind.length > 0 ? ofKind : ofBank;
  if (c.cardEnding) {
    // Terminacion que nadie ha registrado: primero las tarjetas sin terminaciones
    const blank = options.filter((a) => a.cardEndings.length === 0);
    if (blank.length > 0) options = blank;
  } else if (ofKind.length === 1) {
    return done(ofKind[0].id, "exact");
  }
  if (options.length === 1) return done(options[0].id, "likely");

  const remembered = learned.get(hintKey(source, c.cardKind));
  if (!c.cardEnding && remembered !== undefined && cards.some((a) => a.id === remembered)) {
    return done(remembered, "likely");
  }

  const suggested = (options.length > 0 ? options : cards).find((a) => a.id === c.suggestedAccountId);
  if (suggested) return done(suggested.id, "likely");
  if (options.length > 0) return done(options[0].id, "likely");
  return done(null, "unknown");
}

// ---------------------------------------------------------------------------
// Cargos ya conocidos
// ---------------------------------------------------------------------------

/**
 * Un cargo real: un gasto de la app o una propuesta (tambien las rechazadas).
 * Acepta a lo mucho una notificacion del banco y una de Wallet. Por eso tres
 * compras iguales cuentan como tres, y la copia tardia de Wallet no cuenta
 * como compra nueva.
 */
export type KnownCharge = {
  expenseId: number | null;
  proposalId: number | null;
  /** Montos validos en centavos: el actual y el original si se edito */
  amounts: number[];
  /** null = sin asignar */
  accountId: number | null;
  date: string;
  merchant: string | null;
  seenAt: Date;
  hasBank: boolean;
  hasWallet: boolean;
};

/** Cuanto puede tardar Wallet en avisar de una compra */
export const WALLET_DELAY_DAYS = 15;
const FOREIGN_WINDOW_MS = 15 * 60 * 1000;
/** Con un dia de diferencia solo es el mismo cargo si se vieron casi juntos (medianoche) */
const OVERNIGHT_WINDOW_MS = 14 * 60 * 60 * 1000;
const RESEND_WINDOW_MS = 3 * 60 * 1000;

export function dayDiff(a: string, b: string): number {
  return Math.round((Date.parse(a) - Date.parse(b)) / 86_400_000);
}

function similarMerchant(a: string | null, b: string | null): boolean {
  if (!a || !b) return false;
  const words = tokens(b).filter((t) => t.length >= 4);
  return tokens(a).some((t) => t.length >= 4 && words.includes(t));
}

/** Menor = mejor; null = no es el mismo cargo */
function matchCost(c: Candidate, account: AccountResolution, k: KnownCharge): number | null {
  const days = dayDiff(c.date, k.date);

  if (c.amount === null) {
    // Otra moneda: no se puede comparar el monto, se usa banco y momento
    if (Math.abs(c.receivedAt.getTime() - k.seenAt.getTime()) > FOREIGN_WINDOW_MS) return null;
    return k.accountId !== null && account.bankAccountIds.includes(k.accountId) ? 0 : null;
  }

  if (!k.amounts.includes(c.amount)) return null;
  const gapMs = Math.abs(c.receivedAt.getTime() - k.seenAt.getTime());
  const nearby = days === 0 || (Math.abs(days) === 1 && gapMs <= OVERNIGHT_WINDOW_MS);
  const lateWallet = c.channel === "wallet" && days > 0 && days <= WALLET_DELAY_DAYS;
  // Wallet aviso primero y el banco despues, con la fecha real de la compra
  const lateBank = c.channel === "bank" && k.hasWallet && !k.hasBank && days < 0 && -days <= WALLET_DELAY_DAYS;
  if (!nearby && !lateWallet && !lateBank) return null;

  let tier: number;
  if (account.accountId !== null && k.accountId === account.accountId) tier = 0;
  else if (k.accountId !== null && account.bankAccountIds.includes(k.accountId)) tier = 1;
  else if (k.accountId === null) tier = 2;
  else if (account.accountId === null) tier = 3;
  // Registrado en otra tarjeta por error, pero es el mismo comercio
  else if (nearby && similarMerchant(c.merchant, k.merchant)) tier = 4;
  else return null;
  return tier * 100 + Math.abs(days);
}

export type NewProposal = {
  candidate: Candidate;
  account: AccountResolution;
  possibleRepeat: boolean;
  charge: KnownCharge;
};

export type Outcome =
  | { notificationId: number; channel: Candidate["channel"]; known: KnownCharge }
  | { notificationId: number; channel: Candidate["channel"]; proposal: NewProposal };

export function reconcile(
  candidates: Candidate[],
  known: KnownCharge[],
  resolve: (c: Candidate) => AccountResolution
): Outcome[] {
  const charges = known.map((k) => ({ ...k }));
  const origin = new Map(charges.map((copy, i) => [copy, known[i]]));
  const proposals = new Map<KnownCharge, NewProposal>();
  const seen: Candidate[] = [];
  const outcomes: Outcome[] = [];

  // Primero el banco (trae comercio y fecha), luego Wallet
  const ordered = [...candidates].sort(
    (a, b) =>
      Number(a.channel === "wallet") - Number(b.channel === "wallet") ||
      a.receivedAt.getTime() - b.receivedAt.getTime() ||
      a.notificationId - b.notificationId
  );

  for (const c of ordered) {
    const account = resolve(c);
    const slot = c.channel === "bank" ? "hasBank" : "hasWallet";
    let best: { charge: KnownCharge; cost: number } | null = null;
    let sameButTaken = false;
    for (const k of charges) {
      const cost = matchCost(c, account, k);
      if (cost === null) continue;
      if (k[slot]) sameButTaken = true;
      else if (!best || cost < best.cost) best = { charge: k, cost };
    }

    const base = { notificationId: c.notificationId, channel: c.channel };
    if (best) {
      best.charge[slot] = true;
      const proposal = proposals.get(best.charge);
      outcomes.push(proposal ? { ...base, proposal } : { ...base, known: origin.get(best.charge)! });
      seen.push(c);
      continue;
    }

    const resent = seen.some(
      (s) =>
        s.app === c.app &&
        s.title === c.title &&
        s.body === c.body &&
        Math.abs(s.receivedAt.getTime() - c.receivedAt.getTime()) <= RESEND_WINDOW_MS
    );
    const charge: KnownCharge = {
      expenseId: null,
      proposalId: null,
      amounts: c.amount === null ? [] : [c.amount],
      accountId: account.accountId,
      date: c.date,
      merchant: c.merchant,
      seenAt: c.receivedAt,
      hasBank: c.channel === "bank",
      hasWallet: c.channel === "wallet",
    };
    const proposal: NewProposal = {
      candidate: c,
      account,
      possibleRepeat: resent || (c.channel === "wallet" && sameButTaken),
      charge,
    };
    charges.push(charge);
    proposals.set(charge, proposal);
    outcomes.push({ ...base, proposal });
    seen.push(c);
  }
  return outcomes;
}

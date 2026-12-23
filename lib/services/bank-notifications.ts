import { and, asc, desc, eq, gte, inArray, isNotNull, isNull, lt, ne, sql } from "drizzle-orm";
import { db, withDbRetry } from "@/lib/db";
import {
  accounts,
  bankNotifications,
  cardNameMappings,
  categories,
  expenseProposals,
  expenses,
  type BankNotification,
} from "@/lib/db/schema";
import {
  categoryKey,
  findCategory,
  MAIN_CATEGORIES,
  suggestableCategory,
} from "@/lib/category-catalog";
import { missingEntries, parseBackup } from "@/lib/bank-review/backup";
import { rejectReason } from "@/lib/bank-review/filter";
import {
  extractWithClaude,
  UnusableResponseError,
  verifyPurchase,
  type Extractor,
} from "@/lib/bank-review/extract";
import {
  dayDiff,
  hintKey,
  reconcile,
  resolveAccount,
  WALLET_DELAY_DAYS,
  type Candidate,
  type KnownCharge,
  type NewProposal,
} from "@/lib/bank-review/match";
import { getUserPreferences } from "./preferences";
import { countPendingProposals } from "./expense-proposals";
import { sendScheduledPush } from "@/lib/services/push-notifications";
import { addDays, localDateTime, todayDateString } from "@/lib/utils/dates";

/** Notificaciones por llamada a la IA */
const CHUNK = 60;
/** Tope por usuario y corrida: acota el costo si un atajo se vuelve loco */
const MAX_PER_RUN = 600;
const MAX_PENDING = 2000;
const MAX_ATTEMPTS = 3;
const RETENTION_DAYS = 45;
const PARALLEL_USERS = 4;

// ---------------------------------------------------------------------------
// Entrada (Atajo)
// ---------------------------------------------------------------------------

export type SaveNotificationResult =
  | { stored: true }
  | { stored: false; reason: "empty" | "secret" | "no_amount" | "limit" };

function cleanNotification(input: { app: string; title: string; body: string }) {
  return {
    app: input.app.trim().slice(0, 80),
    title: input.title.trim().slice(0, 200),
    body: input.body.trim().slice(0, 600),
  };
}

export async function saveBankNotification(
  userId: string,
  input: { app: string; title: string; body: string }
): Promise<SaveNotificationResult> {
  const n = cleanNotification(input);
  const reason = rejectReason(n);
  if (reason) return { stored: false, reason };

  const receivedAt = new Date();
  // Reservar el ID antes de escribir permite repetir el INSERT aunque el
  // primer intento siga en curso. PostgreSQL resuelve la carrera por clave primaria.
  const [{ id, pending }] = await withDbRetry(() =>
    db
      .select({
        id: sql<number>`nextval(pg_get_serial_sequence('bank_notifications', 'id'))::int`,
        pending: sql<number>`count(*)::int`,
      })
      .from(bankNotifications)
      .where(and(eq(bankNotifications.userId, userId), eq(bankNotifications.status, "pending")))
  );
  if (pending >= MAX_PENDING) return { stored: false, reason: "limit" };

  await withDbRetry(() =>
    db
      .insert(bankNotifications)
      .values({ id, userId, ...n, receivedAt })
      .onConflictDoNothing({ target: bankNotifications.id })
  );
  return { stored: true };
}

/** Cubre la noche anterior por si ese respaldo tampoco salio */
const BACKUP_WINDOW_MS = 48 * 60 * 60 * 1000;

/**
 * Respaldo: recibe la nota completa y guarda solo los avisos recientes que no
 * llegaron (por ejemplo, porque el Atajo se quedo sin internet).
 */
export async function saveBackup(
  userId: string,
  text: string
): Promise<{ found: number; added: number }> {
  const now = Date.now();
  const recent = parseBackup(text).filter((e) => {
    const age = now - e.receivedAt.getTime();
    return age <= BACKUP_WINDOW_MS && age >= -5 * 60 * 1000;
  });
  const useful = recent
    .map((e) => ({ ...cleanNotification(e), receivedAt: e.receivedAt }))
    .filter((e) => rejectReason(e) === null);
  if (useful.length === 0) return { found: recent.length, added: 0 };

  const added = await db.transaction(async (tx) => {
    // El mismo candado de la revision: ni dos respaldos ni una revision a la vez
    await tx.execute(sql`SELECT pg_advisory_xact_lock(hashtext(${`bank-review:${userId}`}))`);
    const saved = await tx
      .select({
        app: bankNotifications.app,
        title: bankNotifications.title,
        body: bankNotifications.body,
        receivedAt: bankNotifications.receivedAt,
      })
      .from(bankNotifications)
      .where(
        and(
          eq(bankNotifications.userId, userId),
          gte(bankNotifications.receivedAt, new Date(now - BACKUP_WINDOW_MS - 60 * 60 * 1000))
        )
      );
    const missing = missingEntries(useful, saved).slice(0, MAX_PER_RUN);
    if (missing.length > 0) {
      await tx.insert(bankNotifications).values(missing.map((m) => ({ userId, ...m })));
    }
    return missing.length;
  });
  return { found: recent.length, added };
}

// ---------------------------------------------------------------------------
// Revision nocturna
// ---------------------------------------------------------------------------

async function loadAccounts(userId: string) {
  const rows = await db
    .select()
    .from(accounts)
    .where(and(eq(accounts.userId, userId), isNull(accounts.archivedAt)));
  return rows.filter((a) => !a.isPlaceholder);
}

function toCandidate(n: BankNotification, p: NonNullable<ReturnType<typeof verifyPurchase>>): Candidate {
  const received = localDateTime(n.receivedAt);
  // La fecha del texto solo se acepta si cuadra con cuando llego el aviso
  const age = p.date ? dayDiff(received.date, p.date) : null;
  const validDate = age !== null && age >= -1 && age <= WALLET_DELAY_DAYS;
  const isWallet = /^(apple )?(wallet|cartera)$/i.test(n.app) || p.channel === "wallet";
  const isMxn = p.currency === "MXN" || p.currency === "MXP";
  return {
    notificationId: n.id,
    channel: isWallet ? "wallet" : "bank",
    amount: isMxn ? Math.round(p.amount * 100) : null,
    foreignAmount: isMxn ? null : `${p.currency.slice(0, 3)} ${p.amount.toFixed(2)}`,
    merchant: p.merchant,
    date: validDate ? p.date! : received.date,
    time: p.time ?? (isWallet ? null : received.time),
    receivedAt: n.receivedAt,
    app: n.app,
    title: n.title,
    body: n.body,
    bank: p.bank,
    cardEnding: p.cardEnding,
    cardKind: p.cardKind === "unknown" ? null : p.cardKind,
    suggestedAccountId: p.accountId,
    category: p.category,
  };
}

/** Lee las notificaciones con la IA. `unread` son las que hay que reintentar */
async function readNotifications(
  rows: BankNotification[],
  userAccounts: Awaited<ReturnType<typeof loadAccounts>>,
  userCategories: { name: string }[],
  extract: Extractor
) {
  const candidates: Candidate[] = [];
  const others: number[] = [];
  const unread: number[] = [];

  for (let i = 0; i < rows.length; i += CHUNK) {
    const chunk = rows.slice(i, i + CHUNK);
    let result;
    try {
      result = await extract({
        accounts: userAccounts
          .filter((a) => a.type !== "cash")
          .map((a) => ({ id: a.id, name: a.name, type: a.type, bank: a.bankName, endings: a.cardEndings })),
        categories: userCategories.map((c) => c.name),
        newCategories: MAIN_CATEGORIES.filter((name) => !findCategory(userCategories, name)),
        notifications: chunk.map((n) => {
          const r = localDateTime(n.receivedAt);
          return { id: n.id, app: n.app, title: n.title, body: n.body, received: `${r.date} ${r.time}` };
        }),
      });
    } catch (error) {
      if (!(error instanceof UnusableResponseError)) throw error;
      console.error("[bank-review] lote sin leer:", error.message);
      unread.push(...chunk.map((n) => n.id));
      continue;
    }

    const purchases = new Map(result.purchases.map((p) => [p.id, p]));
    const dismissed = new Set(result.others);
    for (const n of chunk) {
      const raw = purchases.get(n.id);
      const purchase = raw ? verifyPurchase(raw, `${n.title}\n${n.body}`) : null;
      if (purchase) candidates.push(toCandidate(n, purchase));
      else if (!raw && dismissed.has(n.id)) others.push(n.id);
      else unread.push(n.id);
    }
  }
  return { candidates, others, unread };
}

export type ReviewReminder = "morning" | "evening";

/** Mismo tag en los tres avisos: el nuevo reemplaza al anterior, no se acumulan */
function notifyPendingReview(userId: string, count: number, moment: "ready" | ReviewReminder, day = todayDateString(), event = `review-${moment}`) {
  const expenses = count === 1 ? "1 gasto" : `${count} gastos`;
  const text = {
    ready: {
      title: "Tu revisión de gastos está lista",
      body: `Tienes ${expenses} por aprobar. Revísalos en "Por revisar".`,
    },
    morning: {
      title: `Tienes ${expenses} por autorizar`,
      body: `Recuerda aprobarlos o rechazarlos en "Por revisar".`,
    },
    evening: {
      title: count === 1 ? "Aún tienes 1 gasto pendiente" : `Aún tienes ${count} gastos pendientes`,
      body: "Revísalos antes de que termine el día. Toca para verlos.",
    },
  }[moment];
  return sendScheduledPush({ userId, ...text, url: "/por-revisar", tag: "bank-review" }, event, day);
}

/** Recordatorio a quien todavia tiene cargos sin revisar */
export async function remindPendingReviews(
  moment: ReviewReminder
): Promise<{ users: number; notified: number }> {
  const rows = await db
    .select({ userId: expenseProposals.userId, count: sql<number>`COUNT(*)::int` })
    .from(expenseProposals)
    .where(eq(expenseProposals.status, "pending"))
    .groupBy(expenseProposals.userId);
  let notified = 0;
  for (const { userId, count } of rows) {
    try {
      if (!(await getUserPreferences(userId)).notifications.pendingReviews) continue;
      const result = await notifyPendingReview(userId, count, moment);
      if (result.sent > 0) notified += 1;
    } catch (error) {
      console.error("[bank-review] recordatorio:", error);
    }
  }
  return { users: rows.length, notified };
}

export async function reviewUser(
  userId: string,
  options: { cutoff: Date; reviewDate: string; extract?: Extractor }
): Promise<{ proposals: number }> {
  const rows = await db
    .select()
    .from(bankNotifications)
    .where(
      and(
        eq(bankNotifications.userId, userId),
        eq(bankNotifications.status, "pending"),
        lt(bankNotifications.receivedAt, options.cutoff)
      )
    )
    .orderBy(asc(bankNotifications.receivedAt), asc(bankNotifications.id))
    .limit(MAX_PER_RUN);
  if (rows.length === 0) return { proposals: 0 };

  const userAccounts = await loadAccounts(userId);
  const userCategories = await db
    .select({ name: categories.name })
    .from(categories)
    .where(eq(categories.userId, userId))
    .orderBy(asc(categories.name));
  const read = await readNotifications(
    rows,
    userAccounts,
    userCategories,
    options.extract ?? extractWithClaude
  );

  // Todo el guardado va junto. Dentro se usa solo `tx`: el pool es de 1 conexion.
  const created = await db.transaction(async (tx) => {
    // Dos corridas a la vez (Vercel puede repetir un cron) no duplican propuestas
    await tx.execute(sql`SELECT pg_advisory_xact_lock(hashtext(${`bank-review:${userId}`}))`);
    const still = new Set(
      (
        await tx
          .select({ id: bankNotifications.id })
          .from(bankNotifications)
          .where(
            and(
              inArray(bankNotifications.id, rows.map((r) => r.id)),
              eq(bankNotifications.status, "pending")
            )
          )
      ).map((r) => r.id)
    );
    const candidates = read.candidates.filter((c) => still.has(c.notificationId));
    const others = read.others.filter((id) => still.has(id));
    const unread = read.unread.filter((id) => still.has(id));

    if (others.length > 0) {
      // No son compras: no se conserva su texto
      await tx.delete(bankNotifications).where(inArray(bankNotifications.id, others));
    }
    if (unread.length > 0) {
      await tx
        .update(bankNotifications)
        .set({
          attempts: sql`${bankNotifications.attempts} + 1`,
          status: sql`CASE WHEN ${bankNotifications.attempts} + 1 >= ${MAX_ATTEMPTS} THEN 'failed' ELSE 'pending' END`,
        })
        .where(inArray(bankNotifications.id, unread));
    }
    if (candidates.length === 0) return 0;

    const days = candidates.map((c) => c.date).sort();
    const from = addDays(days[0], -(WALLET_DELAY_DAYS + 1));

    const proposalRows = await tx
      .select()
      .from(expenseProposals)
      .where(and(eq(expenseProposals.userId, userId), gte(expenseProposals.date, from)));
    const expenseRows = await tx
      .select({
        id: expenses.id,
        amount: expenses.amount,
        originalAmount: expenses.originalAmount,
        accountId: expenses.accountId,
        isPlaceholder: accounts.isPlaceholder,
        date: expenses.date,
        description: expenses.description,
        createdAt: expenses.createdAt,
      })
      .from(expenses)
      .innerJoin(accounts, eq(accounts.id, expenses.accountId))
      .where(and(eq(expenses.userId, userId), gte(expenses.date, new Date(from))));
    const links = await tx
      .select({
        expenseId: bankNotifications.expenseId,
        proposalId: bankNotifications.proposalId,
        channel: bankNotifications.channel,
        receivedAt: bankNotifications.receivedAt,
      })
      .from(bankNotifications)
      .where(and(eq(bankNotifications.userId, userId), isNotNull(bankNotifications.channel)));
    const mappings = await tx
      .select({ name: cardNameMappings.normalizedName, accountId: cardNameMappings.accountId })
      .from(cardNameMappings)
      .where(eq(cardNameMappings.userId, userId));
    const approved = await tx
      .select({
        bank: expenseProposals.bank,
        cardKind: expenseProposals.cardKind,
        accountId: expenseProposals.accountId,
      })
      .from(expenseProposals)
      .where(
        and(
          eq(expenseProposals.userId, userId),
          eq(expenseProposals.status, "approved"),
          isNull(expenseProposals.cardEnding),
          isNotNull(expenseProposals.accountId)
        )
      )
      .orderBy(asc(expenseProposals.resolvedAt));

    // Lo que el usuario ya eligio para ese comercio gana a lo que diga la IA
    const categorized = await tx
      .select({ description: expenses.description, category: categories.name })
      .from(expenses)
      .innerJoin(categories, eq(categories.id, expenses.categoryId))
      .where(and(eq(expenses.userId, userId), isNotNull(expenses.description)))
      .orderBy(desc(expenses.createdAt))
      .limit(1000);
    const usualCategory = new Map<string, string>();
    for (const e of categorized) {
      const key = categoryKey(e.description!);
      if (!usualCategory.has(key)) usualCategory.set(key, e.category);
    }

    const fromProposal = new Set(proposalRows.map((p) => p.expenseId).filter((id) => id !== null));
    const known: KnownCharge[] = [
      ...proposalRows.map((p) => {
        const own = links.filter((l) => l.proposalId === p.id);
        return {
          expenseId: null,
          proposalId: p.id,
          amounts: p.amount === null ? [] : [p.amount],
          accountId: p.accountId,
          date: p.date,
          merchant: p.merchant,
          seenAt: own[0]?.receivedAt ?? p.createdAt,
          hasBank: own.some((l) => l.channel === "bank"),
          hasWallet: own.some((l) => l.channel === "wallet"),
        };
      }),
      ...expenseRows
        .filter((e) => !fromProposal.has(e.id))
        .map((e) => {
          const own = links.filter((l) => l.expenseId === e.id);
          return {
            expenseId: e.id,
            proposalId: null,
            amounts: e.originalAmount === null ? [e.amount] : [e.amount, e.originalAmount],
            accountId: e.isPlaceholder ? null : e.accountId,
            date: e.date.toISOString().slice(0, 10),
            merchant: e.description,
            seenAt: e.createdAt,
            hasBank: own.some((l) => l.channel === "bank"),
            hasWallet: own.some((l) => l.channel === "wallet"),
          };
        }),
    ];

    const walletNames = new Map(mappings.map((m) => [m.name, m.accountId]));
    const learned = new Map(approved.map((p) => [hintKey(p.bank, p.cardKind), p.accountId!]));
    const outcomes = reconcile(candidates, known, (c) =>
      resolveAccount(c, userAccounts, walletNames, learned)
    );

    const ids = new Map<NewProposal, number>();
    for (const o of outcomes) {
      let link: { expenseId: number | null; proposalId: number | null };
      if ("proposal" in o) {
        let id = ids.get(o.proposal);
        if (id === undefined) {
          const { candidate: c, account, possibleRepeat } = o.proposal;
          const bank = c.bank ?? (c.channel === "wallet" ? c.title : c.app);
          const [row] = await tx
            .insert(expenseProposals)
            .values({
              userId,
              reviewDate: options.reviewDate,
              amount: c.amount,
              foreignAmount: c.foreignAmount,
              merchant: c.merchant ?? (bank ? `Compra con ${bank}` : "Compra sin comercio"),
              date: c.date,
              time: c.time,
              accountId: account.accountId,
              accountMatch: account.match,
              bank,
              cardEnding: c.cardEnding,
              cardKind: c.cardKind,
              category:
                (c.merchant && usualCategory.get(categoryKey(c.merchant))) ||
                suggestableCategory(c.category, userCategories),
              possibleRepeat,
            })
            .returning({ id: expenseProposals.id });
          id = row.id;
          ids.set(o.proposal, id);
        }
        link = { expenseId: null, proposalId: id };
      } else {
        link = { expenseId: o.known.expenseId, proposalId: o.known.proposalId };
      }
      await tx
        .update(bankNotifications)
        .set({ status: "processed", channel: o.channel, ...link })
        .where(eq(bankNotifications.id, o.notificationId));
    }
    return ids.size;
  });

  return { proposals: created };
}

export function reviewDateFor(now: Date): string {
  const local = localDateTime(now);
  return local.time < "10:00" ? addDays(local.date, -1) : local.date;
}

// Incluye propuestas diurnas aún pendientes aunque al cierre no lleguen más avisos.
async function notifyClosingReviews(reviewDate: string) {
  const rows = await db
    .select({ userId: expenseProposals.userId, count: sql<number>`count(*)::int` })
    .from(expenseProposals)
    .where(eq(expenseProposals.status, "pending"))
    .groupBy(expenseProposals.userId)
    .having(sql`bool_or(${expenseProposals.reviewDate} = ${reviewDate})`);
  for (const { userId, count } of rows) {
    try {
      if (!(await getUserPreferences(userId)).notifications.closingReview) continue;
      await notifyPendingReview(userId, count, "ready", reviewDate);
    } catch (error) {
      console.error("[bank-review] push:", error);
    }
  }
}

export async function runBankReview(
  options: { extract?: Extractor; daytime?: boolean } = {}
): Promise<{ users: number; proposals: number; failed: number }> {
  const cutoff = new Date();
  const local = localDateTime(cutoff);
  const reviewDate = options.daytime ? local.date : reviewDateFor(cutoff);
  if (reviewDate !== local.date) {
    // Si el cierre llega después de medianoche, deja los avisos nuevos para hoy.
    const [hours, minutes] = local.time.split(":").map(Number);
    cutoff.setUTCSeconds(0, 0);
    cutoff.setUTCMinutes(cutoff.getUTCMinutes() - hours * 60 - minutes);
  }

  const pendingUsers = await db
    .selectDistinct({ userId: bankNotifications.userId })
    .from(bankNotifications)
    .where(and(eq(bankNotifications.status, "pending"), lt(bankNotifications.receivedAt, cutoff)));

  let proposals = 0;
  let failed = 0;
  for (let i = 0; i < pendingUsers.length; i += PARALLEL_USERS) {
    const results = await Promise.allSettled(
      pendingUsers
        .slice(i, i + PARALLEL_USERS)
        .map(async ({ userId }) => {
          const result = await reviewUser(userId, { cutoff, reviewDate, extract: options.extract });
          if (options.daytime && result.proposals > 0) {
            try {
              if ((await getUserPreferences(userId)).notifications.daytimeReview) {
                const count = await countPendingProposals(userId);
                const slot = Math.floor(Number(local.time.slice(0, 2)) / 2);
                if (count) await notifyPendingReview(userId, count, "ready", reviewDate, `day-${slot}`);
              }
            } catch (error) {
              console.error("[bank-review-day] push:", error);
            }
          }
          return result;
        })
    );
    for (const r of results) {
      if (r.status === "fulfilled") proposals += r.value.proposals;
      else {
        // Sus notificaciones siguen pendientes: se retoman en la siguiente revisión
        failed += 1;
        console.error("[bank-review] usuario sin revisar:", r.reason);
      }
    }
  }

  await db
    .delete(bankNotifications)
    .where(
      and(
        ne(bankNotifications.status, "pending"),
        lt(bankNotifications.receivedAt, new Date(Date.now() - RETENTION_DAYS * 86_400_000))
      )
    );
  if (!options.daytime) await notifyClosingReviews(reviewDate);
  return { users: pendingUsers.length, proposals, failed };
}

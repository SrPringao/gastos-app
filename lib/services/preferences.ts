import { defaultNotifications, type NotificationPreferences } from "@/lib/notification-preferences";
import { db } from "@/lib/db";
import { userPreferences } from "@/lib/db/schema";
import { eq } from "drizzle-orm";

export type Theme = "dark" | "light";

/** Vista de "Cuentas" en Inicio: saldos de Patrimonio o lo gastado en el mes */
export type AccountsView = "balance" | "spent";

export type UserPreferencesData = {
  notifications: NotificationPreferences;
  theme: Theme;
  hideNetWorthAmounts: boolean;
  /** Hrefs (en orden) de las secciones elegidas para la tab bar movil; null = default */
  mobileNavHrefs: string[] | null;
  /** null = automatica (saldos si hay alguno; si no, gastado) */
  accountsView: AccountsView | null;
  /** Las suscripciones confirmadas suman al gasto del mes y al presupuesto */
  subscriptionsInTotal: boolean;
};

export const DEFAULT_PREFERENCES: UserPreferencesData = {
  notifications: defaultNotifications,
  theme: "dark",
  hideNetWorthAmounts: false,
  mobileNavHrefs: null,
  accountsView: null,
  subscriptionsInTotal: true,
};

export async function getUserPreferences(
  userId: string
): Promise<UserPreferencesData> {
  const result = await db
    .select()
    .from(userPreferences)
    .where(eq(userPreferences.userId, userId))
    .limit(1);

  const row = result[0];
  if (!row) return DEFAULT_PREFERENCES;

  return {
    notifications: { ...defaultNotifications, ...row.notifications },
    theme: row.theme as Theme,
    hideNetWorthAmounts: row.hideNetWorthAmounts,
    mobileNavHrefs: row.mobileNavItems ?? null,
    accountsView: (row.accountsView as AccountsView | null) ?? null,
    subscriptionsInTotal: row.subscriptionsInTotal,
  };
}

type UserPreferencesUpdate = Partial<Omit<UserPreferencesData, "mobileNavHrefs">> & {
  mobileNavHrefs?: string[] | null;
};

/** Actualiza solo las preferencias enviadas; crea el registro si no existe. */
export async function upsertUserPreferences(
  userId: string,
  updates: UserPreferencesUpdate
): Promise<UserPreferencesData> {
  const { mobileNavHrefs, ...rest } = updates;
  const dbUpdates = {
    ...rest,
    ...(mobileNavHrefs !== undefined ? { mobileNavItems: mobileNavHrefs } : {}),
  };

  await db.insert(userPreferences).values({ userId, ...dbUpdates })
    .onConflictDoUpdate({
      target: userPreferences.userId,
      set: { ...dbUpdates, updatedAt: new Date() },
    });

  return getUserPreferences(userId);
}

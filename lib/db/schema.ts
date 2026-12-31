import { relations } from "drizzle-orm";
import {
  bigint,
  boolean,
  date,
  decimal,
  integer,
  jsonb,
  index,
  pgTable,
  primaryKey,
  serial,
  text,
  timestamp,
  uniqueIndex,
  uuid,
} from "drizzle-orm/pg-core";
import type { InferInsertModel, InferSelectModel } from "drizzle-orm";

// Usuarios base (listo para conectar auth en el futuro)
export const users = pgTable("users", {
  id: uuid("id").primaryKey().defaultRandom(),
  email: text("email"),
  displayName: text("display_name"),
  passwordHash: text("password_hash"),
  // Acceso al panel de Super admin (usuarios y funciones especiales)
  isSuperAdmin: boolean("is_super_admin").default(false).notNull(),
  createdAt: timestamp("created_at").defaultNow().notNull(),
  updatedAt: timestamp("updated_at").defaultNow().notNull(),
});

// Funciones especiales encendidas por usuario (lib/features.ts, USER_FEATURES).
// Que exista el registro = la funcion esta activa para ese usuario.
export const userFeatures = pgTable(
  "user_features",
  {
    id: serial("id").primaryKey(),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    feature: text("feature", { enum: ["exchange"] }).notNull(),
    enabledBy: uuid("enabled_by").references(() => users.id, { onDelete: "set null" }),
    createdAt: timestamp("created_at").defaultNow().notNull(),
  },
  (table) => ({
    userFeatureUnique: uniqueIndex("user_features_user_feature_unique").on(table.userId, table.feature),
  })
);

// Gastos del intercambio: totalmente aparte de expenses (no cuentan en el
// Dashboard, presupuesto ni Patrimonio). Monto en centavos de su moneda.
export const exchangeExpenses = pgTable(
  "exchange_expenses",
  {
    id: serial("id").primaryKey(),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    amount: integer("amount").notNull(),
    currency: text("currency", { enum: ["MXN", "EUR"] }).default("MXN").notNull(),
    reason: text("reason").notNull(),
    category: text("category", {
      enum: ["flights", "lodging", "school", "paperwork", "transport", "food", "other"],
    })
      .default("other")
      .notNull(),
    date: timestamp("date").notNull(),
    note: text("note"),
    // Pesos por 1 unidad de la moneda el dia del gasto (BCE via Frankfurter).
    // Null en pesos o si la API no respondio (se completa al abrir la pagina).
    fxRate: decimal("fx_rate", { precision: 12, scale: 6 }),
    fxDate: date("fx_date", { mode: "string" }),
    createdAt: timestamp("created_at").defaultNow().notNull(),
    updatedAt: timestamp("updated_at").defaultNow().notNull(),
  },
  (table) => ({
    userDateIdx: index("exchange_expenses_user_date_idx").on(table.userId, table.date),
  })
);

// Cuentas / Metodos de pago (tarjetas, debito, efectivo)
export const accounts = pgTable("accounts", {
  id: serial("id").primaryKey(),
  userId: uuid("user_id").references(() => users.id, { onDelete: "cascade" }),
  name: text("name").notNull(),
  type: text("type", { enum: ["credit", "debit", "cash"] }).notNull(),
  color: text("color"),
  imageUrl: text("image_url"),
  // Obsoleto: ya no se usa el dia de corte (solo paymentDay). Se conserva la columna.
  cutoffDay: integer("cutoff_day"),
  paymentDay: integer("payment_day"),
  // Fecha de pago (YYYY-MM-DD) que el usuario ya marco como pagada: mientras
  // la siguiente fecha de pago no la rebase, se muestra la del mes siguiente.
  paidDueDate: date("paid_due_date", { mode: "string" }),
  creditLimit: decimal("credit_limit", { precision: 12, scale: 2 }),
  isPlaceholder: boolean("is_placeholder").default(false).notNull(),
  // Para saber de que tarjeta habla una notificacion del banco: el banco como
  // lo escribe el usuario ("Nu", "BBVA") y los ultimos 4 digitos (fisica,
  // digital, adicionales...)
  bankName: text("bank_name"),
  cardEndings: text("card_endings").array().default([]).notNull(),
  // Archivado: se oculta del catalogo y de "Agregar gasto"; sus gastos se conservan
  archivedAt: timestamp("archived_at"),
  createdAt: timestamp("created_at").defaultNow().notNull(),
  updatedAt: timestamp("updated_at").defaultNow().notNull(),
});

// Categorias personalizadas
export const categories = pgTable("categories", {
  id: serial("id").primaryKey(),
  userId: uuid("user_id").references(() => users.id, { onDelete: "cascade" }),
  name: text("name").notNull(),
  // Tono del sistema ("orange", "blue"...); los registros viejos guardan hex
  color: text("color"),
  // Clave de CATEGORY_ICONS (lib/category-style.ts); null = el del catalogo por nombre
  icon: text("icon"),
  createdAt: timestamp("created_at").defaultNow().notNull(),
});

// Gastos / Transacciones
export const expenses = pgTable("expenses", {
  id: serial("id").primaryKey(),
  userId: uuid("user_id").references(() => users.id, { onDelete: "cascade" }),
  amount: integer("amount").notNull(), // En centavos para evitar errores de punto flotante
  accountId: integer("account_id")
    .notNull()
    .references(() => accounts.id, { onDelete: "restrict" }),
  categoryId: integer("category_id").references(() => categories.id, {
    onDelete: "set null",
  }),
  date: timestamp("date").notNull(),
  description: text("description"),
  rawCardName: text("raw_card_name"),
  // Monto antes de la primera edicion (ej. solo pones tu parte): asi la
  // notificacion del banco, que trae el total, se reconoce como este gasto
  originalAmount: integer("original_amount"),
  // Nombre limpio del comercio ("OXXO"); la descripcion original se conserva
  displayName: text("display_name"),
  // Confirmado como suscripcion (merchant_rules.subscription = "yes")
  isSubscription: boolean("is_subscription").default(false).notNull(),
  createdAt: timestamp("created_at").defaultNow().notNull(),
});

// Presupuesto mensual por usuario (monto en centavos)
export const monthlyBudgets = pgTable(
  "monthly_budgets",
  {
    id: serial("id").primaryKey(),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    month: text("month").notNull(), // Formato recomendado: YYYY-MM
    amount: integer("amount").notNull(),
    createdAt: timestamp("created_at").defaultNow().notNull(),
    updatedAt: timestamp("updated_at").defaultNow().notNull(),
  },
  (table) => ({
    userMonthUnique: uniqueIndex("monthly_budgets_user_month_unique").on(
      table.userId,
      table.month
    ),
  })
);

// Gastos fijos / recurrentes (no afectan métricas de gastos libres)
export const fixedExpenses = pgTable("fixed_expenses", {
  id: serial("id").primaryKey(),
  userId: uuid("user_id")
    .notNull()
    .references(() => users.id, { onDelete: "cascade" }),
  name: text("name").notNull(),
  amount: integer("amount").notNull(), // en centavos
  dayOfMonth: integer("day_of_month"), // día esperado de pago (informativo)
  category: text("category"), // etiqueta libre opcional
  createdAt: timestamp("created_at").defaultNow().notNull(),
});

// Personas guardadas ("¿Quién te debe?" en Patrimonio). name_key es el nombre
// normalizado (lib/contacts.ts) para evitar duplicados como "Camila"/"camila".
export const contacts = pgTable(
  "contacts",
  {
    id: serial("id").primaryKey(),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    name: text("name").notNull(),
    nameKey: text("name_key").notNull(),
    createdAt: timestamp("created_at").defaultNow().notNull(),
    // Archivada: no aparece en los chips; sus positivos se conservan
    archivedAt: timestamp("archived_at"),
  },
  (table) => ({
    userNameKeyUnique: uniqueIndex("contacts_user_name_key_unique").on(table.userId, table.nameKey),
  })
);

// Patrimonio: saldos positivos y deudas manuales, independientes de expenses/fixedExpenses
export const netWorthEntries = pgTable("net_worth_entries", {
  id: serial("id").primaryKey(),
  userId: uuid("user_id")
    .notNull()
    .references(() => users.id, { onDelete: "cascade" }),
  accountId: integer("account_id").references(() => accounts.id, {
    onDelete: "set null",
  }),
  label: text("label").notNull(),
  kind: text("kind", { enum: ["asset", "debt"] }).notNull(),
  amount: integer("amount").notNull(), // en centavos
  dueDate: timestamp("due_date"), // fecha maxima de pago, solo aplica a deudas
  sortOrder: integer("sort_order").default(0).notNull(),
  // Si true y hay accountId, los gastos de esa cuenta mueven este saldo
  // a partir de syncEnabledAt (no retroactivo).
  syncEnabled: boolean("sync_enabled").default(false).notNull(),
  syncEnabledAt: timestamp("sync_enabled_at"),
  // Solo positivos: en que seccion de Patrimonio aparece. null = se infiere
  // (metodo de pago ligado -> account, "sueldo" -> income, resto -> receivable).
  assetKind: text("asset_kind", { enum: ["account", "receivable", "income"] }),
  // Persona que debe el positivo, para agrupar "Te deben". contactId es la
  // fuente de verdad; el texto se conserva durante la migracion.
  contact: text("contact"),
  contactId: integer("contact_id").references(() => contacts.id, { onDelete: "set null" }),
  // Archivada: se conserva persona, monto y concepto, pero no se lista
  // en Patrimonio ni suma al neto. Hoy se usa en "Te deben".
  archivedAt: timestamp("archived_at"),
  // Por recibir: false se sigue viendo, en gris, pero no suma al neto.
  included: boolean("included").default(true).notNull(),
  createdAt: timestamp("created_at").defaultNow().notNull(),
  updatedAt: timestamp("updated_at").defaultNow().notNull(),
});

// Patrimonio: líneas del simulador de gastos previstos
export const netWorthProjections = pgTable("net_worth_projections", {
  id: serial("id").primaryKey(),
  userId: uuid("user_id")
    .notNull()
    .references(() => users.id, { onDelete: "cascade" }),
  label: text("label").notNull(),
  amount: integer("amount").notNull(), // en centavos
  createdAt: timestamp("created_at").defaultNow().notNull(),
});

// Tokens de API para acceso externo (Atajos, automatizaciones)
export const apiTokens = pgTable("api_tokens", {
  id: serial("id").primaryKey(),
  userId: uuid("user_id")
    .notNull()
    .references(() => users.id, { onDelete: "cascade" }),
  tokenHash: text("token_hash").notNull().unique(),
  name: text("name"),
  expiresAt: timestamp("expires_at").notNull(),
  createdAt: timestamp("created_at").defaultNow().notNull(),
  revokedAt: timestamp("revoked_at"),
});

// Mapeo de nombres de tarjeta detectados por el Shortcut de iOS -> cuenta real
export const cardNameMappings = pgTable(
  "card_name_mappings",
  {
    id: serial("id").primaryKey(),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    rawName: text("raw_name").notNull(),
    normalizedName: text("normalized_name").notNull(),
    accountId: integer("account_id")
      .notNull()
      .references(() => accounts.id, { onDelete: "cascade" }),
    createdAt: timestamp("created_at").defaultNow().notNull(),
    updatedAt: timestamp("updated_at").defaultNow().notNull(),
  },
  (table) => ({
    userNormalizedNameUnique: uniqueIndex(
      "card_name_mappings_user_normalized_unique"
    ).on(table.userId, table.normalizedName),
  })
);

// Cargos detectados por la revision nocturna que no estaban en la app. El
// usuario los aprueba (crea el gasto) o rechaza en "Por revisar".
export const expenseProposals = pgTable(
  "expense_proposals",
  {
    id: serial("id").primaryKey(),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    // Dia que cerro la revision (YYYY-MM-DD): agrupa la bandeja
    reviewDate: date("review_date", { mode: "string" }).notNull(),
    // Monto del cargo en centavos. Null si llego en otra moneda (foreignAmount)
    amount: integer("amount"),
    foreignAmount: text("foreign_amount"),
    merchant: text("merchant").notNull(),
    date: date("date", { mode: "string" }).notNull(),
    time: text("time"),
    accountId: integer("account_id").references(() => accounts.id, { onDelete: "set null" }),
    // exact: lo dicen los digitos, Wallet o es la unica del banco.
    // likely: sugerencia. unknown: el usuario tiene que elegir.
    accountMatch: text("account_match", { enum: ["exact", "likely", "unknown"] }).notNull(),
    bank: text("bank"),
    cardEnding: text("card_ending"),
    cardKind: text("card_kind", { enum: ["credit", "debit"] }),
    // Nombre sugerido: de una categoria del usuario o de una principal que se
    // crea hasta que aprueba el gasto
    category: text("category"),
    // Se parece a otro cargo: se muestra sin seleccionar
    possibleRepeat: boolean("possible_repeat").default(false).notNull(),
    status: text("status", { enum: ["pending", "approved", "rejected"] })
      .default("pending")
      .notNull(),
    expenseId: integer("expense_id").references(() => expenses.id, { onDelete: "set null" }),
    createdAt: timestamp("created_at").defaultNow().notNull(),
    resolvedAt: timestamp("resolved_at"),
  },
  (table) => ({
    userStatusIdx: index("expense_proposals_user_status_idx").on(table.userId, table.status),
  })
);

// Notificaciones del banco que manda el Atajo. expenseId / proposalId dicen a
// que cargo corresponde cada una: un cargo acepta una del banco y una de
// Wallet, asi la copia tardia de Wallet no se vuelve a proponer.
export const bankNotifications = pgTable(
  "bank_notifications",
  {
    id: serial("id").primaryKey(),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    app: text("app").notNull(),
    title: text("title").notNull(),
    body: text("body").notNull(),
    receivedAt: timestamp("received_at").defaultNow().notNull(),
    status: text("status", { enum: ["pending", "processed", "failed"] })
      .default("pending")
      .notNull(),
    attempts: integer("attempts").default(0).notNull(),
    channel: text("channel", { enum: ["bank", "wallet"] }),
    expenseId: integer("expense_id").references(() => expenses.id, { onDelete: "set null" }),
    proposalId: integer("proposal_id").references(() => expenseProposals.id, {
      onDelete: "set null",
    }),
  },
  (table) => ({
    userStatusIdx: index("bank_notifications_user_status_idx").on(table.userId, table.status),
  })
);

// Dispositivos suscritos a Web Push (un registro por endpoint)
export const pushSubscriptions = pgTable(
  "push_subscriptions",
  {
    id: serial("id").primaryKey(),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    endpoint: text("endpoint").notNull(),
    endpointHash: text("endpoint_hash").notNull(),
    p256dh: text("p256dh").notNull(),
    auth: text("auth").notNull(),
    userAgent: text("user_agent"),
    deviceType: text("device_type"),
    expirationTime: bigint("expiration_time", { mode: "number" }),
    lastSeenAt: timestamp("last_seen_at"),
    lastError: text("last_error"),
    createdAt: timestamp("created_at").defaultNow().notNull(),
    updatedAt: timestamp("updated_at").defaultNow().notNull(),
  },
  (table) => ({
    endpointHashUnique: uniqueIndex("push_subscriptions_endpoint_hash_unique").on(
      table.endpointHash
    ),
    userIdIdx: index("push_subscriptions_user_id_idx").on(table.userId),
  })
);

// Preferencias del usuario: persistentes en servidor (no localStorage), un
// registro por usuario. Extensible: cada preferencia nueva es una columna
// mas, no una tabla nueva.
export const userPreferences = pgTable("user_preferences", {
  id: serial("id").primaryKey(),
  userId: uuid("user_id")
    .notNull()
    .references(() => users.id, { onDelete: "cascade" }),
  theme: text("theme", { enum: ["dark", "light"] })
    .default("dark")
    .notNull(),
  hideNetWorthAmounts: boolean("hide_net_worth_amounts")
    .default(false)
    .notNull(),
  // Hrefs (en orden) de las secciones elegidas para la tab bar movil.
  // Null = usar el default (Inicio, Gastos, Cuentas, Configuracion).
  notifications: jsonb("notifications").$type<import("@/lib/notification-preferences").NotificationPreferences>(),
  mobileNavItems: text("mobile_nav_items").array(),
  // Presupuesto por defecto (centavos): lo usan los meses sin presupuesto propio
  defaultBudget: integer("default_budget"),
  // Vista de "Cuentas" en Inicio: saldos de Patrimonio o gastado del mes. Null = automatica
  accountsView: text("accounts_view", { enum: ["balance", "spent"] }),
  // Las suscripciones suman al gasto del mes y al presupuesto
  subscriptionsInTotal: boolean("subscriptions_in_total").default(true).notNull(),
  createdAt: timestamp("created_at").defaultNow().notNull(),
  updatedAt: timestamp("updated_at").defaultNow().notNull(),
}, (table) => ({
  userIdUnique: uniqueIndex("user_preferences_user_id_unique").on(table.userId),
}));

// Registro de pagos mensuales de gastos fijos
export const fixedExpensePayments = pgTable(
  "fixed_expense_payments",
  {
    id: serial("id").primaryKey(),
    fixedExpenseId: integer("fixed_expense_id")
      .notNull()
      .references(() => fixedExpenses.id, { onDelete: "cascade" }),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    month: text("month").notNull(), // YYYY-MM
    paidAt: timestamp("paid_at").defaultNow().notNull(),
  },
  (table) => ({
    uniquePerMonth: uniqueIndex("fixed_expense_payments_unique").on(
      table.fixedExpenseId,
      table.month
    ),
  })
);

// Relaciones para joins
export const usersRelations = relations(users, ({ many }) => ({
  accounts: many(accounts),
  categories: many(categories),
  expenses: many(expenses),
  monthlyBudgets: many(monthlyBudgets),
  fixedExpenses: many(fixedExpenses),
  apiTokens: many(apiTokens),
  netWorthEntries: many(netWorthEntries),
  netWorthProjections: many(netWorthProjections),
  contacts: many(contacts),
  cardNameMappings: many(cardNameMappings),
  pushSubscriptions: many(pushSubscriptions),
  preferences: many(userPreferences),
}));

export const userPreferencesRelations = relations(userPreferences, ({ one }) => ({
  user: one(users, {
    fields: [userPreferences.userId],
    references: [users.id],
  }),
}));

export const apiTokensRelations = relations(apiTokens, ({ one }) => ({
  user: one(users, { fields: [apiTokens.userId], references: [users.id] }),
}));

export const accountsRelations = relations(accounts, ({ many, one }) => ({
  user: one(users, {
    fields: [accounts.userId],
    references: [users.id],
  }),
  expenses: many(expenses),
  cardNameMappings: many(cardNameMappings),
}));

export const cardNameMappingsRelations = relations(cardNameMappings, ({ one }) => ({
  user: one(users, {
    fields: [cardNameMappings.userId],
    references: [users.id],
  }),
  account: one(accounts, {
    fields: [cardNameMappings.accountId],
    references: [accounts.id],
  }),
}));

export const categoriesRelations = relations(categories, ({ many, one }) => ({
  user: one(users, {
    fields: [categories.userId],
    references: [users.id],
  }),
  expenses: many(expenses),
}));

export const expensesRelations = relations(expenses, ({ one }) => ({
  user: one(users, {
    fields: [expenses.userId],
    references: [users.id],
  }),
  account: one(accounts),
  category: one(categories),
}));

export const monthlyBudgetsRelations = relations(monthlyBudgets, ({ one }) => ({
  user: one(users, {
    fields: [monthlyBudgets.userId],
    references: [users.id],
  }),
}));

export const fixedExpensesRelations = relations(fixedExpenses, ({ one, many }) => ({
  user: one(users, { fields: [fixedExpenses.userId], references: [users.id] }),
  payments: many(fixedExpensePayments),
}));

export const fixedExpensePaymentsRelations = relations(fixedExpensePayments, ({ one }) => ({
  fixedExpense: one(fixedExpenses, {
    fields: [fixedExpensePayments.fixedExpenseId],
    references: [fixedExpenses.id],
  }),
  user: one(users, { fields: [fixedExpensePayments.userId], references: [users.id] }),
}));

export const netWorthEntriesRelations = relations(netWorthEntries, ({ one }) => ({
  user: one(users, {
    fields: [netWorthEntries.userId],
    references: [users.id],
  }),
  account: one(accounts, {
    fields: [netWorthEntries.accountId],
    references: [accounts.id],
  }),
  contactRef: one(contacts, {
    fields: [netWorthEntries.contactId],
    references: [contacts.id],
  }),
}));

export const contactsRelations = relations(contacts, ({ one, many }) => ({
  user: one(users, { fields: [contacts.userId], references: [users.id] }),
  netWorthEntries: many(netWorthEntries),
}));

export const netWorthProjectionsRelations = relations(netWorthProjections, ({ one }) => ({
  user: one(users, {
    fields: [netWorthProjections.userId],
    references: [users.id],
  }),
}));

export const pushSubscriptionsRelations = relations(pushSubscriptions, ({ one }) => ({
  user: one(users, {
    fields: [pushSubscriptions.userId],
    references: [users.id],
  }),
}));

// Tipos para insert/select
export type User = InferSelectModel<typeof users>;
export type NewUser = InferInsertModel<typeof users>;
export type Account = InferSelectModel<typeof accounts>;
export type NewAccount = InferInsertModel<typeof accounts>;
export type Category = InferSelectModel<typeof categories>;
export type NewCategory = InferInsertModel<typeof categories>;
export type Expense = InferSelectModel<typeof expenses>;
export type NewExpense = InferInsertModel<typeof expenses>;
export type MonthlyBudget = InferSelectModel<typeof monthlyBudgets>;
export type Contact = InferSelectModel<typeof contacts>;
export type NewMonthlyBudget = InferInsertModel<typeof monthlyBudgets>;
export type FixedExpense = InferSelectModel<typeof fixedExpenses>;
export type NewFixedExpense = InferInsertModel<typeof fixedExpenses>;
export type FixedExpensePayment = InferSelectModel<typeof fixedExpensePayments>;
export type NewFixedExpensePayment = InferInsertModel<typeof fixedExpensePayments>;
export type ApiToken = InferSelectModel<typeof apiTokens>;
export type NewApiToken = InferInsertModel<typeof apiTokens>;
export type NetWorthEntry = InferSelectModel<typeof netWorthEntries>;
export type NewNetWorthEntry = InferInsertModel<typeof netWorthEntries>;
export type NetWorthProjection = InferSelectModel<typeof netWorthProjections>;
export type NewNetWorthProjection = InferInsertModel<typeof netWorthProjections>;
export type CardNameMapping = InferSelectModel<typeof cardNameMappings>;
export type NewCardNameMapping = InferInsertModel<typeof cardNameMappings>;
export type PushSubscriptionRow = InferSelectModel<typeof pushSubscriptions>;
export type NewPushSubscription = InferInsertModel<typeof pushSubscriptions>;
export type UserFeature = InferSelectModel<typeof userFeatures>;
export type ExchangeExpense = InferSelectModel<typeof exchangeExpenses>;
export type NewExchangeExpense = InferInsertModel<typeof exchangeExpenses>;
export type UserPreferences = InferSelectModel<typeof userPreferences>;
export type NewUserPreferences = InferInsertModel<typeof userPreferences>;
export type BankNotification = InferSelectModel<typeof bankNotifications>;
export type ExpenseProposal = InferSelectModel<typeof expenseProposals>;

// Una sola marca por usuario y tipo de aviso, incluso con entregas simultáneas.
export const scheduledPush = pgTable("scheduled_push", {
  userId: uuid("user_id").notNull().references(() => users.id, { onDelete: "cascade" }),
  event: text("event").notNull(),
  sentOn: date("sent_on", { mode: "string" }).notNull(),
}, (t) => [primaryKey({ columns: [t.userId, t.event] })]);

// Lo aprendido de cada comercio de un usuario. key = descripcion normalizada
// (merchantKey). Lo llena la revision nocturna de comercios y las
// correcciones del usuario; se aplica al instante a cada gasto nuevo.
export const merchantRules = pgTable("merchant_rules", {
  id: serial("id").primaryKey(),
  userId: uuid("user_id").notNull().references(() => users.id, { onDelete: "cascade" }),
  key: text("key").notNull(),
  displayName: text("display_name"),
  categoryId: integer("category_id").references(() => categories.id, { onDelete: "set null" }),
  // Categoria principal que el usuario aun no tiene: se sugiere crearla
  suggestedCategory: text("suggested_category"),
  // suggested: la IA cree que es suscripcion y falta confirmarlo
  subscription: text("subscription", { enum: ["suggested", "yes", "no"] }),
  // "Dejar asi": la marca puede tener gastos en varias categorias
  allowMixed: boolean("allow_mixed").default(false).notNull(),
  reviewedAt: timestamp("reviewed_at"),
  createdAt: timestamp("created_at").defaultNow().notNull(),
  updatedAt: timestamp("updated_at").defaultNow().notNull(),
}, (t) => [uniqueIndex("merchant_rules_user_key_unique").on(t.userId, t.key)]);

export type MerchantRule = typeof merchantRules.$inferSelect;

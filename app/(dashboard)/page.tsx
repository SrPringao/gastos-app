import { Suspense } from "react";
import { redirect } from "next/navigation";

export const dynamic = "force-dynamic";
import { getCurrentUser } from "@/lib/auth";
import { getAccounts } from "@/lib/services/accounts";
import { getCategories } from "@/lib/services/categories";
import { getDefaultBudget, getMonthlyBudget } from "@/lib/services/monthly-budgets";
import { getNetWorthEntries } from "@/lib/services/net-worth";
import {
  getTotalSpentThisMonth,
  getSpentByAccountThisMonth,
  getRecentExpensesPage,
  getSpentByDayThisMonth,
} from "@/lib/services/dashboard";
import {
  buildAccountBalances,
  buildAccountSpending,
  buildBudgetSummary,
  buildSpendSegments,
  buildUpcomingPayments,
  paymentScheduleByAccount,
  countCreditAccounts,
  nextPaymentWithBalance,
} from "@/lib/dashboard-metrics";
import {
  formatLongDay,
  formatShortWeekday,
  monthName,
  todayDateString,
} from "@/lib/utils/dates";
import { PendingReviewBanner } from "@/components/review/pending-review-banner";
import { countPendingProposals } from "@/lib/services/expense-proposals";
import { countMerchantSuggestions, getSubscriptionsSummary } from "@/lib/services/merchants";
import { SubscriptionsCard } from "@/components/subscriptions/subscriptions-card";
import { NewExpenseButton } from "@/components/dashboard/new-expense-button";
import {
  MonthSwitcher,
  MonthTitleSelect,
} from "@/components/ui/eb/month-switcher";
import { PageGlow } from "@/components/ui/eb/page-glow";
import { ProfileMenu } from "@/components/profile-menu";
import { MobileHeader } from "@/components/mobile-header";
import { formatMoney } from "@/lib/utils/money";
import { SpentCard } from "@/components/dashboard/spent-card";
import { BudgetCard } from "@/components/dashboard/budget-card";
import {
  NextPaymentWidget,
  UpcomingPaymentsCard,
} from "@/components/dashboard/upcoming-payments-card";
import {
  RecentExpensesCard,
  RecentExpensesMobile,
} from "@/components/dashboard/recent-expenses";
import {
  AccountsCarousel,
  AccountsOverviewCard,
} from "@/components/dashboard/accounts-overview";

export default async function DashboardPage({
  searchParams,
}: {
  searchParams: Promise<{ month?: string }>;
}) {
  const user = await getCurrentUser();
  if (!user) redirect("/login");
  const userId = user.id;

  const today = todayDateString();
  const params = await searchParams;
  const monthKey =
    params.month && /^\d{4}-\d{2}$/.test(params.month)
      ? params.month
      : today.slice(0, 7);

  const [
    allAccounts,
    categories,
    totalSpent,
    spentByAccount,
    recentPage,
    spentByDay,
    budget,
    netWorthEntries,
    defaultBudget,
    pendingReview,
    subscriptions,
    suggestionCount,
  ] = await Promise.all([
    getAccounts(userId, { includeArchived: true }),
    getCategories(userId),
    getTotalSpentThisMonth(userId, monthKey),
    getSpentByAccountThisMonth(userId, monthKey),
    getRecentExpensesPage(userId, monthKey, 0),
    getSpentByDayThisMonth(userId, monthKey),
    getMonthlyBudget(userId, monthKey),
    getNetWorthEntries(userId),
    getDefaultBudget(userId),
    countPendingProposals(userId),
    getSubscriptionsSummary(userId, monthKey),
    countMerchantSuggestions(userId),
  ]);
  // Archivados: fuera de "Agregar gasto" y de los resumenes, pero sus
  // gastos se pueden seguir editando.
  const accounts = allAccounts.filter((a) => !a.archivedAt);

  const month = monthName(monthKey);
  const { segments } = buildSpendSegments(spentByAccount);
  const budgetSummary = buildBudgetSummary({
    spent: totalSpent,
    budget,
    monthKey,
    today,
  });
  const payments = buildUpcomingPayments(
    netWorthEntries.filter((e) => e.kind === "debt" && !e.archivedAt),
    today,
    paymentScheduleByAccount(allAccounts),
  );
  const toItem = (p: (typeof payments)[number]) => ({
    id: p.entry.id,
    name: p.entry.label,
    amount: p.entry.amount,
    daysLeft: p.daysLeft,
    label: p.label,
    isSoon: p.isSoon,
  });
  const upcoming = payments.map(toItem);
  const nextPayment = nextPaymentWithBalance(payments);
  const toBalanceItem = (b: ReturnType<typeof buildAccountBalances>[number]) => ({
    entryId: b.entryId,
    label: b.label,
    balance: b.balance,
    accountId: b.account.id,
    accountType: b.account.type,
    color: b.account.color,
  });
  // Movil: carrusel de hasta 4 en el orden del usuario. Escritorio: todas.
  const accountBalances = buildAccountBalances(netWorthEntries, accounts).map(toBalanceItem);
  const allAccountBalances = buildAccountBalances(netWorthEntries, accounts, Infinity).map(
    toBalanceItem,
  );
  // Vista "gastado del mes": todas las cuentas activas (la tarjeta se voltea
  // entre saldos y gastado; sin saldos en Patrimonio solo existe esta)
  const spendItems = buildAccountSpending(accounts, spentByAccount).map(({ account, spent }) => ({
    entryId: account.id,
    label: account.name,
    balance: spent,
    accountId: account.id,
    accountType: account.type,
    color: account.color,
  }));
  const editAccounts = allAccounts.map((a) => ({
    id: a.id,
    name: a.name,
    type: a.type,
    archived: !!a.archivedAt,
  }));
  const editCategories = categories.map((c) => ({ id: c.id, name: c.name }));
  const dayTotals = Object.fromEntries(
    spentByDay.map((row) => [row.day, { total: row.total, count: row.count }])
  );

  return (
    <>
      {/* Movil (< 768px): Phone-Inicio.dc.html */}
      {/* overflow-clip (no hidden): hidden crearia otro contenedor de scroll y romperia el sticky del header */}
      <div className="relative overflow-clip md:hidden">
        <PageGlow variant="home" />
        <div className="relative z-[1] flex flex-col gap-[22px] px-4 pt-[calc(env(safe-area-inset-top)+8px)] pb-14">
          <MobileHeader
            title={month}
            subtitle={`${formatMoney(totalSpent)} gastado`}
            rightAction={<ProfileMenu name={user.displayName || user.email || "Perfil"} />}
            titleClassName="-mt-2"
          >
            <header className="flex flex-col gap-0.5 px-1">
              <div className="text-eb-text-tertiary text-[13px] font-semibold tracking-[0.04em] uppercase">
                {formatShortWeekday(today)}
              </div>
              <Suspense
                fallback={
                  <h1 className="eb-title">
                    {month}
                  </h1>
                }
              >
                <MonthTitleSelect />
              </Suspense>
            </header>
          </MobileHeader>

          <PendingReviewBanner count={pendingReview} suggestions={suggestionCount} />

          <SpentCard
            variant="mobile"
            label="Gastado este mes"
            total={totalSpent}
            segments={segments}
            monthKey={monthKey}
          />

          <div className="grid grid-cols-2 gap-[14px]">
            <BudgetCard
              variant="mobile"
              summary={budgetSummary}
              monthKey={monthKey}
              monthLabel={month}
              defaultBudget={defaultBudget}
            />
            <NextPaymentWidget
              payment={nextPayment ? toItem(nextPayment) : null}
            />
          </div>

          <RecentExpensesMobile
            expenses={recentPage.expenses}
            hasMore={recentPage.hasMore}
            monthKey={monthKey}
            accounts={editAccounts}
            categories={editCategories}
            dayTotals={dayTotals}
          />

          <AccountsCarousel balanceItems={accountBalances} spendItems={spendItems} monthLabel={month} />

          <SubscriptionsCard
            variant="mobile"
            summary={subscriptions}
            monthLabel={month.toLocaleLowerCase("es-MX")}
          />
        </div>
      </div>

      {/* Escritorio: Main.dc.html */}
      <div className="hidden px-6 pt-10 pb-16 md:block lg:px-12">
        <div className="mx-auto flex max-w-[1120px] flex-col gap-7">
          <header className="flex flex-wrap items-end justify-between gap-4">
            <div className="flex flex-col gap-1">
              <div className="text-eb-text-tertiary text-[13px] font-semibold tracking-[0.04em] uppercase">
                {formatLongDay(today)}
              </div>
              <h1 className="eb-title">
                {month}
              </h1>
            </div>
            <div className="flex items-center gap-2.5">
              <Suspense fallback={null}>
                <MonthSwitcher />
              </Suspense>
              <NewExpenseButton accounts={accounts} categories={categories} />
            </div>
          </header>

          <PendingReviewBanner count={pendingReview} suggestions={suggestionCount} />

          <div className="grid grid-cols-12 items-stretch gap-5">
            <SpentCard
              label={`Gastado en ${month.toLocaleLowerCase("es-MX")}`}
              total={totalSpent}
              segments={segments}
              monthKey={monthKey}
              className="col-span-12 min-[1000px]:col-span-6"
            />
            <BudgetCard
              summary={budgetSummary}
              monthKey={monthKey}
              monthLabel={month}
              defaultBudget={defaultBudget}
              className="col-span-12 min-[1000px]:col-span-3"
            />
            <UpcomingPaymentsCard
              payments={upcoming.slice(0, 3)}
              className="col-span-12 min-[1000px]:col-span-3"
            />

            {/* La altura la marca Cuentas; Recientes llena la celda y scrollea adentro */}
            <div className="relative col-span-12 min-[1000px]:col-span-7 min-[1000px]:min-h-[360px]">
              <RecentExpensesCard
                expenses={recentPage.expenses}
                hasMore={recentPage.hasMore}
                monthKey={monthKey}
                accounts={editAccounts}
                categories={editCategories}
                dayTotals={dayTotals}
                className="min-[1000px]:absolute min-[1000px]:inset-0"
              />
            </div>
            <AccountsOverviewCard
              balanceItems={allAccountBalances}
              spendItems={spendItems}
              monthLabel={month}
              creditCount={countCreditAccounts(accounts)}
              className="col-span-12 min-[1000px]:col-span-5"
            />
            <SubscriptionsCard
              summary={subscriptions}
              monthLabel={month.toLocaleLowerCase("es-MX")}
              className="col-span-12"
            />
          </div>
        </div>
      </div>
    </>
  );
}

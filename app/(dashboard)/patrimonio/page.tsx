import { getCurrentUserId } from "@/lib/auth";
import { getAccounts } from "@/lib/services/accounts";
import { getNetWorthEntries, getNetWorthProjections, getArchivedNetWorthEntries } from "@/lib/services/net-worth";
import { getContacts } from "@/lib/services/contacts";
import { NetWorthView } from "@/components/net-worth/net-worth-view";
import { PatrimonioReportCard } from "@/components/net-worth/patrimonio-report-card";
import { redirect } from "next/navigation";

export const dynamic = "force-dynamic";
export default async function PatrimonioPage({
  searchParams,
}: {
  /** `entry`: item a resaltar (link "Ver en Patrimonio" desde Cuentas) */
  searchParams: Promise<{ entry?: string }>;
}) {
  const userId = await getCurrentUserId();
  if (!userId) redirect("/login");

  const { entry } = await searchParams;
  const highlightEntryId = entry && /^\d+$/.test(entry) ? Number(entry) : undefined;

  const [accounts, netWorthEntries, archivedEntries, projections, contacts] = await Promise.all([
    getAccounts(userId),
    getNetWorthEntries(userId),
    getArchivedNetWorthEntries(userId),
    getNetWorthProjections(userId),
    getContacts(userId, { includeArchived: true }),
  ]);

  return (
    <NetWorthView
      accounts={accounts}
      entries={netWorthEntries}
      archivedEntries={archivedEntries}
      projections={projections}
      contacts={contacts}
      highlightEntryId={highlightEntryId}
      footer={<PatrimonioReportCard />}
    />
  );
}

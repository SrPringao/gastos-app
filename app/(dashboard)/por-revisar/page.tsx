import { redirect } from "next/navigation";
import { ReviewView } from "@/components/review/review-view";
import { getCurrentUserId } from "@/lib/auth";
import { getAccounts } from "@/lib/services/accounts";
import { getPendingProposals } from "@/lib/services/expense-proposals";

export const dynamic = "force-dynamic";

export default async function PorRevisarPage() {
  const userId = await getCurrentUserId();
  if (!userId) redirect("/login");

  const [proposals, accounts] = await Promise.all([getPendingProposals(userId), getAccounts(userId)]);

  return (
    <ReviewView
      proposals={proposals}
      accounts={accounts.map((a) => ({ id: a.id, name: a.name, type: a.type, color: a.color }))}
      incompleteCards={accounts
        .filter((a) => a.type !== "cash" && a.cardEndings.length === 0)
        .map((a) => a.name)}
    />
  );
}

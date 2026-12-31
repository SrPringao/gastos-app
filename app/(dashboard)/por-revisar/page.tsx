import { redirect } from "next/navigation";
import { ReviewView } from "@/components/review/review-view";
import { getCurrentUserId } from "@/lib/auth";
import { getAccounts } from "@/lib/services/accounts";
import { getCategories } from "@/lib/services/categories";
import { getPendingProposals } from "@/lib/services/expense-proposals";
import { getMerchantSuggestions } from "@/lib/services/merchants";

export const dynamic = "force-dynamic";

export default async function PorRevisarPage() {
  const userId = await getCurrentUserId();
  if (!userId) redirect("/login");

  const [proposals, accounts, categories, suggestions] = await Promise.all([
    getPendingProposals(userId),
    getAccounts(userId),
    getCategories(userId),
    getMerchantSuggestions(userId),
  ]);

  return (
    <ReviewView
      proposals={proposals}
      suggestions={suggestions}
      accounts={accounts.map((a) => ({ id: a.id, name: a.name, type: a.type, color: a.color }))}
      categories={categories.map((c) => ({ id: c.id, name: c.name }))}
      cards={accounts
        .filter((a) => a.type !== "cash")
        .map((a) => ({ id: a.id, name: a.name, color: a.color, cardEndings: a.cardEndings }))}
    />
  );
}

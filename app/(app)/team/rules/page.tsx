import { requireStaff } from "@/lib/server/auth";
import { loadRules } from "@/lib/server/rules";
import { RulesView } from "./RulesView";

export const metadata = { title: "Interview rules" };
export const dynamic = "force-dynamic";

export default async function RulesPage() {
  await requireStaff();
  return <RulesView initial={await loadRules()} />;
}

import { rulesForText } from "@/lib/server/rules";
import { HelpView } from "./HelpView";

export const metadata = { title: "Help" };

export const dynamic = "force-dynamic";

// The page follows the current interview rules, which the team can change (DECISIONS.md #73).
export default async function HelpPage() {
  return <HelpView rules={await rulesForText()} />;
}

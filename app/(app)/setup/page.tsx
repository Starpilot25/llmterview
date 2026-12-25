import { requireViewer } from "@/lib/server/auth";
import { rulesForText } from "@/lib/server/rules";
import { FOLLOWUP_TEXT } from "@/lib/rules";
import { DEFAULT_SETTINGS } from "@/lib/settings";
import { SetupClient } from "./SetupClient";

export const metadata = { title: "New interview" };

export default async function SetupPage() {
  const v = await requireViewer();
  const s = { ...DEFAULT_SETTINGS, ...(v.settings ?? {}) };
  const { followups } = await rulesForText();
  return <SetupClient followupText={FOLLOWUP_TEXT[followups]} initialLength={s.defaultLength} initialRole={s.defaultRole} typed={v.isGrader} />;
}

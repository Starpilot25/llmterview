import { requireViewer } from "@/lib/server/auth";
import { DEFAULT_SETTINGS } from "@/lib/settings";
import { SetupClient } from "./SetupClient";

export const metadata = { title: "New interview" };

export default async function SetupPage() {
  const v = await requireViewer();
  const s = { ...DEFAULT_SETTINGS, ...(v.settings ?? {}) };
  return <SetupClient initialLength={s.defaultLength} initialRole={s.defaultRole} />;
}

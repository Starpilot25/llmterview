import { requireViewer } from "@/lib/server/auth";
import { sanitizeSettings } from "@/lib/settings";
import { SettingsClient } from "./SettingsClient";

export const metadata = { title: "Settings" };

export default async function SettingsPage() {
  const v = await requireViewer();
  return (
    <SettingsClient
      initial={sanitizeSettings(v.settings)}
      account={{ name: v.name, email: v.email, role: v.role, firstSignInAt: v.firstSignInAt, noticeAcceptedAt: v.noticeAcceptedAt }}
    />
  );
}

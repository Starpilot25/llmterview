import { redirect } from "next/navigation";
import { requireViewer } from "@/lib/server/auth";
import { WelcomeView } from "./WelcomeView";

export const metadata = { title: "Before you start" };

// Spec A4: first-time users must accept the recording notice before reaching Setup.
export default async function Welcome() {
  const v = await requireViewer({ allowUnaccepted: true });
  if (v.noticeAcceptedAt) redirect("/setup");
  return <WelcomeView email={v.email} />;
}

import { requireStaff } from "@/lib/server/auth";
import { versionInfo } from "@/lib/server/version";
import { VersionView } from "./VersionView";

export const metadata = { title: "Version" };
export const dynamic = "force-dynamic";

export default async function VersionPage() {
  await requireStaff();
  return <VersionView initial={versionInfo()} />;
}

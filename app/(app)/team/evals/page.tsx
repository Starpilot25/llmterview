import { requireStaff } from "@/lib/server/auth";
import { col } from "@/lib/server/firebase";
import { EvalsView, type PastRun } from "./EvalsView";

export const metadata = { title: "Evaluations" };
export const dynamic = "force-dynamic";

export default async function EvalsPage() {
  await requireStaff();
  const snap = await col.evalRuns().orderBy("savedAt", "desc").limit(8).get();
  const past: PastRun[] = snap.docs.map((d) => {
    const x = d.data();
    return { id: d.id, savedAt: x.savedAt, by: x.by, commit: x.commit ?? null, passed: x.passed, total: x.total, promptVersions: x.promptVersions ?? {} };
  });
  return <EvalsView past={past} />;
}

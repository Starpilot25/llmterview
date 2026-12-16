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
    type R = { id: string; status: string; error?: string; checks?: { name: string; pass: boolean; detail: string }[] };
    const failures = ((x.results ?? []) as R[])
      .filter((r) => r.status !== "pass")
      .map((r) => ({ id: r.id, status: r.status, why: r.error ?? (r.checks ?? []).filter((k) => !k.pass).map((k) => `${k.name}${k.detail ? ` (${k.detail})` : ""}`).join("; ") }));
    return { id: d.id, savedAt: x.savedAt, by: x.by, commit: x.commit ?? null, passed: x.passed, total: x.total, promptVersions: x.promptVersions ?? {}, failures };
  });
  return <EvalsView past={past} />;
}

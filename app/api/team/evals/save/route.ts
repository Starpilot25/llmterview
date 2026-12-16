import { apiViewer, HttpError, jsonError } from "@/lib/server/auth";
import { col } from "@/lib/server/firebase";
import { PROMPT_VERSIONS } from "@/lib/prompts";
import { versionInfo } from "@/lib/server/version";

// Team only: keeps a finished run so results can be compared across prompt versions and commits.
export async function POST(req: Request) {
  try {
    const v = await apiViewer({ staff: true });
    const body = (await req.json().catch(() => ({}))) as { startedAt?: unknown; results?: unknown };
    if (!Array.isArray(body.results) || !body.results.length || body.results.length > 100) throw new HttpError(400, "No results to save.");
    const results = body.results as { id: string; status: string }[];
    const doc = {
      startedAt: typeof body.startedAt === "string" ? body.startedAt : new Date().toISOString(),
      savedAt: new Date().toISOString(),
      by: v.email,
      commit: versionInfo().shortCommit,
      promptVersions: PROMPT_VERSIONS,
      passed: results.filter((r) => r.status === "pass").length,
      total: results.length,
      results: JSON.parse(JSON.stringify(body.results)).slice(0, 100),
    };
    const ref = await col.evalRuns().add(doc);
    return Response.json({ id: ref.id });
  } catch (e) {
    return jsonError(e);
  }
}

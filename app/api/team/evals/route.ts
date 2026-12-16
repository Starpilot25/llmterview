import { apiViewer, HttpError, jsonError } from "@/lib/server/auth";
import { CASES } from "@/lib/evals/cases";
import { runEvalCase } from "@/lib/server/evals";

export const maxDuration = 120;
export const dynamic = "force-dynamic";

// Team only: runs one evaluation case on the server, where the AI keys are.
export async function POST(req: Request) {
  try {
    const v = await apiViewer({ staff: true });
    const body = (await req.json().catch(() => ({}))) as { id?: unknown };
    const c = CASES.find((x) => x.id === body.id);
    if (!c) throw new HttpError(400, "Unknown case.");
    return Response.json(await runEvalCase(v.uid, c), { headers: { "Cache-Control": "no-store" } });
  } catch (e) {
    return jsonError(e);
  }
}

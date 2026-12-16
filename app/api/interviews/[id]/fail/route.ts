import { apiViewer, jsonError } from "@/lib/server/auth";
import { loadOwnInterview } from "@/lib/server/data";
import { col } from "@/lib/server/firebase";
import { failInterview } from "@/lib/server/flow";
import { brokenByAi, type CallOutcome } from "@/lib/refund";

// Called after a step failed twice (spec: retry once, then save as failed with what was captured).
// The browser's word isn't enough to refund the daily slot: only a logged AI error that really stopped
// this interview does (DECISIONS.md #52, #64). Otherwise (for example a dropped connection) it's still saved as failed but counts.
export async function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    const v = await apiViewer();
    const { id } = await params;
    const body = (await req.json().catch(() => ({}))) as { reason?: string };
    const i = await loadOwnInterview(v, id);
    const logs = await col.aiCalls().where("interviewId", "==", i.id).get();
    const aiFailed = brokenByAi(logs.docs.map((d) => d.data() as CallOutcome));
    const status = await failInterview(i, typeof body.reason === "string" ? body.reason : "AI service error", { refund: aiFailed });
    return Response.json({ status, refunded: status === "failed" && aiFailed });
  } catch (e) {
    return jsonError(e);
  }
}

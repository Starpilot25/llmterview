import { apiViewer, jsonError } from "@/lib/server/auth";
import { loadOwnInterview } from "@/lib/server/data";
import { col } from "@/lib/server/firebase";
import { failInterview, finish } from "@/lib/server/flow";
import { brokenByAi, type CallOutcome } from "@/lib/refund";

// Called after a step failed twice (spec: retry once, then save as failed with what was captured).
// The browser's word isn't enough to refund the daily slot: only a logged AI error that really stopped
// this interview does (DECISIONS.md #52, #64). Otherwise the connection was
// lost: the interview ended early, gets a report on the saved answers, and counts (#74).
export async function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    const v = await apiViewer();
    const { id } = await params;
    const body = (await req.json().catch(() => ({}))) as { reason?: string };
    const i = await loadOwnInterview(v, id);
    const logs = await col.aiCalls().where("interviewId", "==", i.id).get();
    const aiFailed = brokenByAi(logs.docs.map((d) => d.data() as CallOutcome));
    const reason = typeof body.reason === "string" ? body.reason.slice(0, 200) : "AI service error";
    const status = aiFailed ? await failInterview(i, reason) : await finish(i, "abandoned", { connectionLost: reason });
    return Response.json({ status, refunded: status === "failed" && aiFailed });
  } catch (e) {
    return jsonError(e);
  }
}

import { apiViewer, HttpError, jsonError } from "@/lib/server/auth";
import { loadOwnInterview } from "@/lib/server/data";
import { answerAsk } from "@/lib/server/flow";

export const maxDuration = 30;

// The candidate asked something instead of answering: what the question means, how long they have, whether this is a person, or to skip it.
export async function POST(req: Request, { params }: { params: Promise<{ id: string; turnId: string }> }) {
  try {
    const v = await apiViewer();
    const { id, turnId } = await params;
    const body = (await req.json().catch(() => ({}))) as { ask?: unknown };
    if (body.ask !== "rephrase" && body.ask !== "time" && body.ask !== "ai" && body.ask !== "skip") throw new HttpError(400, "Unknown request.");
    const i = await loadOwnInterview(v, id);
    if (i.status !== "in_progress") throw new HttpError(409, "This interview has already ended.", "ended");
    return Response.json(await answerAsk(i, turnId, body.ask));
  } catch (e) {
    return jsonError(e);
  }
}

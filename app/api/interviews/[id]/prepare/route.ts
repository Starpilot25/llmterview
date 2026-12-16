import { apiViewer, HttpError, jsonError } from "@/lib/server/auth";
import { loadOwnInterview } from "@/lib/server/data";
import { col } from "@/lib/server/firebase";
import { prepareInterview, publicTurn } from "@/lib/server/flow";
import { AiError } from "@/lib/server/ai";

export const maxDuration = 60;

// Retry of question planning after an AI failure.
export async function POST(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    const v = await apiViewer();
    const { id } = await params;
    const i = await loadOwnInterview(v, id);
    if (i.status !== "in_progress") throw new HttpError(409, "This interview has ended.", "ended");
    try {
      const t = await prepareInterview(i);
      return Response.json({ id, turn: publicTurn(t, (await col.interviews().doc(i.id).get()).data()?.plannedQuestions ?? i.plannedQuestions ?? []), numQuestions: i.numQuestions });
    } catch (e) {
      if (e instanceof AiError) return Response.json({ error: "The interviewer couldn't prepare your questions.", code: "ai", step: e.step }, { status: 502 });
      throw e;
    }
  } catch (e) {
    return jsonError(e);
  }
}

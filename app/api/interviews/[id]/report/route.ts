import { apiViewer, jsonError } from "@/lib/server/auth";
import { loadVisibleInterview } from "@/lib/server/data";
import { ensureReport } from "@/lib/server/flow";
import { AiError } from "@/lib/server/ai";

export const maxDuration = 60;

// Generates the report if it doesn't exist yet (also used by the Retry button).
export async function POST(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    const v = await apiViewer();
    const { id } = await params;
    const i = await loadVisibleInterview(v, id);
    const r = await ensureReport(i);
    return Response.json(r);
  } catch (e) {
    if (e instanceof AiError) {
      return Response.json({ error: "We couldn't write your report just now.", code: "ai" }, { status: 502 });
    }
    return jsonError(e);
  }
}

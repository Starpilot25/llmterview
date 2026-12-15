import { apiViewer, jsonError } from "@/lib/server/auth";
import { loadOwnInterview } from "@/lib/server/data";
import { failInterview } from "@/lib/server/flow";

// Called after an AI step failed twice (spec: retry once, then save as failed with what was captured).
export async function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    const v = await apiViewer();
    const { id } = await params;
    const body = (await req.json().catch(() => ({}))) as { reason?: string };
    const i = await loadOwnInterview(v, id);
    const status = await failInterview(i, typeof body.reason === "string" ? body.reason : "AI service error");
    return Response.json({ status });
  } catch (e) {
    return jsonError(e);
  }
}

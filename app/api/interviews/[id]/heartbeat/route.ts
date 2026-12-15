import { apiViewer, jsonError } from "@/lib/server/auth";
import { loadOwnInterview, touch } from "@/lib/server/data";

export async function POST(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    const v = await apiViewer();
    const { id } = await params;
    const i = await loadOwnInterview(v, id);
    if (i.status === "in_progress") await touch(i.id);
    return Response.json({ status: i.status });
  } catch (e) {
    return jsonError(e);
  }
}

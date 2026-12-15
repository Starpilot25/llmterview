import { apiViewer, jsonError } from "@/lib/server/auth";
import { loadOwnInterview } from "@/lib/server/data";
import { finish } from "@/lib/server/flow";

// End interview button, or the tab closing (sent with navigator.sendBeacon, reason=abandoned).
export async function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    const v = await apiViewer();
    const { id } = await params;
    const reason = new URL(req.url).searchParams.get("reason") === "abandoned" ? "abandoned" : "user";
    const i = await loadOwnInterview(v, id);
    const status = await finish(i, reason);
    return Response.json({ status });
  } catch (e) {
    return jsonError(e);
  }
}

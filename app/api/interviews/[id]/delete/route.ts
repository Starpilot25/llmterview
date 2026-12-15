import { apiViewer, HttpError, jsonError } from "@/lib/server/auth";
import { col } from "@/lib/server/firebase";
import { loadOwnInterview } from "@/lib/server/data";

// Spec H3: hides it from the user's History. Nothing is erased; Team view shows it as deleted by the user.
export async function POST(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    const v = await apiViewer();
    const { id } = await params;
    const i = await loadOwnInterview(v, id);
    if (i.status === "in_progress") throw new HttpError(409, "End the interview before deleting it.");
    await col.interviews().doc(i.id).update({ deletedByUser: true, deletedAt: new Date().toISOString() });
    return Response.json({ ok: true });
  } catch (e) {
    return jsonError(e);
  }
}

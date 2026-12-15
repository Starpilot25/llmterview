import { getViewer, jsonError, HttpError } from "@/lib/server/auth";
import { col } from "@/lib/server/firebase";

// Spec A4: record when the recording notice was accepted.
export async function POST() {
  try {
    const v = await getViewer();
    if (!v) throw new HttpError(401, "Please sign in again.", "signed_out");
    if (!v.noticeAcceptedAt) await col.accounts().doc(v.uid).update({ noticeAcceptedAt: new Date().toISOString() });
    return Response.json({ ok: true });
  } catch (e) {
    return jsonError(e);
  }
}

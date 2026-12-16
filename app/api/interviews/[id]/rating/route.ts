import { apiViewer, HttpError, jsonError } from "@/lib/server/auth";
import { col } from "@/lib/server/firebase";
import { getRating, loadOwnInterview } from "@/lib/server/data";
import { AGREEMENT, type Agreement } from "@/lib/types";

const agreement = (x: unknown): Agreement | null => (AGREEMENT.includes(x as Agreement) ? (x as Agreement) : null);

// Spec F5: 1-5 plus an optional comment, saved with the interview.
export async function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    const v = await apiViewer();
    const { id } = await params;
    const i = await loadOwnInterview(v, id);
    const body = (await req.json().catch(() => ({}))) as { score?: unknown; comment?: unknown; followupsConnected?: unknown; reportSpecific?: unknown; confusion?: unknown };
    const score = Number(body.score);
    if (!Number.isInteger(score) || score < 1 || score > 5) throw new HttpError(400, "Pick a rating from 1 to 5.");
    const comment = typeof body.comment === "string" ? body.comment.trim().slice(0, 1000) : "";
    const confusion = typeof body.confusion === "string" ? body.confusion.trim().slice(0, 1000) : "";
    const prev = await getRating(i.id);
    const now = new Date().toISOString();
    await col.ratings().doc(i.id).set({
      interviewId: i.id,
      ownerUid: i.ownerUid,
      score,
      comment: comment || null,
      followupsConnected: agreement(body.followupsConnected),
      reportSpecific: agreement(body.reportSpecific),
      confusion: confusion || null,
      createdAt: prev?.createdAt ?? now,
      updatedAt: now,
    });
    return Response.json({ ok: true, score, comment: comment || null });
  } catch (e) {
    return jsonError(e);
  }
}

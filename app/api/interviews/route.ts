import { apiViewer, HttpError, jsonError } from "@/lib/server/auth";
import { cleanTargetRole } from "@/lib/safety";
import { col } from "@/lib/server/firebase";
import { capStatus, getInterview, newId } from "@/lib/server/data";
import { loadRules } from "@/lib/server/rules";
import { prepareInterview, publicTurn } from "@/lib/server/flow";
import { AiError } from "@/lib/server/ai";
import { cleanLanguages } from "@/lib/languages";
import { sanitizeSettings } from "@/lib/settings";
import { dayKey, isValidTimeZone } from "@/lib/time";
import { QUESTIONS_FOR, type Interview, type Length } from "@/lib/types";

export const maxDuration = 60;

// Start a new interview (spec S1-S3, A3).
export async function POST(req: Request) {
  try {
    const v = await apiViewer();
    const body = (await req.json().catch(() => ({}))) as { targetRole?: unknown; length?: unknown; timezone?: unknown; languages?: unknown };
    const length: Length = body.length === "standard" ? "standard" : body.length === "short" ? "short" : (() => { throw new HttpError(400, "Pick Short or Standard."); })();
    const role = typeof body.targetRole === "string" ? cleanTargetRole(body.targetRole) : "";
    if (role.length > 80) throw new HttpError(400, "Keep the target role under 80 characters.");
    const tz = isValidTimeZone(body.timezone) ? body.timezone : "UTC";

    const { rules } = await loadRules();
    const id = newId();
    const now = new Date();
    const interview: Interview = {
      id,
      ownerUid: v.uid,
      ownerEmail: v.email,
      ownerName: v.name,
      targetRole: role || null,
      languages: cleanLanguages(body.languages),
      rules,
      structureGrading: sanitizeSettings(v.settings).structureGrading,
      length,
      numQuestions: QUESTIONS_FOR[length],
      plannedQuestions: [],
      startedAt: now.toISOString(),
      endedAt: null,
      lastActivityAt: now.toISOString(),
      status: "in_progress",
      failureReason: null,
      deletedByUser: false,
      deletedAt: null,
      timezone: tz,
      dayKey: dayKey(now, tz),
      turnCount: 0,
      reportStatus: "none",
      reportError: null,
      aiCostUsd: 0,
      summary: null,
    };

    // Cap check and create in one transaction so two tabs can't both get the last slot.
    await col.interviews().firestore.runTransaction(async (tx) => {
      const snap = await tx.get(col.interviews().where("ownerUid", "==", v.uid));
      const mine = snap.docs.map((d) => ({ ...(d.data() as Interview), id: d.id }));
      const cap = capStatus(v, mine, tz, now);
      if (!cap.exempt && cap.left <= 0) {
        throw new HttpError(429, "You've used all 3 interviews for today.", "cap");
      }
      if (mine.some((m) => m.status === "in_progress" && Date.now() - Date.parse(m.lastActivityAt) < 2 * 60 * 1000)) {
        throw new HttpError(409, "You already have an interview running in another tab. Finish or end it first.", "running");
      }
      tx.set(col.interviews().doc(id), interview);
    });
    await col.accounts().doc(v.uid).update({ timezone: tz }).catch(() => {});

    try {
      const first = await prepareInterview(interview);
      const fresh = await getInterview(id);
      return Response.json({ id, turn: publicTurn(first, fresh?.plannedQuestions ?? interview.plannedQuestions ?? []), numQuestions: interview.numQuestions, plannedCount: fresh?.plannedQuestions.length ?? 0 });
    } catch (e) {
      if (e instanceof AiError) {
        return Response.json({ id, error: "The interviewer couldn't prepare your questions.", code: "ai", step: e.step }, { status: 502 });
      }
      throw e;
    }
  } catch (e) {
    return jsonError(e);
  }
}

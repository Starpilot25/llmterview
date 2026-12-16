import { apiViewer, HttpError, jsonError } from "@/lib/server/auth";
import { bucket, col } from "@/lib/server/firebase";
import { loadVisibleInterview, touch } from "@/lib/server/data";
import { speak, AiError } from "@/lib/server/ai";
import type { Turn } from "@/lib/types";
import { spokenIntro } from "@/lib/turnLabels";

export const maxDuration = 30;

// Audio is only ever served through here, after an access check (spec P2). kind=question|answer.
export async function GET(req: Request, { params }: { params: Promise<{ id: string; turnId: string }> }) {
  try {
    const v = await apiViewer();
    const { id, turnId } = await params;
    const kind = new URL(req.url).searchParams.get("kind") === "answer" ? "answer" : "question";
    const i = await loadVisibleInterview(v, id);
    const ref = col.turns(i.id).doc(turnId);
    const snap = await ref.get();
    if (!snap.exists) throw new HttpError(404, "Not found.");
    const t = snap.data() as Turn;

    let bytes: Buffer;
    let type: string;
    if (kind === "answer") {
      if (!t.answerAudioPath) throw new HttpError(404, "No recording for this answer.");
      [bytes] = await bucket().file(t.answerAudioPath).download();
      type = t.answerAudioMime ?? "audio/webm";
    } else if (t.questionAudioPath) {
      [bytes] = await bucket().file(t.questionAudioPath).download();
      type = "audio/mpeg";
    } else {
      // Generate the spoken question (I1). Only the owner during the interview triggers generation.
      if (i.ownerUid !== v.uid || i.status !== "in_progress") throw new HttpError(404, "No audio for this question.");
      try {
        bytes = await speak({ interviewId: i.id, uid: i.ownerUid }, `${spokenIntro(t.toneNote, t.kind, t.mainIndex, i.numQuestions)} ${t.text}`);
      } catch (e) {
        if (e instanceof AiError) return Response.json({ error: "The interviewer's voice didn't load.", code: "ai", step: "speech" }, { status: 502 });
        throw e;
      }
      const path = `audio/${i.id}/${turnId}-question.mp3`;
      await bucket().file(path).save(bytes, { contentType: "audio/mpeg", resumable: false });
      await ref.update({ questionAudioPath: path });
      await touch(i.id);
      type = "audio/mpeg";
    }
    return new Response(new Uint8Array(bytes), {
      headers: { "Content-Type": type, "Content-Length": String(bytes.length), "Cache-Control": "private, no-store" },
    });
  } catch (e) {
    return jsonError(e);
  }
}

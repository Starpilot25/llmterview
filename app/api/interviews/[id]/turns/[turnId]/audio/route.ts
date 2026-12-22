import { apiViewer, HttpError, jsonError } from "@/lib/server/auth";
import { bucket, col } from "@/lib/server/firebase";
import { loadVisibleInterview, touch } from "@/lib/server/data";
import { speakStream, AiError } from "@/lib/server/ai";
import type { Turn } from "@/lib/types";
import { spokenIntro } from "@/lib/turnLabels";
import { AI_LINE, TIME_LINE } from "@/lib/repeat";
import { ENGLISH_LINE } from "@/lib/languages";

export const maxDuration = 30;

// Audio is only ever served through here, after an access check (spec P2). kind=question|answer|simpler|time|ai|english.
export async function GET(req: Request, { params }: { params: Promise<{ id: string; turnId: string }> }) {
  try {
    const v = await apiViewer();
    const { id, turnId } = await params;
    const asked = new URL(req.url).searchParams.get("kind");
    const kind = asked === "answer" || asked === "simpler" || asked === "time" || asked === "ai" || asked === "english" ? asked : "question";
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
    } else if (kind === "simpler" && !t.simplerText) {
      throw new HttpError(404, "Not found.");
    } else if (t[`${kind}AudioPath`]) {
      const path = t[`${kind}AudioPath`]!;
      [bytes] = await bucket().file(path).download();
      type = path.endsWith(".wav") ? "audio/wav" : "audio/mpeg";
    } else {
      // Generate the spoken question (I1). Only the owner during the interview triggers generation.
      if (i.ownerUid !== v.uid || i.status !== "in_progress") throw new HttpError(404, "No audio for this question.");
      const line =
        kind === "time" ? TIME_LINE
        : kind === "ai" ? AI_LINE
        : kind === "english" ? ENGLISH_LINE
        : kind === "simpler" ? `${t.simplerText === t.text ? "Here's the question again." : "Let me put it more simply."} ${t.simplerText}`
        : `${spokenIntro(t.toneNote, t.kind, t.mainIndex, i.numQuestions, t.followupNumber)} ${t.text}`;
      try {
        const path = `audio/${i.id}/${turnId}-${kind}.wav`;
        const stream = await speakStream({ interviewId: i.id, uid: i.ownerUid }, line, async (wav) => {
          await bucket().file(path).save(wav, { contentType: "audio/wav", resumable: false });
          await ref.update({ [`${kind}AudioPath`]: path });
        });
        void touch(i.id).catch(() => {});
        return new Response(stream, { headers: { "Content-Type": "audio/wav", "Cache-Control": "private, no-store, no-transform", "X-Accel-Buffering": "no" } });
      } catch (e) {
        if (e instanceof AiError) return Response.json({ error: "The interviewer's voice didn't load.", code: "ai", step: "speech" }, { status: 502 });
        throw e;
      }
    }
    return new Response(new Uint8Array(bytes), {
      headers: { "Content-Type": type, "Content-Length": String(bytes.length), "Cache-Control": "private, no-store" },
    });
  } catch (e) {
    return jsonError(e);
  }
}

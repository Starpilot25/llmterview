import { apiViewer, HttpError, jsonError } from "@/lib/server/auth";
import { loadOwnInterview } from "@/lib/server/data";
import { submitAnswer } from "@/lib/server/flow";
import { AiError } from "@/lib/server/ai";

export const maxDuration = 60;

const MAX_BYTES = 4 * 1024 * 1024; // ~16 minutes of 32 kbps speech (Vercel caps request bodies at 4.5 MB)

export async function POST(req: Request, { params }: { params: Promise<{ id: string; turnId: string }> }) {
  try {
    const v = await apiViewer();
    const { id, turnId } = await params;
    const i = await loadOwnInterview(v, id);
    if (i.status !== "in_progress") throw new HttpError(409, "This interview has already ended.", "ended");
    const form = await req.formData();
    const file = form.get("audio");
    let audio: ArrayBuffer | null = null;
    let mime = "";
    if (file && typeof file !== "string") {
      if (file.size > MAX_BYTES) throw new HttpError(413, "That recording is too large to upload.");
      audio = await file.arrayBuffer();
      mime = (file.type || "audio/webm").split(";")[0];
    }
    const num = (k: string) => Math.max(0, Math.min(600, Number(form.get(k)) || 0));
    const result = await submitAnswer(i, turnId, {
      audio,
      mime,
      recordingSec: num("recordingSec"),
      liveSec: num("liveSec"),
      autoSubmitted: form.get("autoSubmitted") === "true",
      endAfter: form.get("endAfter") === "true",
      extensions: Math.max(0, Math.min(50, Math.floor(Number(form.get("extensions")) || 0))),
      repeats: Math.max(0, Math.min(50, Math.floor(Number(form.get("repeats")) || 0))),
    });
    return Response.json(result);
  } catch (e) {
    if (e instanceof AiError) {
      return Response.json({ error: e.step === "transcription" ? "We couldn't transcribe your answer." : "The interviewer couldn't come up with the next question.", code: "ai", step: e.step }, { status: 502 });
    }
    return jsonError(e);
  }
}

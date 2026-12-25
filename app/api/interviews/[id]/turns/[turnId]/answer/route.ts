import type { Loudness } from "@/lib/tone";
import { apiViewer, HttpError, jsonError } from "@/lib/server/auth";
import { loadOwnInterview } from "@/lib/server/data";
import { submitAnswer } from "@/lib/server/flow";
import { AiError } from "@/lib/server/ai";

export const maxDuration = 60;

const MAX_BYTES = 4 * 1024 * 1024; // ~16 minutes of 32 kbps speech (Vercel caps request bodies at 4.5 MB)

/** Loudness comes from the browser: keep only sane numbers. */
function parseLoudness(v: FormDataEntryValue | null): Loudness | null {
  if (typeof v !== "string" || v.length > 2000) return null;
  try {
    const o = JSON.parse(v) as Record<string, unknown>;
    const n = (x: unknown, lo: number, hi: number) => (typeof x === "number" && Number.isFinite(x) ? Math.max(lo, Math.min(hi, x)) : null);
    return {
      voicedSec: n(o.voicedSec, 0, 3600) ?? 0,
      medianDb: n(o.medianDb, -120, 10),
      p90Db: n(o.p90Db, -120, 10),
      baselineDb: n(o.baselineDb, -120, 10),
      loudSec: n(o.loudSec, 0, 3600) ?? 0,
      shouting: o.shouting === true,
    };
  } catch {
    return null;
  }
}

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
    // Typed answers are only for the AI grader's test account; everyone else answers by voice (spec).
    const typedText = form.get("typed");
    const typed = v.isGrader && typeof typedText === "string" ? { text: typedText, startSec: num("typedStartSec") } : null;
    const result = await submitAnswer(i, turnId, {
      audio,
      mime,
      recordingSec: num("recordingSec"),
      liveSec: num("liveSec"),
      autoSubmitted: form.get("autoSubmitted") === "true",
      endAfter: form.get("endAfter") === "true",
      extensions: Math.max(0, Math.min(50, Math.floor(Number(form.get("extensions")) || 0))),
      repeats: Math.max(0, Math.min(50, Math.floor(Number(form.get("repeats")) || 0))),
      loudness: parseLoudness(form.get("loudness")),
      typed,
    });
    return Response.json(result);
  } catch (e) {
    if (e instanceof AiError) {
      return Response.json({ error: e.step === "transcription" ? "We couldn't transcribe your answer." : "The interviewer couldn't come up with the next question.", code: "ai", step: e.step }, { status: 502 });
    }
    return jsonError(e);
  }
}

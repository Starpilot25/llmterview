import { apiViewer, HttpError, jsonError } from "@/lib/server/auth";
import { loadOwnInterview } from "@/lib/server/data";
import { col } from "@/lib/server/firebase";
import { cleanLanguages, MAX_EXTRA_LANGUAGES } from "@/lib/languages";

// "Turn on Hebrew for this interview", offered after an answer in a language that wasn't on.
export async function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    const v = await apiViewer();
    const { id } = await params;
    const body = (await req.json().catch(() => ({}))) as { add?: unknown };
    const [add] = cleanLanguages([body.add]);
    if (!add) throw new HttpError(400, "That language isn't supported.");
    const i = await loadOwnInterview(v, id);
    if (i.status !== "in_progress") throw new HttpError(409, "This interview has already ended.", "ended");
    const on = i.languages ?? [];
    if (!on.includes(add) && on.length >= MAX_EXTRA_LANGUAGES) throw new HttpError(409, `An interview can have up to ${MAX_EXTRA_LANGUAGES} languages besides English.`);
    const languages = on.includes(add) ? on : [...on, add];
    await col.interviews().doc(i.id).update({ languages });
    return Response.json({ languages });
  } catch (e) {
    return jsonError(e);
  }
}

import { apiViewer, HttpError, jsonError } from "@/lib/server/auth";
import { loadOwnInterview } from "@/lib/server/data";
import { deepgramGrant } from "@/lib/server/ai";

// A 30-second Deepgram token for the on-screen live transcript, with the languages and words to expect. The API key itself never reaches the browser (P3).
export async function POST(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    const v = await apiViewer();
    const { id } = await params;
    const i = await loadOwnInterview(v, id);
    if (i.status !== "in_progress") throw new HttpError(409, "This interview has ended.");
    const token = await deepgramGrant();
    return Response.json({ token, languages: i.languages ?? [], terms: i.terms ?? [] });
  } catch (e) {
    return jsonError(e);
  }
}

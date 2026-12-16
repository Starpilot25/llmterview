import { apiViewer, HttpError, jsonError } from "@/lib/server/auth";
import { suggestLanguages } from "@/lib/server/flow";
import { cleanTargetRole } from "@/lib/safety";

export const maxDuration = 15;

// Suggests languages for a target role on Setup. Answers are remembered, and each person can only ask so often,
// because this runs while someone types and isn't covered by the daily interview limit.
const known = new Map<string, string[]>();
const asked = new Map<string, number[]>();
const WINDOW_MS = 10 * 60 * 1000;
const MAX_ASKS = 30;

export async function POST(req: Request) {
  try {
    const v = await apiViewer();
    const body = (await req.json().catch(() => ({}))) as { role?: unknown };
    const role = typeof body.role === "string" ? cleanTargetRole(body.role).slice(0, 80) : "";
    if (role.length < 3) return Response.json({ languages: [] });
    const key = role.toLowerCase();
    const hit = known.get(key);
    if (hit) return Response.json({ languages: hit });
    const now = Date.now();
    const recent = (asked.get(v.uid) ?? []).filter((t) => now - t < WINDOW_MS);
    if (recent.length >= MAX_ASKS) throw new HttpError(429, "Too many role checks. You can still add a language yourself.");
    asked.set(v.uid, [...recent, now]);
    if (asked.size > 1000) asked.delete(asked.keys().next().value!);
    const languages = await suggestLanguages({ interviewId: null, uid: v.uid }, role);
    if (languages.length) known.set(key, languages); // an empty list may be a failed call, so it isn't kept
    if (known.size > 500) known.delete(known.keys().next().value!);
    return Response.json({ languages });
  } catch (e) {
    return jsonError(e);
  }
}

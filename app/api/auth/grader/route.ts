import { createHash, timingSafeEqual } from "node:crypto";
import { col } from "@/lib/server/firebase";
import { createSessionCookie } from "@/lib/server/session";
import { GRADER_EMAIL, GRADER_NAME, GRADER_UID } from "@/lib/grader";
import type { Account } from "@/lib/types";

export const dynamic = "force-dynamic";

// A few wrong tries per minute per address, so the key can't be guessed by brute force.
const tries = new Map<string, { n: number; since: number }>();
const WINDOW_MS = 60_000;
const MAX_TRIES = 10;

function tooMany(ip: string) {
  const now = Date.now();
  const t = tries.get(ip);
  if (!t || now - t.since > WINDOW_MS) {
    tries.set(ip, { n: 1, since: now });
    return false;
  }
  t.n += 1;
  return t.n > MAX_TRIES;
}

/** Compares without leaking, through timing, how much of the key was right. */
function sameKey(a: string, b: string) {
  const h = (s: string) => createHash("sha256").update(s).digest();
  return timingSafeEqual(h(a), h(b));
}

// The AI grader's sign-in (class requirement). The right class key signs in the fixed "AI Grader" account,
// an ordinary user; a wrong key gets a plain error and no sign-in.
export async function POST(req: Request) {
  const expected = process.env.GRADER_KEY;
  if (!expected) return Response.json({ error: "Grader sign-in isn't set up on this server yet." }, { status: 503 });
  const ip = (req.headers.get("x-forwarded-for") ?? "").split(",")[0].trim() || "unknown";
  if (tooMany(ip)) return Response.json({ error: "Too many tries. Wait a minute and try again." }, { status: 429 });

  const body = (await req.json().catch(() => ({}))) as { key?: unknown };
  const key = typeof body.key === "string" ? body.key.trim() : "";
  // 403, not 401: the shared api() helper treats 401 as "session expired" and leaves the page.
  if (!key || !sameKey(key, expected)) return Response.json({ error: "That key isn't right." }, { status: 403 });

  const ref = col.accounts().doc(GRADER_UID);
  const snap = await ref.get();
  if (!snap.exists) {
    const acct: Account = {
      uid: GRADER_UID,
      googleSub: "grader",
      email: GRADER_EMAIL,
      name: GRADER_NAME,
      picture: null,
      firstSignInAt: new Date().toISOString(),
      noticeAcceptedAt: null,
    };
    await ref.set(acct);
  }
  await createSessionCookie(GRADER_UID);
  const accepted = snap.exists && (snap.data() as Account).noticeAcceptedAt;
  return Response.json({ next: accepted ? "/setup" : "/welcome" });
}

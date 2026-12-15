import { cookies } from "next/headers";
import { createRemoteJWKSet, jwtVerify } from "jose";
import { appUrl, env } from "@/lib/server/env";
import { col } from "@/lib/server/firebase";
import { createSessionCookie } from "@/lib/server/session";
import type { Account } from "@/lib/types";

const GOOGLE_JWKS = createRemoteJWKSet(new URL("https://www.googleapis.com/oauth2/v3/certs"));

function back(error: string) {
  return Response.redirect(`${appUrl()}/?error=${encodeURIComponent(error)}`, 302);
}

export async function GET(req: Request) {
  const url = new URL(req.url);
  const jar = await cookies();
  const state = jar.get("llmt_oauth_state")?.value;
  const nonce = jar.get("llmt_oauth_nonce")?.value;
  jar.delete("llmt_oauth_state");
  jar.delete("llmt_oauth_nonce");

  if (url.searchParams.get("error")) return back("cancelled");
  const code = url.searchParams.get("code");
  if (!code || !state || url.searchParams.get("state") !== state) return back("expired");

  try {
    const tokenRes = await fetch("https://oauth2.googleapis.com/token", {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({
        code,
        client_id: env("GOOGLE_CLIENT_ID"),
        client_secret: env("GOOGLE_CLIENT_SECRET"),
        redirect_uri: `${appUrl()}/api/auth/callback`,
        grant_type: "authorization_code",
      }),
      signal: AbortSignal.timeout(10000),
    });
    if (!tokenRes.ok) return back("google");
    const { id_token } = (await tokenRes.json()) as { id_token?: string };
    if (!id_token) return back("google");
    const { payload } = await jwtVerify(id_token, GOOGLE_JWKS, {
      issuer: ["https://accounts.google.com", "accounts.google.com"],
      audience: env("GOOGLE_CLIENT_ID"),
    });
    if (payload.nonce !== nonce) return back("expired");
    const email = String(payload.email ?? "");
    if (!email || payload.email_verified === false) return back("email");

    const uid = `g_${payload.sub}`;
    const ref = col.accounts().doc(uid);
    const snap = await ref.get();
    const now = new Date().toISOString();
    if (!snap.exists) {
      const acct: Account = {
        uid,
        googleSub: String(payload.sub),
        email,
        name: String(payload.name ?? email.split("@")[0]),
        picture: typeof payload.picture === "string" ? payload.picture : null,
        firstSignInAt: now,
        noticeAcceptedAt: null,
      };
      await ref.set(acct);
    } else {
      await ref.update({
        email,
        name: String(payload.name ?? (snap.data() as Account).name),
        picture: typeof payload.picture === "string" ? payload.picture : null,
      });
    }
    await createSessionCookie(uid);
    const accepted = snap.exists && (snap.data() as Account).noticeAcceptedAt;
    return Response.redirect(`${appUrl()}${accepted ? "/setup" : "/welcome"}`, 302);
  } catch (e) {
    console.error("OAuth callback failed", e);
    return back("server");
  }
}

import { cookies } from "next/headers";
import { appUrl, env } from "@/lib/server/env";

// Starts Google sign-in (spec A1: the only way in). Server-side OAuth code flow, so no key is sent to the browser.
export async function GET() {
  const state = crypto.randomUUID();
  const nonce = crypto.randomUUID();
  const jar = await cookies();
  const opts = { httpOnly: true, secure: process.env.NODE_ENV === "production", sameSite: "lax" as const, path: "/", maxAge: 600 };
  jar.set("llmt_oauth_state", state, opts);
  jar.set("llmt_oauth_nonce", nonce, opts);
  const params = new URLSearchParams({
    client_id: env("GOOGLE_CLIENT_ID"),
    redirect_uri: `${appUrl()}/api/auth/callback`,
    response_type: "code",
    scope: "openid email profile",
    state,
    nonce,
    prompt: "select_account",
  });
  return Response.redirect(`https://accounts.google.com/o/oauth2/v2/auth?${params}`, 302);
}

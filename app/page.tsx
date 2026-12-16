import { redirect } from "next/navigation";
import { getViewer } from "@/lib/server/auth";
import { GoogleG, Icon } from "@/components/Icon";
import "./landing.css";

const ERRORS: Record<string, string> = {
  cancelled: "Sign-in was cancelled. Try again when you're ready.",
  expired: "That sign-in link expired. Please try again.",
  google: "Google didn't complete the sign-in. Please try again.",
  email: "Your Google account needs a verified email address.",
  server: "We couldn't sign you in because of a problem on our side. Please try again in a minute.",
  session: "Your session ended. Please sign in again.",
};

// Landing page (design B: "Orb center stage"). The only page that works signed out (spec A1).
export default async function Landing({ searchParams }: { searchParams: Promise<{ error?: string }> }) {
  const v = await getViewer().catch(() => null);
  if (v) redirect(v.noticeAcceptedAt ? "/setup" : "/welcome");
  const { error } = await searchParams;
  const msg = error ? (ERRORS[error] ?? ERRORS.server) : null;

  return (
    <div className="lp">
      <div className="lp-glow" aria-hidden="true" />
      <div className="lp-inner">
        <header className="lp-nav">
          <span className="brand" style={{ padding: 0 }}>
            {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src="/logo-mark-192.png" alt="" width={34} height={34} className="brand-logo" />
          <span className="wordmark"><span className="wm-llm">LLM</span>terview</span>
          </span>
          <a href="/api/auth/google" className="btn btn-glass btn-sm">
            Sign in
          </a>
        </header>

        <main>
          <section className="lp-hero" aria-labelledby="lp-title">
            <div className="lp-stage">
              <div className="lp-ring" aria-hidden="true" />
              <div className="lp-ring lp-ring2" aria-hidden="true" />
              <div className="lp-orb" aria-hidden="true" />
              <ul className="lp-bubbles" aria-label="What an interview sounds like">
                <li className="glass lp-bubble lp-b1">
                  <span className="lp-who">Interviewer</span>
                  Tell me about a time you disagreed with a teammate.
                </li>
                <li className="glass lp-bubble lp-b2">
                  <span className="lp-who">Follow-up</span>
                  You said the rewrite was two weeks before the deadline. What happened next?
                </li>
                <li className="glass lp-pill lp-b3">
                  <span className="lp-dot" aria-hidden="true" />
                  Pausing never ends your turn
                </li>
              </ul>
            </div>

            <h1 id="lp-title">Practice the interview before the interview.</h1>
            <p className="lp-lead">
              A mock behavioral interview by voice, with an interviewer that listens, follows up, and lets you think. Then a report on exactly what to fix.
            </p>
            {msg ? (
              <div className="banner error" role="alert" style={{ textAlign: "left", maxWidth: 460 }}>
                <Icon name="error" />
                <div>{msg}</div>
              </div>
            ) : null}
            <div className="lp-cta">
              <a href="/api/auth/google" className="btn btn-lg lp-google">
                <GoogleG size={22} />
                Sign in with Google to start
              </a>
              <span className="muted small">No password. No invitation needed.</span>
            </div>
          </section>

          <section className="lp-steps" aria-labelledby="lp-how">
            <h2 id="lp-how" className="sr-only">
              How it works
            </h2>
            <article className="glass lp-step">
              <span className="lp-step-n">1 · Set up</span>
              <div className="lp-mini" aria-hidden="true">
                <div className="lp-mini-field">Software intern</div>
                <div className="lp-mini-seg">
                  <span className="on">Short · 3</span>
                  <span>Standard · 5</span>
                </div>
                <div className="meter">
                  <i style={{ width: "62%" }} />
                </div>
                <span className="lp-mini-ok">We can hear you</span>
              </div>
              <p>Pick a role and a length, then check your microphone.</p>
            </article>
            <article className="glass lp-step">
              <span className="lp-step-n">2 · Interview</span>
              <div className="lp-mini lp-mini-center" aria-hidden="true">
                <div className="lp-mini-orb" />
                <span className="lp-mini-sub">Listening to you · 1:12</span>
                <span className="lp-mini-btn">Done answering</span>
              </div>
              <p>Answer out loud. Each question gets a follow-up on what you said.</p>
            </article>
            <article className="glass lp-step">
              <span className="lp-step-n">3 · Report</span>
              <div className="lp-mini" aria-hidden="true">
                <strong>Top 3 things to fix</strong>
                <span>1. Get to the result sooner.</span>
                <span>2. Cut filler words.</span>
                <span>3. Give numbers.</span>
                <span className="lp-mini-flag">Filler words: 7.7 per min</span>
              </div>
              <p>Within a minute: notes, quotes and four delivery measures.</p>
            </article>
          </section>

          <ul className="lp-chips" aria-label="Good to know">
            <li className="glass">Chrome, Edge and Safari</li>
            <li className="glass">Computer or phone</li>
            <li className="glass">Up to 3 interviews a day</li>
            <li className="glass">Replay every answer later</li>
          </ul>
          <p className="lp-foot muted small">
            For practice. It doesn&apos;t replace a real interviewer. Your voice and transcripts are saved so you can review them; you&apos;ll see the full recording notice before you start. <a href="/privacy">Privacy</a>
          </p>
        </main>
      </div>
    </div>
  );
}

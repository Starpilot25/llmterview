import Link from "next/link";
import { GraderForm } from "./GraderForm";

export const metadata = { title: "Grader sign-in" };

// Sign-in for Project Rank's AI reviewer, which can't use Google sign-in or a microphone (class requirement).
// Not linked from the site. The key is checked on the server against the GRADER_KEY setting.
export default function GraderPage() {
  return (
    <main className="page narrow">
      <div className="row" style={{ marginBottom: 20 }}>
        <Link href="/" className="brand" style={{ padding: 0 }}>
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src="/logo-mark-192.png" alt="" width={34} height={34} className="brand-logo" />
          <span className="wordmark"><span className="wm-llm">LLM</span>terview</span>
        </Link>
      </div>
      <section className="card stack" aria-labelledby="grader-title">
        <h1 id="grader-title">Grader sign-in</h1>
        <p className="muted" style={{ margin: 0 }}>
          For the course&apos;s AI reviewer. Enter the class key to sign in as the test account, AI Grader. It can type its answers instead of speaking.
        </p>
        <GraderForm />
      </section>
    </main>
  );
}

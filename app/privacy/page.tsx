import Link from "next/link";

export const metadata = { title: "Privacy" };

// Public privacy page (linked from Google's sign-in consent screen). Plain facts about what LLMterview stores.
export default function PrivacyPage() {
  return (
    <main className="page narrow">
      <div className="row" style={{ marginBottom: 20 }}>
        <Link href="/" className="brand" style={{ padding: 0 }}>
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src="/logo-mark-192.png" alt="" width={34} height={34} className="brand-logo" />
          <span className="wordmark"><span className="wm-llm">LLM</span>terview</span>
        </Link>
      </div>
      <article className="card stack">
        <h1>Privacy</h1>
        <p className="muted">LLMterview is a class project for practicing behavioral interviews. This page explains what it stores and who can see it.</p>
        <h2>What we collect</h2>
        <ul className="stack-sm" style={{ margin: 0, paddingLeft: 20 }}>
          <li>From your Google account: your name, email address and profile picture. We don&apos;t get your password or any other Google data.</li>
          <li>For each interview: your recorded answers (audio), their transcripts, the questions, the feedback report, your rating and comment, and timing details.</li>
          <li>Your settings (for example default length and target role).</li>
        </ul>
        <h2>Who can see it</h2>
        <ul className="stack-sm" style={{ margin: 0, paddingLeft: 20 }}>
          <li>You, in your History.</li>
          <li>The project team and the course instructor, who can read and hear interviews to improve the product.</li>
          <li>No one else. Interviews and recordings can&apos;t be opened by other users or by a public link.</li>
        </ul>
        <h2>Where it goes</h2>
        <ul className="stack-sm" style={{ margin: 0, paddingLeft: 20 }}>
          <li>Recordings and transcripts are sent only to the AI services that process them: Deepgram (speech to text and the interviewer&apos;s voice) and Anthropic (questions, follow-ups and the feedback report). They are not shared or used for anything else.</li>
          <li>Data is stored in Google Firebase (database and file storage) in the United States.</li>
          <li>The optional camera self-view is never recorded, saved or sent anywhere.</li>
        </ul>
        <h2>Deleting</h2>
        <p>Deleting an interview removes it from your History, but the team keeps its copy for evaluating the product. To ask for an interview or your account to be erased completely, email yonatanmgoldstein@gmail.com.</p>
        <p className="muted small">You accept the recording notice the first time you sign in. Last updated December 15, 2026.</p>
        <div>
          <Link href="/" className="btn btn-tonal">
            Back to LLMterview
          </Link>
        </div>
      </article>
    </main>
  );
}

import { NoticeActions } from "./NoticeActions";

export function WelcomeView({ email }: { email: string }) {
  return (
    <main className="page narrow" style={{ paddingTop: "10vh" }}>
      <div className="card stack">
        <p className="muted small">Signed in as {email}</p>
        <h1>Before you start</h1>
        <ul className="stack-sm" style={{ paddingLeft: 20, margin: 0, fontSize: 17 }}>
          <li>Your voice and transcript are recorded and saved.</li>
          <li>The team and the instructor can read and hear them to improve the product.</li>
          <li>Deleting an interview removes it from your History, but the team keeps its copy.</li>
        </ul>
        <p className="muted small">
          Recordings and transcripts are sent only to the AI services that process them (Deepgram for speech, Anthropic Claude for questions and feedback) and are not used for anything else.
        </p>
        <NoticeActions />
      </div>
    </main>
  );
}

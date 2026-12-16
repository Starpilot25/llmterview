import Link from "next/link";
import { Icon } from "@/components/Icon";
import { rulesForText } from "@/lib/server/rules";
import { FOLLOWUP_TEXT } from "@/lib/rules";

export const metadata = { title: "Help" };

export const dynamic = "force-dynamic";

// The text follows the current interview rules, which the team can change (DECISIONS.md #73).
export default async function HelpPage() {
  const rules = await rulesForText();
  return (
    <main className="page narrow">
      <div className="page-head">
        <div className="stack-sm">
          <h1>How LLMterview works</h1>
          <p className="muted">A mock behavioral interview by voice, then a report on how you came across. It&apos;s for practice and doesn&apos;t replace a real interviewer.</p>
        </div>
      </div>
      <div className="stack">
        <section className="card stack">
          <h2>1. Set up</h2>
          <ul className="stack-sm" style={{ margin: 0, paddingLeft: 20 }}>
            <li><strong>Target role</strong> (optional): for example &ldquo;Software intern&rdquo;. Questions are written for it.</li>
            <li><strong>Length</strong>: Short has 3 questions, Standard has 5. {FOLLOWUP_TEXT[rules.followups]}</li>
            <li><strong>Languages</strong>: the interview is in English, but you can use up to two more languages in your answers. Setup suggests one when the role calls for it (for example Hebrew for a kosher butcher), and you can add or remove languages. &ldquo;Beta&rdquo; means we haven&apos;t tested how well that language is transcribed.</li>
            <li><strong>Microphone check</strong>: say a few words until you see &ldquo;We can hear you&rdquo;. You can&apos;t start without it.</li>
            <li>You can start <strong>3 interviews per day</strong>. The count resets at midnight your time. Interviews that fail because of an AI problem don&apos;t count.</li>
          </ul>
        </section>
        <section className="card stack">
          <h2>2. The interview</h2>
          <ul className="stack-sm" style={{ margin: 0, paddingLeft: 20 }}>
            <li>The interviewer reads each question out loud and shows it on screen.</li>
            <li><strong>Follow-ups</strong>: {FOLLOWUP_TEXT[rules.followups]} The interviewer says &ldquo;A follow-up on that&rdquo; before it, the screen shows which question it belongs to, and the progress bar marks each part.</li>
            <li>Answer out loud. <strong>Pausing never ends your turn.</strong> Take time to think.</li>
            {rules.comments ? (
              <li>The interviewer notices how you come across. If you sound angry or shout, it asks you to calm down; if you sound nervous, it tells you to take your time; jokes and nonsense are addressed too. It always says this before its next question, never mid-answer.</li>
            ) : (
              <li>The interviewer doesn&apos;t comment on your answers. If you sounded angry, nervous or off track, the report tells you.</li>
            )}
            <li>{rules.endOnInsults ? "After one warning, insults aimed at the interviewer or hateful language about anyone end the interview. " : "Insults and hateful language are noted in the report. "}A threat ends it right away. Quoting what someone else said is fine, and so is being loud but polite. Words that may have been misheard, or that look involuntary, are never held against you.</li>
            <li>Didn&apos;t catch the question? Say <strong>&ldquo;Could you repeat that?&rdquo;</strong> at the start of your answer, or press <strong>Repeat question</strong>. It plays again and your answer starts fresh.</li>
            <li>If you give a whole answer in a language that isn&apos;t on, the interviewer asks for it in English, and you can turn that language on right there. It&apos;s never held against you.</li>
            <li>Not sure what it&apos;s asking? Say <strong>&ldquo;What do you mean?&rdquo;</strong> to hear it in simpler words. <strong>&ldquo;How long do I have?&rdquo;</strong> gets the time limit, and <strong>&ldquo;Skip this question&rdquo;</strong> moves on (the report lists what you skipped). Say only that, with nothing else.</li>
            {rules.endOnEmpty ? (
              <li>Three answers in a row that make no sense, or three with no words (silence, or only sounds like &ldquo;mmm&rdquo;), end the interview. It still uses one of your daily interviews.</li>
            ) : (
              <li>If no words are heard, the interviewer asks again.</li>
            )}
            <li>If you say you may hurt yourself, the interview stops and shows where to get help. Nobody is watching interviews live.</li>
            <li>Click <strong>Done answering</strong> when you&apos;ve finished. The interviewer replies within a few seconds.</li>
            <li>An answer can run 3 minutes. You&apos;ll get a warning at 2:30, and the answer is submitted automatically at 3:00. Need more time? Turn on <strong>+2 minutes</strong> in <Link href="/settings#advanced">Settings → Advanced</Link>, and the warning gets a button that adds two minutes, as often as you need.</li>
            <li><strong>Focus mode</strong> (Settings → Advanced) hides the transcript and timer. <strong>Camera self-view</strong> shows your camera so you can practice eye contact; it&apos;s never recorded.</li>
            <li>The live transcript lets you see what&apos;s being heard. Click <strong>Hide</strong> if it distracts you.</li>
            <li>There are no scores during the interview. Feedback comes only in the report.</li>
            <li><strong>End interview</strong> stops at any time. You&apos;ll still get a report on the answers you gave.</li>
          </ul>
        </section>
        <section className="card stack">
          <h2>3. Your report</h2>
          <p>It&apos;s ready within about a minute and starts with your <strong>top 3 things to fix</strong>. Then each answer gets a short note with a quote from what you said, and four measures:</p>
          <div className="table-wrap">
            <table className="data">
              <thead><tr><th>Measure</th><th>What it is</th><th>Flagged when</th></tr></thead>
              <tbody>
                <tr><td>Filler words</td><td>&ldquo;um&rdquo;, &ldquo;uh&rdquo;, &ldquo;like&rdquo; (as filler), &ldquo;you know&rdquo;, &ldquo;I mean&rdquo;, &ldquo;sort of&rdquo;, &ldquo;kind of&rdquo;, &ldquo;basically&rdquo;{rules.countHesitations ? <>, and sounds like &ldquo;hmm&rdquo;, &ldquo;ehh&rdquo; or &ldquo;er&rdquo;</> : <>. Sounds like &ldquo;hmm&rdquo;, &ldquo;ehh&rdquo; or &ldquo;er&rdquo; are listed separately</>}. Our transcription often leaves those sounds out, so you may have said more than we count.</td><td>More than 5 per minute</td></tr>
                <tr><td>Answer length</td><td>From your first word to Done answering</td><td>Under 30 seconds, or over 2 minutes (over two thirds of the time if you added time)</td></tr>
                <tr><td>Rambling</td><td>Repeating a point, or never reaching a result</td><td>When the analyzer finds it (it quotes where)</td></tr>
                <tr><td>Time to start</td><td>From the end of the question to your first word</td><td>Over 10 seconds</td></tr>
              </tbody>
            </table>
          </div>
          <p>If you often repeat sounds or words, the report points it out. If you stutter, or don&apos;t want it mentioned, turn that off in <Link href="/settings#advanced">Settings → Advanced</Link>. It never counts as rambling or nerves.</p>
          <p>The report is in English. Quotes in another language appear exactly as you said them, with a translation. Filler words are counted in English only.</p>
          <p className="muted small">Rate how useful the report was (1–5). Your rating helps improve LLMterview.</p>
        </section>
        <section className="card stack">
          <h2>History and privacy</h2>
          <ul className="stack-sm" style={{ margin: 0, paddingLeft: 20 }}>
            <li><Link href="/history">History</Link> keeps every interview, with the full transcript, the audio of each question and answer side by side, and the report.</li>
            <li>Your voice and transcripts are saved. The team and the instructor can read and hear them to improve the product. No one else can open your interviews.</li>
            <li>Deleting an interview removes it from your History, but the team keeps its copy.</li>
            <li>Recordings go only to the AI services that process them: Deepgram (speech to text, and the interviewer&apos;s voice) and Anthropic Claude (questions, follow-ups and the report).</li>
          </ul>
        </section>
        <section className="card stack">
          <h2>Troubleshooting</h2>
          <details className="disclosure"><summary><strong>The microphone is blocked</strong><Icon name="expand" className="chev" /></summary>
            <p className="muted" style={{ marginTop: 8 }}>Click the icon at the left of the address bar, set Microphone to Allow, and reload. On iPhone: Settings → Apps → Safari → Microphone. On Windows and Mac, also check the system privacy settings allow your browser to use the microphone.</p>
          </details>
          <details className="disclosure"><summary><strong>I can&apos;t hear the interviewer</strong><Icon name="expand" className="chev" /></summary>
            <p className="muted" style={{ marginTop: 8 }}>Turn the volume up and check that your phone isn&apos;t on silent. The question is always shown on screen too, so you can still answer.</p>
          </details>
          <details className="disclosure"><summary><strong>It said it didn&apos;t catch my answer</strong><Icon name="expand" className="chev" /></summary>
            <p className="muted" style={{ marginTop: 8 }}>Nothing was transcribed, so you&apos;re asked to answer again. Move closer to the microphone, or pick a different one on the Setup screen.</p>
          </details>
          <details className="disclosure"><summary><strong>The AI had a problem</strong><Icon name="expand" className="chev" /></summary>
            <p className="muted" style={{ marginTop: 8 }}>LLMterview tells you and tries once more. If it fails again, the interview is saved as failed with what was captured, and doesn&apos;t count toward your daily limit. If only the report fails, open the interview later and click Retry.</p>
          </details>
          <details className="disclosure"><summary><strong>The connection was lost</strong><Icon name="expand" className="chev" /></summary>
            <p className="muted" style={{ marginTop: 8 }}>The answers you already gave are saved. The interview shows in History as ended early, you get a report on those answers, and it counts toward your daily limit.</p>
          </details>
          <details className="disclosure"><summary><strong>Which browsers work?</strong><Icon name="expand" className="chev" /></summary>
            <p className="muted" style={{ marginTop: 8 }}>Current Chrome, Edge and Safari, on a computer or a phone. Headphones give the cleanest recording.</p>
          </details>
        </section>
      </div>
    </main>
  );
}

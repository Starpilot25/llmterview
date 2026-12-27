import Link from "next/link";
import type { ReactNode } from "react";
import { Icon, type IconName } from "@/components/Icon";
import { FOLLOWUP_TEXT, type InterviewRules } from "@/lib/rules";
import "../../landing.css"; // the mini screens (.lp-mini)
import "./help.css";

// Pictures first, few words (DECISIONS.md #76). Drawings are hidden from screen readers,
// so the text next to each one has to say everything the drawing does.

type Zone = { to: number; kind: "ok" | "flag" };

/** A bar split into zones (positions in %), with labels under it. */
function Bar({ zones, ticks }: { zones: Zone[]; ticks: [at: number, label: string][] }) {
  return (
    <div className="hp-bar" aria-hidden="true">
      <div className="hp-track">
        {zones.map((z, i) => (
          <i key={z.to} className={z.kind} style={{ width: `${z.to - (zones[i - 1]?.to ?? 0)}%` }} />
        ))}
      </div>
      <div className="hp-ticks">
        {ticks.map(([at, label]) => (
          <span key={label} className={at === 0 ? "first" : at === 100 ? "last" : undefined} style={{ left: `${at}%` }}>{label}</span>
        ))}
      </div>
    </div>
  );
}

function Measure({ name, what, flagged, children }: { name: string; what: string; flagged: string; children: ReactNode }) {
  return (
    <li className="hp-measure">
      <h3>{name}</h3>
      <p className="muted small">{what}</p>
      {children}
      <p className="small hp-flagged"><Icon name="warning" size={16} /><span>Flagged: {flagged}</span></p>
    </li>
  );
}

function Item({ icon, title, children }: { icon: IconName; title: string; children: ReactNode }) {
  return (
    <li className="hp-item">
      <span className="hp-ico"><Icon name={icon} /></span>
      <div>
        <h3>{title}</h3>
        <p className="muted small">{children}</p>
      </div>
    </li>
  );
}

const SAY: [phrase: string, icon: IconName, result: string][] = [
  ["Could you repeat that?", "replay", "Plays the question again"],
  ["What do you mean?", "help", "Asks it in simpler words"],
  ["How long do I have?", "timer", "Tells you the time limit"],
  ["Skip this question", "arrowForward", "Moves to the next one"],
];

export function HelpView({ rules }: { rules: InterviewRules }) {
  return (
    <main className="page hp">
      <div className="page-head">
        <div className="stack-sm">
          <h1>How LLMterview works</h1>
          <p className="muted">Practice a behavioral interview out loud, then see what to fix.</p>
        </div>
      </div>

      <div className="hp-sections">
        <ol className="hp-steps">
          <li className="card lp-step">
            <h2 className="lp-step-n">1 · Set up</h2>
            <div className="lp-mini" aria-hidden="true">
              <div className="lp-mini-field">Software intern</div>
              <div className="lp-mini-seg"><span className="on">Short · 3</span><span>Standard · 5</span></div>
              <div className="meter"><i style={{ width: "62%" }} /></div>
              <span className="lp-mini-ok">We can hear you</span>
            </div>
            <p>Pick a role and 3 or 5 questions, then check your microphone.</p>
          </li>
          <li className="card lp-step">
            <h2 className="lp-step-n">2 · Talk</h2>
            <div className="lp-mini lp-mini-center" aria-hidden="true">
              <div className="lp-mini-orb" />
              <span className="lp-mini-sub">Listening to you · 1:12</span>
              <span className="lp-mini-btn">Done answering</span>
            </div>
            <p>Answer out loud. {FOLLOWUP_TEXT[rules.followups]}</p>
          </li>
          <li className="card lp-step">
            <h2 className="lp-step-n">3 · Improve</h2>
            <div className="lp-mini" aria-hidden="true">
              <strong>Top 3 things to fix</strong>
              <span>1. Get to the result sooner.</span>
              <span>2. Cut filler words.</span>
              <span>3. Give numbers.</span>
              <span className="lp-mini-flag">Filler words: 7.7 per min</span>
            </div>
            <p>Your report is ready in about a minute.</p>
          </li>
        </ol>

        <ul className="hp-facts" aria-label="Good to know">
          <li><Icon name="history" size={18} />3 interviews a day</li>
          <li><Icon name="language" size={18} />Add up to 2 languages besides English</li>
          <li><Icon name="chart" size={18} />No scores until the report</li>
        </ul>

        <section className="card hp-card" aria-labelledby="hp-talk">
          <h2 id="hp-talk">While you answer</h2>
          <div className="hp-answer">
            <div className="hp-clock" aria-hidden="true">
              <span className="hp-warn"><Icon name="timer" size={16} />2:30 warning</span>
              <Bar zones={[{ to: 83.33, kind: "ok" }, { to: 100, kind: "flag" }]} ticks={[[0, "0:00"], [100, "3:00 sent for you"]]} />
            </div>
            <ul className="hp-grid">
              <Item icon="pause" title="Pausing is fine">It never ends your turn. Click <strong>Done answering</strong> when you finish.</Item>
              <Item icon="timer" title="3 minutes per answer">You get a warning at 2:30. For more time, turn on +2 minutes in <Link href="/settings#advanced">Settings</Link>.</Item>
            </ul>
          </div>
          <h3 className="hp-sub">Things you can say</h3>
          <ul className="hp-say">
            {SAY.map(([phrase, icon, result]) => (
              <li key={phrase}>
                <span className="hp-bubble">&ldquo;{phrase}&rdquo;</span>
                <span className="hp-result"><Icon name={icon} size={18} />{result}</span>
              </li>
            ))}
          </ul>
          <p className="muted small">Say only that, with nothing else.</p>
        </section>

        <section className="card hp-card" aria-labelledby="hp-stop">
          <h2 id="hp-stop">What ends an interview early</h2>
          <ul className="hp-grid">
            <Item icon="stop" title="You click End interview">You still get a report on the answers you gave.</Item>
            <Item icon="warning" title={rules.endOnInsults ? "Threats, or repeated insults" : "Threats"}>
              {rules.endOnInsults ? "A threat ends it right away. Insults and hateful language get one warning first." : "A threat ends it right away. Insults and hateful language are noted in the report."} Quoting someone else is fine.
            </Item>
            {rules.endOnEmpty ? <Item icon="micOff" title="Three empty answers in a row">Either silent or making no sense.</Item> : null}
            <Item icon="heart" title="You say you may hurt yourself">It stops and shows where to get help. Nobody is watching live.</Item>
          </ul>
          {rules.comments ? <p className="muted small">If you sound angry, nervous or off track, the interviewer may say so before its next question.</p> : null}
        </section>

        <section className="card hp-card" aria-labelledby="hp-report">
          <div className="hp-head">
            <h2 id="hp-report">What the report measures</h2>
            <div className="hp-key" aria-hidden="true"><span><i className="ok" />Good</span><span><i className="flag" />Flagged</span></div>
          </div>
          <ul className="hp-measures">
            <Measure name="Filler words" what="“um”, “like”, “you know”" flagged="more than 5 a minute">
              <Bar zones={[{ to: 50, kind: "ok" }, { to: 100, kind: "flag" }]} ticks={[[0, "0"], [50, "5"], [100, "10 a minute"]]} />
            </Measure>
            <Measure name="Answer length" what="From your first word to Done" flagged={rules.flagShortFollowups ? "under 30 seconds or over 2 minutes" : "under 30 seconds or over 2 minutes; follow-ups have no minimum"}>
              <Bar zones={[{ to: 16.67, kind: "flag" }, { to: 66.67, kind: "ok" }, { to: 100, kind: "flag" }]} ticks={[[16.67, "0:30"], [66.67, "2:00"], [100, "3:00"]]} />
            </Measure>
            <Measure name="Time to start" what="From the question to your first word" flagged="over 10 seconds">
              <Bar zones={[{ to: 50, kind: "ok" }, { to: 100, kind: "flag" }]} ticks={[[0, "0"], [50, "10"], [100, "20 seconds"]]} />
            </Measure>
            <Measure name="Rambling" what="Whether you reach a result" flagged="repeating a point, or no result">
              <svg className="hp-paths" viewBox="0 0 240 46" aria-hidden="true">
                <path className="ok" d="M6 10H220m-7-6 7 6-7 6" />
                <path className="flag" d="M6 38C32 38 48 34 48 27S28 18 28 27S44 38 70 38C96 38 112 34 112 27S92 18 92 27S108 38 134 38C160 38 176 34 176 27S156 18 156 27S172 38 198 38" />
              </svg>
            </Measure>
          </ul>
          <p className="muted small">
            {rules.countHesitations ? "Sounds like “hmm” and “er” count as fillers too" : "Sounds like “hmm” and “er” are listed separately"}, but transcription often misses them. Fillers are counted in English only. If you stutter, you can turn off notes about repeated words in <Link href="/settings#advanced">Settings</Link>.
          </p>
          <p className="muted small">
            The report also recommends a structure for each answer, such as STAR or SOAR. You can get a hint under each question during the interview, and the report grades how closely you followed it. To turn that off, use “Answer structure hints and grade” in <Link href="/settings#advanced">Settings</Link>.
          </p>
        </section>

        <section className="card hp-card" aria-labelledby="hp-privacy">
          <h2 id="hp-privacy">Who can hear your interviews</h2>
          <div className="hp-flow">
            <div className="hp-node main">
              <Icon name="mic" size={28} />
              <strong>Your voice and transcript</strong>
              <span className="small">Saved with every interview</span>
            </div>
            <span className="hp-arrow" aria-hidden="true"><Icon name="arrowForward" size={24} /></span>
            <ul className="hp-nodes">
              <li className="hp-node"><Icon name="history" /><span><strong>You</strong>, in <Link href="/history">History</Link></span></li>
              <li className="hp-node"><Icon name="team" /><span><strong>The team and the instructor</strong>, to improve the product</span></li>
              <li className="hp-node"><Icon name="sparkle" /><span><strong>Two AI services</strong>: Deepgram for speech, Anthropic Claude for questions and reports</span></li>
            </ul>
          </div>
          <ul className="hp-grid">
            <Item icon="lock" title="No one else can open them">Other users can&apos;t see your interviews.</Item>
            <Item icon="delete" title="Deleting hides it from you">It leaves your History, but the team keeps its copy.</Item>
          </ul>
        </section>

        <section className="card hp-card" aria-labelledby="hp-fix">
          <h2 id="hp-fix">Fix a problem</h2>
          <ul className="hp-grid">
            <Item icon="micOff" title="Microphone blocked">Click the icon left of the web address, allow the microphone and reload. On iPhone: Settings → Apps → Safari → Microphone.</Item>
            <Item icon="volume" title="Can’t hear the interviewer">Turn up the volume and turn off silent mode. The question is on screen too.</Item>
            <Item icon="mic" title="It didn’t catch your answer">Move closer, or pick another microphone in Setup.</Item>
            <Item icon="error" title="The AI had a problem">It tries again by itself. If the interview still fails, it doesn&apos;t use up your daily limit.</Item>
            <Item icon="refresh" title="Connection lost">Finished answers are saved and you get a report on them. It counts toward your daily limit.</Item>
            <Item icon="check" title="Browsers that work">Tested in Chrome, Edge and Safari, on a computer or phone. Others may work too. If something doesn’t, update your browser.</Item>
          </ul>
        </section>
      </div>
    </main>
  );
}

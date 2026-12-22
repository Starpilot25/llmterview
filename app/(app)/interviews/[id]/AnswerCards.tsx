"use client";
import type { ReactNode } from "react";
import { Icon } from "@/components/Icon";
import { formatDuration, LENGTH_MIN_SEC, likeIndexes } from "@/lib/measures";
import { rulesOf } from "@/lib/rules";
import { findWords } from "@/lib/timeline";
import type { ViewTurn } from "@/lib/turnPrivacy";
import type { Interview, Report, TurnMeasures } from "@/lib/types";
import { AnswerPlayer, QuestionAudio } from "./AnswerPlayer";
import { StructureBox } from "./StructureBox";

/** What went wrong, by name. Nothing is said when nothing did. */
function problems(turns: TurnMeasures[]): string[] {
  const out = new Set<string>();
  for (const m of turns) {
    if (m.fillerFlagged) out.add("Many filler words");
    if (m.lengthFlagged) out.add((m.answerLengthSec ?? 0) >= LENGTH_MIN_SEC ? "Too long" : m.kind === "question" ? "Too short" : "Short follow-up");
    if (m.rambling) out.add("Rambling");
    if (m.startFlagged) out.add("Slow start");
  }
  return [...out];
}

const list = (n: Record<string, number>) => Object.entries(n).map(([k, c]) => `“${k}” ×${c}`).join(", ");

const nameOf = (t: ViewTurn) => `${t.kind === "followup" ? `${t.followupNumber === 2 ? "second " : ""}follow-up to question` : "question"} ${t.mainIndex + 1}`;
const audioUrl = (id: string, t: ViewTurn, kind: "question" | "answer") => `/api/interviews/${id}/turns/${t.id}/audio?kind=${kind}`;

/** Plays the interviewer's voice. It sits right beside the written question. */
function AskedAloud({ id, turn: t }: { id: string; turn: ViewTurn }) {
  return t.questionAudioPath ? <QuestionAudio src={audioUrl(id, t, "question")} label={`the interviewer ask ${nameOf(t)}`} /> : null;
}

function Exchange({ interview: i, turn: t, report, isStaff }: { interview: Interview; turn: ViewTurn; report: Report | null; isStaff: boolean }) {
  const rules = rulesOf(i);
  const followup = t.kind === "followup";
  const simpler = t.simplerText && t.simplerText !== t.text;
  const answer = report?.answers.find((a) => a.mainIndex === t.mainIndex);
  const m = answer?.turns.find((x) => x.turnId === t.id) ?? null;
  const noises = t.noiseTries ?? 0;
  // Older reports saved how many "like"s were fillers, not which ones
  const likes = m && !m.likeAt && m.fillerBreakdown.like && m.fillerBreakdown.like !== likeIndexes(t.words).length ? m.fillerBreakdown.like : 0;
  return (
    <div className="ex">
      {followup || t.toneNote || simpler ? (
        <div>
          {followup ? <span className="ex-label">{t.followupNumber === 2 ? "Second follow-up" : "Follow-up"}</span> : null}
          {t.toneNote ? <p className="tone-note small">{t.toneNote}</p> : null}
          {followup ? <div className="ask"><AskedAloud id={i.id} turn={t} /><p className="ex-text">{t.text}</p></div> : null}
          {simpler ? <p className="muted small">In simpler words: {t.simplerText}</p> : null}
        </div>
      ) : null}
      {t.answerTranscript ? (
        <AnswerPlayer turn={t} src={t.answerAudioPath ? audioUrl(i.id, t, "answer") : null} label={`your answer to ${nameOf(t)}`} measures={m} quote={answer?.quote ?? null} hasMin={!followup || rules.flagShortFollowups} countHesitations={rules.countHesitations}>
          {t.autoSubmitted ? <span className="chip flag">Stopped at {formatDuration(t.limitSec ?? 180)}</span> : null}
          {t.repeats ? <span className="chip">Asked to repeat{t.repeats > 1 ? ` ×${t.repeats}` : ""}</span> : null}
          {t.asks?.map((a) => <span key={a} className="chip">{a === "rephrase" ? "Asked what it meant" : a === "ai" ? "Asked if it was a person" : "Asked about time"}</span>)}
          {isStaff && t.toneUnsure ? <span className="chip" title={t.toneEvidence ?? undefined}>Tone unsure: possibly misheard or involuntary</span> : null}
          {isStaff && t.tone && t.tone !== "neutral" ? <span className="chip flag" title={t.toneEvidence ?? undefined}>Tone: {t.tone}{t.loudness?.shouting ? ` · loud ${t.loudness.loudSec}s` : ""}</span> : null}
          {isStaff && t.injectionSignals?.length ? <span className="chip err ex-long">Possible prompt injection: {t.injectionSignals.join(", ")}</span> : null}
        </AnswerPlayer>
      ) : (
        <p className="muted small">{t.skipped ? (report ? "You asked to skip this, so it has no feedback. In a real interview, try to give the closest example you have." : "Skipped") : "Not answered"}</p>
      )}
      {m?.rambling && m.ramblingReason ? (
        <p className="ex-why"><i aria-hidden="true" /><span>{m.ramblingReason}{m.ramblingQuoteEnglish ? <span className="muted"> In English: &ldquo;{m.ramblingQuoteEnglish}&rdquo;</span> : null}</span></p>
      ) : null}
      {m?.rambling && m.ramblingQuote && !findWords(m.ramblingQuote, t.words) ? <blockquote className="quote small"><span dir="auto">&ldquo;{m.ramblingQuote}&rdquo;</span></blockquote> : null}
      {likes ? <p className="muted small">&ldquo;Like&rdquo; was also a filler {likes === 1 ? "once" : `${likes} times`}. This older report didn&apos;t save where.</p> : null}
      {m?.hesitations ? <p className="muted small">Also heard, but not counted as fillers: {list(m.hesitations)}</p> : null}
      {m?.otherLanguage ? <p className="muted small">Part of this answer wasn&apos;t in English. Filler words are marked in English only.</p> : null}
      {noises ? <p className="muted small">{noises === 1 ? "One attempt" : `${noises} attempts`} had only sounds like &ldquo;mmm&rdquo; or &ldquo;ehh&rdquo;, so the question was asked again.</p> : null}
    </div>
  );
}

/** Every question with its answer, follow-ups and feedback together. Without a report, the same cards with no feedback. */
export function AnswerCards({ interview: i, turns, report, isStaff }: { interview: Interview; turns: ViewTurn[]; report: Report | null; isStaff: boolean }) {
  const shown = turns.filter((t) => t.answerTranscript || t.questionAudioPath || t.skipped || t.noiseTries);
  const numbers = [...new Set(shown.map((t) => t.mainIndex))].sort((a, b) => a - b);
  if (!numbers.length) return i.status === "in_progress" ? null : <section className="card"><p className="muted">No answers were recorded in this interview.</p></section>;
  return numbers.map((q, k) => {
    const n = q + 1;
    const mine = shown.filter((t) => t.mainIndex === q).sort((a, b) => a.order - b.order);
    const main = mine.find((t) => t.kind === "question");
    const followups = mine.filter((t) => t.kind === "followup");
    const a = report?.answers.find((x) => x.mainIndex === q);
    const composure = report?.composure?.find((c) => c.answerNumber === n);
    const repeats = report?.repeats?.find((r) => r.answerNumber === n);
    const quoteShown = a && mine.some((t) => findWords(a.quote, t.words)); // highlighted in a transcript
    const notes: ReactNode[] = [];
    if (composure) notes.push(<li key="c"><strong>Composure:</strong> {composure.text}</li>);
    if (repeats) {
      notes.push(
        <li key="r">
          <strong>Repeated sounds or words:</strong> about {repeats.count} times, such as {repeats.examples.map((e) => `“${e}”`).join(", ")}. Slowing down and pausing between phrases can help. If you stutter, or don&apos;t want this mentioned, turn it off in <a href="/settings#advanced">Settings</a>. It affects nothing else here.
        </li>,
      );
    }
    return (
      <details key={q} id={`answer-${n}`} className="card disclosure answer" open={k === 0 && i.endReason !== "support" ? true : undefined}>
        <summary>
          <span className="chip info">Answer {n}</span>
          <div className="ask">
            {main ? <AskedAloud id={i.id} turn={main} /> : null}
            <h3>{main?.text ?? a?.question}</h3>
          </div>
          {main?.skipped ? <span className="chip">Skipped</span> : null}
          {typeof a?.structure?.score === "number" ? <span className="chip">Structure {a.structure.score}%</span> : null}
          {a ? problems(a.turns).map((p) => <span key={p} className="chip flag">{p}</span>) : null}
          <Icon name="expand" className="chev" />
        </summary>
        <div className="stack" style={{ marginTop: 16 }}>
          {a ? <p>{a.note}</p> : null}
          {a && !quoteShown ? <blockquote className="quote"><span dir="auto">&ldquo;{a.quote}&rdquo;</span></blockquote> : null}
          {a?.quoteEnglish ? <p className="muted small">The quoted part in English: &ldquo;{a.quoteEnglish}&rdquo;</p> : null}
          {notes.length ? <ul className="ex-notes">{notes}</ul> : null}
          {report && i.structures?.[q] ? <StructureBox recommended={i.structures[q]} grade={a?.structure ?? null} skipped={!!i.structureGrading && !!main?.skipped} /> : null}
          {main ? <Exchange interview={i} turn={main} report={report} isStaff={isStaff} /> : null}
          {followups.length ? (
            <div className="thread">
              {followups.map((t) => <Exchange key={t.id} interview={i} turn={t} report={report} isStaff={isStaff} />)}
            </div>
          ) : null}
        </div>
      </details>
    );
  });
}

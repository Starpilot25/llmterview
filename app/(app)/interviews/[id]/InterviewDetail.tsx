"use client";
import { languageName } from "@/lib/languages";
import { Fragment, useCallback, useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { Icon } from "@/components/Icon";
import { api, Banner, ConfirmDialog, LocalDate, Snackbar } from "@/components/ui";
import { TextField } from "@/components/TextField";
import { formatDuration } from "@/lib/measures";
import { RULE_KEYS, RULE_NAMES, rulesLabel, ruleValue } from "@/lib/rules";
import { statusLabel, type Agreement, type AiCallLog, type Interview, type Rating, type Report, type Turn, type TurnMeasures } from "@/lib/types";

type T = Omit<Turn, "answerWords">;

function MeasureCircle({ name, value, flagged, status }: { name: string; value: string; flagged: boolean; status: string }) {
  return (
    <div className="mc">
      <div className={`mc-ring ${flagged ? "flag" : "ok"}`}>
        <span className="mc-val">{value}</span>
      </div>
      <span className="mc-name">{name}</span>
      <span className={`mc-status ${flagged ? "flag" : "ok"}`}>
        <Icon name={flagged ? "warning" : "check"} size={14} />
        {status}
      </span>
    </div>
  );
}

function TurnMeasuresView({ m, label }: { m: TurnMeasures; label: string }) {
  const breakdown = Object.entries(m.fillerBreakdown)
    .filter(([, n]) => n > 0)
    .map(([k, n]) => `"${k}" ×${n}`)
    .join(", ");
  return (
    <div className="stack-sm">
      <span className="tiny muted" style={{ fontWeight: 650, textTransform: "uppercase", letterSpacing: ".05em" }}>{label}</span>
      <div className="mcs">
        <MeasureCircle name="Filler words" value={String(m.fillerCount)} flagged={m.fillerFlagged} status={m.fillerPerMin !== null ? `${m.fillerFlagged ? "Flagged" : "OK"} · ${m.fillerPerMin}/min` : "OK"} />
        <MeasureCircle name="Answer length" value={formatDuration(m.answerLengthSec)} flagged={m.lengthFlagged} status={m.lengthFlagged ? ((m.answerLengthSec ?? 0) < 30 ? "Flagged: under 30 s" : `Flagged: over ${formatDuration(m.lengthMaxSec ?? 120)}`) : "OK"} />
        <MeasureCircle name="Rambling" value={m.rambling ? "Yes" : "No"} flagged={m.rambling} status={m.rambling ? "Flagged: see below" : "OK"} />
        <MeasureCircle name="Time to start" value={m.timeToStartSec !== null ? `${Math.round(m.timeToStartSec)}s` : "—"} flagged={m.startFlagged} status={m.startFlagged ? "Flagged: over 10 s" : "OK"} />
      </div>
      {breakdown ? <p className="tiny muted">Fillers: {breakdown}</p> : null}
      {m.hesitations ? (
        <p className="tiny muted">
          Also heard, not counted: {Object.entries(m.hesitations).map(([k, n]) => `"${k}" ×${n}`).join(", ")}
        </p>
      ) : null}
      {m.otherLanguage ? <p className="tiny muted">Part of this answer wasn&apos;t in English. Filler words are counted in English only.</p> : null}
      {m.rambling ? (
        <div className="stack-sm">
          {m.ramblingReason ? <p className="small">{m.ramblingReason}</p> : null}
          {m.ramblingQuote ? <blockquote className="quote small">
              <span dir="auto" style={{ display: "block" }}>&ldquo;{m.ramblingQuote}&rdquo;</span>
              {m.ramblingQuoteEnglish ? <span className="muted" style={{ display: "block" }}>In English: &ldquo;{m.ramblingQuoteEnglish}&rdquo;</span> : null}
            </blockquote> : null}
        </div>
      ) : null}
    </div>
  );
}

function ReportBody({ report }: { report: Report }) {
  return (
    <div className="stack">
      <section className="card stack" aria-labelledby="fix">
        <h2 id="fix">Top 3 things to fix</h2>
        <ol className="fixes">
          {report.fixes.map((f, k) => (
            <li key={k}>
              <span>{f.text}</span>
            </li>
          ))}
        </ol>
      </section>
      {report.composure?.length ? (
        <section className="card stack" aria-labelledby="composure">
          <h2 id="composure">Composure</h2>
          <p className="muted small" style={{ margin: 0 }}>How you came across, from your words and your volume.</p>
          <ul className="stack-sm" style={{ margin: 0, paddingLeft: 20 }}>
            {report.composure.map((c) => (
              <li key={c.answerNumber}>{c.text}</li>
            ))}
          </ul>
        </section>
      ) : null}
      {report.repeats?.length ? (
        <section className="card stack" aria-labelledby="repeats">
          <h2 id="repeats">Repeated sounds and words</h2>
          <ul className="stack-sm" style={{ margin: 0, paddingLeft: 20 }}>
            {report.repeats.map((r) => (
              <li key={r.answerNumber}>Answer {r.answerNumber}: about {r.count} times, for example {r.examples.map((e) => `"${e}"`).join(", ")}.</li>
            ))}
          </ul>
          <p className="muted small" style={{ margin: 0 }}>
            A real interviewer may notice this. Slowing down and pausing between phrases can help. If you stutter, or don&apos;t want this mentioned, turn it off in <a href="/settings#advanced">Settings → Advanced</a>. It doesn&apos;t affect anything else in this report.
          </p>
        </section>
      ) : null}
      {report.noises?.length ? (
        <section className="card stack" aria-labelledby="noises">
          <h2 id="noises">Sounds without words</h2>
          <ul className="stack-sm" style={{ margin: 0, paddingLeft: 20 }}>
            {report.noises.map((n, k) => (
              <li key={k}>{n.kind === "question" ? `Question ${n.questionNumber}` : `Follow-up to question ${n.questionNumber}`}: {n.times === 1 ? "one attempt" : `${n.times} attempts`} had only sounds like &ldquo;mmm&rdquo; or &ldquo;ehh&rdquo;, so the question was asked again.</li>
            ))}
          </ul>
        </section>
      ) : null}
      {report.skipped?.length ? (
        <section className="card stack" aria-labelledby="skipped">
          <h2 id="skipped">Skipped</h2>
          <p className="muted small" style={{ margin: 0 }}>You asked to skip these, so they have no feedback. In a real interview, try to give the closest example you have.</p>
          <ul className="stack-sm" style={{ margin: 0, paddingLeft: 20 }}>
            {report.skipped.map((s, k) => (
              <li key={k}>{s.kind === "question" ? `Question ${s.questionNumber}` : `Follow-up to question ${s.questionNumber}`}: {s.question}</li>
            ))}
          </ul>
        </section>
      ) : null}
      {report.answers.map((a, k) => (
        <details key={k} className="card disclosure" open={k === 0}>
          <summary>
            <span className="chip info">Answer {a.mainIndex + 1}</span>
            <h3 style={{ flex: 1, minWidth: 0 }}>{a.question}</h3>
            {a.turns.some((t) => t.fillerFlagged || t.lengthFlagged || t.rambling || t.startFlagged) ? <span className="chip flag">Flags</span> : null}
            <Icon name="expand" className="chev" />
          </summary>
          <div className="stack" style={{ marginTop: 16 }}>
            <p>{a.note}</p>
            <div className="stack-sm">
              <span className="small muted">You said:</span>
              <blockquote className="quote">
                <span dir="auto" style={{ display: "block" }}>&ldquo;{a.quote}&rdquo;</span>
                {a.quoteEnglish ? <span className="muted small" style={{ display: "block", marginTop: 4 }}>In English: &ldquo;{a.quoteEnglish}&rdquo;</span> : null}
              </blockquote>
            </div>
            {a.turns.map((m, k) => (
              <TurnMeasuresView key={m.turnId} m={m} label={m.kind === "question" ? "Your answer" : k > 1 ? "Your answer to the second follow-up" : "Your answer to the follow-up"} />
            ))}
          </div>
        </details>
      ))}
    </div>
  );
}

const PEER_QUESTIONS: { key: "followupsConnected" | "reportSpecific"; q: string }[] = [
  { key: "followupsConnected", q: "Did each follow-up feel connected to what you'd just said?" },
  { key: "reportSpecific", q: "Was this report specific to your answers, not advice that could fit anyone?" },
];
const AGREE_LABEL: Record<Agreement, string> = { yes: "Yes", somewhat: "Somewhat", no: "No" };

function RatingBox({ interviewId, initial, canRate }: { interviewId: string; initial: Rating | null; canRate: boolean }) {
  const [score, setScore] = useState<number | null>(initial?.score ?? null);
  const [comment, setComment] = useState(initial?.comment ?? "");
  const [answers, setAnswers] = useState<Partial<Record<"followupsConnected" | "reportSpecific", Agreement>>>({
    followupsConnected: initial?.followupsConnected ?? undefined,
    reportSpecific: initial?.reportSpecific ?? undefined,
  });
  const [confusion, setConfusion] = useState(initial?.confusion ?? "");
  const [saved, setSaved] = useState<boolean>(!!initial);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const save = async (s: number, extra: Partial<{ comment: string; confusion: string; answers: typeof answers }> = {}) => {
    setBusy(true);
    setErr(null);
    const r = await api(`/api/interviews/${interviewId}/rating`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ score: s, comment: extra.comment ?? comment, confusion: extra.confusion ?? confusion, ...(extra.answers ?? answers) }),
    });
    setBusy(false);
    if (r.ok) setSaved(true);
    else setErr(r.error);
  };
  if (!canRate) {
    return (
      <section className="card stack-sm">
        <h3>Report rating</h3>
        <p>{initial ? `${initial.score} of 5${initial.comment ? ` — “${initial.comment}”` : ""}` : "Not rated yet."}</p>
        {initial ? (
          <dl className="kv">
            {PEER_QUESTIONS.map((p) => (
              <Fragment key={p.key}>
                <dt>{p.q}</dt>
                <dd>{initial[p.key] ? AGREE_LABEL[initial[p.key]!] : "No answer"}</dd>
              </Fragment>
            ))}
            <dt>Where they got confused</dt>
            <dd>{initial.confusion ?? "No answer"}</dd>
          </dl>
        ) : null}
      </section>
    );
  }
  return (
    <section className="card stack" aria-labelledby="rate">
      <h2 id="rate">How useful was this report?</h2>
      <div className="stars" role="group" aria-label="Rating from 1 to 5">
        {[1, 2, 3, 4, 5].map((n) => (
          <button
            key={n}
            aria-pressed={score === n}
            aria-label={`${n} of 5`}
            disabled={busy}
            onClick={() => {
              setScore(n);
              setSaved(false);
              save(n);
            }}
          >
            {n}
          </button>
        ))}
      </div>
      <div className="row tiny muted" style={{ justifyContent: "space-between", maxWidth: 280 }}>
        <span>Not useful</span>
        <span>Very useful</span>
      </div>
      {score ? (
        <div className="stack">
          {PEER_QUESTIONS.map((p) => (
            <div className="field" key={p.key}>
              <label id={`pq-${p.key}`}>{p.q}</label>
              <div className="segmented" role="group" aria-labelledby={`pq-${p.key}`} style={{ maxWidth: 360 }}>
                {(Object.keys(AGREE_LABEL) as Agreement[]).map((a) => (
                  <button
                    key={a}
                    type="button"
                    aria-pressed={answers[p.key] === a}
                    disabled={busy}
                    onClick={() => {
                      const next = { ...answers, [p.key]: a };
                      setAnswers(next);
                      setSaved(false);
                      save(score, { answers: next });
                    }}
                  >
                    {answers[p.key] === a ? <Icon name="check" size={18} /> : null}
                    {AGREE_LABEL[a]}
                  </button>
                ))}
              </div>
            </div>
          ))}
          <TextField
            kind="textarea"
            id="confusion"
            label="Anything confusing? (optional)"
            rows={2}
            maxLength={1000}
            value={confusion}
            onChange={(v) => {
              setConfusion(v);
              setSaved(false);
            }}
          />
          <TextField
            kind="textarea"
            id="cmt"
            label="Comment (optional)"
            placeholder="What was most or least useful?"
            rows={3}
            maxLength={1000}
            value={comment}
            onChange={(v) => {
              setComment(v);
              setSaved(false);
            }}
          />
          <div className="row">
            <button className="btn btn-tonal btn-sm" disabled={busy || saved} onClick={() => save(score)}>
              {busy ? <span className="spinner" /> : null}
              {saved ? "Saved" : "Save answers"}
            </button>
            {saved ? (
              <span className="chip ok">
                <Icon name="check" size={16} />
                Saved with the interview
              </span>
            ) : null}
          </div>
        </div>
      ) : null}
      {err ? <Banner kind="error">{err}</Banner> : null}
    </section>
  );
}

function useSharedAudio() {
  const ref = useRef<HTMLAudioElement | null>(null);
  const [current, setCurrent] = useState<string | null>(null);
  const [progress, setProgress] = useState(0);
  const [loading, setLoading] = useState(false);
  const [failed, setFailed] = useState<string | null>(null);
  useEffect(() => () => ref.current?.pause(), []);
  const toggle = (src: string) => {
    if (!ref.current) {
      const a = new Audio();
      a.preload = "none";
      a.addEventListener("timeupdate", () => setProgress(a.duration ? a.currentTime / a.duration : 0));
      a.addEventListener("playing", () => setLoading(false));
      a.addEventListener("ended", () => { setCurrent(null); setProgress(0); });
      a.addEventListener("error", () => { setLoading(false); setFailed(a.dataset.src ?? null); setCurrent(null); });
      ref.current = a;
    }
    const a = ref.current;
    setFailed(null);
    if (current === src) {
      a.pause();
      setCurrent(null);
      return;
    }
    a.pause();
    a.dataset.src = src;
    a.src = src;
    setProgress(0);
    setLoading(true);
    setCurrent(src);
    a.play().catch(() => { setLoading(false); setCurrent(null); setFailed(src); });
  };
  return { current, progress, loading, failed, toggle };
}

function AudioButton({ src, label, player }: { src: string; label: string; player: ReturnType<typeof useSharedAudio> }) {
  const playing = player.current === src;
  return (
    <span className="ab-wrap">
      <button
        type="button"
        className={`ab ${playing ? "on" : ""}`}
        onClick={() => player.toggle(src)}
        aria-label={`${playing ? "Pause" : "Play"} ${label}`}
        aria-pressed={playing}
        style={playing ? { ["--p" as string]: `${Math.round(player.progress * 360)}deg` } : undefined}
      >
        {playing && player.loading ? <span className="spinner" style={{ width: 16, height: 16 }} /> : <Icon name={playing ? "pause" : "volume"} size={20} />}
      </button>
      {player.failed === src ? <span className="tiny" role="alert" style={{ color: "var(--error)" }}>Couldn&apos;t play</span> : null}
    </span>
  );
}

function TranscriptView({ interviewId, turns, isStaff = false }: { interviewId: string; turns: T[]; isStaff?: boolean }) {
  const player = useSharedAudio();
  const shown = turns.filter((t) => t.answerTranscript || t.questionAudioPath || t.skipped || t.noiseTries);
  if (!shown.length) return <section className="card"><p className="muted">No answers were recorded in this interview.</p></section>;
  const url = (t: T, kind: "question" | "answer") => `/api/interviews/${interviewId}/turns/${t.id}/audio?kind=${kind}`;
  return (
    <section className="card">
      <p className="muted small" style={{ marginBottom: 8 }}>Select <Icon name="volume" size={16} /> to hear the interviewer&apos;s question or your answer.</p>
      {shown.map((t) => (
        <div key={t.id} className="tr-turn">
          <div className="tr-q">
            {t.questionAudioPath ? <AudioButton src={url(t, "question")} label={`question ${t.mainIndex + 1}${t.kind === "followup" ? " follow-up" : ""}`} player={player} /> : <span className="ab-spacer" />}
            <div className="stack-sm" style={{ gap: 4 }}>
              <span className="tr-label">{t.kind === "question" ? `Question ${t.mainIndex + 1}` : `${t.followupNumber === 2 ? "Second follow-up" : "Follow-up"} to question ${t.mainIndex + 1}`}</span>
              {t.toneNote ? <p className="tone-note small">{t.toneNote}</p> : null}
              <p className="tr-qtext">{t.text}</p>
              {t.simplerText && t.simplerText !== t.text ? <p className="muted small">In simpler words: {t.simplerText}</p> : null}
            </div>
          </div>
          <div className="tr-a">
            {t.answerAudioPath ? <AudioButton src={url(t, "answer")} label={`your answer to ${t.kind === "question" ? `question ${t.mainIndex + 1}` : `follow-up ${t.mainIndex + 1}`}`} player={player} /> : <span className="ab-spacer" />}
            <div className="stack-sm" style={{ gap: 4 }}>
              <span className="tr-label">
                Your answer{t.answerLengthSec != null ? ` · ${formatDuration(t.answerLengthSec)}` : ""}
                {t.autoSubmitted ? <span className="chip flag" style={{ marginLeft: 8, height: 22, textTransform: "none", letterSpacing: 0 }}>Stopped at {formatDuration(t.limitSec ?? 180)}</span> : null}
                {t.repeats ? <span className="chip" style={{ marginLeft: 8, height: 22, textTransform: "none", letterSpacing: 0 }}>Asked to repeat{t.repeats > 1 ? ` ×${t.repeats}` : ""}</span> : null}
                {t.asks?.map((a) => (
                  <span key={a} className="chip" style={{ marginLeft: 8, height: 22, textTransform: "none", letterSpacing: 0 }}>{a === "rephrase" ? "Asked what it meant" : "Asked about time"}</span>
                ))}
                {t.noiseTries ? <span className="chip" style={{ marginLeft: 8, height: 22, textTransform: "none", letterSpacing: 0 }}>Only sounds, no words ×{t.noiseTries}</span> : null}
                {isStaff && t.toneUnsure ? (
                  <span className="chip" style={{ marginLeft: 8, height: 22, textTransform: "none", letterSpacing: 0 }} title={t.toneEvidence ?? undefined}>Tone unsure: possibly misheard or involuntary</span>
                ) : null}
                {isStaff && t.tone && t.tone !== "neutral" ? (
                  <span className="chip flag" style={{ marginLeft: 8, height: 22, textTransform: "none", letterSpacing: 0 }} title={t.toneEvidence ?? undefined}>
                    Tone: {t.tone}{t.loudness?.shouting ? ` · loud ${t.loudness.loudSec}s` : ""}
                  </span>
                ) : null}
                {isStaff && t.injectionSignals?.length ? (
                  <span className="chip err" style={{ marginLeft: 8, height: 22, textTransform: "none", letterSpacing: 0 }} title={t.injectionSignals.join(", ")}>Possible prompt injection: {t.injectionSignals.join(", ")}</span>
                ) : null}
              </span>
              {t.answerTranscript ? <p className="tr-atext" dir="auto">{t.answerTranscript}</p> : <p className="muted small">{t.skipped ? "Skipped" : "Not answered"}</p>}
            </div>
          </div>
        </div>
      ))}
    </section>
  );
}

function AiLogs({ calls }: { calls: AiCallLog[] }) {
  if (!calls.length) return <section className="card"><p className="muted">No AI calls were logged.</p></section>;
  const total = calls.reduce((s, c) => s + (c.costUsd || 0), 0);
  return (
    <section className="card stack">
      <p className="muted small">{calls.length} calls · total ${total.toFixed(4)}</p>
      {calls.map((c, k) => (
        <details key={c.id ?? k} className="disclosure" style={{ borderTop: "1px solid var(--outline-variant)", paddingTop: 10 }}>
          <summary>
            <span className={`chip ${c.error ? "err" : ""}`}>{c.step}</span>
            <span className="small">{c.model}</span>
            <span className="small muted">{c.promptVersion ?? ""}</span>
            <span className="spacer" />
            <span className="small muted">{c.responseMs} ms · ${c.costUsd.toFixed(4)}</span>
            <Icon name="expand" className="chev" />
          </summary>
          <div className="stack-sm" style={{ marginTop: 10 }}>
            <span className="tiny muted"><LocalDate iso={c.createdAt} withTime /></span>
            {c.error ? <Banner kind="error">{c.error}</Banner> : null}
            <span className="tiny muted">Input</span>
            <pre className="log">{c.input}</pre>
            <span className="tiny muted">Output</span>
            <pre className="log">{c.output ?? "—"}</pre>
          </div>
        </details>
      ))}
    </section>
  );
}

function ReportSkeleton() {
  return (
    <div className="stack" aria-hidden="true">
      <section className="card stack">
        <div className="sk" style={{ width: 220, height: 24 }} />
        {[0, 1, 2].map((k) => (
          <div key={k} className="row" style={{ flexWrap: "nowrap" }}>
            <div className="sk" style={{ width: 32, height: 32, borderRadius: "50%", flex: "none" }} />
            <div className="sk" style={{ height: 16, width: `${[88, 64, 76][k]}%` }} />
          </div>
        ))}
      </section>
      {[0, 1].map((k) => (
        <section key={k} className="card stack">
          <div className="row" style={{ flexWrap: "nowrap" }}>
            <div className="sk" style={{ width: 84, height: 26 }} />
            <div className="sk" style={{ height: 20, width: "60%" }} />
          </div>
          <div className="sk" style={{ height: 14, width: "92%" }} />
          <div className="sk" style={{ height: 14, width: "70%" }} />
          <div className="sk" style={{ height: 44, width: "100%", borderRadius: "0 12px 12px 0" }} />
          <div className="mcs">
            {[0, 1, 2, 3].map((n) => (
              <div key={n} className="mc">
                <div className="sk" style={{ width: 92, height: 92, borderRadius: "50%" }} />
                <div className="sk" style={{ width: 90, height: 12 }} />
                <div className="sk" style={{ width: 60, height: 12 }} />
              </div>
            ))}
          </div>
        </section>
      ))}
    </div>
  );
}

export function InterviewDetail(props: { interview: Interview; turns: T[]; report: Report | null; rating: Rating | null; aiCalls: AiCallLog[] | null; isOwner: boolean; isStaff: boolean }) {
  const { interview: i } = props;
  const router = useRouter();
  const [report, setReport] = useState<Report | null>(props.report);
  const [state, setState] = useState<"idle" | "working" | "retrying" | "error" | "none">(
    props.report || i.status === "failed" || i.status === "in_progress" || i.endReason === "support" ? "idle" : "working",
  );
  const [err, setErr] = useState<string | null>(null);
  const [tab, setTab] = useState<"report" | "transcript" | "logs">("report");
  const [confirmDel, setConfirmDel] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [snack, setSnack] = useState<string | null>(null);
  const [secs, setSecs] = useState(0);
  const started = useRef(false);

  const generate = useCallback(
    async (manual: boolean) => {
      setErr(null);
      setState("working");
      setSecs(0);
      let r = await api<{ kind: "ready"; report: Report } | { kind: "no_answers" }>(`/api/interviews/${i.id}/report`, { method: "POST" });
      if (!r.ok && !manual && (r.code === "ai" || r.status >= 500 || r.status === 0)) {
        setState("retrying");
        r = await api(`/api/interviews/${i.id}/report`, { method: "POST" });
      }
      if (r.ok) {
        if (r.data.kind === "ready") {
          setReport(r.data.report);
          setState("idle");
        } else setState("none");
      } else {
        setErr(r.error);
        setState("error");
      }
    },
    [i.id],
  );

  useEffect(() => {
    if (started.current) return;
    started.current = true;
    if (!props.report && i.status !== "failed" && i.status !== "in_progress" && state === "working") generate(false);
  }, [generate, i.status, props.report, state]);

  useEffect(() => {
    if (state !== "working" && state !== "retrying") return;
    const t = setInterval(() => setSecs((s) => s + 1), 1000);
    return () => clearInterval(t);
  }, [state]);

  const del = async () => {
    setDeleting(true);
    const r = await api(`/api/interviews/${i.id}/delete`, { method: "POST" });
    setDeleting(false);
    setConfirmDel(false);
    if (r.ok) router.push("/history?deleted=1");
    else setSnack(r.error);
  };

  const meta = [i.targetRole ?? "No role given", i.length === "short" ? "Short interview" : "Standard interview", ...(i.languages?.length ? [`English + ${i.languages.map(languageName).join(" + ")}`] : [])];

  return (
    <main className="page">
      <div className="page-head">
        <div className="stack-sm">
          <Link href={props.isStaff && !props.isOwner ? "/team" : "/history"} className="btn btn-text btn-sm" style={{ alignSelf: "flex-start", marginLeft: -12 }}>
            <Icon name="arrowBack" size={18} />
            {props.isStaff && !props.isOwner ? "Team view" : "History"}
          </Link>
          <h1>Feedback report</h1>
          <p className="muted">
            {meta.join(". ")}. <LocalDate iso={i.startedAt} />
            {props.isStaff ? ` · ${i.ownerName} (${i.ownerEmail})` : ""}
          </p>
          <div className="row">
            <span className={`chip ${i.status === "completed" ? "ok" : i.status === "failed" ? "err" : i.status === "ended_early" ? "flag" : "info"}`}>{statusLabel(i)}</span>
            {i.deletedByUser ? <span className="chip err">Deleted by user</span> : null}
            {props.isStaff ? (
              <span className="chip" title={i.rules ? RULE_KEYS.map((k) => `${RULE_NAMES[k]}: ${ruleValue(k, i.rules!)}`).join("\n") : undefined}>
                Rules: {rulesLabel(i.rules)}
              </span>
            ) : null}
            {props.isStaff ? <span className="chip">AI cost ${(i.aiCostUsd ?? 0).toFixed(2)}</span> : null}
          </div>
        </div>
        <div className="row">
          <div className="tabs" role="tablist">
            <button role="tab" aria-selected={tab === "report"} onClick={() => setTab("report")}>Report</button>
            <button role="tab" aria-selected={tab === "transcript"} onClick={() => setTab("transcript")}>Transcript &amp; audio</button>
            {props.aiCalls ? <button role="tab" aria-selected={tab === "logs"} onClick={() => setTab("logs")}>AI call logs</button> : null}
          </div>
        </div>
      </div>

      {tab === "report" ? (
        <div className="stack">
          {i.status === "failed" ? (
            <Banner kind="error">
              <strong>This interview failed</strong>
              {i.failureReason ? ` (${i.failureReason})` : ""}. It was saved with the answers captured before the failure; you can review them under Transcript &amp; audio. Failed interviews don&apos;t get a report{i.countsTowardCap ? ". This one still counts toward the daily limit, because an AI error wasn't what stopped it." : " and don't count toward the daily limit."}
            </Banner>
          ) : null}
          {i.status === "in_progress" ? <Banner kind="info">This interview is still in progress. The report appears when it ends.</Banner> : null}
          {state === "none" ? <Banner kind="info">No answers were recorded before this interview ended, so there&apos;s nothing to report on.</Banner> : null}
          {state === "working" || state === "retrying" ? (
            <>
              <div className="row" aria-live="polite" role="status">
                <span className="spinner" style={{ color: "var(--primary)" }} />
                <span>
                  <strong>Writing your report…</strong>{" "}
                  <span className="muted">
                    {state === "retrying" ? "The first attempt didn't finish. Trying once more." : `Usually under a minute (${secs}s so far).`}
                  </span>
                </span>
              </div>
              <ReportSkeleton />
            </>
          ) : null}
          {state === "error" ? (
            <section className="card stack">
              <h2>We couldn&apos;t produce the report</h2>
              <Banner kind="error">{err ?? "The AI service had a problem."} Your interview and answers are saved.</Banner>
              <div>
                <button className="btn btn-filled" onClick={() => generate(true)}>
                  <Icon name="refresh" />
                  Retry
                </button>
              </div>
            </section>
          ) : null}
          {i.endReason === "support" ? (
            <section className="card stack" aria-labelledby="support">
              <h2 id="support">We stopped here because you matter more than a practice interview</h2>
              <p>If you&apos;re thinking about hurting yourself, please reach out now to someone you trust, or to your local emergency services.</p>
              <p>In the US, you can call or text <a href="tel:988"><strong>988</strong></a> at any time to reach the Suicide &amp; Crisis Lifeline.</p>
              <p className="muted small">There&apos;s no report for this interview. If we misunderstood what you said, you can start a new one whenever you like. Nobody is watching interviews live, so please don&apos;t wait for a reply here.</p>
            </section>
          ) : i.endReason === "threat" ? (
            <Banner kind="warn">The interviewer ended this interview because of threatening language.</Banner>
          ) : i.endReason === "nonsense" ? (
            <Banner kind="warn">The interviewer ended this interview after three answers in a row that it couldn&apos;t follow. The report covers the answers you gave.</Banner>
          ) : i.endReason === "silence" ? (
            <Banner kind="warn">This interview ended because no words were heard three times in a row. Check your microphone on the Setup screen before you start again.</Banner>
          ) : i.endedForConduct ? (
            <Banner kind="warn">The interviewer ended this interview after a warning about insulting or hateful language. The report covers the answers you gave.</Banner>
          ) : i.connectionLost ? (
            <Banner kind="warn">The connection was lost, so this interview ended early. The answers you already gave are saved, and the report covers them.</Banner>
          ) : i.status === "ended_early" && report ? (
            <Banner kind="info">This interview ended early, so the report covers only the answers you gave.</Banner>
          ) : null}
          {report ? <ReportBody report={report} /> : null}
          {report ? <RatingBox interviewId={i.id} initial={props.rating} canRate={props.isOwner && !i.deletedByUser} /> : null}
        </div>
      ) : tab === "transcript" ? (
        <TranscriptView interviewId={i.id} turns={props.turns} isStaff={props.isStaff} />
      ) : props.aiCalls ? (
        <AiLogs calls={props.aiCalls} />
      ) : null}

      {props.isOwner && !i.deletedByUser && i.status !== "in_progress" ? (
        <div className="row" style={{ marginTop: 24 }}>
          <Link href="/setup" className="btn btn-tonal">
            <Icon name="add" />
            New interview
          </Link>
          <span className="spacer" />
          <button className="btn btn-danger" onClick={() => setConfirmDel(true)}>
            <Icon name="delete" size={18} />
            Delete
          </button>
        </div>
      ) : null}

      <ConfirmDialog open={confirmDel} title="Delete this interview?" confirmLabel="Delete" danger busy={deleting} onCancel={() => setConfirmDel(false)} onConfirm={del}>
        It will be removed from your History. The team and the instructor keep their copy.
      </ConfirmDialog>
      <Snackbar message={snack} onDone={() => setSnack(null)} />
    </main>
  );
}

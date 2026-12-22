"use client";
import { languageName } from "@/lib/languages";
import { Fragment, useCallback, useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { Icon } from "@/components/Icon";
import { api, Banner, ConfirmDialog, LocalDate, Snackbar } from "@/components/ui";
import { TextField } from "@/components/TextField";
import { RULE_KEYS, RULE_NAMES, rulesLabel, rulesOf, ruleValue } from "@/lib/rules";
import type { ViewTurn } from "@/lib/turnPrivacy";
import { statusLabel, type Agreement, type AiCallLog, type Interview, type Rating, type Report } from "@/lib/types";
import { overallStructure } from "@/lib/structure";
import { AnswerCards } from "./AnswerCards";
import { goToAnswer, LengthChart } from "./LengthChart";
import "./report.css";

/** The interview's structure score, at the top of the report. Only for interviews that were graded. */
function StructureSummary({ report }: { report: Report }) {
  const { score, graded } = overallStructure(report.answers);
  return (
    <span className="row" style={{ gap: 8 }}>
      <span className="chip info">{score === null ? "Structure not graded" : `Structure ${score}%`}</span>
      <span className="muted small">{score === null ? "No answer could be graded." : graded === 1 ? "From 1 graded answer." : `Average of ${graded} graded answers.`}</span>
    </span>
  );
}

function Fixes({ report }: { report: Report }) {
  return (
    <section className="card stack" aria-labelledby="fix">
      <h2 id="fix">Top 3 things to fix</h2>
      <ol className="fixes">
        {report.fixes.map((f, k) => (
          <li key={k}>
            <div>
              <span>{f.text}</span>
              <button type="button" className="btn btn-text btn-sm" onClick={() => goToAnswer(f.answerNumber)}>
                Go to answer {f.answerNumber}
                <Icon name="arrowForward" size={16} />
              </button>
            </div>
          </li>
        ))}
      </ol>
    </section>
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

/** The ⋯ menu beside the title: rarely needed actions, and what only the team sees. */
function MoreMenu({ aiCost, onLogs, onDelete }: { aiCost: number | null; onLogs: (() => void) | null; onDelete: (() => void) | null }) {
  const [open, setOpen] = useState(false);
  const button = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    if (!open) return;
    const k = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return;
      setOpen(false);
      button.current?.focus();
    };
    window.addEventListener("keydown", k);
    return () => window.removeEventListener("keydown", k);
  }, [open]);
  if (aiCost === null && !onLogs && !onDelete) return null;
  const pick = (f: () => void) => () => {
    setOpen(false);
    f();
  };
  return (
    <div style={{ position: "relative" }}>
      <button ref={button} type="button" className="btn btn-glass btn-icon" aria-label="More options" aria-expanded={open} onClick={() => setOpen((o) => !o)}>
        <Icon name="more" size={22} />
      </button>
      {open ? (
        <>
          <div style={{ position: "fixed", inset: 0, zIndex: 40 }} onClick={() => setOpen(false)} />
          <div className="glass popover menu">
            {aiCost !== null ? <span className="menu-info"><span>AI cost</span><strong>${aiCost.toFixed(2)}</strong></span> : null}
            {onLogs ? (
              <button type="button" className="btn btn-text btn-sm" onClick={pick(onLogs)}>
                <Icon name="chart" size={18} />
                AI call logs
              </button>
            ) : null}
            {onDelete ? (
              <button type="button" className="btn btn-danger-text btn-sm" onClick={pick(onDelete)}>
                <Icon name="delete" size={18} />
                Delete interview
              </button>
            ) : null}
          </div>
        </>
      ) : null}
    </div>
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
      <section className="card stack">
        <div className="sk" style={{ width: 180, height: 24 }} />
        <div className="sk" style={{ height: 180 }} />
      </section>
    </div>
  );
}

export function InterviewDetail(props: { interview: Interview; turns: ViewTurn[]; report: Report | null; rating: Rating | null; aiCalls: AiCallLog[] | null; isOwner: boolean; isStaff: boolean }) {
  const { interview: i } = props;
  const router = useRouter();
  const [report, setReport] = useState<Report | null>(props.report);
  const [state, setState] = useState<"idle" | "working" | "retrying" | "error" | "none">(
    props.report || i.status === "failed" || i.status === "in_progress" || i.endReason === "support" ? "idle" : "working",
  );
  const [err, setErr] = useState<string | null>(null);
  const [logs, setLogs] = useState(false); // team only: the AI call logs, in place of the report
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
    <main className="page report">
      <div className="page-head">
        <div className="stack-sm">
          <Link href={props.isStaff && !props.isOwner ? "/team" : "/history"} className="btn btn-text btn-sm" style={{ alignSelf: "flex-start", marginLeft: -12 }}>
            <Icon name="arrowBack" size={18} />
            {props.isStaff && !props.isOwner ? "Team view" : "History"}
          </Link>
          <div className="head-title">
            <h1>Feedback report</h1>
            <MoreMenu
              aiCost={props.isStaff ? (i.aiCostUsd ?? 0) : null}
              onLogs={props.aiCalls && !logs ? () => setLogs(true) : null}
              onDelete={props.isOwner && !i.deletedByUser && i.status !== "in_progress" ? () => setConfirmDel(true) : null}
            />
          </div>
          <p className="muted">
            {meta.join(". ")}. <LocalDate iso={i.startedAt} />
            {props.isStaff ? ` · ${i.ownerName} (${i.ownerEmail})` : ""}
          </p>
          <div className="row">
            <span className={`chip ${i.status === "completed" ? "ok" : i.status === "failed" ? "err" : i.status === "ended_early" ? "flag" : "info"}`}>{statusLabel(i)}</span>
            {i.deletedByUser ? <span className="chip err">Deleted by user</span> : null}
            {report?.answers.some((a) => a.structure) ? <StructureSummary report={report} /> : null}
            {props.isStaff ? (
              <span className="chip" title={i.rules ? RULE_KEYS.map((k) => `${RULE_NAMES[k]}: ${ruleValue(k, rulesOf(i))}`).join("\n") : undefined}>
                Rules: {rulesLabel(i.rules)}
              </span>
            ) : null}
          </div>
        </div>
      </div>

      {logs && props.aiCalls ? (
        <div className="stack">
          <button type="button" className="btn btn-text btn-sm" style={{ alignSelf: "flex-start", marginLeft: -12 }} onClick={() => setLogs(false)}>
            <Icon name="arrowBack" size={18} />
            Back to the report
          </button>
          <h2>AI call logs</h2>
          <AiLogs calls={props.aiCalls} />
        </div>
      ) : (
        <div className="stack">
          {i.status === "failed" ? (
            <Banner kind="error">
              <strong>This interview failed</strong>
              {i.failureReason ? ` (${i.failureReason})` : ""}. It was saved with the answers captured before the failure; you can review them below. Failed interviews don&apos;t get a report{i.countsTowardCap ? ". This one still counts toward the daily limit, because an AI error wasn't what stopped it." : " and don't count toward the daily limit."}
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
          {report ? <Fixes report={report} /> : null}
          {report ? <LengthChart report={report} minForFollowups={rulesOf(i).flagShortFollowups} /> : null}
          {state === "none" ? null : <AnswerCards interview={i} turns={props.turns} report={report} isStaff={props.isStaff} />}
          {report ? <RatingBox interviewId={i.id} initial={props.rating} canRate={props.isOwner && !i.deletedByUser} /> : null}
        </div>
      )}

      {props.isOwner && !i.deletedByUser && i.status !== "in_progress" ? (
        <div className="row" style={{ marginTop: 24 }}>
          <Link href="/setup" className="btn btn-tonal">
            <Icon name="add" />
            New interview
          </Link>
        </div>
      ) : null}

      <ConfirmDialog open={confirmDel} title="Delete this interview?" confirmLabel="Delete" danger busy={deleting} onCancel={() => setConfirmDel(false)} onConfirm={del}>
        It will be removed from your History. The team and the instructor keep their copy.
      </ConfirmDialog>
      <Snackbar message={snack} onDone={() => setSnack(null)} />
    </main>
  );
}

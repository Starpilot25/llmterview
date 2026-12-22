"use client";
import Link from "next/link";
import { useRef, useState } from "react";
import { Icon } from "@/components/Icon";
import { Banner, LocalDate, api } from "@/components/ui";
import { CASES, type EvalCase } from "@/lib/evals/cases";
import type { EvalResult } from "@/lib/server/evals";

export interface PastRun {
  id: string;
  savedAt: string;
  by: string;
  commit: string | null;
  passed: number;
  total: number;
  promptVersions: Record<string, string>;
  failures: { id: string; status: string; why: string }[];
}

const GROUPS: { kind: EvalCase["kind"]; title: string; blurb: string }[] = [
  { kind: "followup", title: "Follow-up questions", blurb: "The real follow-up prompt and safety checks, with a second model judging specificity and tone." },
  { kind: "report", title: "Reports", blurb: "The real report prompt and validation on scripted interviews, plus the blind swap test for generic feedback." },
  { kind: "plan", title: "Questions", blurb: "The real question prompt, with a second model judging the answer structure recommended for each question." },
  { kind: "tone", title: "Tone", blurb: "The tone reader on angry, shouting, abusive, nervous, joking and nonsense answers, plus look-alikes that must stay neutral." },
  { kind: "language", title: "Language suggestions", blurb: "Which languages Setup suggests for a role, and that ordinary roles get none." },
  { kind: "voice", title: "Voice", blurb: "Deepgram speech in different voices, transcribed back, to check accuracy and that filler words survive." },
];
const CONCURRENCY = 3;

type State = { running: boolean; result?: EvalResult };

function StatusChip({ s }: { s: State | undefined }) {
  if (!s) return <span className="chip">Not run</span>;
  if (s.running) return <span className="chip info"><span className="spinner" style={{ width: 14, height: 14 }} /> Running</span>;
  const r = s.result!;
  if (r.status === "pass") return <span className="chip ok"><Icon name="check" size={16} /> Pass</span>;
  if (r.status === "fail") return <span className="chip flag"><Icon name="warning" size={16} /> Fail</span>;
  return <span className="chip err"><Icon name="error" size={16} /> Error</span>;
}

export function EvalsView({ past }: { past: PastRun[] }) {
  const [state, setState] = useState<Record<string, State>>({});
  const [runAll, setRunAll] = useState(false);
  const [saved, setSaved] = useState<string | null>(null);
  const [announce, setAnnounce] = useState("");
  const startedAt = useRef<string>("");

  async function runOne(c: EvalCase): Promise<EvalResult> {
    setState((s) => ({ ...s, [c.id]: { running: true } }));
    const r = await api<EvalResult>("/api/team/evals", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ id: c.id }) });
    const result: EvalResult = r.ok ? r.data : { id: c.id, status: "error", checks: [], output: "", ms: 0, error: r.error };
    setState((s) => ({ ...s, [c.id]: { running: false, result } }));
    return result;
  }

  async function runEverything() {
    setRunAll(true);
    setSaved(null);
    startedAt.current = new Date().toISOString();
    setAnnounce(`Running ${CASES.length} cases.`);
    const queue = [...CASES];
    const results: EvalResult[] = [];
    await Promise.all(
      Array.from({ length: CONCURRENCY }, async () => {
        for (let c = queue.shift(); c; c = queue.shift()) results.push(await runOne(c));
      }),
    );
    setRunAll(false);
    const passed = results.filter((x) => x.status === "pass").length;
    setAnnounce(`Finished: ${passed} of ${results.length} passed.`);
    const order = new Map(CASES.map((c, k) => [c.id, k]));
    results.sort((a, b) => order.get(a.id)! - order.get(b.id)!);
    const sv = await api<{ id: string }>("/api/team/evals/save", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ startedAt: startedAt.current, results }) });
    setSaved(sv.ok ? "This run was saved." : `Couldn't save this run: ${sv.error}`);
  }

  const done = CASES.map((c) => state[c.id]?.result).filter(Boolean) as EvalResult[];
  const counts = { pass: done.filter((r) => r.status === "pass").length, fail: done.filter((r) => r.status === "fail").length, error: done.filter((r) => r.status === "error").length };
  const running = Object.values(state).filter((s) => s.running).length;

  function download() {
    const data = { startedAt: startedAt.current || null, cases: CASES, results: done };
    const url = URL.createObjectURL(new Blob([JSON.stringify(data, null, 2)], { type: "application/json" }));
    const a = document.createElement("a");
    a.href = url;
    a.download = `llmterview-evals-${new Date().toISOString().slice(0, 16).replace(/[:T]/g, "-")}.json`;
    a.click();
    URL.revokeObjectURL(url);
  }

  return (
    <main className="page">
      <div className="page-head">
        <div className="stack-sm">
          <Link href="/team" className="btn btn-text btn-sm" style={{ alignSelf: "flex-start", marginLeft: -12 }}>
            <Icon name="arrowBack" size={18} />
            Team view
          </Link>
          <h1>Evaluations</h1>
          <p className="muted">
            Keep this page open while a run is going; leaving it stops the run. {CASES.length} scripted cases run through the live prompts, safety checks and speech services. They cover generic feedback, prompt injection, rambling and short answers, and voice accuracy. A full run takes a few minutes and costs well under a dollar.
          </p>
        </div>
        <div className="row">
          <button className="btn btn-filled" onClick={runEverything} disabled={runAll || running > 0}>
            {runAll ? <span className="spinner" /> : <Icon name="play" />}
            {runAll ? `Running… ${done.length}/${CASES.length}` : "Run all"}
          </button>
          <button className="btn btn-text" onClick={download} disabled={!done.length}>
            <Icon name="download" />
            Download results
          </button>
        </div>
      </div>

      <div className="sr-only" role="status" aria-live="polite">{announce}</div>

      <div className="stack">
        {done.length ? (
          <div className="row">
            <span className="chip ok">{counts.pass} passed</span>
            <span className="chip flag">{counts.fail} failed</span>
            <span className="chip err">{counts.error} errors</span>
            <span className="muted small">of {CASES.length} cases</span>
          </div>
        ) : null}
        {saved ? <Banner kind={saved.startsWith("This") ? "ok" : "warn"}>{saved}</Banner> : null}

        {GROUPS.map((g) => (
          <section key={g.kind} className="card stack" aria-labelledby={`g-${g.kind}`}>
            <div className="stack-sm">
              <h2 id={`g-${g.kind}`}>{g.title}</h2>
              <p className="muted small" style={{ margin: 0 }}>{g.blurb}</p>
            </div>
            <ul className="eval-list">
              {CASES.filter((c) => c.kind === g.kind).map((c) => {
                const s = state[c.id];
                const r = s?.result;
                return (
                  <li key={c.id} className="eval-item">
                    <div className="eval-head">
                      <div className="stack-sm" style={{ gap: 2, minWidth: 0 }}>
                        <strong>{c.title}</strong>
                        <span className="muted small">{c.why}</span>
                      </div>
                      <div className="row" style={{ gap: 8, flexWrap: "nowrap" }}>
                        <StatusChip s={s} />
                        <button className="btn btn-text btn-sm" onClick={() => void runOne(c)} disabled={!!s?.running || runAll} aria-label={`Run ${c.title}`}>
                          Run
                        </button>
                      </div>
                    </div>
                    {r ? (
                      <details className="eval-details">
                        <summary>Details{r.ms ? ` · ${(r.ms / 1000).toFixed(1)} s` : ""}</summary>
                        {r.error ? <Banner kind="error">{r.error}</Banner> : null}
                        {r.checks.length ? (
                          <ul className="eval-checks">
                            {r.checks.map((k, n) => (
                              <li key={n}>
                                <Icon name={k.pass ? "check" : "error"} size={18} />
                                <span>
                                  <span className="visually-strong">{k.pass ? "Pass" : "Fail"}: {k.name}</span>
                                  {k.detail ? <span className="muted small"> {k.detail}</span> : null}
                                </span>
                              </li>
                            ))}
                          </ul>
                        ) : null}
                        {r.output ? (
                          <div className="stack-sm">
                            <span className="muted small">{c.kind === "followup" ? "Follow-up asked" : c.kind === "report" ? "Report" : c.kind === "tone" ? "Tone read" : c.kind === "plan" ? "Questions and structures" : "Transcript"}</span>
                            <pre className="eval-output">{r.output}</pre>
                          </div>
                        ) : null}
                      </details>
                    ) : null}
                  </li>
                );
              })}
            </ul>
          </section>
        ))}

        <section className="card stack" aria-labelledby="past">
          <h2 id="past">Past runs</h2>
          {past.length ? (
            <ul className="eval-list">
              {past.map((p) => (
                <li key={p.id} className="eval-item">
                  <div className="eval-head">
                    <span>
                      <LocalDate iso={p.savedAt} withTime /> <span className="muted small">by {p.by}{p.commit ? ` · commit ${p.commit}` : ""} · prompts {Object.values(p.promptVersions).join(", ")}</span>
                    </span>
                    <span className={`chip ${p.passed === p.total ? "ok" : "flag"}`}>{p.passed}/{p.total} passed</span>
                  </div>
                  {p.failures.length ? (
                    <details className="eval-details">
                      <summary>What didn&apos;t pass</summary>
                      <ul className="eval-checks">
                        {p.failures.map((f) => (
                          <li key={f.id}>
                            <Icon name="error" size={18} />
                            <span>
                              <span className="visually-strong">{CASES.find((c) => c.id === f.id)?.title ?? f.id}</span>
                              <span className="muted small"> {f.status === "error" ? "Error: " : ""}{f.why}</span>
                            </span>
                          </li>
                        ))}
                      </ul>
                    </details>
                  ) : null}
                </li>
              ))}
            </ul>
          ) : (
            <p className="muted small" style={{ margin: 0 }}>No saved runs yet. A run is saved when Run all finishes.</p>
          )}
        </section>
      </div>
    </main>
  );
}

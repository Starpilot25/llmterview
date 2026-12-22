"use client";
import { formatDuration, LENGTH_MIN_SEC } from "@/lib/measures";
import type { Report } from "@/lib/types";

/** Opens an answer's card and moves there. */
export function goToAnswer(n: number) {
  const card = document.getElementById(`answer-${n}`) as HTMLDetailsElement | null;
  if (!card) return;
  card.open = true;
  card.scrollIntoView({ behavior: window.matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth", block: "start" });
  card.querySelector("summary")?.focus({ preventScroll: true });
}

/** How long each answer was, next to how long the AI thinks most people would need for the same content. */
export function LengthChart({ report, minForFollowups }: { report: Report; minForFollowups: boolean }) {
  const groups = report.answers
    .map((a) => ({ n: a.mainIndex + 1, bars: a.turns.map((t, k) => ({ t, k })).filter(({ t }) => t.answerLengthSec !== null) }))
    .filter((g) => g.bars.length);
  if (!groups.length) return null;
  const bars = groups.flatMap((g) => g.bars.map((b) => b.t));
  const longest = Math.max(60, ...bars.flatMap((t) => [t.answerLengthSec ?? 0, t.typicalSec ?? 0]));
  const step = longest > 240 ? 120 : longest > 90 ? 60 : 30;
  const top = longest * 1.12; // room for the number above the tallest bar
  const lines = Array.from({ length: Math.floor(top / step) }, (_, k) => (k + 1) * step);
  const y = (sec: number) => `${(sec / top) * 100}%`;
  const estimated = bars.some((t) => t.typicalSec);
  const followups = bars.some((t) => t.kind === "followup");
  return (
    <section className="card stack" aria-labelledby="lengths">
      <div className="row">
        <h2 id="lengths">Answer length</h2>
        <span className="spacer" />
        <div className="lc-legend">
          <span><i className="main" />Your answer</span>
          {followups ? <span><i className="followup" />Your follow-up answer</span> : null}
          {estimated ? <span><i className="typical" />Typical for that content (AI estimate)</span> : null}
          <span><i className="min" />Minimum</span>
        </div>
      </div>
      <div className="lc-scroll">
        <div className="lc" style={{ minWidth: 40 + bars.length * 38 }}>
          <div className="lc-axis" aria-hidden="true">
            {lines.map((s) => <span key={s} style={{ bottom: y(s) }}>{formatDuration(s)}</span>)}
          </div>
          <div className="lc-plot">
            <div className="lc-lines">{lines.map((s) => <span key={s} className="lc-grid" style={{ bottom: y(s) }} />)}</div>
            {groups.map((g) => (
              <div key={g.n} className="lc-group" style={{ flexGrow: g.bars.length }}>
                <div className="lc-bars">
                  {g.bars.map(({ t, k }) => {
                    const name = t.kind === "question" ? `Answer ${g.n}` : `Follow-up ${k > 1 ? "2 " : ""}to answer ${g.n}`;
                    const typical = t.typicalSec ? `, typically ${formatDuration(t.typicalSec)}` : "";
                    return (
                      <button key={t.turnId} type="button" className="lc-slot" onClick={() => goToAnswer(g.n)} aria-label={`${name}: ${formatDuration(t.answerLengthSec)}${typical}. Go to this answer.`}>
                        <span className={`lc-bar ${t.kind}`} style={{ height: y(t.answerLengthSec ?? 0) }} />
                        {t.kind === "question" || minForFollowups ? <span className="lc-min" style={{ bottom: y(LENGTH_MIN_SEC) }} /> : null}
                        {t.typicalSec ? <span className="lc-typical" style={{ bottom: y(t.typicalSec) }} /> : null}
                        <span className="lc-val" style={{ bottom: y(Math.max(t.answerLengthSec ?? 0, t.typicalSec && Math.abs(t.typicalSec - (t.answerLengthSec ?? 0)) < top * 0.12 ? t.typicalSec : 0)) }}>{formatDuration(t.answerLengthSec)}</span>
                        <span className="lc-tip" aria-hidden="true">{name}<br />{formatDuration(t.answerLengthSec)}{typical}</span>
                      </button>
                    );
                  })}
                </div>
                <span className="lc-name" aria-hidden="true">{bars.length > 8 ? g.n : `Answer ${g.n}`}</span>
              </div>
            ))}
          </div>
        </div>
      </div>
    </section>
  );
}

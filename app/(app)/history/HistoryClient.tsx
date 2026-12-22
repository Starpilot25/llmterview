"use client";
import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Icon } from "@/components/Icon";
import { api, ConfirmDialog, LocalDate, Snackbar } from "@/components/ui";
import { statusLabel, type Interview } from "@/lib/types";

type Row = Pick<Interview, "id" | "startedAt" | "targetRole" | "length" | "status" | "summary">;

/** Structure scores on their own scale, under the same dates. An interview without a score leaves a gap in the line. */
function StructureStrip({ pts, x, W, L, R }: { pts: Row[]; x: (k: number) => number; W: number; L: number; R: number }) {
  const H = 96, T = 14, B = 14;
  const scores = pts.map((p) => p.summary?.structureScore ?? null);
  const known = scores.filter((s): s is number => s !== null);
  if (!known.length) return null;
  const y = (v: number) => T + (H - T - B) * (1 - v / 100);
  const line = scores.map((s, k) => (s === null ? "" : `${k && scores[k - 1] !== null ? "L" : "M"}${x(k).toFixed(1)},${y(s).toFixed(1)}`)).join(" ");
  return (
    <>
      <div className="chart-legend">
        <span><i style={{ background: "var(--chart-structure)" }} />Answer structure score, %</span>
      </div>
      <svg viewBox={`0 0 ${W} ${H}`} width="100%" role="img" aria-label={known.length === 1 ? `Answer structure score: ${known[0]}% in one graded interview.` : `Answer structure score went from ${known[0]}% to ${known[known.length - 1]}% over ${known.length} graded interviews.`}>
        {[0, 50, 100].map((v) => (
          <g key={v}>
            <line x1={L} x2={W - R} y1={y(v)} y2={y(v)} stroke="currentColor" opacity=".12" />
            <text x={L - 6} y={y(v) + 4} fontSize="11" textAnchor="end" fill="currentColor" opacity=".6">{v}</text>
          </g>
        ))}
        <path d={line} fill="none" stroke="var(--chart-structure)" strokeWidth="2.5" strokeLinejoin="round" />
        {scores.map((s, k) => (s === null ? null : (
          <circle key={pts[k].id} cx={x(k)} cy={y(s)} r="4" fill="var(--chart-structure)">
            <title>{`${new Date(pts[k].startedAt).toLocaleDateString(undefined, { month: "short", day: "numeric" })}: ${s}%`}</title>
          </circle>
        )))}
      </svg>
    </>
  );
}

function ProgressChart({ rows }: { rows: Row[] }) {
  const pts = rows
    .filter((r) => r.summary && r.summary.answers > 0)
    .sort((a, b) => a.startedAt.localeCompare(b.startedAt))
    .slice(-12);
  if (pts.length < 2) {
    return (
      <section className="card stack-sm">
        <div className="row">
          <Icon name="chart" />
          <h2>Your progress</h2>
        </div>
        <p className="muted small">Finish two interviews with reports to see how your filler words and answer length change over time.</p>
      </section>
    );
  }
  const W = 640, H = 200, L = 36, R = 36, T = 16, B = 28;
  const fill = pts.map((p) => p.summary!.fillerPerMin ?? 0);
  const len = pts.map((p) => (p.summary!.avgAnswerSec ?? 0) / 60);
  const maxF = Math.max(6, ...fill) * 1.1;
  const maxL = Math.max(2.5, ...len) * 1.1;
  const x = (k: number) => L + (k * (W - L - R)) / (pts.length - 1);
  const yF = (v: number) => T + (H - T - B) * (1 - v / maxF);
  const yL = (v: number) => T + (H - T - B) * (1 - v / maxL);
  const path = (arr: number[], y: (v: number) => number) => arr.map((v, k) => `${k ? "L" : "M"}${x(k).toFixed(1)},${y(v).toFixed(1)}`).join(" ");
  const fmt = (iso: string) => new Date(iso).toLocaleDateString(undefined, { month: "short", day: "numeric" });
  return (
    <section className="card stack-sm" aria-labelledby="prog">
      <div className="row">
        <Icon name="chart" />
        <h2 id="prog">Your progress</h2>
        <span className="spacer" />
        <div className="chart-legend">
          <span><i style={{ background: "#e0698c" }} />Filler words per minute (left)</span>
          <span><i style={{ background: "var(--primary)" }} />Average answer length, minutes (right)</span>
        </div>
      </div>
      <svg viewBox={`0 0 ${W} ${H}`} width="100%" role="img" aria-label={`Filler words per minute went from ${fill[0]} to ${fill[fill.length - 1]}; average answer length from ${len[0].toFixed(1)} to ${len[len.length - 1].toFixed(1)} minutes.`}>
        <rect x={L} y={yF(5)} width={W - L - R} height={Math.max(0, yF(0) - yF(5))} fill="#34c38f" opacity="0.08" />
        <line x1={L} x2={W - R} y1={yF(5)} y2={yF(5)} stroke="#e0698c" strokeDasharray="4 4" opacity=".5" />
        <text x={L + 4} y={yF(5) - 4} fontSize="11" fill="currentColor" opacity=".6">5/min flag line</text>
        {[0, Math.round(maxF / 2), Math.floor(maxF)].map((v) => (
          <text key={`f${v}`} x={L - 6} y={yF(v) + 4} fontSize="11" textAnchor="end" fill="currentColor" opacity=".6">{v}</text>
        ))}
        {[0, +(maxL / 2).toFixed(1), +maxL.toFixed(1)].map((v) => (
          <text key={`l${v}`} x={W - R + 6} y={yL(v) + 4} fontSize="11" fill="currentColor" opacity=".6">{v}</text>
        ))}
        <path d={path(fill, yF)} fill="none" stroke="#e0698c" strokeWidth="2.5" strokeLinejoin="round" />
        <path d={path(len, yL)} fill="none" stroke="var(--primary)" strokeWidth="2.5" strokeLinejoin="round" />
        {pts.map((p, k) => (
          <g key={p.id}>
            <circle cx={x(k)} cy={yF(fill[k])} r="4" fill="#e0698c" />
            <circle cx={x(k)} cy={yL(len[k])} r="4" fill="var(--primary)" />
            {(k === 0 || k === pts.length - 1 || pts.length <= 6) ? (
              <text x={x(k)} y={H - 8} fontSize="11" textAnchor="middle" fill="currentColor" opacity=".6">{fmt(p.startedAt)}</text>
            ) : null}
          </g>
        ))}
      </svg>
      <StructureStrip pts={pts} x={x} W={W} L={L} R={R} />
    </section>
  );
}

export function HistoryClient({ rows: initial }: { rows: Row[] }) {
  const router = useRouter();
  const [rows, setRows] = useState(initial);
  const [del, setDel] = useState<Row | null>(null);
  const [busy, setBusy] = useState(false);
  const [snack, setSnack] = useState<string | null>(
    typeof window !== "undefined" && new URLSearchParams(window.location.search).get("deleted") ? "Interview deleted from your History." : null,
  );

  const doDelete = async () => {
    if (!del) return;
    setBusy(true);
    const r = await api(`/api/interviews/${del.id}/delete`, { method: "POST" });
    setBusy(false);
    if (r.ok) {
      setRows((rs) => rs.filter((x) => x.id !== del.id));
      setSnack("Interview deleted from your History.");
    } else setSnack(r.error);
    setDel(null);
  };

  return (
    <main className="page">
      <div className="page-head">
        <div className="stack-sm">
          <h1>History</h1>
          <p className="muted">Every interview you&apos;ve done, newest first. Open one to see its report, transcript and audio.</p>
        </div>
        {/* An empty list has its own start button below */}
        {rows.length ? (
          <Link href="/setup" className="btn btn-filled">
            <Icon name="add" />
            New interview
          </Link>
        ) : null}
      </div>
      <div className="stack">
        <ProgressChart rows={rows} />
        <section className="card">
          {rows.length === 0 ? (
            <div className="stack" style={{ alignItems: "center", textAlign: "center", padding: "24px 0" }}>
              <h2>No interviews yet</h2>
              <p className="muted">Your interviews will appear here after you do one.</p>
              <Link href="/setup" className="btn btn-filled">Start your first interview</Link>
            </div>
          ) : (
            <div className="table-wrap">
              <table className="data responsive">
                <thead>
                  <tr>
                    <th>Date</th>
                    <th>Target role</th>
                    <th>Length</th>
                    <th>Status</th>
                    <th><span className="sr-only">Actions</span></th>
                  </tr>
                </thead>
                <tbody>
                  {rows.map((r) => (
                    <tr key={r.id} className="clickable" onClick={(e) => { if (!(e.target as HTMLElement).closest("button,a")) router.push(r.status === "in_progress" ? `/interview/${r.id}` : `/interviews/${r.id}`); }}>
                      <td data-label="Date"><LocalDate iso={r.startedAt} withTime /></td>
                      <td data-label="Target role">{r.targetRole ?? <span className="muted">No role given</span>}</td>
                      <td data-label="Length">{r.length === "short" ? "Short" : "Standard"}</td>
                      <td data-label="Status">
                        <span className={`chip ${r.status === "completed" ? "ok" : r.status === "failed" ? "err" : r.status === "ended_early" ? "flag" : "info"}`}>{statusLabel(r)}</span>
                      </td>
                      <td data-label="">
                        <div className="row" style={{ justifyContent: "flex-end", gap: 4 }}>
                          <Link className="btn btn-text btn-sm" href={r.status === "in_progress" ? `/interview/${r.id}` : `/interviews/${r.id}`}>Open</Link>
                          {r.status !== "in_progress" ? (
                            <button className="btn btn-danger-text btn-sm" onClick={() => setDel(r)}>Delete</button>
                          ) : null}
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>
        <p className="muted small">Delete removes an interview from this list. The team keeps its copy.</p>
      </div>
      <ConfirmDialog open={!!del} title="Delete this interview?" confirmLabel="Delete" danger busy={busy} onCancel={() => setDel(null)} onConfirm={doDelete}>
        It will be removed from your History. The team and the instructor keep their copy.
      </ConfirmDialog>
      <Snackbar message={snack} onDone={() => setSnack(null)} />
    </main>
  );
}

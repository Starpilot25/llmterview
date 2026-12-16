import Link from "next/link";
import { LocalDate } from "@/components/ui";
import { Icon } from "@/components/Icon";
import { rulesLabel } from "@/lib/rules";
import { statusLabel, type Interview, type Rating } from "@/lib/types";

export function TeamView({ interviews, ratings }: { interviews: Interview[]; ratings: Map<string, Rating> }) {
  const started = interviews.length;
  const completed = interviews.filter((i) => i.status === "completed").length;
  const failed = interviews.filter((i) => i.status === "failed").length;
  const rated = interviews.map((i) => ratings.get(i.id)?.score).filter((s): s is number => typeof s === "number");
  const avgRating = rated.length ? rated.reduce((a, b) => a + b, 0) / rated.length : null;
  const avgCost = started ? interviews.reduce((s, i) => s + (i.aiCostUsd ?? 0), 0) / started : null;

  return (
    <main className="page">
      <div className="page-head">
        <div className="stack-sm">
          <h1>Team view</h1>
          <p className="muted">Every interview from every user, including failed ones and ones users deleted. Open one for its transcript, audio, report, rating and AI call logs.</p>
        </div>
        <div className="row">
          <a className="btn btn-filled" href="/api/team/export" download>
            <Icon name="download" />
            Export interviews
          </a>
          <a className="btn btn-text" href="/api/team/export?format=csv" download>
            CSV summary
          </a>
          <a className="btn btn-text" href="/team/evals">
            <Icon name="chart" />
            Evaluations
          </a>
          <a className="btn btn-text" href="/team/rules">
            <Icon name="settings" />
            Interview rules
          </a>
          <a className="btn btn-text" href="/team/version">
            <Icon name="info" />
            Version
          </a>
        </div>
      </div>
      <div className="stack">
        <div className="tiles">
          <div className="card tile"><div className="k">Started</div><div className="v">{started}</div></div>
          <div className="card tile"><div className="k">Completed</div><div className="v">{completed}</div></div>
          <div className="card tile"><div className="k">Failed</div><div className="v">{failed}</div></div>
          <div className="card tile"><div className="k">Report rating</div><div className="v">{avgRating !== null ? `${avgRating.toFixed(1)} of 5` : "—"}</div><div className="tiny muted">{rated.length} rated</div></div>
          <div className="card tile"><div className="k">Average AI cost</div><div className="v">{avgCost !== null ? `$${avgCost.toFixed(2)}` : "—"}</div><div className="tiny muted">per started interview</div></div>
        </div>
        <section className="card">
          <h2 style={{ marginBottom: 12 }}>All interviews</h2>
          {interviews.length === 0 ? (
            <p className="muted">No interviews yet.</p>
          ) : (
            <div className="table-wrap">
              <table className="data responsive">
                <thead>
                  <tr>
                    <th>User</th>
                    <th>Date</th>
                    <th>Status</th>
                    <th>Rules</th>
                    <th>Rating</th>
                    <th>AI cost</th>
                    <th><span className="sr-only">Open</span></th>
                  </tr>
                </thead>
                <tbody>
                  {interviews.map((i) => {
                    const r = ratings.get(i.id);
                    return (
                      <tr key={i.id}>
                        <td data-label="User">
                          <div>{i.ownerName}</div>
                          <div className="tiny muted">{i.ownerEmail}</div>
                        </td>
                        <td data-label="Date"><LocalDate iso={i.startedAt} withTime /></td>
                        <td data-label="Status">
                          <span className={`chip ${i.status === "completed" ? "ok" : i.status === "failed" ? "err" : i.status === "ended_early" ? "flag" : "info"}`}>
                            {statusLabel(i)}
                            {i.status === "failed" && i.failureReason ? `: ${i.failureReason.split(":")[0]}` : ""}
                          </span>
                          {i.deletedByUser ? <span className="chip err" style={{ marginLeft: 6 }}>Deleted by user</span> : null}
                        </td>
                        <td data-label="Rules">{rulesLabel(i.rules)}</td>
                        <td data-label="Rating">{r ? r.score : <span className="muted">None</span>}</td>
                        <td data-label="AI cost">${(i.aiCostUsd ?? 0).toFixed(2)}</td>
                        <td data-label="">
                          <Link className="btn btn-text btn-sm" href={`/interviews/${i.id}`}>Open</Link>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </section>
      </div>
    </main>
  );
}

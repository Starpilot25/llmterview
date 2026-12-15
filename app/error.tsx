"use client";

export default function ErrorPage({ reset }: { error: Error; reset: () => void }) {
  return (
    <main className="page narrow" style={{ paddingTop: "14vh" }}>
      <div className="card stack" style={{ alignItems: "flex-start" }}>
        <h1>Something went wrong</h1>
        <p className="muted">This page hit an unexpected problem. Your saved interviews are safe.</p>
        <div className="row">
          <button className="btn btn-filled" onClick={reset}>Try again</button>
          <a className="btn btn-text" href="/history">Go to History</a>
        </div>
      </div>
    </main>
  );
}

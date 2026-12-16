"use client";
import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { Icon } from "@/components/Icon";
import { Banner, LocalDate, api } from "@/components/ui";
import type { VersionInfo } from "@/lib/server/version";

const POLL_MS = 15_000;

function ago(iso: string | null, now: number): string {
  if (!iso) return "";
  const s = Math.max(0, Math.round((now - new Date(iso).getTime()) / 1000));
  if (s < 60) return `${s} s ago`;
  const m = Math.round(s / 60);
  if (m < 60) return `${m} min ago`;
  const h = Math.round(m / 60);
  if (h < 48) return `${h} h ago`;
  return `${Math.round(h / 24)} days ago`;
}

export function VersionView({ initial }: { initial: VersionInfo }) {
  const [info, setInfo] = useState(initial);
  const [firstSeen] = useState(initial.commit);
  const [checkedAt, setCheckedAt] = useState(() => Date.now());
  const [now, setNow] = useState(() => Date.now());
  const [error, setError] = useState<string | null>(null);
  const [checking, setChecking] = useState(false);
  const [announce, setAnnounce] = useState("");
  const last = useRef(initial.commit);

  async function check() {
    setChecking(true);
    const r = await api<VersionInfo>("/api/version", { cache: "no-store" });
    setChecking(false);
    setCheckedAt(Date.now());
    if (!r.ok) {
      // While Render swaps instances a request can fail briefly; keep showing the last known build.
      setError("Couldn't reach the server just now. It may be restarting for a deploy. Trying again shortly.");
      return;
    }
    setError(null);
    setInfo(r.data);
    if (r.data.commit !== last.current) {
      last.current = r.data.commit;
      setAnnounce(`New version is live: ${r.data.shortCommit ?? "unknown"}, ${r.data.message ?? ""}`);
    }
  }

  useEffect(() => {
    const poll = setInterval(() => {
      if (document.visibilityState === "visible") void check();
    }, POLL_MS);
    const tick = setInterval(() => setNow(Date.now()), 1000);
    const onVisible = () => {
      if (document.visibilityState === "visible") void check();
    };
    document.addEventListener("visibilitychange", onVisible);
    return () => {
      clearInterval(poll);
      clearInterval(tick);
      document.removeEventListener("visibilitychange", onVisible);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const changed = firstSeen !== info.commit;

  return (
    <main className="page narrow">
      <div className="page-head">
        <div className="stack-sm">
          <Link href="/team" className="btn btn-text btn-sm" style={{ alignSelf: "flex-start", marginLeft: -12 }}>
            <Icon name="arrowBack" size={18} />
            Team view
          </Link>
          <h1>Version</h1>
          <p className="muted">The commit this server is running. The page checks every 15 seconds, so you can leave it open after pushing and watch for the new commit.</p>
        </div>
      </div>

      <div className="sr-only" role="status" aria-live="polite">{announce}</div>

      <div className="stack">
        {changed ? <Banner kind="ok">A new version went live while this page was open. You were on {firstSeen?.slice(0, 7) ?? "unknown"}.</Banner> : null}
        {error ? <Banner kind="warn">{error}</Banner> : null}

        <section className="card stack">
          <div className="row" style={{ justifyContent: "space-between", flexWrap: "wrap", gap: 12 }}>
            <div className="stack-sm" style={{ minWidth: 0 }}>
              <span className="muted small">Running commit</span>
              <span style={{ fontSize: 32, fontWeight: 700, fontFamily: "ui-monospace, SFMono-Regular, Menlo, Consolas, monospace", letterSpacing: "0.02em" }}>
                {info.shortCommit ?? "Unknown"}
              </span>
            </div>
            {info.commitUrl ? (
              <a className="btn btn-tonal" href={info.commitUrl} target="_blank" rel="noreferrer">
                <Icon name="open" size={18} />
                Open on GitHub
              </a>
            ) : null}
          </div>
          {info.message ? <p style={{ margin: 0, fontWeight: 550 }}>{info.message}</p> : null}
          {!info.commit ? (
            <p className="muted small" style={{ margin: 0 }}>The build didn&apos;t record a commit. This happens when the app is built outside git and without Render.</p>
          ) : null}
        </section>

        <section className="card stack">
          <h2>Details</h2>
          <dl className="kv">
            <dt>Full commit</dt>
            <dd style={{ fontFamily: "ui-monospace, SFMono-Regular, Menlo, Consolas, monospace", fontSize: 14 }}>{info.commit ?? "Unknown"}</dd>
            <dt>Branch</dt>
            <dd>{info.branch ?? "Unknown"}</dd>
            <dt>Committed</dt>
            <dd>{info.committedAt ? <><LocalDate iso={info.committedAt} withTime /> <span className="muted">({ago(info.committedAt, now)})</span></> : "Unknown"}</dd>
            <dt>Built</dt>
            <dd>{info.builtAt ? <><LocalDate iso={info.builtAt} withTime /> <span className="muted">({ago(info.builtAt, now)})</span></> : "Unknown"}</dd>
            <dt>Server started</dt>
            <dd><LocalDate iso={info.startedAt} withTime /> <span className="muted">({ago(info.startedAt, now)})</span></dd>
            <dt>Hosting</dt>
            <dd>{info.host}, Node {info.node.replace(/^v/, "")}</dd>
          </dl>
        </section>

        <div className="row" style={{ justifyContent: "space-between", flexWrap: "wrap", gap: 12 }}>
          <span className="muted small">Last checked {ago(new Date(checkedAt).toISOString(), now)}</span>
          <button className="btn btn-text btn-sm" onClick={() => void check()} disabled={checking}>
            <Icon name="refresh" size={18} />
            {checking ? "Checking…" : "Check now"}
          </button>
        </div>
      </div>
    </main>
  );
}
